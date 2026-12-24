/**
 * All audio is synthesised with the WebAudio API — no sample files, so there is
 * nothing to download and no third-party licence to track (see LICENSES.md).
 */
export class AudioSystem {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = true;
    this.volume = 0.5;
  }
  /** Must be called from a user gesture on iOS/Android. */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) { this.enabled = false; return; }
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      this._out = this.master;
    } catch { this.enabled = false; }
  }
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }
  _now() { return this.ctx.currentTime; }
  /**
   * Play something from a direction: `pan` -1 left .. 1 right. Sounds from
   * behind are duller, which is most of how ears tell front from back.
   */
  at(pan, behind, play) {
    if (!this.enabled || !this.ctx) return;
    const pool = this._pans ??= [];
    let n = pool[this._pi = ((this._pi ?? -1) + 1) % 12];
    if (!n) {
      const f = this.ctx.createBiquadFilter(); f.type = 'lowpass';
      const p = this.ctx.createStereoPanner?.();
      if (p) { f.connect(p); p.connect(this.master); } else f.connect(this.master);
      n = pool[this._pi] = { f, p };
    }
    if (n.p) n.p.pan.value = Math.max(-0.9, Math.min(0.9, pan));
    n.f.frequency.value = behind ? 1500 : 9000;
    this._out = n.f;
    try { play(this); } finally { this._out = this.master; }
  }
  /** A footfall: soft thud, `k` 0..1 loudness. */
  step(k = 1) {
    if (!this.enabled || !this.ctx) return;
    const src = this._noise(0.09), lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 520 + Math.random() * 160;
    src.connect(lp).connect(this._env(0.34 * k, 0.004, 0.08)).connect(this._out);
    src.start();
  }
  /** Sandstorm: one looping wind bed, faded by `k`. */
  wind(k) {
    if (!this.enabled || !this.ctx || (!this._wind && k <= 0)) return;
    if (!this._wind) {
      const len = this.ctx.sampleRate * 3, buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0, v = 0; i < len; i++) { v = v * 0.985 + (Math.random() * 2 - 1) * 0.06; d[i] = v * Math.min(1, i / 4000, (len - i) / 4000); }
      const src = this.ctx.createBufferSource(), g = this.ctx.createGain(); src.buffer = buf; src.loop = true; g.gain.value = 0;
      src.connect(g).connect(this.master); src.start(); this._wind = g;
    }
    this._wind.gain.value = k * 0.75;
  }
  /** Stone grinding on stone. */
  roar(distance = 0) { const k = Math.max(0.1, 1 - distance / 80); this._sweep(95, 42, 0.9, 'sawtooth', 0.3 * k); this._sweep(140, 60, 0.7, 'triangle', 0.25 * k); }
  /** The reward for a head shot: a clean, high ring. */
  headshot() { this._blip(1760, 0.16, 'triangle', 0.22); this._blip(2637, 0.22, 'sine', 0.12); }
  upgrade() { [523, 784, 1047].forEach((f, i) => setTimeout(() => this._blip(f, 0.16, 'triangle', 0.2), i * 65)); }

  _noise(duration = 0.15) {
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    return src;
  }
  _env(gainVal, attack, decay) {
    const gnode = this.ctx.createGain();
    const t = this._now();
    gnode.gain.setValueAtTime(0.0001, t);
    gnode.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainVal), t + attack);
    gnode.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    return gnode;
  }
  shot(weaponClass = 'rifle', distance = 0) {
    if (!this.enabled || !this.ctx) return;
    const atten = Math.max(0.08, 1 - distance / 90);
    const cfg = {
      rifle: { f: 180, decay: 0.13, gain: 0.35 },
      shotgun: { f: 110, decay: 0.26, gain: 0.5 },
      marksman: { f: 90, decay: 0.42, gain: 0.55 },
      smg: { f: 230, decay: 0.09, gain: 0.28 },
      dmr: { f: 120, decay: 0.3, gain: 0.48 },
      melee: { f: 400, decay: 0.09, gain: 0.25 },
    }[weaponClass] ?? { f: 180, decay: 0.13, gain: 0.35 };

    const n = this._noise(cfg.decay + 0.05);
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(3200, this._now());
    filt.frequency.exponentialRampToValueAtTime(400, this._now() + cfg.decay);
    const g = this._env(cfg.gain * atten, 0.004, cfg.decay);
    n.connect(filt).connect(g).connect(this._out);
    n.start();

    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(cfg.f, this._now());
    osc.frequency.exponentialRampToValueAtTime(cfg.f * 0.4, this._now() + cfg.decay);
    const og = this._env(cfg.gain * 0.5 * atten, 0.003, cfg.decay);
    osc.connect(og).connect(this._out);
    osc.start();
    osc.stop(this._now() + cfg.decay + 0.08);
  }
  hit(flesh = false) {
    if (!this.enabled || !this.ctx) return;
    const osc = this.ctx.createOscillator();
    osc.type = flesh ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(flesh ? 420 : 900, this._now());
    osc.frequency.exponentialRampToValueAtTime(flesh ? 160 : 300, this._now() + 0.09);
    const g = this._env(flesh ? 0.3 : 0.16, 0.002, 0.1);
    osc.connect(g).connect(this._out);
    osc.start(); osc.stop(this._now() + 0.16);
  }
  reload() { this._blip(320, 0.07, 'square', 0.16); setTimeout(() => this._blip(200, 0.09, 'square', 0.14), 180); }
  pickup() { this._blip(660, 0.09, 'sine', 0.2); setTimeout(() => this._blip(990, 0.1, 'sine', 0.18), 80); }
  heal() { this._blip(520, 0.2, 'sine', 0.2); setTimeout(() => this._blip(780, 0.25, 'sine', 0.18), 140); }
  hurt() { this._blip(150, 0.22, 'sawtooth', 0.22); }
  empty() { this._blip(1200, 0.04, 'square', 0.08); }
  zoneWarn() { this._blip(240, 0.4, 'triangle', 0.18); }
  victory() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this._blip(f, 0.32, 'triangle', 0.24), i * 150)); }
  defeat() { [392, 330, 262].forEach((f, i) => setTimeout(() => this._blip(f, 0.45, 'sine', 0.24), i * 200)); }
  /** Low boom with a noise crack; quieter with distance. */
  explosion(distance = 0) {
    if (!this.enabled || !this.ctx) return;
    const k = Math.max(0.15, 1 - distance / 60);
    const t = this._now();
    const src = this._noise(0.9);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(120, t + 0.8);
    const g = this._env(0.9 * k, 0.005, 0.85);
    src.connect(lp); lp.connect(g); g.connect(this._out);
    src.start(t); src.stop(t + 0.9);
    this._blip(55, 0.6, 'sine', 0.5 * k);
  }
  /** OCTA's powers and the falling star. */
  pulse() { this._sweep(300, 1500, 0.35, 'sine', 0.2); setTimeout(() => this._sweep(1500, 500, 0.5, 'sine', 0.1), 180); }
  shield() { this._sweep(180, 520, 0.45, 'triangle', 0.24); }
  leap() { this._sweep(220, 900, 0.22, 'sawtooth', 0.1); }
  slide() { this._sweep(900, 240, 0.4, 'triangle', 0.1); }
  climb() { this._blip(190, 0.09, 'triangle', 0.22); setTimeout(() => this._blip(260, 0.08, 'triangle', 0.18), 150); }
  starFall(seconds = 7) { this._sweep(2400, 260, seconds, 'sine', 0.07); }
  starTake() { [784, 988, 1175, 1568].forEach((f, i) => setTimeout(() => this._blip(f, 0.28, 'triangle', 0.18), i * 70)); }
  _sweep(from, to, dur, type, gain) {
    if (!this.enabled || !this.ctx) return;
    const t = this._now(), o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.06, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this._out);
    o.start(t); o.stop(t + dur + 0.02);
  }
  tick(distance = 0) { if (distance < 25) this._blip(1800, 0.03, 'square', 0.06 * (1 - distance / 25)); }
  throwGrenade() { this._blip(420, 0.06, 'triangle', 0.12); }
  _blip(freq, dur, type = 'sine', gain = 0.2) {
    if (!this.enabled || !this.ctx) return;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const g = this._env(gain, 0.006, dur);
    osc.connect(g).connect(this._out);
    osc.start(); osc.stop(this._now() + dur + 0.06);
  }
}
