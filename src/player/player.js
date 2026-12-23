import { CONFIG } from '../core/config.js';
import { Health } from '../combat/damage.js';
import { Inventory } from '../loot/inventory.js';
import { groundHeightAt, resolveXZ } from '../world/collision.js';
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
    this.health.reset();
    this.inventory.reset();
    this.kills = 0;
  }
  get alive() { return this.health.alive; }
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

    this.aiming = !!input.aim;
    const wantCrouch = !!input.crouch;
    this.crouching = wantCrouch && this.grounded;
    const targetH = this.crouching ? P.crouchHeight : P.height;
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

    const targetVX = dirX * maxSpeed * mag;
    const targetVZ = dirZ * maxSpeed * mag;
    const accel = (this.grounded ? P.accel : P.airAccel) * dt;
    this.vel.x += clamp(targetVX - this.vel.x, -accel, accel);
    this.vel.z += clamp(targetVZ - this.vel.z, -accel, accel);
    if (mag < 0.01 && this.grounded) {
      const f = Math.max(0, 1 - P.friction * dt);
      this.vel.x *= f; this.vel.z *= f;
    }

    // --- jump / gravity ---
    if (input.jump && this.grounded && !this.crouching) {
      this.vel.y = P.jumpSpeed;
      this.grounded = false;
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
    if (this.healing) return false;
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
