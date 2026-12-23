/**
 * The puppets. A pose is a list of angles in degrees: 0 points straight down, positive
 * swings forward. Feet are always planted on the ground, then lifted by `py`.
 */
export type Pose = number[]; // lean, head, armF1, armF2, armB1, armB2, legF1, legF2, legB1, legB2, py
type V = [number, number];

export const POSES = {
  idle: [10, 4, 40, 130, 20, 145, 36, -6, -24, -46, 0],
  jab: [24, 6, 91, 92, 5, 135, 52, 2, -42, -56, 0],
  cross: [34, 8, -20, 100, 93, 93, 56, 4, -44, -58, 0],
  hook: [20, -6, 100, 60, -30, 100, 40, -14, -34, -60, 0],
  uppercut: [-10, -16, 152, 176, -20, 60, 26, -24, -16, -44, 26],
  kick: [-36, 6, -40, 40, 50, 130, 93, 94, 4, -8, 0],
  high: [-52, 16, -50, 10, 30, 120, 126, 128, 6, -8, 0],
  knee: [14, 0, 70, 155, -50, 10, 104, 8, -44, -92, 40],
  flying: [-48, 26, -60, -10, 60, 120, 88, 90, 66, -50, 46],
  elbow: [30, 4, 98, 190, -10, 100, 52, -4, -38, -58, 0],
  hurt: [-34, -26, 70, 20, 40, -10, 40, 16, -12, -36, 0],
  charge: [30, 16, -50, 40, -70, 20, 62, -40, -52, -76, 0],
  release: [-8, -10, 96, 96, 88, 88, 48, 6, -46, -58, 0],
  victory: [-6, -12, 172, 178, 24, 120, 14, 2, -14, -10, 0],
  down: [84, 20, 120, 100, 60, 80, 80, 84, 70, 86, 0],
  zrise: [18, 14, 165, 175, 150, 170, 16, 0, -14, -20, -60],
  zwind: [-26, -14, 150, 120, 140, 105, 34, -4, -26, -44, 0],
  zhit: [44, 10, 62, 66, 74, 70, 56, 4, -40, -56, 0],
  zhurt: [-46, -34, 30, -10, 60, 10, 46, 20, -8, -40, 0],
} satisfies Record<string, Pose>;
export type PoseName = keyof typeof POSES;

export const zombieWalk = (t: number): Pose => {
  const s = Math.sin(t);
  return [16 + s * 5, Math.sin(t * 0.5) * 14, 84 + s * 8, 96 + s * 10, 76 - s * 10, 92 - s * 6, 22 * s + 6, 12 * s - 10, -22 * s, -12 * s - 18, 0];
};

export const ease = (cur: Pose, to: Pose, k: number) => {
  for (let i = 0; i < to.length; i++) cur[i] += (to[i] - cur[i]) * k;
};

const RAD = Math.PI / 180;
const at = (o: V, deg: number, len: number): V => [o[0] + Math.sin(deg * RAD) * len, o[1] + Math.cos(deg * RAD) * len];

export function solve(p: Pose) {
  const hip: V = [0, 0];
  const kneeF = at(hip, p[6], 29), footF = at(kneeF, p[7], 29);
  const kneeB = at(hip, p[8], 29), footB = at(kneeB, p[9], 29);
  const neck = at(hip, 180 - p[0], 44);
  const elbowF = at(neck, p[2], 22), handF = at(elbowF, p[3], 23);
  const elbowB = at(neck, p[4], 22), handB = at(elbowB, p[5], 23);
  const head = at(neck, 180 - p[0] * 0.5 - p[1], 18);
  const joints = { hip, kneeF, footF, kneeB, footB, neck, elbowF, handF, elbowB, handB, head };
  const lift = -Math.max(footF[1], footB[1]) - 5 - p[10];
  for (const j of Object.values(joints)) j[1] += lift;
  return joints;
}

const INK = "#170a1c";
type Ctx = CanvasRenderingContext2D;

const mix = (hex: string, to: number, k: number) => {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (to - v) * k));
  return `rgb(${c.join(",")})`;
};
const shades = new Map<string, [string, string]>();
const shade = (hex: string) => {
  let s = shades.get(hex);
  if (!s) shades.set(hex, (s = [mix(hex, 0, 0.34), mix(hex, 255, 0.45)]));
  return s;
};

function limb(c: Ctx, a: V, b: V, d: V, w: number, color: string, flat?: string) {
  const line = (width: number, style: string, ox = 0, oy = 0) => {
    c.beginPath();
    c.moveTo(a[0] + ox, a[1] + oy);
    c.lineTo(b[0] + ox, b[1] + oy);
    c.lineTo(d[0] + ox, d[1] + oy);
    c.lineWidth = width;
    c.strokeStyle = style;
    c.stroke();
  };
  if (flat) return line(w + 5, flat);
  const [dark, light] = shade(color);
  line(w + 6, INK);
  line(w, dark);
  line(w * 0.68, color, -w * 0.1, -w * 0.13);
  line(w * 0.16, light, -w * 0.24, -w * 0.27);
}
function blob(c: Ctx, p: V, rx: number, ry: number, color: string, flat?: string, rot = 0) {
  c.beginPath();
  c.ellipse(p[0], p[1], rx, ry, rot, 0, 7);
  c.fillStyle = flat ?? color;
  c.fill();
  if (flat) return;
  c.lineWidth = 3;
  c.strokeStyle = INK;
  c.stroke();
}
const shoe = (c: Ctx, knee: V, foot: V, color: string, flat?: string) => {
  const a = Math.atan2(foot[1] - knee[1], foot[0] - knee[0]) - Math.PI / 2;
  blob(c, [foot[0] + Math.cos(a) * 5, foot[1] + Math.sin(a) * 5], 11, 6.5, color, flat, a);
};

/** The player: a hooded figure whose face nobody sees, in the colours of their language. */
export function drawHero(c: Ctx, p: Pose, colors: [string, string], flat?: string, glow = 0, rival = false) {
  const j = solve(p);
  // A rival wears the same outfit in the dark.
  const cloth = rival ? "#4b3a63" : "#fff3dd", trousers = rival ? "#8d7ba8" : "#3a2350";
  c.lineCap = c.lineJoin = "round";
  limb(c, j.neck, j.elbowB, j.handB, 12, rival ? "#372a4a" : "#d9c6b4", flat);
  blob(c, j.handB, 8.5, 8.5, colors[0], flat);
  limb(c, j.hip, j.kneeB, j.footB, 14, rival ? "#6d5d86" : "#2b183e", flat);
  shoe(c, j.kneeB, j.footB, colors[0], flat);
  limb(c, j.hip, j.kneeF, j.footF, 15, trousers, flat);
  shoe(c, j.kneeF, j.footF, colors[0], flat);
  const mid: V = [(j.hip[0] + j.neck[0]) / 2, (j.hip[1] + j.neck[1]) / 2];
  limb(c, j.hip, mid, [j.neck[0], j.neck[1] + 4], 27, cloth, flat);
  if (!flat) {
    // Belt, and a stripe down the front of the hoodie.
    c.lineWidth = 7;
    c.strokeStyle = colors[0];
    c.beginPath();
    c.moveTo(j.hip[0] - 13, j.hip[1] + 1);
    c.lineTo(j.hip[0] + 13, j.hip[1] - 1);
    c.stroke();
  }
  // Hood, with only darkness and two eyes inside.
  blob(c, [j.head[0] - 2, j.head[1]], 17, 18, cloth, flat);
  if (!flat) {
    blob(c, [j.head[0] + 4.5, j.head[1] + 2], 11, 12, INK);
    c.fillStyle = colors[0];
    c.fillRect(j.head[0] - 17, j.head[1] - 10, 33, 6.5);
    c.fillStyle = glow > 0 ? "#fff" : colors[1] === "#1b1b1b" || colors[1] === "#111111" || colors[1] === "#2b1a12" ? "#fff" : colors[1];
    for (const dx of [2, 10]) {
      c.beginPath();
      c.ellipse(j.head[0] + dx, j.head[1] + 2, 2.4 + glow, 3.6 + glow, 0.25, 0, 7);
      c.fill();
    }
  }
  limb(c, j.neck, j.elbowF, j.handF, 12.5, cloth, flat);
  blob(c, j.handF, 9.5, 9.5, colors[0], flat);
  return j;
}

/** An abandoned repo is a folder that will not stay shut. Its minions are loose files. */
export function drawZombie(c: Ctx, p: Pose, boss: boolean, seed: number, bite: number, flat?: string) {
  const j = solve(p);
  const skin = "#8fe8bd", shirt = boss ? "#27405f" : ["#50406e", "#6b3550", "#34566a"][seed % 3];
  c.lineCap = c.lineJoin = "round";
  limb(c, j.neck, j.elbowB, j.handB, 9, "#5fb891", flat);
  limb(c, j.hip, j.kneeB, j.footB, 11, "#33244a", flat);
  limb(c, j.hip, j.kneeF, j.footF, 12, "#40305c", flat);
  blob(c, [j.footF[0] + 3, j.footF[1]], 9, 5, skin, flat);
  blob(c, [j.footB[0] + 3, j.footB[1]], 9, 5, skin, flat);
  limb(c, j.hip, [(j.hip[0] + j.neck[0]) / 2, (j.hip[1] + j.neck[1]) / 2], j.neck, 22, shirt, flat);
  if (!flat) {
    // Exposed ribs.
    c.strokeStyle = "#eafff4";
    c.lineWidth = 2.4;
    for (let i = 0; i < 3; i++) {
      const k = 0.4 + i * 0.17, x = j.hip[0] + (j.neck[0] - j.hip[0]) * k, y = j.hip[1] + (j.neck[1] - j.hip[1]) * k;
      c.beginPath();
      c.moveTo(x + 1, y + 1);
      c.quadraticCurveTo(x + 7, y - 2, x + 10, y + 2);
      c.stroke();
    }
  }
  c.save();
  c.translate(j.head[0] + 3, j.head[1] - 4);
  c.rotate(((p[1] + p[0] * 0.4) * Math.PI) / 180);
  if (boss) folderHead(c, bite, flat);
  else fileHead(c, seed, bite, flat);
  c.restore();
  limb(c, j.neck, j.elbowF, j.handF, 9.5, skin, flat);
  blob(c, j.handF, 7, 6, skin, flat);
  return j;
}

function shape(c: Ctx, pts: number[], fill: string, flat?: string) {
  c.beginPath();
  for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.closePath();
  c.fillStyle = flat ?? fill;
  c.fill();
  if (flat) return;
  c.lineWidth = 3;
  c.strokeStyle = INK;
  c.stroke();
}
function eye(c: Ctx, x: number, y: number, r: number) {
  blob(c, [x, y], r, r, "#fff");
  c.fillStyle = INK;
  c.beginPath();
  c.arc(x + r * 0.25, y + 0.5, r * 0.36, 0, 7);
  c.fill();
}
function folderHead(c: Ctx, bite: number, flat?: string) {
  const open = 4 + bite * 12;
  shape(c, [-25, -21, -8, -21, -4, -15, 25, -15, 25, 6, -25, 6], "#1f86e0", flat);
  if (!flat) {
    shape(c, [-19, 0, 20, 0, 22, 6 + open, -20, 6 + open], "#4d0f24");
    // A sheet of paper for a tongue.
    shape(c, [-8, 4, 8, 4, 12, 12 + open, -4, 12 + open], "#fff");
  }
  c.save();
  c.translate(0, open);
  shape(c, [-27, 6, 27, 6, 23, 20, -23, 20], "#58b4ff", flat);
  if (!flat) shape(c, [-18, 6, -14, 0, -10, 6, -4, 6, 0, 0, 4, 6, 10, 6, 14, 0, 18, 6], "#fff");
  c.restore();
  if (flat) return;
  shape(c, [-20, 6, -16, 12, -12, 6, -5, 6, -1, 12, 3, 6, 9, 6, 13, 12, 17, 6], "#fff");
  eye(c, -6, -7, 6.5);
  eye(c, 11, -8, 8.5);
}
function fileHead(c: Ctx, seed: number, bite: number, flat?: string) {
  shape(c, [-14, -20, 6, -20, 15, -11, 15, 14, -14, 14], "#fffaf0", flat);
  if (flat) return;
  shape(c, [6, -20, 6, -11, 15, -11], "#c9bfae");
  if (seed % 2) eye(c, -3, -4, 4.5);
  else {
    c.strokeStyle = INK;
    c.lineWidth = 2.6;
    c.beginPath();
    c.moveTo(-7, -8); c.lineTo(0, -1); c.moveTo(0, -8); c.lineTo(-7, -1);
    c.stroke();
  }
  eye(c, 8, -4, 5.5);
  shape(c, [-8, 5, 12, 5, 9, 8 + bite * 6, -5, 8 + bite * 6], "#4d0f24");
}

/** The late-night bug: a beetle with an alarm clock for a head, stuck on the minute of the commit. */
export function drawBug(c: Ctx, t: number, clock: string, face: number, font: string, dazed: boolean, flat?: string) {
  c.lineCap = c.lineJoin = "round";
  const flap = dazed ? 0.35 : Math.sin(t * 46);
  for (const s of [1, 0.72]) {
    c.save();
    c.translate(-8, -78);
    c.rotate((dazed ? -0.2 : -0.75) + flap * 0.45 * s);
    blob(c, [-28, -14], 40, 14 * s, "#cfe6ff", flat);
    c.restore();
  }
  for (let i = 0; i < 3; i++) {
    const kick = dazed ? 6 : Math.sin(t * 9 + i * 2) * 5, x = -28 + i * 20;
    limb(c, [x, -46], [x - 9 + kick, -26], [x + 3 + kick, -7], 5, "#6b1530", flat);
  }
  blob(c, [-20, -58], 38, 25, "#ff4b2e", flat);
  if (!flat) {
    c.strokeStyle = INK;
    c.lineWidth = 3.5;
    for (const x of [-38, -23, -8]) { c.beginPath(); c.moveTo(x, -80); c.quadraticCurveTo(x - 9, -58, x, -36); c.stroke(); }
    c.fillStyle = "rgba(255,255,255,.4)";
    c.beginPath();
    c.ellipse(-28, -72, 17, 4.5, -0.16, 0, 7);
    c.fill();
  }
  blob(c, [8, -101], 10, 9, SUNNY, flat);
  blob(c, [38, -101], 10, 9, SUNNY, flat);
  limb(c, [46, -56], [60, -48], [57, -38], 5, "#ffd23f", flat);
  limb(c, [30, -52], [40, -41], [49, -38], 5, "#ffd23f", flat);
  bugFace(c, clock, face, font, dazed, flat);
}
const SUNNY = "#ffd23f";
/** Drawn separately as well, because it is the only thing visible when the lights go out. */
export function bugFace(c: Ctx, clock: string, face: number, font: string, dazed: boolean, flat?: string) {
  shape(c, [-7, -95, 53, -95, 55, -53, -9, -53], "#ffb300", flat);
  if (flat) return;
  shape(c, [-1, -89, 47, -89, 48, -61, -2, -61], "#200510");
  c.save();
  c.translate(23, -74.5);
  c.scale(face, 1);
  c.font = `17px ${font}`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillStyle = dazed ? "#7a1c2c" : "#ff3b4e";
  c.fillText(clock.replace(/ [AP]M$/, ""), 0, 0, 44);
  c.restore();
  // Heavy brows do all the acting.
  c.strokeStyle = INK;
  c.lineWidth = 6;
  c.beginPath();
  c.moveTo(0, dazed ? -92 : -99); c.lineTo(19, dazed ? -99 : -89);
  c.moveTo(47, dazed ? -92 : -99); c.lineTo(28, dazed ? -99 : -89);
  c.stroke();
}
