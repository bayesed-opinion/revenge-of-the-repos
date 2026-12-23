import type { Fighter } from "../types.ts";
import { BONE, INK, SUN, disc, fit, rays, slam, type Fonts } from "./lettering.ts";
import { POSES, drawHero, drawZombie, zombieWalk } from "./rig.ts";

type Ctx = CanvasRenderingContext2D;
export const CARD = { w: 750, h: 1050 };

const text = (c: Ctx, font: string, s: string, x: number, y: number, size: number, fill: string, align: CanvasTextAlign = "left") => {
  c.font = `700 ${size}px ${font}`;
  c.textAlign = align;
  c.textBaseline = "middle";
  c.fillStyle = fill;
  c.fillText(s, x, y);
};
const plate = (c: Ctx, x: number, y: number, w: number, h: number, fill: string, r = 0) => {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = fill;
  c.fill();
};

export function drawFront(c: Ctx, f: Fighter, fonts: Fonts, grade?: string) {
  const { w, h } = CARD;
  c.save();
  plate(c, 0, 0, w, h, INK, 44);
  c.beginPath();
  c.roundRect(24, 24, w - 48, h - 48, 28);
  c.clip();
  c.fillStyle = f.colors[0];
  c.fillRect(0, 0, w, h);
  rays(c, w / 2, 440, 1200, 0.1, "rgba(255,255,255,.2)");
  const sun = disc(SUN, "#ff8a1f");
  c.drawImage(sun, w / 2 - 262, 178, 524, 524);
  c.save();
  c.translate(w / 2 - 34, 706);
  c.scale(3.7, 3.7);
  c.fillStyle = INK;
  c.beginPath();
  c.ellipse(4, 3, 48, 6, 0, 0, 7);
  c.fill();
  for (const [dx, a] of [[-24, 0.16], [-12, 0.28]]) { c.save(); c.globalAlpha = a; c.translate(dx, 0); drawHero(c, [...POSES.high], f.colors, INK); c.restore(); }
  drawHero(c, [...POSES.high], f.colors);
  c.restore();
  const size = fit(c, fonts.big, f.login, w - 100, 92);
  slam(c, fonts.big, f.login, 54, 98, size, "#fff", -0.02, "left");
  plate(c, 54, 98 + size * 0.66, 250, 48, INK);
  text(c, fonts.ui, `${f.rank}, ${f.year}`, 70, 98 + size * 0.66 + 25, 33, "#fff");
  plate(c, 0, 712, w, 340, INK);
  slam(c, fonts.big, f.style, 54, 764, fit(c, fonts.big, f.style, 420, 44), SUN, 0, "left");
  text(c, fonts.ui, `Special: ${f.special.name}`, 54, 812, 31, BONE);
  f.stats.slice(0, 5).forEach((s, i) => {
    const y = 858 + i * 31;
    text(c, fonts.ui, s.label, 54, y, 27, "#fff");
    plate(c, 178, y - 9, 250, 17, "#43264a");
    plate(c, 178, y - 9, 250 * Math.max(0.03, s.value / 100), 17, f.colors[0] === "#1b1b1b" ? SUN : f.colors[0]);
    text(c, fonts.ui, s.real, 446, y, 26, BONE);
  });
  if (grade) {
    c.save();
    c.translate(w - 112, 726);
    c.rotate(0.12);
    plate(c, -62, -62, 124, 124, SUN);
    c.lineWidth = 8;
    c.strokeStyle = INK;
    c.strokeRect(-62, -62, 124, 124);
    c.font = `92px ${fonts.big}`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = INK;
    c.fillText(grade, 0, 6);
    c.restore();
  }
  c.restore();
}

export function drawBack(c: Ctx, f: Fighter, fonts: Fonts, won: boolean) {
  const { w, h } = CARD;
  c.save();
  plate(c, 0, 0, w, h, INK, 44);
  c.beginPath();
  c.roundRect(24, 24, w - 48, h - 48, 28);
  c.clip();
  c.fillStyle = "#ff5630";
  c.fillRect(0, 0, w, h);
  rays(c, w / 2, 500, 1300, 0.3, "rgba(255,255,255,.12)");
  const title = won ? "Laid to rest" : "Still out there";
  slam(c, fonts.big, title, w / 2, 112, fit(c, fonts.big, title, w - 110, 84), SUN, -0.03);
  c.fillStyle = "#2a0b28";
  c.fillRect(0, 800, w, 300);
  const list = [...f.risen.map((r) => ({ name: r.name, sub: r.born === r.last ? r.born : `${r.born} to ${r.last}` })), ...(f.night ? [{ name: `The ${f.night.clock} Bug`, sub: f.night.date }] : [])];
  if (!list.length) list.push({ name: "The Backlog", sub: "It never ends" });
  list.forEach((g, i) => {
    const y = 214 + i * 142;
    plate(c, 60, y, w - 120, 122, "#6d1238", 60);
    plate(c, 60, y + 60, w - 120, 62, "#6d1238");
    slam(c, fonts.big, g.name, w / 2, y + 48, fit(c, fonts.big, g.name, w - 220, 40), "#fff");
    text(c, fonts.ui, g.sub, w / 2, y + 95, 28, "#ffc9b8", "center");
  });
  for (const [x, s, walk, boss] of [[150, 1.3, 1.2, false], [w - 160, -1.3, 2.4, false], [w / 2 - 6, 1.75, 0.4, true]] as const) {
    c.save();
    c.translate(x, 1010);
    c.scale(s, Math.abs(s));
    drawZombie(c, zombieWalk(walk), boss, Math.round(walk * 10), 0.7);
    c.restore();
  }
  c.restore();
}

/** The image people download: the card on a poster, ready for a feed. */
export function drawPoster(c: Ctx, f: Fighter, fonts: Fonts, url: string, grade?: string) {
  const W = 1080, H = 1350;
  c.fillStyle = "#ff5630";
  c.fillRect(0, 0, W, H);
  rays(c, W / 2, H * 0.48, 1700, 0.1, "rgba(255,255,255,.14)");
  c.save();
  c.translate(W / 2, 612);
  c.rotate(-0.045);
  c.scale(1.04, 1.04);
  c.translate(-CARD.w / 2, -CARD.h / 2);
  c.fillStyle = "rgba(23,10,28,.45)";
  c.beginPath();
  c.roundRect(22, 26, CARD.w, CARD.h, 44);
  c.fill();
  drawFront(c, f, fonts, grade);
  c.restore();
  slam(c, fonts.big, "Think you can beat me?", W / 2, 1240, 62, SUN, -0.02);
  text(c, fonts.ui, url, W / 2, 1306, 38, "#fff", "center");
}
