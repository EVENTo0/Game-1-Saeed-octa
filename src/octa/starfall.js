/**
 * Starfall, the event the game is named for. Every so often a star drops
 * inside the safe zone: a warning marks where, it lands with a shockwave, and
 * the first to touch it, player or rival, takes it. Pure state machine.
 * States: 'idle' -> 'falling' -> 'landed' -> 'idle'.
 */
export const STARFALL = {
  first: 28,             // seconds after touchdown
  every: 50,             // seconds between one star ending and the next falling
  fallTime: 7,           // warning time
  life: 55,              // seconds it stays before fading
  height: 150, slant: 70,  // where it enters the sky, relative to the landing point
  minDist: 28, maxDist: 75,  // from the player, so it is always worth a run
  grab: 2.3,
  blast: { radius: 6, maxDamage: 55, minDamage: 10 },
};

export class Starfall {
  constructor(cfg = STARFALL) { this.cfg = cfg; this.reset(); }
  reset(first = this.cfg.first) {
    this.state = 'idle';
    this.timer = first;
    this.pos = { x: 0, y: 0, z: 0 };       // the star itself
    this.target = { x: 0, y: 0, z: 0 };    // where it lands
    this.angle = 0;
    this.count = 0;
  }
  get active() { return this.state !== 'idle'; }

  /** A landing point near the player, inside the zone, that `isClear` accepts. */
  choose(player, zone, isClear, rng) {
    const { minDist, maxDist } = this.cfg;
    for (let i = 0; i < 40; i++) {
      const a = rng() * Math.PI * 2;
      const d = Math.min(minDist + rng() * (maxDist - minDist), zone.radius * 1.1);
      const x = player.x + Math.cos(a) * d, z = player.z + Math.sin(a) * d;
      if (Math.hypot(x - zone.center.x, z - zone.center.z) > zone.radius * 0.85) continue;
      if (isClear(x, z)) return { x, y: 0, z };
    }
    return null;
  }

  /** @returns {'incoming'|'landed'|'faded'|null} the event on the frame it happens */
  update(dt, { player, zone, isClear, rng = Math.random }) {
    this.timer -= dt;
    if (this.state === 'idle') {
      if (this.timer > 0) return null;
      const t = this.choose(player, zone, isClear, rng);
      if (!t) { this.timer = 5; return null; }        // nowhere sensible: try again shortly
      this.target = t;
      this.angle = rng() * Math.PI * 2;
      this.state = 'falling';
      this.timer = this.cfg.fallTime;
      this.count += 1;
      this._place();
      return 'incoming';
    }
    if (this.state === 'falling') {
      if (this.timer <= 0) {
        this.state = 'landed';
        this.timer = this.cfg.life;
        this.pos = { ...this.target };
        return 'landed';
      }
      this._place();
      return null;
    }
    if (this.timer <= 0) { this._end(); return 'faded'; }
    return null;
  }
  _place() {
    // slow at first, then a rush: the eye has time to find it
    const k = Math.max(0, this.timer / this.cfg.fallTime) ** 0.8;
    this.pos.x = this.target.x + Math.cos(this.angle) * this.cfg.slant * k;
    this.pos.z = this.target.z + Math.sin(this.angle) * this.cfg.slant * k;
    this.pos.y = this.target.y + this.cfg.height * k;
  }
  _end() { this.state = 'idle'; this.timer = this.cfg.every; }

  /** Can someone at `p` take it now? */
  inReach(p) {
    return this.state === 'landed' && Math.abs(p.y - this.pos.y) < 2.5
      && Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < this.cfg.grab;
  }
  take() { if (this.state !== 'landed') return false; this._end(); return true; }
}
