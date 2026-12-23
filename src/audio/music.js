/**
 * Generative score, no samples: a plucked line in Hijaz over a low drone, with
 * hand percussion that comes in when things heat up. `bar()` is pure (which
 * notes, when) and tested; `Music` schedules it on the WebAudio clock.
 */
const HIJAZ = [0, 1, 4, 5, 7, 8, 10];           // D Eb F# G A Bb C
const ROOT = 146.83;                             // D3
export const SCENES = {
  lobby: { bpm: 84, density: 0.5, drums: 0, octave: 1 },
  calm: { bpm: 84, density: 0.26, drums: 0.25, octave: 0 },
  fight: { bpm: 112, density: 0.55, drums: 1, octave: 0 },
};
export const freq = (degree) => {
  const o = Math.floor(degree / HIJAZ.length), i = ((degree % HIJAZ.length) + HIJAZ.length) % HIJAZ.length;
  return ROOT * 2 ** (o + HIJAZ[i] / 12);
};

/** One 16-step bar for a scene. `last` is the previous melody degree. */
export function bar(scene, rng, last = 7) {
  const S = SCENES[scene], notes = [], hits = [];
  let deg = last;
  for (let s = 0; s < 16; s++) {
    const strong = s % 4 === 0;
    if (rng() < S.density * (strong ? 1.5 : 0.75)) {
      deg = Math.max(2, Math.min(15, deg + Math.round((rng() - 0.5) * 4.4)));   // stepwise, stays in range
      notes.push({ step: s, degree: deg + S.octave * 2, vel: strong ? 1 : 0.65 });
    }
    // maqsum: dum tek . tek dum . tek .
    const pat = 'D.T...T.D...T...'[s];
    if (S.drums && pat !== '.' && (S.drums >= 1 || pat === 'D')) hits.push({ step: s, kind: pat, vel: S.drums });
    else if (S.drums >= 1 && rng() < 0.18) hits.push({ step: s, kind: 'T', vel: 0.35 });
  }
  return { notes, hits, last: deg, stepTime: 60 / S.bpm / 4 };
}

export class Music {
  constructor(audio, rng = Math.random) {
    this.audio = audio; this.rng = rng;
    this.volume = 0.5; this.scene = null; this.gain = null; this.at = 0; this.last = 7;
  }
  setVolume(v) { this.volume = v; if (this.gain) this.gain.gain.setTargetAtTime(v * 0.5, this.audio.ctx.currentTime, 0.2); }
  set(scene) { this.scene = SCENES[scene] ? scene : null; }
  /** Call every frame: queues the next bar just before it is due. */
  update() {
    const ctx = this.audio.ctx;
    if (!ctx || ctx.state !== 'running' || !this.scene || this.volume <= 0) { this.at = 0; return; }
    if (!this.gain) { this.gain = ctx.createGain(); this.gain.gain.value = this.volume * 0.5; this.gain.connect(this.audio.master); }
    if (this.at > ctx.currentTime + 0.35) return;
    if (this.at < ctx.currentTime) this.at = ctx.currentTime + 0.06;
    const b = bar(this.scene, this.rng, this.last);
    this.last = b.last;
    for (const n of b.notes) this._pluck(this.at + n.step * b.stepTime, freq(n.degree), n.vel);
    for (const h of b.hits) this._drum(this.at + h.step * b.stepTime, h.kind, h.vel);
    this._drone(this.at, b.stepTime * 16);
    this.at += b.stepTime * 16;
  }
  _voice(t, dur, peak, attack = 0.005) {
    const g = this.audio.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(this.gain);
    return g;
  }
  _pluck(t, f, vel) {
    const ctx = this.audio.ctx, g = this._voice(t, 0.9, 0.16 * vel);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(f * 7, t); lp.frequency.exponentialRampToValueAtTime(f * 1.4, t + 0.5);
    lp.connect(g);
    for (const [type, k, d] of [['sawtooth', 1, 0], ['triangle', 2, 4]]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f * k; o.detune.value = d;
      o.connect(lp); o.start(t); o.stop(t + 0.95);
    }
  }
  _drum(t, kind, vel) {
    const ctx = this.audio.ctx, low = kind === 'D';
    const g = this._voice(t, low ? 0.28 : 0.09, (low ? 0.5 : 0.16) * vel, 0.003);
    const o = ctx.createOscillator(); o.type = low ? 'sine' : 'triangle';
    o.frequency.setValueAtTime(low ? 130 : 420, t); o.frequency.exponentialRampToValueAtTime(low ? 52 : 260, t + 0.1);
    o.connect(g); o.start(t); o.stop(t + 0.3);
  }
  _drone(t, dur) {
    const ctx = this.audio.ctx, g = this._voice(t, dur + 0.5, 0.09, dur * 0.35);
    for (const f of [ROOT / 2, ROOT * 0.75]) {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      o.connect(g); o.start(t); o.stop(t + dur + 0.55);
    }
  }
}
