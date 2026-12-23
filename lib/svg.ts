type M = [number, number, number, number, number, number];
type State = { m: M; fillStyle: string; strokeStyle: string; lineWidth: number; globalAlpha: number };
const n = (v: number) => Math.round(v * 100) / 100;

/** Just enough of a canvas for the character rigs, writing SVG, so servers can draw them too. */
export class SvgContext {
  fillStyle = "#000";
  strokeStyle = "#000";
  lineWidth = 1;
  globalAlpha = 1;
  lineCap = "round";
  lineJoin = "round";
  private m: M = [1, 0, 0, 1, 0, 0];
  private stack: State[] = [];
  private d = "";
  private out: string[] = [];

  save() { this.stack.push({ m: [...this.m], fillStyle: this.fillStyle, strokeStyle: this.strokeStyle, lineWidth: this.lineWidth, globalAlpha: this.globalAlpha }); }
  restore() { const s = this.stack.pop(); if (s) Object.assign(this, s); }
  private mul(b: M) {
    const a = this.m;
    this.m = [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  }
  translate(x: number, y: number) { this.mul([1, 0, 0, 1, x, y]); }
  scale(x: number, y: number) { this.mul([x, 0, 0, y, 0, 0]); }
  rotate(a: number) { this.mul([Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]); }
  beginPath() { this.d = ""; }
  moveTo(x: number, y: number) { this.d += `M${n(x)} ${n(y)}`; }
  lineTo(x: number, y: number) { this.d += `${this.d ? "L" : "M"}${n(x)} ${n(y)}`; }
  quadraticCurveTo(a: number, b: number, x: number, y: number) { this.d += `Q${n(a)} ${n(b)} ${n(x)} ${n(y)}`; }
  closePath() { this.d += "Z"; }
  /** Full ellipses only, which is all the rigs draw. */
  ellipse(x: number, y: number, rx: number, ry: number, rot = 0) {
    const dx = Math.cos(rot) * rx, dy = Math.sin(rot) * rx, r = `A${n(rx)} ${n(ry)} ${n((rot * 180) / Math.PI)} 1 0`;
    this.d += `M${n(x + dx)} ${n(y + dy)}${r} ${n(x - dx)} ${n(y - dy)}${r} ${n(x + dx)} ${n(y + dy)}Z`;
  }
  arc(x: number, y: number, r: number) { this.ellipse(x, y, r, r); }
  fillRect(x: number, y: number, w: number, h: number) { this.emit(`M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`, `fill="${this.fillStyle}"`); }
  fill() { this.emit(this.d, `fill="${this.fillStyle}"`); }
  stroke() { this.emit(this.d, `fill="none" stroke="${this.strokeStyle}" stroke-width="${n(this.lineWidth)}" stroke-linecap="round" stroke-linejoin="round"`); }
  private emit(d: string, paint: string) {
    const o = this.globalAlpha < 1 ? ` opacity="${n(this.globalAlpha)}"` : "";
    this.out.push(`<path d="${d}" ${paint}${o} transform="matrix(${this.m.map((v) => Math.round(v * 1e4) / 1e4).join(" ")})"/>`);
  }
  toString(w: number, h: number) { return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${this.out.join("")}</svg>`; }
}
