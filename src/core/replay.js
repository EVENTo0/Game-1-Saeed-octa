import { segmentBlocked } from '../world/collision.js';

export const TAPE = { rate: 20, seconds: 2.2, speed: 0.65, tail: 0.75, wait: 0.55 };

/**
 * The last elimination, seen again from the side. While a match runs, a short
 * loop of where everyone stood is kept: a few numbers a frame, no pictures. On
 * a win it is played back through the live models. The simulation is over by
 * then, so borrowing the actors is safe; they are put back exactly as they were.
 */
export class Replay {
  constructor(game) { this.game = game; this.reset(); }
  reset() {
    if (this.on) this._restore();
    this.frames = []; this.victim = null; this._t = 0; this._next = 0; this.on = false; this.done = false; this.wait = TAPE.wait; this._shots = []; this.byPlayer = false; this.last = false; this._force = false;
  }
  get length() { return this.frames.length ? this.frames[this.frames.length - 1].t - this.frames[0].t : 0; }
  /** Is there something worth showing? Only Saeed's own last shot. */
  get ready() { return !!this.victim && !this.done && this.enabled !== false && this.length > 1 && this.byPlayer; }

  shot(from, to) { if (!this.on) this._shots.push([{ x: from.x, y: from.y, z: from.z }, { x: to.x, y: to.y, z: to.z }]); }
  _snap(a) { return [a.pos.x, a.pos.y, a.pos.z, a.yaw, a.vel?.x ?? 0, a.vel?.z ?? 0, a.alive, a.pitch ?? 0, a.aiming ?? false, a.crouching ?? false, a.speed ?? 0, a.grounded ?? true, a.foe ?? null, a.moving ?? false]; }
  record(dt) {
    const g = this.game;
    this._t += dt;
    if (this._t < this._next && !this._force) return;
    this._next = this._t + 1 / TAPE.rate; this._force = false;
    this.frames.push({ t: this._t, p: this._snap(g.player), b: g.bots.map((b) => this._snap(b)), shots: this._shots });
    this._shots = [];
    while (this.frames.length > 2 && this._t - this.frames[0].t > TAPE.seconds) this.frames.shift();
  }

  /** Called once a frame before drawing. @returns {boolean} is the replay on screen? */
  step(dt) {
    const g = this.game;
    if (g.state === 'playing') { this.record(dt); return false; }
    if (g.state !== 'won') { if (this.on) this.stop(); return false; }
    if (!this.on) {
      if (!this.ready) return false;
      if (this.last !== true) { this._force = true; this._t += 0.05; this.record(0); this.last = true; }          // the frame it happened on
      this.wait -= dt;
      if (this.wait > 0) return false;
      this._begin();
    }
    this.at += dt * TAPE.speed;
    if (this.at > this.length + TAPE.tail) { this.stop(); return false; }
    this._apply(this.at);
    return true;
  }
  _begin() {
    const g = this.game;
    this.on = true; this.at = 0; this.fired = 0;
    this.saved = [g.player, ...g.bots].map((a) => ({ a, s: this._snap(a), hp: a.health.alive, vel: { ...a.vel } }));
    const i = g.bots.indexOf(this.victim); g.resetBotPose(i); g.resetPlayerPose();
    // stand beside the victim, on whichever side has a clear view of both
    const end = this.frames[this.frames.length - 1], v = end.b[i], p = end.p, dx = v[0] - p[0], dz = v[2] - p[2], d = Math.hypot(dx, dz) || 1;
    this.focus = [p, v];
    this.eye = null;
    for (const [back, side] of [[2.2, 3.2], [2.2, -3.2], [0.5, 2.4], [0.5, -2.4], [-1.5, 2.2], [-1.5, -2.2]]) {
      const e = { x: v[0] + dx / d * back - dz / d * side, y: v[1] + 1.7, z: v[2] + dz / d * back + dx / d * side };
      if (!segmentBlocked(e.x, e.z, e.y, v[0], v[2], v[1] + 1.2, g.colliders) && !segmentBlocked(e.x, e.z, e.y, p[0], p[2], p[1] + 1.5, g.colliders)) { this.eye = e; break; }
    }
    this.eye ??= { x: v[0] + 1.5, y: v[1] + 4.5, z: v[2] + 1.5 };
    g.events.emit('replay:start');
  }
  _apply(at) {
    const g = this.game, f = this.frames, t = f[0].t + Math.min(at, this.length);
    let i = 0; while (i < f.length - 2 && f[i + 1].t <= t) i++;
    const a = f[i], b = f[Math.min(i + 1, f.length - 1)], k = b.t > a.t ? Math.min(1, (t - a.t) / (b.t - a.t)) : 1;
    const put = (o, x, y) => {
      const turn = Math.atan2(Math.sin(y[3] - x[3]), Math.cos(y[3] - x[3]));
      o.pos.x = x[0] + (y[0] - x[0]) * k; o.pos.y = x[1] + (y[1] - x[1]) * k; o.pos.z = x[2] + (y[2] - x[2]) * k; o.yaw = x[3] + turn * k;
      const over = at > this.length;                 // everyone stands still for the tail
      o.vel.x = over ? 0 : y[4]; o.vel.z = over ? 0 : y[5]; o.health.alive = k > 0.6 ? y[6] : x[6];
      if ('pitch' in o) o.pitch = y[7]; if (o === g.player) { o.aiming = y[8]; o.crouching = y[9]; o.speed = over ? 0 : y[10]; o.grounded = y[11]; } else { o.foe = y[12]; o.moving = !over && y[13]; }
    };
    put(g.player, a.p, b.p); g.bots.forEach((o, n) => put(o, a.b[n], b.b[n]));
    const upTo = k >= 0.5 ? i + 1 : i;               // the last frame holds the shot that matters
    while (this.fired <= Math.min(upTo, f.length - 1)) { for (const [from, to] of f[this.fired].shots) { g.effects.tracer(from, to, true); g.effects.impact(to, false); } this.fired++; }
  }
  camera(cam) {
    const [p, v] = this.focus, k = Math.min(1, this.at / (this.length + TAPE.tail)), e = this.eye;
    // drift slowly, and settle from the pair onto the one who falls
    cam.position.set(e.x + (p[0] - v[0]) * 0.03 * k, e.y - 0.35 * k, e.z + (p[2] - v[2]) * 0.03 * k);
    cam.fov = 52 - 10 * k; cam.updateProjectionMatrix();
    const w = 0.35 * (1 - k);
    cam.lookAt(v[0] + (p[0] - v[0]) * w, v[1] + 1.1, v[2] + (p[2] - v[2]) * w);
  }
  _restore() {
    for (const { a, s, hp, vel } of this.saved ?? []) {
      a.pos.x = s[0]; a.pos.y = s[1]; a.pos.z = s[2]; a.yaw = s[3]; a.vel.x = vel.x; a.vel.z = vel.z; a.health.alive = hp;
      if ('pitch' in a) a.pitch = s[7];
      if (a === this.game.player) { a.aiming = s[8]; a.crouching = s[9]; a.speed = s[10]; a.grounded = s[11]; } else { a.foe = s[12]; a.moving = s[13]; }
    }
    this.saved = null; this.on = false;
  }
  stop() { if (!this.on) { this.done = true; return; } this._restore(); this.done = true; this.last = false; this.game.replay = false; this.game.events.emit('replay:end'); }
}
