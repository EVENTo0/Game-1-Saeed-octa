import { CONFIG } from '../core/config.js';
import { Health } from '../combat/damage.js';
import { Inventory } from '../loot/inventory.js';
import { groundHeightAt, resolveXZ } from '../world/collision.js';
import { findLedge } from './ledge.js';
import { clamp, damp } from '../core/mathx.js';

/**
 * Pure third-person player simulation. Knows nothing about three.js or the DOM.
 * `input` is produced by the input layer (keyboard or touch) and is identical
 * for both, so desktop and mobile share one code path.
 */
export class Player {
  constructor(spawn = { x: 0, z: 0 }) {
    this.spawn = { ...spawn };
    this.health = new Health(CONFIG.player.maxHealth);
    this.inventory = new Inventory();
    this.reset();
  }
  reset() {
    const P = CONFIG.player;
    this.pos = { x: this.spawn.x, y: 0, z: this.spawn.z };
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = 0;
    this.pitch = 0;
    this.crouching = false;
    this.aiming = false;
    this.grounded = true;
    this.height = P.height;
    this.speed = 0;
    this.moving = false;
    this.cancelHeal();
    this.dropping = false;
    this.inPlane = false;
    this.chute = false;
    this.concealed = false;
    this.justLanded = false;
    this.vehicle = null;
    this.slideTime = 0;
    this._slideReady = 0;
    this._crouchHeld = false;
    this.climb = null;
    this.downed = false;
    this.moveAngle = 0;
    this.health.reset();
    this.inventory.reset();
    this.kills = 0;
  }
  get alive() { return this.health.alive; }
  get sliding() { return this.slideTime > 0; }
  get climbing() { return !!this.climb; }
  /** Hands free to shoot, heal and throw? */
  get canAct() { return this.alive && !this.downed && !this.climb && !this.dropping && !this.inPlane; }
  get eyeY() { return this.pos.y + this.height - CONFIG.player.eyeOffset; }
  get chest() { return { x: this.pos.x, y: this.pos.y + this.height * 0.62, z: this.pos.z }; }

  /** Forward vector from yaw/pitch (three.js convention: -Z forward at yaw 0). */
  aimDir() {
    const cp = Math.cos(this.pitch);
    return {
      x: -Math.sin(this.yaw) * cp,
      y: Math.sin(this.pitch),
      z: -Math.cos(this.yaw) * cp,
    };
  }
  /** Begin the match-start skydive above (x, z). */
  startDrop(x, z, height = CONFIG.drop.height, carry = { x: 0, z: 0 }) {
    this.pos = { x, y: height, z };
    this.vel = { x: carry.x, y: -CONFIG.drop.freefallSpeed * 0.5, z: carry.z };
    this.inPlane = false;
    this.dropping = true;
    this.chute = false;
    this.grounded = false;
    this.pitch = -0.55;        // look down at the landing area
  }

  look(dx, dy) {
    this.yaw -= dx;
    this.pitch = clamp(this.pitch - dy, CONFIG.camera.minPitch, CONFIG.camera.maxPitch);
  }

  update(dt, input, colliders) {
    const P = CONFIG.player;
    this.justLanded = false;            // one-frame event; cleared even when dead
    if (!this.alive) { this.moving = false; this.speed = 0; return; }

    if (this.inPlane) { this.speed = 0; this.moving = false; return; }   // the Game moves the plane
    if (this.vehicle) {                                // the Game drives the buggy
      this.speed = 0; this.moving = false; this.aiming = false; this.crouching = false; this.grounded = true;
      return;
    }
    if (this.dropping) { this._updateDrop(dt, input, colliders); return; }

    if (this.climb) { this._updateClimb(dt); return; }

    this.aiming = !!input.aim && !this.downed;
    const wantCrouch = !!input.crouch;
    this._startSlide(wantCrouch, dt);
    this.crouching = (wantCrouch || this.sliding) && this.grounded;
    const targetH = this.downed ? CONFIG.downed.height : this.crouching ? P.crouchHeight : P.height;
    this.height = damp(this.height, targetH, 12, dt);

    // Healing locks you in place-ish (still movable, just slower) and cancels on damage
    if (this.healTimer > 0) this.healTimer = Math.max(0, this.healTimer - dt);

    // --- desired horizontal velocity, camera-relative ---
    const ix = clamp(input.moveX ?? 0, -1, 1);
    const iz = clamp(input.moveZ ?? 0, -1, 1);
    const mag = Math.min(1, Math.hypot(ix, iz));
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    // stick up (iz = +1) => forward (-Z rotated by yaw)
    let dirX = 0, dirZ = 0;
    if (mag > 0.01) {
      const nx = ix / (mag || 1), nz = iz / (mag || 1);
      dirX = nx * cos - nz * sin;
      dirZ = -nx * sin - nz * cos;
    }
    let maxSpeed = P.walkSpeed;
    if (this.crouching) maxSpeed = P.crouchSpeed;
    else if (this.aiming) maxSpeed = P.aimSpeed;
    else if (input.run) maxSpeed = P.runSpeed;
    if (this.healTimer > 0) maxSpeed *= 0.45;
    if (this.downed) maxSpeed = CONFIG.downed.crawl;

    const targetVX = dirX * maxSpeed * mag;
    const targetVZ = dirZ * maxSpeed * mag;
    if (this.sliding) {
      // committed: the slide keeps its line, bleeding speed, with a little steering
      const S = CONFIG.slide, k = this.slideTime / S.time;
      const v = S.end + (S.speed - S.end) * k * k;
      let hx = this._slideDir.x + dirX * 1.1 * dt, hz = this._slideDir.z + dirZ * 1.1 * dt;
      const l = Math.hypot(hx, hz) || 1; hx /= l; hz /= l;
      this._slideDir = { x: hx, z: hz };
      this.vel.x = hx * v; this.vel.z = hz * v;
      this.slideTime = this.grounded ? Math.max(0, this.slideTime - dt) : 0;
      if (this.slideTime === 0) this._slideReady = S.cooldown;
    } else {
      const accel = (this.grounded ? P.accel : P.airAccel) * dt;
      this.vel.x += clamp(targetVX - this.vel.x, -accel, accel);
      this.vel.z += clamp(targetVZ - this.vel.z, -accel, accel);
    }
    if (mag < 0.01 && this.grounded && !this.sliding) {
      const f = Math.max(0, 1 - P.friction * dt);
      this.vel.x *= f; this.vel.z *= f;
    }

    // --- jump / gravity ---
    if (input.jump && !this.downed) {
      // Jump does the obvious thing: up onto a ledge if there is one ahead,
      // out of a slide, or simply off the ground.
      const fx = mag > 0.2 ? dirX : -sin, fz = mag > 0.2 ? dirZ : -cos;
      if (this._startClimb(fx, fz, colliders)) return;
      if (this.grounded && (!this.crouching || this.sliding)) {
        this.slideTime = 0;
        this.vel.y = P.jumpSpeed;
        this.grounded = false;
      }
    }
    this.vel.y += CONFIG.world.gravity * dt;

    // --- integrate + collide ---
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    resolveXZ(this.pos, P.radius, colliders, this.pos.y, this.height, P.stepHeight);

    this.pos.y += this.vel.y * dt;
    const gy = groundHeightAt(this.pos.x, this.pos.z, colliders,
      this.vel.y > 0 ? this.pos.y : this.pos.y + P.stepHeight, P.stepHeight, P.radius * 0.6);
    if (this.pos.y <= gy + 1e-3) {
      this.pos.y = gy;
      if (this.vel.y < 0) this.vel.y = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }

    this.speed = Math.hypot(this.vel.x, this.vel.z);
    this.moving = this.speed > 0.35;
    // travel direction relative to where he faces (0 ahead, + right): the legs follow it
    this.moveAngle = this.moving
      ? Math.atan2(this.vel.x * cos - this.vel.z * sin, -this.vel.x * sin - this.vel.z * cos) : 0;
  }

  /** Crouch pressed while sprinting turns into a slide. */
  _startSlide(wantCrouch, dt) {
    const S = CONFIG.slide;
    this._slideReady = Math.max(0, this._slideReady - dt);
    const pressed = wantCrouch && !this._crouchHeld;
    this._crouchHeld = wantCrouch;
    if (this.sliding && !wantCrouch) { this.slideTime = 0; this._slideReady = S.cooldown; }
    const v = Math.hypot(this.vel.x, this.vel.z);
    if (!pressed || this.sliding || this._slideReady > 0 || !this.grounded || this.downed || v < S.minSpeed || this.healTimer > 0) return;
    this._slideDir = { x: this.vel.x / v, z: this.vel.z / v };
    this.slideTime = S.time;
  }

  _startClimb(fx, fz, colliders) {
    const ledge = findLedge(this.pos, fx, fz, colliders, this.grounded ? CONFIG.climb.max : CONFIG.climb.max - 0.5);
    if (!ledge) return false;
    this.climb = { from: { ...this.pos }, to: ledge, t: 0, dir: { x: fx, z: fz }, time: CONFIG.climb.time * (0.6 + 0.4 * (ledge.y - this.pos.y) / CONFIG.climb.max) };
    this.slideTime = 0; this.aiming = false; this.grounded = false;
    this.cancelHeal();
    return true;
  }
  /** Up first, then over: never through the wall. */
  _updateClimb(dt) {
    const c = this.climb;
    c.t = Math.min(1, c.t + dt / c.time);
    const up = Math.min(1, c.t / 0.7), over = Math.max(0, (c.t - 0.55) / 0.45);
    const ease = (x) => x * x * (3 - 2 * x);
    this.pos.y = c.from.y + (c.to.y - c.from.y) * ease(up);
    this.pos.x = c.from.x + (c.to.x - c.from.x) * ease(over);
    this.pos.z = c.from.z + (c.to.z - c.from.z) * ease(over);
    this.speed = 0; this.moving = true;
    if (c.t < 1) { this.vel = { x: 0, y: 0, z: 0 }; return; }
    this.climb = null;
    this.vel = { x: c.dir.x * 3.4, y: 0, z: c.dir.z * 3.4 };      // keep some way on, so thin walls are vaulted
    this.grounded = true;
  }

  /**
   * Freefall and canopy. Jump opens the canopy early (longer glide); without
   * stick input and with a marked landing spot, the fall steers toward it.
   */
  _updateDrop(dt, input, colliders) {
    const D = CONFIG.drop;
    const P = CONFIG.player;
    this.aiming = false;
    this.crouching = false;
    const ground = groundHeightAt(this.pos.x, this.pos.z, colliders, this.pos.y + P.stepHeight, P.stepHeight, P.radius);
    if (!this.chute && (this.pos.y - ground < D.chuteAt || (input.jump && this.pos.y - ground > 8))) this.chute = true;

    const ix = clamp(input.moveX ?? 0, -1, 1);
    const iz = clamp(input.moveZ ?? 0, -1, 1);
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const glide = this.chute ? D.glideChute : D.glideFree;
    let tx = (ix * cos - iz * sin) * glide;
    let tz = (-ix * sin - iz * cos) * glide;
    const target = this.dropTarget;
    if (target && Math.hypot(ix, iz) < 0.05) {
      const dx = target.x - this.pos.x, dz = target.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 1) {
        const v = Math.min(glide, d * 0.8);
        tx = (dx / d) * v; tz = (dz / d) * v;
      }
    }
    this.vel.x = damp(this.vel.x, tx, 3, dt);
    this.vel.z = damp(this.vel.z, tz, 3, dt);
    this.vel.y = damp(this.vel.y, -(this.chute ? D.chuteSpeed : D.freefallSpeed), this.chute ? 4 : 2, dt);

    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    resolveXZ(this.pos, P.radius, colliders, this.pos.y, this.height, P.stepHeight);
    this.pos.y += this.vel.y * dt;
    const gy = groundHeightAt(this.pos.x, this.pos.z, colliders, this.pos.y + P.stepHeight, P.stepHeight, P.radius * 0.6);
    if (this.pos.y <= gy + 1e-3) {
      this.pos.y = gy;
      this.vel.y = 0;
      this.vel.x *= 0.3; this.vel.z *= 0.3;
      this.grounded = true;
      this.dropping = false;
      this.chute = false;
      this.justLanded = true;
      this.pitch = Math.max(this.pitch, -0.12);
    }
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    this.moving = this.speed > 0.35;
  }

  /** Armour soaks a share of each hit until it runs out. Returns health lost. */
  takeDamage(amount, t = 0, { pierce = false } = {}) {
    this.cancelHeal();
    // OCTA's bubble goes first. The storm (pierce) ignores it.
    if (this.guard && !pierce) amount = this.guard.absorb(amount);
    if (amount <= 0) return 0;
    const inv = this.inventory;
    if (inv.armor > 0 && amount > 0) {
      const soaked = Math.min(inv.armor, amount * CONFIG.armor.absorb);
      inv.armor -= soaked;
      amount -= soaked;
    }
    return this.health.damage(amount, t);
  }
  beginHeal() {
    if (this.healing || this.downed || this.climb) return false;
    if (this.health.value >= this.health.max) return false;
    if (!this.inventory.useMedkit()) return false;
    this.healing = true;
    this.healTimer = CONFIG.match.medkitUseTime;
    return true;
  }
  cancelHeal() {
    this.healing = false;
    this.healTimer = 0;
  }
  // Damage also zeros the timer. Only a pending kit can complete, once.
  finishHeal() {
    if (!this.healing || this.healTimer > 0) return 0;
    this.healing = false;
    return this.health.heal(CONFIG.match.medkitHeal);
  }
}
