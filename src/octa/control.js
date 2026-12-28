import { Clash, CLASH } from './clash.js';

export const CONTROL = { ...CLASH, duration: 240, target: 60, hill: 7.5, move: 42, first: 6 };

/**
 * Control: one lit circle that moves round the arena. Alone inside it you earn
 * a point a second; share it and nobody does. Eliminations are worth nothing
 * by themselves, which is the whole idea: clear the circle, then stay. Pure.
 */
export class Control extends Clash {
  constructor(ids, spots, rng = Math.random, cfg = CONTROL) {
    super(ids, cfg);
    this.control = true; this.spots = spots; this.rng = rng;
    this.hill = null; this.left = cfg.first; this.holder = null; this.contested = false;
  }
  /** Eliminations do not score here. */
  onDeath(id) { return super.onDeath(id, null); }
  _next() {
    const far = this.spots.filter((s) => !this.hill || Math.hypot(s.x - this.hill.x, s.z - this.hill.z) > 18);
    const from = far.length ? far : this.spots;
    this.hill = { ...from[Math.floor(this.rng() * from.length)] }; this.left = this.cfg.move; this.moved = true;
  }
  inside(p) { return !!this.hill && Math.hypot(p.x - this.hill.x, p.z - this.hill.z) < this.cfg.hill && (p.y ?? 0) < 6; }
  /** @param {string[]} inside ids standing in the circle */
  update(dt, inside = []) {
    const back = super.update(dt);
    if (this.over) return back;
    this.moved = false;
    this.left -= dt;
    if (this.left <= 0) this._next();
    this.contested = inside.length > 1; this.holder = inside.length === 1 ? inside[0] : null;
    if (this.hill && this.holder && this.scores.has(this.holder)) this.scores.set(this.holder, Math.min(this.cfg.target, this.scores.get(this.holder) + dt));
    return back;
  }
}
