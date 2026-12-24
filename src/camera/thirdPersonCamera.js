import * as THREE from 'three';
import { CONFIG } from '../core/config.js';
import { raycastBoxes, pointInsideBoxes } from '../world/collision.js';
import { damp } from '../core/mathx.js';
import { shoulderPoint } from '../combat/aimRay.js';

/**
 * Over-the-shoulder chase camera. Pulls in when geometry would clip, which is
 * the single biggest "feels broken" issue in third-person mobile shooters.
 */
export class ThirdPersonCamera {
  constructor(aspect = 16 / 9) {
    this.camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, aspect, 0.15, 1100);   // far enough for the mountain ring
    this.distance = CONFIG.camera.distance;
    this.currentDist = this.distance;
    this.shoulder = CONFIG.camera.shoulder;
    this.shake = 0;
    this._target = new THREE.Vector3();
  }
  addShake(amount) { this.shake = Math.min(1, this.shake + amount); }

  update(dt, player, colliders) {
    const C = CONFIG.camera;
    const aiming = player.aiming;
    const wantDist = player.inPlane ? C.planeDistance : player.dropping ? C.dropDistance : player.vehicle ? C.vehicleDistance : aiming ? C.aimDistance : C.distance;
    const scoped = player.scopeFov ?? 0;
    // first-person mode (Settings): on foot only; plane, skydive and driving stay third person
    const fpp = this.firstPerson && !player.inPlane && !player.dropping && !player.vehicle && player.alive;
    this.eyeMode = !!(scoped || fpp);
    const wantFov = scoped || (aiming ? C.aimFov : fpp ? C.fov + 6 : C.fov);
    // through the scope (or in first person) the camera sits at the eye
    this.distance = this.eyeMode ? 0.02 : damp(this.distance, wantDist, 10, dt);
    this.camera.fov = damp(this.camera.fov, wantFov, 10, dt);
    this.camera.updateProjectionMatrix();

    // Swing between the hip and aiming shoulder smoothly, and tuck in when a
    // wall on that side would put the view through it.
    let side = aiming ? C.aimShoulder : C.shoulder;
    if (player.inPlane || player.vehicle || player.dropping) side = 0.4;
    const head = { x: player.pos.x, y: player.pos.y + player.height - C.headDrop, z: player.pos.z };
    const right = { x: Math.cos(player.yaw), y: 0, z: -Math.sin(player.yaw) };
    const wall = raycastBoxes(head, right, colliders, side + 0.3);
    if (wall.hit) side = Math.max(0.05, wall.distance - 0.3);
    this.shoulder = damp(this.shoulder, side, side < this.shoulder && wall.hit ? 30 : 12, dt);
    const at = shoulderPoint(player, this.shoulder, this.eyeMode);
    const focus = this._target.set(at.x, at.y, at.z);

    const cp = Math.cos(player.pitch);
    const back = {
      x: Math.sin(player.yaw) * cp,
      y: -Math.sin(player.pitch),
      z: Math.cos(player.yaw) * cp,
    };
    const len = Math.hypot(back.x, back.y, back.z) || 1;
    back.x /= len; back.y /= len; back.z /= len;

    // pull the camera in if a wall is in the way
    const hit = raycastBoxes(focus, back, colliders, this.distance + C.collisionPad);
    let dist = this.distance;
    if (hit.hit) dist = Math.max(0.9, hit.distance - C.collisionPad);
    this.currentDist = damp(this.currentDist, dist, dist < this.currentDist ? 40 : 9, dt);

    let px = focus.x + back.x * this.currentDist;
    let py = focus.y + back.y * this.currentDist;
    let pz = focus.z + back.z * this.currentDist;

    // A single wall-ray is not enough indoors (corners, doorways, the focus
    // point itself inside geometry). If the camera still ends up inside a
    // solid, walk it back toward the player until it is clear.
    let guard = 0;
    while (guard++ < 6 && pointInsideBoxes({ x: px, y: py, z: pz }, colliders)) {
      this.currentDist *= 0.55;
      if (this.currentDist < 0.25) { this.currentDist = 0.25; }
      px = focus.x + back.x * this.currentDist;
      py = focus.y + back.y * this.currentDist;
      pz = focus.z + back.z * this.currentDist;
      if (this.currentDist <= 0.25) break;
    }
    if (py < 0.45) py = 0.45;

    if (this.eyeMode) { this.currentDist = 0.02; px = focus.x; py = focus.y; pz = focus.z; }
    if (this.shake > 0) {
      const s = this.shake * (this.eyeMode ? 0.08 : 0.22);
      px += (Math.random() - 0.5) * s;
      py += (Math.random() - 0.5) * s;
      pz += (Math.random() - 0.5) * s;
      this.shake = Math.max(0, this.shake - dt * 3.2);
    }
    this.camera.position.set(px, py, pz);
    // Look exactly along the aim, in every mode: the middle of the screen is
    // where shots go (see combat/aimRay.js).
    const a = player.aimDir();
    this.camera.lookAt(px + a.x * 10, py + a.y * 10, pz + a.z * 10);
  }
  resize(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}
