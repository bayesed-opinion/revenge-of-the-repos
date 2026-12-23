type Ctx = CanvasRenderingContext2D;
export type Fonts = { big: string; ui: string };
export const INK = "#170a1c", BONE = "#fff3dd", SUN = "#ffd23f";

/** Poster lettering: heavy type with a thick, slightly offset outline. */
export function slam(c: Ctx, font: string, text: string, x: number, y: number, size: number, fill: string, rot = 0, align: CanvasTextAlign = "center") {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.font = `${size}px ${font}`;
  c.textAlign = align;
  c.textBaseline = "middle";
  c.lineJoin = "round";
  c.lineWidth = size * 0.26;
  c.strokeStyle = INK;
  c.strokeText(text, size * 0.05, size * 0.08);
  c.fillStyle = fill;
  c.fillText(text, 0, 0);
  c.restore();
}
/** The largest size, up to `max`, at which the text fits the room. */
export function fit(c: Ctx, font: string, text: string, room: number, max: number) {
  c.font = `100px ${font}`;
  return Math.min(max, (room / (c.measureText(text).width + 30)) * 100);
}
export function rays(c: Ctx, x: number, y: number, far: number, turn: number, fill: string, n = 14) {
  c.fillStyle = fill;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + turn;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + Math.cos(a) * far, y + Math.sin(a) * far);
    c.lineTo(x + Math.cos(a + 0.21) * far, y + Math.sin(a + 0.21) * far);
    c.closePath();
    c.fill();
  }
}
/** A disc printed in halftone, dots growing towards the bottom. */
export function disc(fill: string, dots: string) {
  const c = document.createElement("canvas"), g = c.getContext("2d")!, R = 300;
  c.width = c.height = R * 2;
  g.fillStyle = fill;
  g.beginPath();
  g.arc(R, R, R, 0, 7);
  g.fill();
  g.clip();
  g.fillStyle = dots;
  for (let y = 0, row = 0; y < R * 2; y += 13, row++)
    for (let x = (row % 2) * 7.5; x < R * 2; x += 15) {
      const r = Math.max(0, Math.min(9, (y / (R * 2) - 0.3) * 12.5));
      if (r > 0.4) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    }
  return c;
}
