/** Every sound is synthesised here, so there are no samples to license. */
export class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;
  private timer: ReturnType<typeof setInterval> | null = null;
  private step = 0;
  private next = 0;
  /** 0 to 3. More instruments join as the combo climbs. */
  heat = 0;
  muted = false;

  /** Browsers only allow this inside a click or key press. */
  unlock() {
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext());
      const squash = ctx.createDynamicsCompressor();
      squash.threshold.value = -16;
      squash.ratio.value = 6;
      this.out = ctx.createGain();
      this.out.gain.value = this.muted ? 0 : 0.7;
      this.out.connect(squash).connect(ctx.destination);
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    void this.ctx.resume();
  }
  mute(on: boolean) {
    this.muted = on;
    if (this.ctx) this.out.gain.setTargetAtTime(on ? 0 : 0.7, this.ctx.currentTime, 0.02);
  }
  pause(on: boolean) {
    if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume());
  }
  close() {
    this.stop();
    void this.ctx?.close();
    this.ctx = null;
  }

  private tone(type: OscillatorType, from: number, to: number, len: number, vol: number, when = 0, cut?: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + len);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    let tail: AudioNode = o;
    if (cut) {
      const f = this.ctx.createBiquadFilter();
      f.type = "lowpass";
      f.Q.value = 8;
      f.frequency.setValueAtTime(cut, t);
      f.frequency.exponentialRampToValueAtTime(120, t + len);
      tail = o.connect(f);
    }
    tail.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + len + 0.02);
  }
  private hiss(type: BiquadFilterType, freq: number, len: number, vol: number, when = 0, to = freq) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when, n = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    n.buffer = this.noise;
    n.loop = true;
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    n.connect(f).connect(g).connect(this.out);
    n.start(t, Math.random() * 0.5);
    n.stop(t + len + 0.02);
  }

  hit(power: number, combo: number) {
    this.tone("sine", 210 + power * 30, 42, 0.16 + power * 0.06, 0.9);
    this.hiss("bandpass", 1500 - power * 250, 0.09 + power * 0.04, 0.7);
    this.hiss("highpass", 4200, 0.035, 0.35);
    const scale = [0, 3, 5, 7, 10];
    const n = Math.min(combo, 24);
    this.tone("square", 330 * 2 ** ((scale[n % 5] + 12 * Math.floor(n / 5) * 0.5) / 12), 330, 0.07, 0.07);
  }
  clank() { this.tone("triangle", 1240, 1180, 0.22, 0.4); this.tone("square", 2310, 2200, 0.1, 0.1); this.hiss("highpass", 6000, 0.05, 0.3); }
  whiff() { this.hiss("bandpass", 700, 0.16, 0.25, 0, 2400); }
  hurt() { this.tone("sawtooth", 220, 55, 0.35, 0.4, 0, 1400); this.hiss("lowpass", 900, 0.2, 0.6); }
  warn() { this.tone("square", 980, 980, 0.06, 0.12); this.tone("square", 1470, 1470, 0.1, 0.12, 0.07); }
  counter() { this.hiss("highpass", 5000, 0.4, 0.4); this.tone("triangle", 1760, 1700, 0.5, 0.3); }
  rise() { this.tone("sawtooth", 48, 36, 1.1, 0.6, 0, 500); this.hiss("lowpass", 260, 1.1, 0.8); }
  slam() { this.tone("sine", 130, 28, 0.6, 1); this.hiss("lowpass", 1800, 0.4, 0.8, 0, 100); this.tone("sawtooth", 82, 80, 0.7, 0.22, 0, 1800); }
  tick(k: number) { this.tone("square", 300 + k * 900, 300 + k * 900, 0.03, 0.06); }
  special() { this.tone("sawtooth", 60, 900, 0.6, 0.35, 0, 3000); this.hiss("bandpass", 300, 0.6, 0.6, 0, 5000); this.tone("sine", 160, 24, 1, 1, 0.6); this.hiss("lowpass", 5000, 0.9, 1, 0.6, 90); }
  win() { [0, 4, 7, 12, 16, 19].forEach((n, i) => this.tone("square", 262 * 2 ** (n / 12), 262 * 2 ** (n / 12), 0.4, 0.13, i * 0.09, 4000)); }

  start() {
    if (!this.ctx || this.timer) return;
    this.step = 0;
    this.next = this.ctx.currentTime + 0.05;
    this.timer = setInterval(() => this.schedule(), 30);
  }
  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
  private schedule() {
    const ctx = this.ctx!;
    // After a hidden tab, skip ahead instead of playing everything that was missed.
    if (this.next < ctx.currentTime - 0.2) this.next = ctx.currentTime + 0.05;
    const bass = [0, 0, 12, 0, 3, 0, 12, 5, 0, 0, 12, 0, 7, 5, 3, -2];
    const lead = [12, 0, 15, 0, 17, 15, 12, 0, 19, 0, 17, 15, 0, 12, 10, 0];
    while (this.next < ctx.currentTime + 0.12) {
      const s = this.step % 16, bar = Math.floor(this.step / 16), when = this.next - ctx.currentTime;
      const shift = [0, 0, 3, -2][Math.floor(bar / 2) % 4];
      const root = 41.2 * 2 ** (shift / 12);
      if (s % 4 === 0) this.tone("sine", 150, 40, 0.18, 0.6, when);
      if (s === 4 || s === 12) { this.hiss("bandpass", 1900, 0.13, 0.42, when); this.tone("triangle", 210, 120, 0.1, 0.3, when); }
      if (s % 2 === 0 || this.heat > 1) this.hiss("highpass", 8000, 0.03, s % 4 === 2 ? 0.16 : 0.07, when);
      const b = root * 2 ** (bass[s] / 12);
      this.tone("sawtooth", b * 2, b * 2, 0.13, 0.22, when, 500 + this.heat * 500);
      if (this.heat >= 1 && (s === 0 || s === 6 || s === 10)) for (const n of [0, 7, 12]) this.tone("sawtooth", root * 8 * 2 ** (n / 12), root * 8 * 2 ** (n / 12), 0.12, 0.05, when, 2400);
      if (this.heat >= 2 && lead[s]) this.tone("square", root * 8 * 2 ** (lead[s] / 12), root * 8 * 2 ** (lead[s] / 12), 0.1, 0.05, when, 3600);
      this.step++;
      this.next += 60 / 152 / 4;
    }
  }
}
