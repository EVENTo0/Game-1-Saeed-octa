import { Quaternion, Vector3, Matrix4 } from 'three';
import { BODY } from './humanoid.js';

/**
 * Animation state machine.
 *
 * Gameplay only ever calls `play(state)` and `update(dt, ctx)`. Poses are
 * procedural: every state sets targets and the body eases toward them, the legs
 * run a stride cycle whose phase follows ground speed (feet do not skate), and
 * both hands are solved onto the weapon, so the gun is always really held.
 */
export const AnimState = {
  IDLE: 'Idle', WALK: 'Walk', RUN: 'Run', JUMP: 'Jump', CROUCH: 'Crouch',
  AIM: 'Aim', FIRE: 'Fire', RELOAD: 'Reload', HIT: 'Hit', DEATH: 'Death',
  VICTORY: 'Victory', SLIDE: 'Slide', CLIMB: 'Climb', DOWNED: 'Downed',
  FALL: 'Fall', CHUTE: 'Chute', SIT: 'Sit',
};

/** One-shot states cannot be interrupted until their duration elapses. */
const ONE_SHOT = { [AnimState.FIRE]: 0.12, [AnimState.HIT]: 0.25, [AnimState.RELOAD]: 0 };
/** States that must show at once, even over a half-finished reload or flinch. */
const URGENT = new Set([AnimState.DEATH, AnimState.DOWNED, AnimState.SLIDE, AnimState.CLIMB]);

const DOWN = new Vector3(0, -1, 0);
const _s = new Vector3(), _t = new Vector3(), _e = new Vector3(), _d = new Vector3(), _p = new Vector3();
const _q = new Quaternion(), _q2 = new Quaternion(), _inv = new Quaternion(), _m = new Matrix4();
const GRIP = new Vector3(0, -0.085, -0.03), FORE = new Vector3(0, -0.035, 0.27);
const POLE_R = new Vector3(-0.75, -0.8, -0.35).normalize(), POLE_L = new Vector3(0.55, -0.95, 0).normalize();

/** Two-bone reach: rotate `arm` and `fore` so the hand lands on `target` (spine space). */
function reach(arm, fore, target, pole, weight) {
  const a = BODY.upperArm, b = BODY.foreArm;
  _s.copy(arm.position);
  _d.copy(target).sub(_s);
  const L = Math.min(a + b - 0.004, Math.max(0.06, _d.length()));
  _d.normalize();
  const cos = Math.min(1, Math.max(-1, (a * a + L * L - b * b) / (2 * a * L)));
  _p.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize();
  _e.copy(_d).multiplyScalar(a * cos).addScaledVector(_p, a * Math.sqrt(1 - cos * cos));   // elbow, from the shoulder
  _t.copy(_d).multiplyScalar(L).sub(_e).normalize();                                       // forearm direction
  _q.setFromUnitVectors(DOWN, _e.normalize());
  _inv.copy(_q).invert();
  _q2.setFromUnitVectors(DOWN, _t.applyQuaternion(_inv));
  arm.quaternion.slerp(_q, weight);
  fore.quaternion.slerp(_q2, weight);
}

const rest = () => ({
  drop: 0, lean: 0, back: 0, twist: 0,          // hips lower, spine forward, whole body tipped, chest turned
  thL: 0, knL: 0.06, thR: 0, knR: 0.06, splay: 0.03,
  aRx: 0.1, aRz: -0.1, eR: -0.25, aLx: 0.1, aLz: 0.1, eL: -0.25,   // free arms
  hold: 0, wx: -0.19, wy: 0.37, wz: 0.19, wp: 0.3, wyaw: 0.6, wr: 0, mag: 0,
  gait: 1, plant: 1, look: 0,
});

export class ProceduralAnimator {
  constructor(rig) {
    this.rig = rig;
    this.state = AnimState.IDLE;
    this.prev = AnimState.IDLE;
    this.time = 0;
    this.oneShot = 0;
    this.recoil = 0;
    this.phase = 0;
    this.stride = 0;
    this.hipYaw = 0;
    this.pose = rest();
    this._fresh = true;
    rig?.hips?.rotation.set(0, 0, 0);
  }
  play(state, duration = null) {
    if (state === this.state) return false;
    if (this.oneShot > 0 && !URGENT.has(state)) return false;
    if (this.state === AnimState.DEATH && state !== AnimState.IDLE) return false;
    this.prev = this.state;
    this.state = state;
    this.time = 0;
    this.oneShot = duration ?? ONE_SHOT[state] ?? 0;
    if (state === AnimState.FIRE) this.recoil = 1;
    return true;
  }
  /** Explicitly clear a long one-shot (reload finished early, revive, restart). */
  release() { this.oneShot = 0; }

  /** The pose this state asks for, before easing. */
  _target(ctx) {
    const S = AnimState, st = this.state, P = rest(), t = this.time;
    const pitch = ctx.pitch ?? 0, armed = !!ctx.armed;
    const speed = ctx.speed ?? 0, run = Math.min(1, Math.max(0, (speed - 4.4) / 2.4));
    const aimHold = () => {
      Object.assign(P, { hold: 1, twist: -0.62, wx: -0.225, wy: 0.53, wz: 0.17, wp: -pitch, wyaw: 0.62, look: 0.62, lean: P.lean + 0.06 });
    };
    if (armed) P.hold = 1;
    P.lean = 0.03 + Math.min(speed / 34, 0.2);
    if (armed) {
      P.twist = -0.2; P.look = 0.2;
      if (run > 0) {                       // high port: the rifle rides across the chest
        P.wx = -0.19 + 0.05 * run; P.wz = 0.19 + 0.04 * run;
        P.wp = 0.3 - 1.05 * run; P.wyaw = 0.6 + 0.35 * run;
      }
    } else { P.eR = P.eL = -0.25 - run * 1.1; }

    if (st === S.AIM || st === S.FIRE || (ctx.aiming && st !== S.RELOAD)) aimHold();
    switch (st) {
      case S.CROUCH:
        Object.assign(P, { thL: -1.32, knL: 1.86, thR: -0.32, knR: 1.72, gait: 0.55, lean: 0.2, splay: 0.1 });
        if (ctx.aiming) aimHold();
        break;
      case S.RELOAD: {
        const k = Math.sin(Math.min(1, t / 0.9) * Math.PI);
        Object.assign(P, { hold: 1, twist: -0.3, look: 0.25, wx: -0.09, wy: 0.42, wz: 0.23, wp: -0.35, wyaw: 0.6, wr: 0.45, mag: 0.35 + 0.65 * Math.abs(k) });
        break;
      }
      case S.JUMP:
        Object.assign(P, { thL: -0.95, knL: 1.25, thR: -0.1, knR: 0.8, gait: 0, plant: 0, lean: 0.12 });
        break;
      case S.SLIDE:
        aimHold();
        Object.assign(P, { drop: 0.6, back: -0.62, lean: 0.18, thL: -0.98, knL: 0.16, thR: -0.72, knR: 1.75, gait: 0, plant: 0, splay: 0.12, look: 0.5 });
        break;
      case S.CLIMB:
        Object.assign(P, { hold: 0, thL: -1.45, knL: 1.6, thR: 0.1, knR: 0.5, gait: 0, plant: 0, lean: 0.35, aRx: -2.3, aLx: -2.5, eR: -0.7, eL: -0.6 });
        break;
      case S.FALL:
        Object.assign(P, { hold: 0, back: 1.28, drop: 0, thL: 0.12, knL: 0.55, thR: 0.12, knR: 0.55, splay: 0.3, gait: 0, plant: 0, aRx: -0.5, aLx: -0.5, aRz: -1.5, aLz: 1.5, eR: -0.7, eL: -0.7, lean: -0.3 });
        break;
      case S.CHUTE:
        Object.assign(P, { hold: 0, thL: -0.35, knL: 0.5, thR: -0.2, knR: 0.42, gait: 0, plant: 0, aRx: -2.75, aLx: -2.75, aRz: -0.3, aLz: 0.3, eR: -0.25, eL: -0.25 });
        break;
      case S.SIT:
        Object.assign(P, { hold: 0, drop: 0.36, thL: -1.42, knL: 1.3, thR: -1.42, knR: 1.3, splay: 0.12, gait: 0, plant: 0, aRx: -1.15, aLx: -1.15, eR: -0.35, eL: -0.35, lean: -0.08 });
        break;
      case S.DOWNED: {
        const k = speed > 0.2 ? Math.sin(t * 6) : 0;
        Object.assign(P, { hold: 0, drop: 0.62, back: 1.2, lean: -0.42, thL: 0.05 - k * 0.5, knL: 0.9 + k * 0.5, thR: 0.05 + k * 0.5, knR: 0.9 - k * 0.5, splay: 0.2, gait: 0, plant: 0,
          aRx: -1.9 + k * 0.5, aLx: -1.9 - k * 0.5, aRz: -0.3, aLz: 0.3, eR: -0.9, eL: -0.9 });
        break;
      }
      case S.VICTORY: {
        const k = Math.sin(t * 5);
        if (ctx.pose === 'salute') { Object.assign(P, { hold: 0, gait: 0, lean: -0.04, aRx: -1.75, aRz: -0.75, eR: -2.05, aLx: 0.05, aLz: 0.12, eL: -0.1, look: 0 }); break; }
        if (ctx.pose === 'flex') { Object.assign(P, { hold: 0, gait: 0, lean: -0.1, aRx: -0.35, aLx: -0.35, aRz: -1.6, aLz: 1.6, eR: -1.9 - k * 0.22, eL: -1.9 - k * 0.22, splay: 0.14, thL: -0.12, knL: 0.24, thR: -0.12, knR: 0.24 }); break; }
        if (ctx.pose === 'ayyala') {            // swaying in line, stick arm rising and falling with the drum
          const b = Math.sin(t * 3.2);
          Object.assign(P, { hold: 0, gait: 0, lean: 0.12 + b * 0.12, twist: Math.sin(t * 1.6) * 0.3, look: -Math.sin(t * 1.6) * 0.25, aRx: -1.7 + b * 0.55, aRz: -0.25, eR: -0.55, aLx: -0.35, aLz: 0.35, eL: -1.2, thL: -0.12 - b * 0.1, knL: 0.26 + b * 0.16, thR: -0.12 + b * 0.1, knR: 0.26 - b * 0.16 });
          break;
        }
        Object.assign(P, { hold: 0, aRx: -2.75 + k * 0.22, aLx: -2.75 - k * 0.22, aRz: -0.35, aLz: 0.35, eR: -0.4, eL: -0.4, gait: 0, knL: 0.2 + k * 0.14, knR: 0.2 + k * 0.14, thL: -0.1 - k * 0.07, thR: -0.1 - k * 0.07 });
        break;
      }
      case S.DEATH:
        Object.assign(P, { hold: 0, drop: 0.78, back: -1.5, lean: -0.05, thL: -0.35, knL: 0.55, thR: 0.05, knR: 0.12, splay: 0.22, gait: 0, plant: 0, aRx: -0.4, aLx: -0.25, aRz: -1.15, aLz: 0.95, eR: -0.5, eL: -0.35 });
        break;
      default:
    }
    return P;
  }

  update(dt, ctx = {}) {
    this.time += dt;
    if (this.oneShot > 0) {
      this.oneShot = Math.max(0, this.oneShot - dt);
      if (this.oneShot === 0) this.state = ctx.fallback ?? AnimState.IDLE;
    }
    this.recoil = Math.max(0, this.recoil - dt * 7);
    const r = this.rig;
    if (!r?.hips) return;
    const P = this.pose, T = this._target(ctx);
    const st = this.state;
    const rate = st === AnimState.DEATH ? 7 : st === AnimState.SLIDE || st === AnimState.CLIMB ? 18 : 13;
    const k = this._fresh ? 1 : 1 - Math.exp(-rate * dt);
    // the barrel must track the thumb, not trail behind it
    const quick = this._fresh ? 1 : 1 - Math.exp(-26 * dt);
    this._fresh = false;
    for (const key in P) P[key] += (T[key] - P[key]) * (key === 'wp' || key === 'hold' ? quick : k);

    // ---- stride
    const speed = ctx.speed ?? 0;
    this.stride += (Math.min(1, speed / 6.2) - this.stride) * k;
    let ang = speed > 0.5 ? ctx.moveAngle ?? 0 : 0, dir = 1;
    if (Math.abs(ang) > 1.8) { ang -= Math.sign(ang) * Math.PI; dir = -1; }    // backing up: same legs, reversed
    this.hipYaw += (-ang - this.hipYaw) * k;
    this.phase = (this.phase + dir * dt * speed * (Math.PI * 2) / (1.05 + speed * 0.21)) % (Math.PI * 2);
    const A = this.stride * P.gait;
    const leg = (ph) => {
      const sw = Math.sin(ph), lift = Math.max(0, Math.cos(ph) * dir);
      return [-(sw * 0.86 + 0.1) * A, (0.12 + 1.35 * lift ** 1.4 + 0.25 * Math.max(0, -sw)) * A];
    };
    const [tl, kl] = leg(this.phase), [tr, kr] = leg(this.phase + Math.PI);
    const thL = P.thL + tl, thR = P.thR + tr, knL = P.knL + kl, knR = P.knR + kr;
    r.legL.rotation.set(thL, 0, P.splay); r.legR.rotation.set(thR, 0, -P.splay);
    if (r.shinL) { r.shinL.rotation.x = knL; r.shinR.rotation.x = knR; }

    // ---- hips sit exactly as high as the straighter leg allows, so feet stay on the ground
    const h = (a, b) => BODY.thigh * Math.cos(a) + BODY.shin * Math.cos(a + b) + BODY.sole;
    const planted = r.shinL ? Math.max(h(thL, knL), h(thR, knR)) : BODY.hip;
    const bob = Math.abs(Math.sin(this.phase)) * 0.05 * A;
    const breathe = Math.sin(this.time * 1.9) * 0.006 * (1 - this.stride);
    const hop = st === AnimState.VICTORY && (ctx.pose ?? 'cheer') === 'cheer' ? Math.max(0, Math.sin(this.time * 5)) * 0.14 : 0;
    r.hips.position.y = P.plant * planted + (1 - P.plant) * (BODY.hip - P.drop) + bob + hop;
    r.hips.rotation.set(P.back, this.hipYaw, 0);
    const hit = st === AnimState.HIT ? Math.sin(Math.min(1, this.time * 5) * Math.PI) : 0;
    r.spine.rotation.set(P.lean + breathe + hit * 0.22 - this.recoil * 0.05, P.twist - this.hipYaw + Math.sin(this.phase) * 0.09 * A, Math.sin(this.phase) * 0.035 * A + hit * 0.14);
    r.head.rotation.set((ctx.pitch ?? 0) * -0.45 - P.back * 0.55 - P.lean * 0.6, P.look, 0);

    // ---- arms: free swing first, then pulled onto the weapon by `hold`
    const sw = Math.sin(this.phase) * 0.75 * A * (1 - P.hold);
    r.armR.rotation.set(P.aRx - sw, 0, P.aRz); r.armL.rotation.set(P.aLx + sw, 0, P.aLz);
    if (!r.foreR) return;
    r.foreR.rotation.set(P.eR, 0, 0); r.foreL.rotation.set(P.eL, 0, 0);
    const W = r.weaponSocket;
    const sway = Math.sin(this.phase * 2) * 0.012 * A;
    W.position.set(P.wx + Math.sin(this.phase) * 0.018 * A, P.wy + sway + breathe, P.wz - this.recoil * 0.055);
    W.rotation.set(P.wp - this.recoil * 0.07 - P.lean * 0.9 * (P.wyaw < 0.7 ? 1 : 0), P.wyaw, P.wr);
    if (P.hold > 0.01) {
      _m.compose(W.position, W.quaternion, W.scale);
      reach(r.armR, r.foreR, _tr.copy(GRIP).applyMatrix4(_m), POLE_R, P.hold);
      // the left hand leaves the handguard for the magazine during a reload
      _tl.copy(FORE); _tl.y -= P.mag * 0.17; _tl.z -= P.mag * 0.16;
      reach(r.armL, r.foreL, _tl.applyMatrix4(_m), POLE_L, P.hold);
    } else {
      // hands are busy: the weapon rides on the back
      W.position.set(0.05, 0.36, -0.34); W.rotation.set(-1.2, 0, 0.9);
    }
  }
}
const _tr = new Vector3(), _tl = new Vector3();

/** Decide which animation state an actor should be in, from gameplay flags. */
export function resolveState(a) {
  if (!a.alive) return AnimState.DEATH;
  if (a.victory) return AnimState.VICTORY;
  if (a.downed) return AnimState.DOWNED;
  if (a.seated) return AnimState.SIT;
  if (a.falling) return a.chute ? AnimState.CHUTE : AnimState.FALL;
  if (a.climbing) return AnimState.CLIMB;
  if (a.sliding) return AnimState.SLIDE;
  if (a.reloading) return AnimState.RELOAD;
  if (a.firing) return AnimState.FIRE;
  if (!a.grounded) return AnimState.JUMP;
  if (a.crouching) return AnimState.CROUCH;
  if (a.aiming) return AnimState.AIM;
  if (a.speed > 5.2) return AnimState.RUN;
  if (a.speed > 0.4) return AnimState.WALK;
  return AnimState.IDLE;
}
