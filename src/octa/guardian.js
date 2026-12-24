import { Health } from '../combat/damage.js';
import { resolveXZ, segmentBlocked } from '../world/collision.js';

export const GUARD = {
  at: 55, health: 780, wake: 24, leash: 42, speed: 2.7, turn: 2.2, radius: 1.5, height: 4.8, chest: 2.9,
  slam: { reach: 5, radius: 6.4, damage: 48, windup: 1.15, rest: 2.1 },
  boulder: { min: 9, max: 38, radius: 3.6, damage: 34, windup: 0.9, flight: 1.35, rest: 1.8 },
};
/** Shots chip stone; the glowing core is where it hurts, most of all while it is off balance. */
export const CORE = 2.2, STONE = 0.55, STUNNED = 1.4;

/**
 * The Sand Guardian: a stone giant asleep on a hoard. Every blow is announced,
 * so it is beaten by reading it, not by out-damaging it. Pure simulation: it
 * reports what happened and never touches the game directly.
 *
 * States: absent -> asleep -> walk <-> slam / boulder -> rest -> ... -> dead
 */
export class Guardian {
  constructor() { this.id = 'guardian'; this.name = 'Guardian'; this.health = new Health(GUARD.health); this.reset(); }
  reset() {
    this.state = 'absent'; this.t = 0; this.yaw = 0; this.speed = 0; this.rock = null; this.mark = null;
    this.pos = { x: 0, y: 0, z: 0 }; this.home = { x: 0, z: 0 }; this.health.reset(); this.byPlayer = 0; this.lastKnown = null; this.rival = null;
  }
  get alive() { return this.health.alive && this.state !== 'absent'; }
  get awake() { return this.alive && this.state !== 'asleep'; }
  get chest() { return { x: this.pos.x, y: this.pos.y + GUARD.chest, z: this.pos.z }; }
  /** The core sits on the front of the chest and turns with the body. */
  get core() { return { x: this.pos.x - Math.sin(this.yaw) * 1.0, y: this.pos.y + 3.05, z: this.pos.z - Math.cos(this.yaw) * 1.0 }; }

  appear(p) { this.reset(); this.pos = { x: p.x, y: 0, z: p.z }; this.home = { ...p }; this.state = 'asleep'; }

  /** What a bullet can meet. The core is tested with the rest, nearest wins. */
  target() {
    const c = this.chest, p = this.pos;
    return { id: this.id, alive: true, center: this.core, radius: 1, spheres: [
      { ...this.core, r: 0.5, zone: 'core' }, { x: c.x, y: c.y, z: c.z, r: 1.15, zone: 'stone' },
      { x: p.x, y: 1.5, z: p.z, r: 0.95, zone: 'stone' }, { x: p.x, y: 0.7, z: p.z, r: 0.85, zone: 'stone' }, { x: p.x, y: 4.45, z: p.z, r: 0.5, zone: 'stone' },
    ] };
  }
  hurt(amount, zone, byPlayer = false, t = 0) {
    if (!this.alive) return 0;
    const dealt = this.health.damage(amount * (zone === 'core' ? CORE : zone === 'stone' ? STONE : 1) * (this.state === 'rest' ? STUNNED : 1), t);
    if (byPlayer) this.byPlayer += dealt;
    if (this.state === 'asleep') { this.state = 'walk'; this.t = 0; this.woken = true; }
    if (!this.health.alive) { this.state = 'dead'; this.t = 0; this.woken = false; this.rock = this.mark = null; }
    return dealt;
  }

  /**
   * @param {{prey:Array<{pos:object}>, colliders:Array}} ctx everyone it may go for
   * @returns {Array<{type:string, pos?:object, radius?:number, damage?:number}>}
   */
  update(dt, { prey, colliders }) {
    const ev = [], G = GUARD;
    this.t += dt; this.speed = 0;
    if (this.woken) { this.woken = false; ev.push({ type: 'wake' }); }
    if (this.rock) {
      const r = this.rock; r.t += dt;
      const k = Math.min(1, r.t / G.boulder.flight);
      r.pos = { x: r.from.x + (r.to.x - r.from.x) * k, y: r.from.y * (1 - k) + Math.sin(k * Math.PI) * 5, z: r.from.z + (r.to.z - r.from.z) * k };
      if (k >= 1) { ev.push({ type: 'impact', pos: { ...r.to, y: 0 }, radius: G.boulder.radius, damage: G.boulder.damage }); this.rock = null; }
    }
    if (!this.alive) return ev;
    let foe = null, fd = Infinity;
    for (const q of prey) {
      const d = Math.hypot(q.pos.x - this.pos.x, q.pos.z - this.pos.z);
      if (d < fd && Math.hypot(q.pos.x - this.home.x, q.pos.z - this.home.z) < G.leash) { fd = d; foe = q; }
    }
    if (this.state === 'asleep') {
      if (foe && fd < G.wake * 0.5) { this.state = 'walk'; this.t = 0; ev.push({ type: 'wake' }); }
      return ev;
    }
    const face = (x, z) => {
      const want = Math.atan2(-(x - this.pos.x), -(z - this.pos.z));
      const d = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
      this.yaw += Math.max(-G.turn * dt, Math.min(G.turn * dt, d));
      return Math.abs(d);
    };
    if (this.state === 'walk') {
      const to = foe ? foe.pos : this.home, d = Math.hypot(to.x - this.pos.x, to.z - this.pos.z);
      const off = d > 0.5 ? face(to.x, to.z) : 0;
      if (foe && fd < G.slam.reach && off < 0.6) { this._to('slam'); this.mark = { x: this.pos.x, z: this.pos.z, r: G.slam.radius, time: G.slam.windup }; ev.push({ type: 'windup' }); return ev; }
      if (foe && this.t > 2.2 && fd > G.boulder.min && fd < G.boulder.max && off < 0.35
        && !segmentBlocked(this.pos.x, this.pos.z, 3.4, foe.pos.x, foe.pos.z, foe.pos.y + 1.2, colliders)) {
        this._to('boulder'); this.mark = { x: foe.pos.x, z: foe.pos.z, r: G.boulder.radius, time: G.boulder.windup + G.boulder.flight }; ev.push({ type: 'windup' }); return ev;
      }
      if (d > (foe ? G.slam.reach * 0.7 : 1)) {
        this.speed = G.speed;
        this.pos.x -= Math.sin(this.yaw) * G.speed * dt; this.pos.z -= Math.cos(this.yaw) * G.speed * dt;
        resolveXZ(this.pos, G.radius, colliders, 0, G.height, 0.6);
      }
    } else if (this.state === 'slam') {
      if (this.t >= G.slam.windup) { ev.push({ type: 'impact', pos: { ...this.pos }, radius: G.slam.radius, damage: G.slam.damage, slam: true }); this.mark = null; this._to('rest', G.slam.rest); }
    } else if (this.state === 'boulder') {
      face(this.mark.x, this.mark.z);
      if (this.t >= G.boulder.windup) { this.rock = { t: 0, from: { x: this.pos.x, y: 4.6, z: this.pos.z }, to: { x: this.mark.x, z: this.mark.z }, pos: { x: this.pos.x, y: 4.6, z: this.pos.z } }; this._to('rest', G.boulder.rest); }
    } else if (this.state === 'rest' && this.t >= this.rest) { this.mark = null; this._to('walk'); }
    return ev;
  }
  _to(state, rest = 0) { this.state = state; this.t = 0; this.rest = rest; }
}
