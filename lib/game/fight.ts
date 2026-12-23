import type { Fighter } from "../types.ts";
import { BONE, INK, SUN, disc, fit, rays, slam, type Fonts } from "./lettering.ts";
import { POSES, bugFace, drawBug, drawHero, drawZombie, ease, solve, zombieWalk, type Pose, type PoseName } from "./rig.ts";
import type { Sound } from "./audio.ts";

export type Result = { won: boolean; grade: string; maxCombo: number; hits: number; counters: number; taken: number; seconds: number };
type Mode = "attract" | "reveal" | "fight" | "versus" | "duel";
type Boss = { kind: "folder" | "bug" | "rival"; name: string; caption: string; days: number };
type Tail = [number, number, number, number][];

type Enemy = {
  id: number; x: number; y: number; vx: number; vy: number; rot: number; vr: number; size: number;
  boss: Boss | null; hp: number; max: number; speed: number; seed: number;
  state: "rise" | "walk" | "wind" | "strike" | "stun" | "leap" | "dead" | "hover" | "dive" | "guard" | "charge";
  t: number; pose: Pose; flash: number; bite: number; from: number; to: number; hitDone: boolean;
  side: number; count: number; rage: number; move: PoseName; wait: number; taken: number;
};
type Bit = { x: number; y: number; vx: number; vy: number; r: number; vr: number; w: number; h: number; life: number; max: number; color: string; kind: "sheet" | "spark" | "dust" };
type Shout = { text: string; x: number; y: number; t: number; size: number; color: string; rot: number };
type Ghost = { x: number; face: number; pose: Pose; life: number };
type Swoosh = { x: number; y: number; face: number; life: number; up: boolean };

const SKIES = ["#ff5630", "#f5317f", "#00a7c7", "#ffb300"];
const REACH = 128;
const MAX_HP = 8;
const FULL = 16;
const STRIKES: PoseName[] = ["jab", "cross", "kick", "hook", "uppercut", "high", "elbow", "knee", "flying"];
const DEFAULT_WORDS = ["push", "merge", "fix", "ship"];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** Stable scenery: the same tombstone is always in the same place. */
const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

export class Fight {
  mode: Mode;
  hero = { x: 0, face: 1, pose: [...POSES.idle] as Pose, hold: 0, move: "idle" as PoseName, lock: 0, safe: 0, flash: 0, to: 0 };
  enemies: Enemy[] = [];
  hp = MAX_HP;
  meter = 0;
  combo = 0;
  result: Result | null = null;
  /** Set when health runs out; the wave can be replayed. */
  down = false;
  private stats = { maxCombo: 0, hits: 0, counters: 0, taken: 0, seconds: 0 };
  private bits: Bit[] = [];
  private shouts: Shout[] = [];
  private ghosts: Ghost[] = [];
  private swooshes: Swoosh[] = [];
  private tail: Tail = [];
  private rivalTail: Tail = [];
  private lost = false;
  private tip = "";
  private tips = new Set<string>();
  private stop = 0;
  private slow = 0;
  private shake = 0;
  private flash = 0;
  private lastFlash = -9;
  private punch = 0;
  private time = 0;
  private cam = 0;
  private zoom = 1;
  /** Phones held upright see less to the sides, so the camera backs off for the flying boss. */
  private narrow = false;
  private comboPop = 0;
  private buffered: { dir: number; t: number } | null = null;
  private entrance: { e: Enemy; t: number } | null = null;
  private special: { t: number; hit: boolean; foe: boolean } | null = null;
  private ending = 0;
  private wave = -1;
  private toSpawn = 0;
  private bossDue = false;
  private spawnIn = 0;
  private banner: { text: string; sub: string; t: number } | null = null;
  private ids = 0;
  private botWait = 0;
  private bosses: Boss[];
  readonly rival: Fighter | null;
  private words: string[];
  private streakCalled = false;
  private warned = 0;
  calm = false;
  fonts: Fonts = { big: "sans-serif", ui: "sans-serif" };
  reveal = 0;

  readonly who: Fighter;
  readonly bot: boolean;
  private sound: Sound | null;
  private rnd: () => number;

  constructor(who: Fighter, mode: Mode, sound: Sound | null, rnd: () => number = Math.random, bot = false, rival: Fighter | null = null) {
    this.who = who;
    this.sound = sound;
    this.rnd = rnd;
    this.bot = bot;
    this.mode = mode;
    this.rival = rival;
    this.bosses = rival
      ? [{ kind: "rival", name: rival.login, caption: `${rival.rank}. ${rival.style}.`, days: 0 }]
      : who.risen.map((r) => ({ kind: "folder", name: r.name, days: r.days, caption: r.born === r.last ? `Started and abandoned on ${r.born}` : `Started ${r.born}. Abandoned ${r.last}.` }));
    if (!this.bosses.length) this.bosses.push({ kind: "folder", name: "The Backlog", caption: "It never ends", days: 9 });
    if (who.night && !rival) this.bosses.push({ kind: "bug", name: `The ${who.night.clock} Bug`, caption: `${who.night.date}: "${who.night.message.slice(0, 60)}"`, days: 0 });
    this.words = who.words.length >= 3 ? who.words : DEFAULT_WORDS;
    if (this.playing) this.startWave(0);
  }
  private get playing() { return this.mode === "fight" || this.mode === "duel"; }
  private get bug() { return this.enemies.find((e) => e.boss?.kind === "bug" && e.state !== "dead"); }
  private get dark() { const b = this.bug; return !!b && b.hp <= b.max / 2; }

  // ---------------------------------------------------------------- input

  strike(dir: number, patience = 0.34) {
    if (this.mode === "reveal" || this.mode === "versus" || this.down || this.special || this.ending) return;
    if (this.entrance) { if (this.entrance.t > 0.5) this.entrance.t = 9; return; }
    if (this.hero.lock > 0) { this.buffered = { dir, t: 0.16 }; return; }
    const h = this.hero;
    h.face = dir;
    const target = this.inReach(dir);
    if (!target && this.enemies.some((e) => e.state === "dive" && (e.x - h.x) * dir > 0)) {
      // Swinging a moment early at something already diving still counts.
      this.buffered = { dir, t: patience };
      return;
    }
    if (!target) {
      h.move = "jab";
      h.hold = 0.16;
      h.lock = 0.3;
      h.to = h.x + dir * 22;
      this.sound?.whiff();
      return;
    }
    if (target.state === "guard") {
      h.move = "jab";
      h.hold = 0.18;
      h.lock = 0.42;
      h.safe = 0;
      this.shake = Math.max(this.shake, 5);
      this.shout("Blocked", target.x, -150, 24, "#c9d6ff");
      this.sound?.clank();
      // Swinging into a guard is always answered, which is what beats button mashing.
      target.state = "strike";
      target.t = -0.12;
      target.hitDone = false;
      target.move = "cross";
      return;
    }
    const countered = (target.state === "wind" && target.t > 0.16) || target.state === "dive";
    this.ghosts.push({ x: h.x, face: dir, pose: [...h.pose], life: 0.3 }, { x: (h.x + target.x) / 2, face: dir, pose: [...h.pose], life: 0.24 });
    const last = h.move;
    do h.move = STRIKES[Math.floor(this.rnd() * STRIKES.length)]; while (h.move === last);
    h.to = target.x - dir * (46 + 12 * target.size);
    h.x += (h.to - h.x) * 0.75;
    ease(h.pose, POSES[h.move], 0.85);
    h.hold = 0.2;
    h.lock = 0.1;
    h.safe = Math.max(h.safe, 0.12);
    const high = h.move === "uppercut" || h.move === "high" || h.move === "knee" || h.move === "flying";
    this.swooshes.push({ x: h.x + dir * 20, y: high ? -92 : -72, face: dir, life: 0.16, up: h.move === "uppercut" || h.move === "high" });
    this.land(target, dir, countered ? 3 : 1, countered);
  }

  unleash() {
    if (this.mode === "reveal" || this.mode === "versus" || this.down || this.entrance || this.special || this.ending || this.meter < FULL) return;
    this.meter = 0;
    this.special = { t: 0, hit: false, foe: false };
    this.hero.safe = 3;
    this.sound?.special();
  }

  retry() {
    if (!this.down) return;
    this.down = false;
    this.hp = MAX_HP;
    this.enemies = [];
    this.slow = 0;
    this.hero.move = "idle";
    this.hero.hold = 0;
    this.startWave(this.wave);
  }

  // ---------------------------------------------------------------- rules

  private inReach(dir: number) {
    let best: Enemy | null = null;
    for (const e of this.enemies) {
      if (e.state === "dead" || e.state === "rise" || e.state === "leap" || e.state === "hover") continue;
      if (e.boss?.kind === "bug" && e.state === "wind") continue;
      const d = (e.x - this.hero.x) * dir;
      if (d > -14 && d < REACH + e.size * 14 && (!best || d < (best.x - this.hero.x) * dir)) best = e;
    }
    return best;
  }

  private land(e: Enemy, dir: number, damage: number, countered: boolean) {
    this.combo++;
    this.comboPop = 1;
    this.stats.hits++;
    this.stats.maxCombo = Math.max(this.stats.maxCombo, this.combo);
    if (!this.special) this.meter = Math.min(FULL, this.meter + (countered ? 3 : 1));
    e.hp -= damage;
    e.flash = 0.1;
    const dead = e.hp <= 0;
    const y = -78 * e.size;
    this.burst(e.x - dir * 8, y, dir, dead ? 16 : 8, dead && !!e.boss);
    const word = this.words[Math.floor(this.rnd() * this.words.length)];
    if (countered) {
      this.stats.counters++;
      this.shout("COUNTER!", e.x, y - 58, 40, SUN);
      this.sound?.counter();
      this.slow = 0.32;
      this.whiteout();
    } else if (dead || this.rnd() < 0.3) this.shout(`${word}!`, e.x + dir * 22, y - 36 - this.rnd() * 20, dead ? 34 : 24, dead ? this.who.colors[0] : BONE);
    this.stop = dead ? 0.09 : countered ? 0.12 : 0.045;
    this.shake = Math.max(this.shake, dead ? 11 : countered ? 13 : 5);
    this.punch = Math.max(this.punch, dead || countered ? 0.07 : 0.025);
    this.sound?.hit(dead ? 2 : countered ? 3 : 0, this.combo);
    if (this.sound) this.sound.heat = this.combo >= 25 ? 3 : this.combo >= 12 ? 2 : this.combo >= 5 ? 1 : 0;
    if (!this.streakCalled && this.playing && this.who.streak >= 5 && this.combo === this.who.streak) {
      this.streakCalled = true;
      this.banner = { text: `${this.combo} HITS`, sub: `One for every day of your ${this.who.streak}-day streak`, t: 0 };
      this.meter = FULL;
      this.whiteout();
    }
    if (dead) this.kill(e, dir);
    else if (e.boss?.kind === "bug") {
      if (e.state !== "stun") { e.state = "stun"; e.t = 0; e.vx = dir * 160; this.tips.add("bug"); this.tip = ""; }
    } else if (e.boss?.kind === "rival" && e.state !== "charge" && !this.special && (countered ? (e.taken = 0) : ++e.taken) >= 3) {
      // Nobody stands there and takes a fourth punch.
      e.taken = 0;
      e.state = "guard";
      e.t = 0;
      e.wait = 0.45 + this.rnd() * 0.45;
    } else if (e.state === "charge") {
      if (--e.count > 0) return;
      e.state = "stun";
      e.t = -0.7;
      e.vx = dir * 420;
      this.shout("Broken!", e.x, y - 70, 42, SUN);
      this.whiteout();
    }
    else if (e.boss && this.rnd() < 0.34) {
      // Bosses vault over the player, so one button never wins the fight.
      e.state = "leap";
      e.from = e.x;
      e.to = this.hero.x - dir * (120 + this.rnd() * 30);
      e.t = 0;
    } else {
      e.state = "stun";
      e.t = 0;
      e.vx = dir * (e.boss ? 330 : 250);
    }
  }

  private kill(e: Enemy, dir: number) {
    e.state = "dead";
    e.t = 0;
    e.vx = dir * (300 + this.rnd() * 260);
    e.vy = -330 - this.rnd() * 220;
    e.vr = dir * (7 + this.rnd() * 9);
    if (!e.boss) return;
    this.whiteout();
    this.slow = 0.9;
    this.shake = 20;
    this.punch = 0.16;
    this.sound?.slam();
    if (!this.playing) return;
    if (this.wave === this.bosses.length - 1) {
      this.ending = 0.01;
      for (const o of this.enemies) if (o !== e && o.state !== "dead") this.kill(o, Math.sign(o.x - this.hero.x) || 1);
      this.sound?.stop();
      this.sound?.win();
    } else this.banner = { text: "STAY DEAD", sub: e.boss.name, t: 0 };
  }

  private hurt(e: Enemy, damage = e.boss && e.boss.kind !== "rival" ? 2 : 1, sure = false) {
    const h = this.hero;
    if ((!sure && (h.safe > 0 || this.special)) || this.ending || this.down) return;
    this.hp -= damage;
    this.stats.taken++;
    this.combo = 0;
    if (this.sound) this.sound.heat = 0;
    h.safe = 1;
    h.lock = 0.3;
    h.hold = 0.35;
    h.move = "hurt";
    h.flash = 0.16;
    h.face = Math.sign(e.x - h.x) || h.face;
    h.to = h.x - h.face * 46;
    this.stop = 0.07;
    this.shake = 14;
    this.sound?.hurt();
    this.burst(h.x, -70, -h.face, 7, false);
    if (this.hp > 0 || !this.playing) { this.hp = Math.max(1, this.hp); return; }
    this.hp = 0;
    if (this.mode === "duel") {
      this.lost = true;
      this.ending = 0.01;
      this.slow = 0.9;
      this.whiteout();
      this.sound?.stop();
      this.sound?.slam();
      return;
    }
    this.down = true;
    this.slow = 1.2;
    this.sound?.slam();
  }

  private startWave(n: number) {
    this.wave = n;
    const last = n === this.bosses.length - 1, kind = this.bosses[n].kind;
    this.toSpawn = kind === "folder" ? 5 + n * 3 : 0;
    this.bossDue = true;
    this.spawnIn = 1.7;
    if (kind === "rival") { this.banner = { text: "DUEL", sub: "First one down loses", t: 0 }; this.sound?.slam(); return; }
    if (kind === "bug") { this.banner = { text: "FINAL ROUND", sub: "You never slept on this one", t: 0 }; this.sound?.slam(); return; }
    this.banner = {
      text: last && n > 0 ? "FINAL ROUND" : `ROUND ${n + 1}`,
      sub: n > 0 ? "Another one is waking up" : this.who.risen.length ? "You left them for dead" : "You finished what you started. This came instead.",
      t: 0,
    };
    this.sound?.slam();
  }

  private spawn(boss: Boss | null) {
    const side = this.rnd() < 0.5 ? -1 : 1;
    const kind = boss?.kind;
    const last = kind === "folder" && !this.bosses.slice(this.wave + 1).some((b) => b.kind === "folder");
    const hp = kind === "bug" ? 18 : kind === "rival" ? 28 + Math.round(this.rival!.stats[0].value / 8) : boss ? 11 + Math.min(4, Math.round(boss.days / 3)) + (last ? 8 : 0) : 1 + (this.wave > 0 && this.rnd() < 0.35 ? 1 : 0);
    const e: Enemy = {
      id: ++this.ids, x: this.hero.x + side * (boss ? 135 : 150 + this.rnd() * 100), y: 0, vx: 0, vy: 0, rot: 0, vr: 0,
      size: kind === "bug" ? 1.45 : kind === "rival" ? 1.04 : boss ? (last ? 1.75 : 1.35) : 0.88 + this.rnd() * 0.16, boss, hp, max: hp,
      speed: boss ? 62 : 74 + this.rnd() * 38 + this.wave * 12, seed: Math.floor(this.rnd() * 99),
      state: "rise", t: 0, pose: [...POSES.zrise], flash: 0, bite: 0, from: 0, to: 0, hitDone: false,
      side, count: 0, rage: 0, move: "idle", wait: 0, taken: 0,
    };
    if (kind === "bug") { e.state = "hover"; e.y = -420; }
    if (kind === "rival") { e.state = "leap"; e.from = this.hero.x + side * 420; e.to = this.hero.x + side * 130; e.x = e.from; e.pose = [...POSES.flying]; }
    this.enemies.push(e);
    for (let i = 0; i < (!boss ? 8 : kind === "folder" ? 22 : 0); i++) this.bit("dust", e.x + (this.rnd() - 0.5) * 40, -3, (this.rnd() - 0.5) * 200, -60 - this.rnd() * 220, "#3d1230");
    if (!boss) return;
    this.entrance = { e, t: 0 };
    this.shake = 16;
    this.hero.face = side;
    this.sound?.rise();
  }

  // ---------------------------------------------------------------- effects

  private whiteout() {
    // Never more than about two full-screen flashes a second.
    if (this.calm || this.time - this.lastFlash < 0.5) return;
    this.lastFlash = this.time;
    this.flash = 0.07;
  }
  private shout(text: string, x: number, y: number, size: number, color: string) {
    this.shouts.push({ text: text.toUpperCase(), x, y, t: 0, size, color, rot: (this.rnd() - 0.5) * 0.3 });
    if (this.shouts.length > 7) this.shouts.shift();
  }
  private bit(kind: Bit["kind"], x: number, y: number, vx: number, vy: number, color: string) {
    if (this.bits.length > 260) this.bits.shift();
    const big = kind === "sheet";
    const life = kind === "spark" ? 0.28 + this.rnd() * 0.2 : 0.7 + this.rnd() * 0.9;
    this.bits.push({ kind, x, y, vx, vy, color, r: this.rnd() * 6, vr: (this.rnd() - 0.5) * 16, w: big ? 9 + this.rnd() * 7 : 3 + this.rnd() * 5, h: big ? 12 + this.rnd() * 8 : 4, life, max: life });
  }
  private burst(x: number, y: number, dir: number, n: number, huge: boolean) {
    for (let i = 0; i < n; i++) this.bit("spark", x, y, dir * (120 + this.rnd() * 520), (this.rnd() - 0.55) * 620, i % 2 ? SUN : "#fff");
    for (let i = 0; i < (huge ? 46 : n / 3); i++)
      this.bit("sheet", x, y, dir * this.rnd() * 340 + (this.rnd() - 0.5) * (huge ? 620 : 160), -120 - this.rnd() * (huge ? 620 : 300), i % 5 === 0 && huge ? "#58b4ff" : "#fffaf0");
  }

  // ---------------------------------------------------------------- update

  update(real: number) {
    const dt0 = Math.min(real, 1 / 30);
    this.time += dt0;
    this.reveal += dt0;
    this.flash = Math.max(0, this.flash - dt0);
    this.shake *= Math.exp(-9 * dt0);
    this.punch *= Math.exp(-7 * dt0);
    this.comboPop *= Math.exp(-10 * dt0);
    if (this.banner && (this.banner.t += dt0) > 2.1) this.banner = null;
    for (const s of this.shouts) s.t += dt0;
    this.shouts = this.shouts.filter((s) => s.t < 0.75);
    if (this.stop > 0) { this.stop -= dt0; return; }
    let dt = dt0;
    if (this.slow > 0) { this.slow -= dt0; dt *= 0.22; }
    if (this.entrance) {
      this.entrance.t += dt0;
      if (this.entrance.t > 2.3) {
        this.entrance = null;
        this.hero.safe = 0.5;
      }
    }
    if (this.special) this.runSpecial(dt0);
    const frozen = !!this.entrance || !!this.special;
    if (this.playing && !this.down && !this.ending && !frozen) this.stats.seconds += dt0;

    this.updateHero(dt0);
    this.updateBits(dt);
    for (const e of this.enemies) {
      if (frozen && e !== this.entrance?.e && e.state !== "dead") continue;
      this.updateEnemy(e, dt);
    }
    this.enemies = this.enemies.filter((e) => e.state !== "dead" || e.t < 1.8);
    if (!frozen && !this.down && !this.ending) this.direct(dt);
    if (this.bot && !frozen && !this.down) this.think(dt);

    if (this.ending) {
      this.ending += dt0;
      this.hero.move = this.lost ? "down" : "victory";
      this.hero.hold = 1;
      if (this.ending > 3.4 && !this.result) this.finish();
    }
    const goal = this.hero.x + (this.entrance ? (this.entrance.e.x - this.hero.x) * 0.6 : 0);
    this.cam += (goal - this.cam) * (1 - Math.exp(-6 * dt0));
    // Bosses are framed whole, whatever their size.
    const z = this.entrance ? Math.min(1.28, 215 / (150 * this.entrance.e.size)) : this.special ? 1.16 : this.ending ? 1.1 : this.down ? 1.3 : this.narrow && this.enemies.some((e) => e.boss?.kind === "bug") ? 0.8 : 1;
    this.zoom += (z - this.zoom) * (1 - Math.exp(-5 * dt0));
  }

  private finish() {
    const s = this.stats;
    const score = 100 - s.taken * 9 + Math.min(30, s.maxCombo * 0.8) + s.counters * 3;
    this.result = { won: !this.lost, ...s, seconds: Math.round(s.seconds), grade: score >= 120 ? "S" : score >= 95 ? "A" : score >= 70 ? "B" : "C" };
  }

  /** Decides who climbs out of the ground next. */
  private direct(dt: number) {
    if (this.mode === "reveal" || this.mode === "versus") return;
    const alive = this.enemies.filter((e) => e.state !== "dead");
    this.spawnIn -= dt;
    if (this.spawnIn > 0) return;
    const boss = alive.some((e) => e.boss), folder = alive.some((e) => e.boss?.kind === "folder");
    if (this.mode === "attract") {
      if (alive.length < 4) this.spawn(null);
      this.spawnIn = 0.45;
      return;
    }
    if (this.toSpawn > 0 && !boss) {
      if (alive.length < 3 + this.wave) { this.spawn(null); this.toSpawn--; }
      this.spawnIn = 0.8 - this.wave * 0.12;
    } else if (this.bossDue && alive.length === 0) {
      this.bossDue = false;
      this.spawn(this.bosses[this.wave]);
      this.spawnIn = 5;
    } else if (folder) {
      // A little company keeps both buttons busy.
      if (alive.length < 2 + Math.min(1, this.wave)) this.spawn(null);
      this.spawnIn = 2.6 - this.wave * 0.4;
    } else if (!boss && !this.bossDue && alive.length === 0) this.startWave(this.wave + 1);
  }

  private updateHero(dt: number) {
    const h = this.hero;
    h.lock -= dt;
    h.safe -= dt;
    h.flash -= dt;
    h.hold -= dt;
    if (h.hold <= 0) h.move = "idle";
    if (this.special && !this.special.foe) h.move = this.special.t < 0.6 ? "charge" : "release";
    if (this.down) h.move = "down";
    h.x += (h.to - h.x) * (1 - Math.exp(-24 * dt));
    const target = [...POSES[h.move]];
    if (h.move === "idle") {
      const b = Math.sin(this.time * 7);
      target[0] += b * 2;
      target[2] += b * 5;
      target[3] += b * 6;
      target[7] -= 6 + b * 6;
      target[9] -= 6 + b * 6;
    }
    ease(h.pose, target, 1 - Math.exp(-(h.move === "idle" ? 13 : 42) * dt));
    if (this.buffered && (this.buffered.t -= dt) < 0) this.buffered = null;
    if (this.buffered && h.lock <= 0) { const { dir, t } = this.buffered; this.buffered = null; this.strike(dir, t); }
    for (const g of this.ghosts) g.life -= dt;
    this.ghosts = this.ghosts.filter((g) => g.life > 0);
    for (const s of this.swooshes) s.life -= dt;
    this.swooshes = this.swooshes.filter((s) => s.life > 0);
  }

  private updateEnemy(e: Enemy, dt: number) {
    e.t += dt;
    e.flash -= dt;
    if (e.state !== "dead" && e.boss?.kind === "bug") return this.updateBug(e, dt);
    if (e.state !== "dead" && e.boss?.kind === "rival") return this.updateRival(e, dt);
    const h = this.hero, dir = Math.sign(h.x - e.x) || 1, dist = Math.abs(h.x - e.x);
    let pose: Pose = POSES.zhurt, k = 16;
    e.bite += ((e.state === "wind" ? 1 : 0.15 + Math.sin(this.time * 9 + e.id) * 0.15) - e.bite) * (1 - Math.exp(-12 * dt));
    switch (e.state) {
      case "rise": {
        pose = POSES.zrise;
        const len = e.boss ? 0.9 : 0.55;
        e.y = 130 * e.size * (1 - Math.min(1, e.t / len)) ** 2;
        if (e.t >= len) { e.state = "walk"; e.y = 0; e.t = 0; }
        break;
      }
      case "walk": {
        pose = zombieWalk(this.time * (e.boss ? 5 : 7) + e.id);
        const near = e.boss ? 92 : 60;
        if (dist > near) e.x += dir * e.speed * dt;
        // Only one attacker at a time, so every warning can be answered.
        else if (!this.enemies.some((o) => o.state === "wind" || o.state === "strike") && !this.down && !this.ending) {
          e.state = "wind";
          e.t = 0;
          if (this.time - this.warned > 0.25) { this.warned = this.time; this.sound?.warn(); }
        }
        break;
      }
      case "wind":
        pose = POSES.zwind;
        k = 20;
        if (e.t > (e.boss ? 0.62 : 0.56)) { e.state = "strike"; e.t = 0; e.hitDone = false; }
        break;
      case "strike":
        pose = POSES.zhit;
        k = 40;
        if (e.t < 0.12) e.x += dir * 260 * dt;
        if (!e.hitDone && e.t > 0.06) { e.hitDone = true; if (dist < 105 + e.size * 14) this.hurt(e); }
        if (e.t > 0.5) { e.state = "walk"; e.t = 0; }
        break;
      case "stun":
        e.x += e.vx * dt;
        e.vx *= Math.exp(-7 * dt);
        if (e.t > (e.boss ? 0.34 : 0.5)) { e.state = "walk"; e.t = 0; }
        break;
      case "leap": {
        const p = Math.min(1, e.t / 0.42);
        e.x = e.from + (e.to - e.from) * p;
        e.y = -Math.sin(p * Math.PI) * 130;
        pose = POSES.zwind;
        if (p >= 1) { e.state = "walk"; e.t = 0; e.y = 0; this.shake = Math.max(this.shake, 7); }
        break;
      }
      case "dead":
        e.vy += 1300 * dt;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.rot += e.vr * dt;
        break;
    }
    ease(e.pose, pose, 1 - Math.exp(-k * dt));
  }

  /** Circles out of reach, picks a side, dives. Hit it on the way in and it drops, open to a beating. */
  private updateBug(e: Enemy, dt: number) {
    const h = this.hero, angry = e.hp <= e.max / 2, go = (x: number, y: number, k: number) => {
      const s = 1 - Math.exp(-k * dt);
      e.x += (x - e.x) * s;
      e.y += (y - e.y) * s;
    };
    if (this.down || this.ending) return go(h.x + 120, -170, 2);
    switch (e.state) {
      case "hover":
        // It comes in low and to one side, so its face is on screen when its name lands.
        if (this.entrance) go(h.x + e.side * 135, -70 + Math.sin(this.time * 5) * 6, 7);
        else go(h.x + Math.sin(this.time * 1.9) * 130, -128 + Math.sin(this.time * 5) * 12, 4);
        if (!this.tips.has("bug") && e.t > 0.2) this.tip = "It dives from one side. Hit it on the way in.";
        if (e.t > (angry ? 0.8 : 1.3) && !this.entrance) {
          e.state = "wind";
          e.t = 0;
          e.count = angry && this.rnd() < 0.45 ? 1 : 0;
          e.side = this.rnd() < 0.5 ? -1 : 1;
          this.sound?.warn();
        }
        break;
      case "wind":
        go(h.x + e.side * 200, -112, 11);
        if (e.count && e.t > 0.42) { e.count = 0; e.side *= -1; e.t = 0.02; this.sound?.warn(); }
        if (e.t > 0.66) { e.state = "dive"; e.t = 0; e.from = e.x; }
        break;
      case "dive": {
        const p = Math.min(1, e.t / 0.5);
        e.x = e.from + (h.x - e.from) * p * p;
        e.y = -112 + 100 * p;
        if (p >= 1) { this.hurt(e); e.state = "hover"; e.t = 0; }
        break;
      }
      case "stun":
        e.x += e.vx * dt;
        e.vx *= Math.exp(-6 * dt);
        e.y += (0 - e.y) * (1 - Math.exp(-14 * dt));
        // Stay close enough to be hit for the whole opening.
        if (Math.abs(e.x - h.x) > 118) e.x = h.x + Math.sign(e.x - h.x) * 118;
        if (e.t > (angry ? 1.5 : 1.9)) { e.state = "hover"; e.t = 0; }
        break;
      default:
        e.state = "hover";
    }
  }

  /** Another person's fighter: guards, counters, vaults over you, and charges a special you must break. */
  private updateRival(e: Enemy, dt: number) {
    const h = this.hero, dir = Math.sign(h.x - e.x) || 1, dist = Math.abs(h.x - e.x);
    const set = (state: Enemy["state"], t = 0) => { e.state = state; e.t = t; e.y = 0; };
    const vault = () => { e.from = e.x; e.to = h.x + dir * 112; set("leap"); };
    let k = 20;
    if (this.ending || (this.special && this.special.foe)) {
      e.move = this.ending ? "victory" : this.special!.t < 0.6 ? "charge" : "release";
    } else switch (e.state) {
      case "walk":
        e.move = "idle";
        if (dist > 90) e.x += dir * 190 * dt;
        else if (e.t > 0.12) {
          const stage = e.hp < e.max * 0.33 ? 2 : e.hp < e.max * 0.67 ? 1 : 0;
          const r = this.rnd();
          if (stage > e.rage) {
            e.rage = stage;
            e.count = 3;
            set("charge");
            this.sound?.rise();
            this.tip = "Hit three times to break it";
          } else if (r < 0.36) { set("guard"); e.wait = 0.5 + this.rnd() * 0.5; }
          else if (r < 0.48) vault();
          else { set("wind"); this.sound?.warn(); }
        }
        break;
      case "guard":
        e.move = "hook";
        if (!this.tips.has("guard")) this.tip = "Guard up. Wait for the !";
        if (e.t > e.wait) { this.tips.add("guard"); this.tip = ""; set("wind"); this.sound?.warn(); }
        break;
      case "wind":
        e.move = "charge";
        this.tip = "";
        if (e.t > 0.52) { set("strike"); e.hitDone = false; e.move = STRIKES[Math.floor(this.rnd() * STRIKES.length)]; }
        break;
      case "strike":
        k = 42;
        if (e.t < 0.1) e.x += dir * 300 * dt;
        if (!e.hitDone && e.t > 0.05) { e.hitDone = true; if (dist < 124) this.hurt(e); }
        if (e.t > 0.36) set("walk");
        break;
      case "stun":
        e.move = "hurt";
        e.x += e.vx * dt;
        e.vx *= Math.exp(-8 * dt);
        if (e.t > 0.3) { if (this.rnd() < 0.3) vault(); else if (this.rnd() < 0.3) { set("guard"); e.wait = 0.5; } else set("walk"); }
        break;
      case "charge":
        e.move = "charge";
        this.shake = Math.max(this.shake, 3);
        if (e.t > 1.6) { this.tip = ""; this.special = { t: 0.3, hit: false, foe: true }; this.sound?.special(); set("walk"); }
        break;
      case "leap": {
        const p = Math.min(1, e.t / 0.4);
        e.move = "flying";
        e.x = e.from + (e.to - e.from) * p;
        if (p >= 1) set("walk"); else e.y = -Math.sin(p * Math.PI) * 120;
        break;
      }
      default:
        set("walk");
    }
    if (e.state !== "charge" && this.tip.startsWith("Hit three")) this.tip = "";
    const target = [...POSES[e.move]];
    if (e.move === "idle") { const b = Math.sin(this.time * 7 + 2); target[0] += b * 2; target[3] += b * 6; target[7] -= 6 + b * 6; target[9] -= 6 + b * 6; }
    ease(e.pose, target, 1 - Math.exp(-k * dt));
  }

  private updateBits(dt: number) {
    for (const b of this.bits) {
      b.life -= dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.r += b.vr * dt;
      if (b.kind === "sheet") { b.vx *= Math.exp(-1.6 * dt); b.vy += (b.vy > 60 ? 0 : 620) * dt; b.x += Math.sin(b.r) * 26 * dt; }
      else if (b.kind === "dust") b.vy += 700 * dt;
      else { b.vx *= Math.exp(-6 * dt); b.vy *= Math.exp(-6 * dt); }
      if (b.y > 0 && b.kind !== "spark") { b.y = 0; b.vx = b.vy = b.vr = 0; }
    }
    this.bits = this.bits.filter((b) => b.life > 0);
  }

  private runSpecial(dt: number) {
    const s = this.special!;
    s.t += dt;
    if (s.t > 0.6) this.shake = Math.max(this.shake, 15 * (1 - (s.t - 0.6) / 1.2));
    if (s.t > 0.85 && !s.hit) {
      s.hit = true;
      this.whiteout();
      if (s.foe) { const e = this.enemies.find((o) => o.boss?.kind === "rival"); if (e) this.hurt(e, 3, true); }
      else for (const e of [...this.enemies]) if (e.state !== "dead") { e.y = 0; this.land(e, Math.sign(e.x - this.hero.x) || 1, 5, false); }
      this.stop = 0.12;
    }
    if (this.ending && s.foe) this.special = null;
    if (s.t > 1.8) { this.special = null; this.hero.safe = 0.6; }
  }

  private think(dt: number) {
    this.botWait -= dt;
    if (this.botWait > 0) return;
    if (this.meter >= FULL && this.enemies.filter((e) => e.state !== "dead").length >= 2) return this.unleash();
    const l = this.inReach(-1), r = this.inReach(1);
    const urgent = [l, r].find((e) => e?.state === "wind");
    const pick = urgent ?? (l && r ? (Math.abs(l.x - this.hero.x) < Math.abs(r.x - this.hero.x) ? l : r) : (l ?? r));
    if (!pick || pick.state === "guard" || (pick.state === "wind" && pick.t < 0.18)) return;
    this.strike(Math.sign(pick.x - this.hero.x) || 1);
    this.botWait = 0.16 + this.rnd() * 0.16;
  }

  // ---------------------------------------------------------------- draw

  private sun: HTMLCanvasElement | null = null;

  draw(c: CanvasRenderingContext2D, W: number, H: number) {
    const tall = this.narrow = H > W;
    const scale = tall ? W / 350 : Math.min(H / 350, W / 540);
    const ground = H * (tall ? (this.mode === "attract" ? 0.56 : 0.63) : 0.8);
    c.save();
    if (this.mode === "reveal") { this.drawReveal(c, W, H, tall); c.restore(); return; }
    if (this.mode === "versus") { this.drawVersus(c, W, H, tall); c.restore(); return; }
    this.drawSky(c, W, H, ground, scale);
    const S = scale * (this.zoom + this.punch);
    const jolt = this.calm ? 0 : this.shake * scale;
    const ox = W * (this.mode === "attract" && !tall ? 0.74 : 0.5) + (Math.random() - 0.5) * jolt, oy = ground + (Math.random() - 0.5) * jolt;
    c.save();
    c.translate(ox, oy);
    c.scale(S, S);
    c.translate(-this.cam, 0);
    this.drawReach(c);
    c.save();
    // Anything below the ground line is still buried.
    c.beginPath();
    c.rect(this.cam - 4000, -4000, 8000, 4006);
    c.clip();
    for (const e of this.enemies) if (e.state === "rise") this.drawEnemy(c, e);
    c.restore();
    if (this.special) this.drawSpecial(c, W / S, H / S);
    for (const e of this.enemies) if (e.state !== "rise") this.drawEnemy(c, e);
    this.drawHeroNow(c);
    if (this.dark && !this.special) this.drawDark(c, W / S, H / S);
    this.drawBits(c);
    for (const s of this.shouts) {
      const pop = s.t < 0.08 ? 0.5 + s.t * 9 : 1.2 - Math.min(0.2, s.t);
      c.globalAlpha = clamp((0.75 - s.t) * 5, 0, 1);
      this.type(c, s.text, s.x, s.y - s.t * 26, s.size * pop, s.color, s.rot);
      c.globalAlpha = 1;
    }
    c.restore();
    if (this.flash > 0) this.drawImpact(c, W, H, ox, oy, S);
    this.drawHud(c, W, H, tall);
    c.restore();
  }

  private fit(c: CanvasRenderingContext2D, text: string, room: number, max: number) { return fit(c, this.fonts.big, text, room, max); }
  private type(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, fill: string, rot = 0, align: CanvasTextAlign = "center") {
    slam(c, this.fonts.big, text, x, y, size, fill, rot, align);
  }

  private sky = [255, 86, 48];
  private drawSky(c: CanvasRenderingContext2D, W: number, H: number, ground: number, s: number) {
    const night = this.bosses[this.wave]?.kind === "bug" && this.wave >= 0;
    const n = night ? 0x23358f : this.mode === "duel" && this.combo < 12 ? 0x00a88f : parseInt(SKIES[this.combo >= 40 ? 3 : this.combo >= 25 ? 2 : this.combo >= 12 ? 1 : 0].slice(1), 16);
    [n >> 16, (n >> 8) & 255, n & 255].forEach((v, i) => (this.sky[i] += (v - this.sky[i]) * 0.06));
    const sky = `rgb(${this.sky.map(Math.round).join(",")})`;
    c.fillStyle = sky;
    c.fillRect(0, 0, W, H);
    this.sun ??= disc(SUN, "#ff8a1f");
    if (night) this.moon ??= disc("#f3f6ff", "#a9bdf5");
    // Rays turn slowly behind the sun.
    const cx = W * (this.mode === "attract" && W > H ? 0.74 : 0.5) - (this.mode === "attract" ? 0 : this.cam * 0.02 * s), cy = ground - 105 * s, far = W + H;
    c.fillStyle = "rgba(255,255,255,.09)";
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + this.time * 0.05;
      c.beginPath();
      c.moveTo(cx, cy);
      c.lineTo(cx + Math.cos(a) * far, cy + Math.sin(a) * far);
      c.lineTo(cx + Math.cos(a + 0.24) * far, cy + Math.sin(a + 0.24) * far);
      c.fill();
    }
    const R = 128 * s * (1 + this.punch * 0.6);
    c.drawImage(night ? this.moon! : this.sun, cx - R, cy - R, R * 2, R * 2);
    this.layer(c, W, ground, s, 0.18, night ? "#1a2566" : this.mode === "duel" ? "#0b6f6d" : "#b3203f", 92, 1);
    this.layer(c, W, ground, s, 0.45, night ? "#111944" : this.mode === "duel" ? "#0a4650" : "#6d1238", 120, 2);
    c.fillStyle = "#2a0b28";
    c.fillRect(0, ground - 2 * s, W, H);
    c.fillStyle = "#4d1338";
    c.fillRect(0, ground - 2 * s, W, 5 * s);
    c.fillStyle = "#3a0f30";
    for (let i = 0; i < 26; i++) {
      const w = W + 200 * s, x = ((((hash(i) * w - this.cam * s) % w) + w) % w) - 100 * s;
      c.fillRect(x, ground + (14 + hash(i + 50) * 90) * s, (20 + hash(i + 9) * 60) * s, 3 * s);
    }
  }
  /** A row of gravestones, dead trees and unplugged servers. */
  private layer(c: CanvasRenderingContext2D, W: number, ground: number, s: number, depth: number, color: string, gap: number, salt: number) {
    c.fillStyle = c.strokeStyle = color;
    c.lineCap = "round";
    const off = this.cam * depth, half = W / 2 / s + 90;
    for (let i = Math.floor((off - half) / gap); i <= (off + half) / gap; i++) {
      const r = hash(i * 3.7 + salt * 91), x = W / 2 + (i * gap + r * 40 - off) * s, k = (salt === 1 ? 0.8 : 1.15) * s, tilt = (hash(i + salt) - 0.5) * 0.24;
      c.save();
      c.translate(x, ground);
      c.rotate(tilt);
      c.scale(k, k);
      if (r < 0.5) {
        c.beginPath();
        c.moveTo(-17, 6); c.lineTo(-17, -36);
        c.arc(0, -36, 17, Math.PI, 0);
        c.lineTo(17, 6);
        c.fill();
      } else if (r < 0.74) {
        c.lineWidth = 7;
        c.beginPath();
        c.moveTo(0, 6); c.quadraticCurveTo(-5, -50, 4, -92);
        c.moveTo(-1, -46); c.quadraticCurveTo(-20, -62, -34, -88);
        c.moveTo(1, -62); c.quadraticCurveTo(18, -72, 30, -98);
        c.stroke();
        c.lineWidth = 3;
        c.beginPath();
        c.moveTo(-22, -66); c.lineTo(-40, -70); c.moveTo(19, -78); c.lineTo(38, -78); c.moveTo(4, -90); c.lineTo(-7, -112);
        c.stroke();
      } else {
        c.fillRect(-20, -76, 40, 82);
        c.fillStyle = "rgba(255,255,255,.13)";
        for (let y = -68; y < -10; y += 14) c.fillRect(-14, y, 28, 5);
        c.fillStyle = color;
      }
      c.restore();
    }
    c.fillRect(0, ground - 7 * s, W, 12 * s);
  }

  /** Brackets on the floor light up when somebody can be hit on that side. */
  private drawReach(c: CanvasRenderingContext2D) {
    if (!this.playing || this.down || this.ending) return;
    for (const d of [-1, 1]) {
      const e = this.inReach(d), x = this.hero.x + d * REACH, hot = e?.state === "wind" || e?.state === "dive";
      c.strokeStyle = hot ? "#fff" : e ? this.who.colors[0] : "rgba(255,243,221,.28)";
      c.lineWidth = e ? 7 : 4;
      c.beginPath();
      c.moveTo(x - d * 15, 12); c.lineTo(x, 12); c.lineTo(x, 2);
      c.stroke();
    }
  }

  private shadow(c: CanvasRenderingContext2D, x: number, w: number) {
    c.fillStyle = "rgba(15,3,18,.55)";
    c.beginPath();
    c.ellipse(x, 2, w, 5, 0, 0, 7);
    c.fill();
  }

  private drawHeroNow(c: CanvasRenderingContext2D) {
    const h = this.hero;
    for (const g of this.ghosts) {
      c.save();
      c.globalAlpha = g.life * 2;
      c.translate(g.x, 0);
      c.scale(g.face, 1);
      drawHero(c, g.pose, this.who.colors, this.who.colors[0]);
      c.restore();
    }
    this.shadow(c, h.x, 26);
    if (h.safe > 0 && h.flash <= 0 && !this.special && !this.ending && h.safe < 0.95 && h.move !== "idle" && Math.floor(this.time * 18) % 2) c.globalAlpha = 0.55;
    const j = solve(h.pose);
    this.drawTail(c, h.x + h.face * (j.head[0] - 13), j.head[1] - 7, h.face, this.tail, this.who.colors[0]);
    c.save();
    c.translate(h.x, 0);
    c.scale(h.face, 1);
    drawHero(c, h.pose, this.who.colors, h.flash > 0 ? "#fff" : undefined, this.special ? 1.4 : 0);
    c.restore();
    c.globalAlpha = 1;
    for (const s of this.swooshes) {
      c.save();
      c.translate(s.x, s.y);
      c.scale(s.face, 1);
      c.rotate(s.up ? -0.7 : 0.1);
      c.globalAlpha = s.life / 0.16;
      c.fillStyle = "#fff";
      c.beginPath();
      c.arc(0, 0, 58, -1.15, 0.95);
      c.arc(-17, 2, 52, 0.8, -1.0, true);
      c.fill();
      c.restore();
      c.globalAlpha = 1;
    }
  }
  /** The loose ends of the headband trail behind every move. */
  private drawTail(c: CanvasRenderingContext2D, x: number, y: number, face: number, tail: Tail, color: string) {
    if (!tail.length) for (let i = 0; i < 8; i++) tail.push([x - face * i * 7, y, x - face * i * 7, y]);
    tail[0] = [x, y, x, y];
    for (let i = 1; i < tail.length; i++) {
      const p = tail[i], q = tail[i - 1];
      const nx = p[0] + (p[0] - p[2]) * 0.86 - face * 0.5, ny = p[1] + (p[1] - p[3]) * 0.86 + 0.14 + Math.sin(this.time * 11 + i) * 0.34;
      p[2] = p[0]; p[3] = p[1];
      const dx = nx - q[0], dy = ny - q[1], d = Math.hypot(dx, dy) || 1, len = Math.min(d, 7.5);
      p[0] = q[0] + (dx / d) * len;
      p[1] = q[1] + (dy / d) * len;
    }
    for (const [w, style] of [[10, INK], [5.5, color]] as const) {
      c.lineWidth = w;
      c.strokeStyle = style;
      c.lineCap = c.lineJoin = "round";
      c.beginPath();
      tail.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
      c.stroke();
    }
  }

  private drawEnemy(c: CanvasRenderingContext2D, e: Enemy) {
    if (e.state !== "dead" && e.state !== "rise") this.shadow(c, e.x, 24 * e.size);
    const face = e.state === "dead" ? -Math.sign(e.vx) || 1 : Math.sign(this.hero.x - e.x) || 1;
    c.save();
    c.translate(e.x, e.y);
    if (e.state === "dead") { c.translate(0, -60 * e.size); c.rotate(e.rot); c.translate(0, 60 * e.size); }
    c.scale(face * e.size, e.size);
    this.paint(c, e, face, e.flash > 0 ? "#fff" : undefined);
    c.restore();
    if (e.state === "guard") {
      c.strokeStyle = "#fff";
      c.lineWidth = 6;
      c.beginPath();
      c.arc(e.x, -72, 66, face > 0 ? -1.1 : Math.PI - 1.1, face > 0 ? 1.1 : Math.PI + 1.1);
      c.stroke();
    }
    if (e.state === "charge") {
      c.lineCap = "round";
      for (let i = 0; i < 18; i++) {
        const an = hash(i) * 6.28, d = (1 - ((this.time * 2.4 + hash(i + 7)) % 1)) * 110 + 30;
        c.strokeStyle = this.rival!.colors[0];
        c.lineWidth = 5;
        c.beginPath();
        c.moveTo(e.x + Math.cos(an) * d, -64 + Math.sin(an) * d);
        c.lineTo(e.x + Math.cos(an) * (d + 24), -64 + Math.sin(an) * (d + 24));
        c.stroke();
      }
      this.type(c, String(e.count), e.x, -176, 50, "#fff");
    }
    if (e.state === "wind") {
      const k = 1 + Math.sin(e.t * 40) * 0.1;
      this.type(c, "!", e.x, e.boss?.kind === "bug" ? e.y - 176 : -158 * e.size, 46 * k, e.t > 0.16 ? "#fff" : SUN);
    }
  }

  private paint(c: CanvasRenderingContext2D, e: Enemy, face: number, flat?: string) {
    if (e.boss?.kind === "bug") drawBug(c, this.time + e.id, this.who.night!.clock, face, this.fonts.big, e.state === "stun" || e.state === "dead", flat);
    else if (e.boss?.kind === "rival") {
      if (!flat) { const j = solve(e.pose); this.drawTail(c, j.head[0] - 13, j.head[1] - 7, 1, this.rivalTail, this.rival!.colors[0]); }
      drawHero(c, e.pose, this.rival!.colors, flat, e.state === "charge" ? 1.4 : 0, true);
    } else drawZombie(c, e.pose, !!e.boss, e.seed, flat === INK ? 1 : clamp(e.bite, 0, 1), flat);
  }

  /** The bug's second half is fought by moonlight, with only its clock to go by. */
  private drawDark(c: CanvasRenderingContext2D, w: number, h: number) {
    const x = this.hero.x, g = c.createRadialGradient(x, -60, 60, x, -60, 185);
    g.addColorStop(0, "rgba(6,3,20,0)");
    g.addColorStop(1, "rgba(6,3,20,.95)");
    c.fillStyle = g;
    c.fillRect(this.cam - w, -h * 1.5, w * 2, h * 3);
    const e = this.bug!, face = Math.sign(x - e.x) || 1;
    c.save();
    c.translate(e.x, e.y);
    c.scale(face * e.size, e.size);
    bugFace(c, this.who.night!.clock, face, this.fonts.big, e.state === "stun");
    c.restore();
    if (e.state === "wind") this.type(c, "!", e.x, e.y - 176, 46, "#fff");
  }

  private drawBits(c: CanvasRenderingContext2D) {
    for (const b of this.bits) {
      c.save();
      c.translate(b.x, b.y);
      c.globalAlpha = clamp((b.life / b.max) * 3, 0, 1);
      if (b.kind === "spark") {
        c.rotate(Math.atan2(b.vy, b.vx));
        c.fillStyle = b.color;
        c.fillRect(0, -2, 6 + Math.hypot(b.vx, b.vy) * 0.05, 4);
      } else {
        c.rotate(b.r);
        c.scale(b.kind === "sheet" ? Math.cos(b.r * 1.7) * 0.8 + 0.2 : 1, 1);
        c.fillStyle = b.color;
        c.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
        if (b.kind === "sheet") { c.strokeStyle = INK; c.lineWidth = 1.4; c.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h); }
      }
      c.restore();
    }
  }

  private drawSpecial(c: CanvasRenderingContext2D, w: number, h: number) {
    const { t, foe } = this.special!, who = foe ? this.rival! : this.who, [a, b] = who.colors;
    const x = foe ? (this.enemies.find((e) => e.boss?.kind === "rival")?.x ?? this.hero.x) : this.hero.x;
    c.fillStyle = `rgba(18,4,24,${clamp(t * 4, 0, 0.82) * clamp((1.8 - t) * 4, 0, 1)})`;
    c.fillRect(this.cam - w, -h, w * 2, h * 2);
    const p = clamp((t - 0.6) / 1.1, 0, 1);
    if (t < 0.6) {
      // Lines are pulled in towards the fists.
      c.lineCap = "round";
      for (let i = 0; i < 26; i++) {
        const an = hash(i) * 6.28, d = ((1 - ((t * 2.2 + hash(i + 7)) % 1)) * 210) + 30;
        c.strokeStyle = i % 2 ? a : b === "#1b1b1b" || b === "#111111" || b === "#2b1a12" ? "#fff" : b;
        c.lineWidth = 5;
        c.beginPath();
        c.moveTo(x + Math.cos(an) * d, -60 + Math.sin(an) * d);
        c.lineTo(x + Math.cos(an) * (d + 34), -60 + Math.sin(an) * (d + 34));
        c.stroke();
      }
      return;
    }
    if (who.special.kind === "serpent") {
      const head = -w * 0.7 + p * w * 1.9, body = (d: number): [number, number] => [this.cam + head - d, -92 + Math.sin((head - d) * 0.021 + t * 5) * 58];
      c.lineCap = c.lineJoin = "round";
      for (const [width, style, dash] of [[84, INK, []], [72, a, []], [44, b, [26, 30]]] as [number, string, number[]][]) {
        c.setLineDash(dash);
        c.lineWidth = width;
        c.strokeStyle = style;
        c.beginPath();
        for (let d = 0; d < w * 1.3; d += 14) { const q = body(d); if (d) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); }
        c.stroke();
      }
      c.setLineDash([]);
      const [hx, hy] = body(0), gape = 20 + Math.sin(t * 26) * 9;
      c.lineWidth = 7;
      c.strokeStyle = INK;
      for (const s of [-1, 1]) {
        c.beginPath();
        c.moveTo(hx - 42, hy);
        c.quadraticCurveTo(hx - 24, hy + s * 72, hx + 40, hy + s * (44 + gape * 0.5));
        c.quadraticCurveTo(hx + 104, hy + s * (34 + gape), hx + 116, hy + s * gape);
        c.lineTo(hx - 4, hy);
        c.closePath();
        c.fillStyle = a;
        c.fill();
        c.stroke();
        c.fillStyle = "#fff";
        c.beginPath();
        c.moveTo(hx + 94, hy + s * gape); c.lineTo(hx + 80, hy + s * (gape - 27)); c.lineTo(hx + 68, hy + s * gape * 0.75);
        c.fill();
      }
      c.fillStyle = b;
      c.beginPath();
      c.ellipse(hx + 34, hy - 44, 15, 12, -0.3, 0, 7);
      c.fill();
      c.stroke();
      c.fillStyle = INK;
      c.fillRect(hx + 34, hy - 54, 5, 20);
    } else if (who.special.kind === "storm") {
      // A sky full of fists.
      for (let i = 0; i < 44; i++) {
        const d = clamp(p * 2.6 - hash(i) * 1.5, 0, 1.2);
        if (!d) continue;
        const side = i % 2 ? 1 : -1, tx = x + side * hash(i + 3) * w * 0.55, y0 = -h * 0.85, y = y0 + (-14 - y0) * Math.min(1, d), r = 15 + hash(i + 5) * 17;
        c.strokeStyle = i % 3 ? a : "#fff";
        c.lineWidth = r;
        c.lineCap = "round";
        c.globalAlpha = d > 1 ? 0.3 : 0.55;
        c.beginPath(); c.moveTo(tx - side * (y - y0) * 0.3 - side * 26, Math.max(y0, y - 110)); c.lineTo(tx, y); c.stroke();
        c.globalAlpha = 1;
        c.fillStyle = a; c.strokeStyle = INK; c.lineWidth = 5;
        c.beginPath(); c.arc(tx, y, r, 0, 7); c.fill(); c.stroke();
        c.beginPath(); for (let f = -1; f < 2; f++) { c.moveTo(tx + f * r * 0.42, y + r * 0.2); c.lineTo(tx + f * r * 0.42, y + r * 0.85); } c.stroke();
      }
    } else {
      // The ground splits and slabs of it leave.
      const out = p * w * 0.8;
      for (const s of [-1, 1])
        for (let i = 0; i < 13; i++) {
          const d = i * 46 + 34;
          if (d > out) break;
          const up = clamp((out - d) / 130, 0, 1), tall = (76 + hash(i + (s > 0 ? 20 : 0)) * 150) * Math.sin(Math.min(1, up * 1.4) * Math.PI * 0.62);
          c.beginPath();
          c.moveTo(x + s * (d - 27), 8); c.lineTo(x + s * (d + 5), -tall); c.lineTo(x + s * (d + 25), -tall * 0.72); c.lineTo(x + s * (d + 35), 8);
          c.closePath();
          c.fillStyle = i % 2 ? a : "#fff";
          c.fill();
          c.lineWidth = 6;
          c.strokeStyle = INK;
          c.stroke();
        }
      c.strokeStyle = "#fff";
      c.lineWidth = 26 * (1 - p);
      c.beginPath();
      c.arc(x, -40, out, 0, 7);
      c.stroke();
    }
  }

  /** One printed frame: solid colour, solid silhouettes. */
  private drawImpact(c: CanvasRenderingContext2D, W: number, H: number, ox: number, oy: number, S: number) {
    c.fillStyle = SUN;
    c.fillRect(0, 0, W, H);
    c.save();
    c.translate(ox, oy);
    c.scale(S, S);
    c.translate(-this.cam, 0);
    c.fillStyle = "#fff";
    for (let i = 0; i < 26; i++) {
      const a = hash(i + this.combo) * 6.28, x = this.hero.x + this.hero.face * 44;
      c.beginPath();
      c.moveTo(x + Math.cos(a) * 70, -76 + Math.sin(a) * 70);
      c.lineTo(x + Math.cos(a - 0.05) * 1400, -76 + Math.sin(a - 0.05) * 1400);
      c.lineTo(x + Math.cos(a + 0.05) * 1400, -76 + Math.sin(a + 0.05) * 1400);
      c.fill();
    }
    for (const e of this.enemies) {
      if (e.state === "rise") continue;
      c.save();
      c.translate(e.x, e.y);
      c.scale((Math.sign(this.hero.x - e.x) || 1) * e.size, e.size);
      this.paint(c, e, Math.sign(this.hero.x - e.x) || 1, INK);
      c.restore();
    }
    c.translate(this.hero.x, 0);
    c.scale(this.hero.face, 1);
    drawHero(c, this.hero.pose, this.who.colors, "#e3123f");
    c.restore();
  }

  private drawHud(c: CanvasRenderingContext2D, W: number, H: number, tall: boolean) {
    const u = clamp(Math.min(W / 400, H / 520), 0.8, 1.7), pad = 14 * u;
    if (this.mode === "attract") return;
    const slab = (x: number, y: number, w: number, h: number, fill: string, skew = h * 0.35) => {
      c.beginPath();
      c.moveTo(x + skew, y); c.lineTo(x + w + skew, y); c.lineTo(x + w, y + h); c.lineTo(x, y + h);
      c.fillStyle = fill;
      c.fill();
    };
    if (!this.ending) {
      const full = Math.min(W * 0.46, 330 * u), cell = full / MAX_HP;
      slab(pad - 3 * u, pad - 3 * u, full + 5 * u, 24 * u, INK);
      for (let i = 0; i < MAX_HP; i++) slab(pad + i * cell, pad, cell - 3 * u, 18 * u, i < this.hp ? (this.hp <= 2 ? "#ff2d46" : BONE) : "#54264d", 6 * u);
      this.type(c, this.who.login, pad + 2 * u, pad + 36 * u, 13 * u, "#fff", 0, "left");
      const boss = this.enemies.find((e) => e.boss && e.state !== "dead");
      if (boss && !this.entrance) {
        const w = Math.min(W * 0.36, 300 * u), x = W - w - 130, y = tall ? pad + 58 * u : pad;
        const bx = tall ? W - pad - w - 6 * u : x;
        slab(bx - 3 * u, y - 3 * u, w + 5 * u, 20 * u, INK);
        slab(bx, y, Math.max(0, (w - 1 * u) * (boss.hp / boss.max)), 14 * u, boss.boss!.kind === "rival" ? this.rival!.colors[0] : boss.boss!.kind === "bug" ? "#ff4b2e" : "#58b4ff", 5 * u);
        this.type(c, boss.boss!.name, bx + w, y + 32 * u, clamp((w / boss.boss!.name.length) * 1.4, 9, 15 * u), "#8fd0ff", 0, "right");
      }
      // Special meter.
      const mw = Math.min(W * 0.62, 300 * u), mx = (W - mw) / 2, mh = 30 * u, my = H - mh - pad - (tall ? 20 * u : 0), ready = this.meter >= FULL;
      slab(mx - 4 * u, my - 4 * u, mw + 7 * u, mh + 8 * u, INK);
      slab(mx, my, mw * (this.meter / FULL), mh, ready && Math.floor(this.time * 7) % 2 ? "#fff" : this.who.colors[0]);
      this.type(c, ready ? this.who.special.name : "Special", W / 2 + 5 * u, my + mh / 2, Math.min(17 * u, (mw / this.who.special.name.length) * 1.25), "#fff");
      this.meterBox = [mx - 14, my - 14, mw + 28, mh + 28];
    }
    if (this.combo > 1 && !this.special && !this.entrance && !this.ending) {
      const size = (tall ? 58 : 78) * u * (1 + this.comboPop * 0.45), x = tall ? W / 2 : W * 0.13, y = tall ? H * 0.21 : H * 0.36;
      this.type(c, String(this.combo), x, y, size, this.combo >= 25 ? SUN : "#fff", -0.08);
      this.type(c, this.combo >= 25 ? "UNREAL" : this.combo >= 12 ? "ON FIRE" : "HITS", x, y + size * 0.68, 19 * u, this.who.colors[0], -0.08);
    }
    if (this.special) {
      const name = (this.special.foe ? this.rival! : this.who).special.name.toUpperCase(), t = this.special.t, slide = (1 - clamp(t * 6, 0, 1)) * -W - (t > 1.5 ? (t - 1.5) * W * 4 : 0), size = this.fit(c, name, W * 0.92, H * 0.2);
      this.type(c, name, W / 2 - slide, H * (tall ? 0.24 : 0.2), size, "#fff", -0.05);
    }
    if (this.entrance) this.drawEntrance(c, W, H, u, tall);
    else if (this.banner && !this.special) {
      const { t, text, sub } = this.banner, k = t < 0.12 ? 3 - t * 16.6 : 1, a = clamp((2.1 - t) * 5, 0, 1);
      c.globalAlpha = a;
      const y = H * (tall ? 0.33 : 0.3);
      const size = this.fit(c, text, W * 0.9, 100 * u);
      this.type(c, text, W / 2, y, size * k, SUN, -0.04);
      if (t > 0.2) this.label(c, sub, W / 2, y + size * 0.62 + 24 * u, 19 * u, W - pad * 2);
      c.globalAlpha = 1;
    }
    if (this.ending > 0.35) {
      const t = this.ending - 0.35, k = t < 0.12 ? 4 - t * 25 : 1;
      this.type(c, "K.O.", W / 2, H * (tall ? 0.24 : 0.2), Math.min(W * 0.3, H * 0.3) * k, SUN, -0.06);
    }
    if (this.tip && this.playing && !this.entrance && !this.banner && !this.special && !this.ending && !this.bot) this.label(c, this.tip, W / 2, H * (tall ? 0.8 : 0.16), 20 * u, W - pad * 2);
    else if (this.mode === "fight" && this.wave === 0 && this.stats.hits < 4 && !this.entrance && !this.banner && !this.bot) {
      this.label(c, matchMedia("(pointer: coarse)").matches ? "Tap the side they come from" : "Press ← or → when they step inside the brackets", W / 2, H * (tall ? 0.8 : 0.14), 18 * u, W - pad * 2);
    }
  }
  meterBox: [number, number, number, number] = [0, 0, 0, 0];

  private label(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, room: number) {
    c.font = `700 ${size}px ${this.fonts.ui}`;
    const s = Math.min(1, room / (c.measureText(text).width + size * 1.6));
    c.font = `700 ${size * s}px ${this.fonts.ui}`;
    const w = c.measureText(text).width + size * 1.4 * s;
    c.fillStyle = INK;
    c.fillRect(x - w / 2, y - size * 0.85 * s, w, size * 1.7 * s);
    c.fillStyle = "#fff";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(text, x, y + size * 0.06);
  }

  private drawEntrance(c: CanvasRenderingContext2D, W: number, H: number, u: number, tall: boolean) {
    const { e, t } = this.entrance!, b = e.boss!, inn = clamp(t * 5, 0, 1), out = clamp((2.3 - t) * 6, 0, 1), k = Math.min(inn, out);
    c.fillStyle = INK;
    c.fillRect(0, 0, W, H * 0.1 * k);
    c.fillRect(0, H - H * 0.1 * k, W, H * 0.1 * k);
    if (t < 0.45) return;
    const p = clamp((t - 0.45) * 7, 0, 1), y = H * (tall ? 0.72 : 0.79), size = this.fit(c, b.name, W * 0.92, (tall ? 72 : 66) * u);
    c.globalAlpha = out;
    this.type(c, b.name, W / 2 + (1 - p) * W, y, size, "#8fd0ff", -0.035);
    if (t > 0.75) this.label(c, b.caption, W / 2, y + size * 0.55 + 20 * u, 20 * u, W - 28);
    c.globalAlpha = 1;
  }

  /** Both fighters, split by a slash. */
  private drawVersus(c: CanvasRenderingContext2D, W: number, H: number, tall: boolean) {
    const t = this.reveal, inn = 1 - (1 - clamp(t * 2.6, 0, 1)) ** 3, r = this.rival!;
    const same = r.colors[0] === this.who.colors[0];
    c.fillStyle = this.who.colors[0];
    c.fillRect(0, 0, W, H);
    rays(c, tall ? W * 0.3 : W * 0.25, tall ? H * 0.25 : H * 0.5, W + H, t * 0.1, "rgba(255,255,255,.17)");
    c.save();
    c.beginPath();
    if (tall) { c.moveTo(0, H * 0.54); c.lineTo(W, H * 0.42); c.lineTo(W, H); c.lineTo(0, H); }
    else { c.moveTo(W * 0.57, 0); c.lineTo(W, 0); c.lineTo(W, H); c.lineTo(W * 0.43, H); }
    c.closePath();
    c.clip();
    c.fillStyle = same ? "#e3123f" : r.colors[0];
    c.fillRect(0, 0, W, H);
    rays(c, tall ? W * 0.7 : W * 0.75, tall ? H * 0.72 : H * 0.5, W + H, -t * 0.1, "rgba(0,0,0,.14)");
    c.restore();
    c.strokeStyle = INK;
    c.lineWidth = 14;
    c.beginPath();
    if (tall) { c.moveTo(-20, H * 0.543); c.lineTo(W + 20, H * 0.417); } else { c.moveTo(W * 0.575, -20); c.lineTo(W * 0.425, H + 20); }
    c.stroke();
    const s = (tall ? H * 0.245 : H * 0.54) / 132, beat = Math.sin(t * 7);
    for (const side of [-1, 1]) {
      const who = side < 0 ? this.who : r, pose = side < 0 ? this.hero.pose : (this.rivalPose ??= [...POSES.idle]);
      const target = [...POSES[Math.floor(t / 0.5 + (side > 0 ? 1.4 : 0)) % 5 === 3 ? (side < 0 ? "cross" : "jab") : "idle"]];
      target[3] += beat * 6 * side; target[7] -= 6 + beat * 6; target[9] -= 6 + beat * 6;
      ease(pose, target, 0.3);
      const x = tall ? W * (side < 0 ? 0.3 : 0.7) + side * (1 - inn) * W : W * (side < 0 ? 0.24 : 0.76) + side * (1 - inn) * W * 0.6;
      const y = tall ? H * (side < 0 ? 0.395 : 0.75) : H * 0.83;
      c.save();
      c.translate(x, y);
      c.scale(-side * s, s);
      c.fillStyle = INK;
      c.beginPath();
      c.ellipse(0, 3, 44, 6, 0, 0, 7);
      c.fill();
      const j = solve(pose);
      this.drawTail(c, j.head[0] - 13, j.head[1] - 7, 1, side < 0 ? this.tail : this.rivalTail, who.colors[0]);
      drawHero(c, pose, who.colors, undefined, 0, side > 0);
      c.restore();
      const room = tall ? W * 0.62 : W * 0.4, tx = tall ? (side < 0 ? W * 0.66 : W * 0.5) : x, ty = tall ? H * (side < 0 ? 0.075 : 0.8) : H * 0.08;
      const size = this.fit(c, who.login, room, tall ? 42 : Math.min(64, H * 0.11));
      this.type(c, who.login, tx, ty, size, "#fff");
      this.label(c, `${who.rank}, power ${who.power.toLocaleString("en-US")}`, tx, ty + size * 0.6 + 18, tall ? 18 : 22, room);
    }
    const p = clamp((t - 0.45) * 7, 0, 1);
    if (p > 0) this.type(c, "VS", tall ? W * 0.27 : W / 2, tall ? H * 0.505 : H * 0.46, (tall ? W * 0.25 : H * 0.27) * (3 - 2 * p), SUN, -0.1);
  }
  private rivalPose: Pose | null = null;
  private moon: HTMLCanvasElement | null = null;

  /** The hero alone on a flat stage. Page text supplies everything else. */
  private drawReveal(c: CanvasRenderingContext2D, W: number, H: number, tall: boolean) {
    const t = this.reveal, lit = t > 2.6, [a] = this.who.colors;
    c.fillStyle = lit ? a : INK;
    c.fillRect(0, 0, W, H);
    const x = tall ? W / 2 : W * 0.7, y = tall ? H * 0.57 : H * 0.92, s = (tall ? H * 0.35 : H * 0.8) / 132;
    if (lit) {
      const p = clamp((t - 2.6) * 3, 0, 1), far = (W + H) * p;
      c.fillStyle = "rgba(255,255,255,.2)";
      for (let i = 0; i < 14; i++) {
        const an = (i / 14) * 6.283 + t * 0.12;
        c.beginPath();
        c.moveTo(x, y - 66 * s);
        c.lineTo(x + Math.cos(an) * far, y - 66 * s + Math.sin(an) * far);
        c.lineTo(x + Math.cos(an + 0.2) * far, y - 66 * s + Math.sin(an + 0.2) * far);
        c.fill();
      }
      this.sun ??= disc(SUN, "#ff8a1f");
      const R = 62 * s * (1 - (1 - p) ** 3);
      c.drawImage(this.sun, x - R, y - 70 * s - R, R * 2, R * 2);
    }
    // A short shadow-boxing routine once the lights are on.
    const beat = t - 3.1, routine: PoseName[] = ["idle", "jab", "cross", "idle", "high", "idle", "uppercut", "idle", "idle", "flying"];
    const move = beat < 0 ? "charge" : routine[Math.floor(beat / 0.42) % routine.length];
    const target = [...POSES[move]];
    if (move === "idle") { const b = Math.sin(t * 7); target[0] += b * 2; target[3] += b * 6; target[7] -= 6 + b * 6; target[9] -= 6 + b * 6; }
    ease(this.hero.pose, target, move === "idle" ? 0.16 : 0.42);
    c.save();
    c.translate(x + (lit && t < 2.9 && !this.calm ? (Math.random() - 0.5) * 22 : 0), y);
    c.scale(s, s);
    c.fillStyle = lit ? INK : "#000";
    c.beginPath();
    c.ellipse(0, 3, 46, 6, 0, 0, 7);
    c.fill();
    if (!lit) {
      // Only the eyes and an outline of colour are visible.
      c.save();
      c.translate(-2.4, -1);
      drawHero(c, this.hero.pose, this.who.colors, a);
      c.restore();
    }
    const j = solve(this.hero.pose);
    if (lit) this.drawTail(c, j.head[0] - 13, j.head[1] - 7, 1, this.tail, this.who.colors[0]);
    drawHero(c, this.hero.pose, this.who.colors, lit ? undefined : "#000");
    if (!lit) {
      c.fillStyle = "#fff";
      for (const dx of [2, 10]) { c.beginPath(); c.ellipse(j.head[0] + dx, j.head[1] + 2, 2.6, 3.8, 0.25, 0, 7); c.fill(); }
    }
    c.restore();
  }
}
