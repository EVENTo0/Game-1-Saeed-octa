import { CONFIG } from '../core/config.js';
import { raycastBoxes } from '../world/collision.js';
import { hitTarget } from './hitZones.js';

/**
 * Where the crosshair really points.
 *
 * The chase camera sits behind a point beside Saeed's head and looks straight
 * along his aim, so the ray through the middle of the screen is "shoulder point
 * + aim direction". Shots leave the gun, not the camera: they are bent to land
 * on whatever that ray touches first. Before this, bullets flew parallel to a
 * camera that was itself tilted up, and landed metres under the crosshair.
 *
 * Pure: no three.js, no DOM.
 */

/** The point beside the head that the camera orbits. */
export function shoulderPoint(player, shoulder = CONFIG.camera.shoulder, eyeMode = false) {
  const side = eyeMode ? 0 : shoulder;
  const lift = eyeMode ? player.height * 0.93 : player.height - CONFIG.camera.headDrop;
  return {
    x: player.pos.x + Math.cos(player.yaw) * side,
    y: player.pos.y + lift,
    z: player.pos.z - Math.sin(player.yaw) * side,
  };
}

/** First thing on the crosshair, or a point far along it. */
export function crosshairPoint(from, dir, colliders, targets, range = 300) {
  let d = raycastBoxes(from, dir, colliders, range).distance;
  for (const t of targets) {
    if (!t.alive) continue;
    const r = hitTarget(from, dir, t, range);
    if (r && r.distance < d) d = r.distance;
  }
  return { x: from.x + dir.x * d, y: from.y + dir.y * d, z: from.z + dir.z * d, distance: d };
}

/** Direction from the gun to the crosshair. Falls back to the plain aim right up against something. */
export function convergedDir(gun, point, aim) {
  const x = point.x - gun.x, y = point.y - gun.y, z = point.z - gun.z;
  const len = Math.hypot(x, y, z);
  const along = x * aim.x + y * aim.y + z * aim.z;
  if (len < 1.6 || along < len * 0.5) return { ...aim };
  return { x: x / len, y: y / len, z: z / len };
}
