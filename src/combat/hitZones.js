import { raycastSphere } from '../world/collision.js';

/**
 * Where on a fighter a shot lands. Three upright shapes that follow what is
 * drawn: a head, a torso and legs. They are a little wider than the model,
 * because a thumb on glass is not a mouse.
 */
export const ZONES = {
  head: { y: 1.73, r: 0.2 },
  body: { from: 1.0, to: 1.42, r: 0.36 },
  legs: { from: 0.2, to: 0.85, r: 0.28 },
};
/** Damage multiplier by zone; precise guns gain most from the head. */
export const HEAD = { rifle: 2, smg: 1.8, dmr: 2.3, marksman: 2.6, shotgun: 1.3, melee: 1 };
const LEGS = 0.8;

export function zoneDamage(zone, weaponClass) {
  return zone === 'head' ? HEAD[weaponClass] ?? 1 : zone === 'legs' ? LEGS : 1;
}

/** Shot target for a standing fighter. `center`/`radius` stay for aim assist. */
export function fighterTarget(b) {
  return { id: b.id, center: b.chest, radius: 0.62, alive: b.alive, feet: b.pos };
}

/** Ray against an upright capsule. Distance, or Infinity. */
export function raycastCapsule(o, d, x, y0, y1, z, r) {
  let best = Infinity;
  const ox = o.x - x, oz = o.z - z;
  const a = d.x * d.x + d.z * d.z;
  if (a > 1e-9) {
    const b = ox * d.x + oz * d.z, c = ox * ox + oz * oz - r * r, disc = b * b - a * c;
    if (disc >= 0) {
      const t = (-b - Math.sqrt(disc)) / a, y = o.y + d.y * t;
      if (t >= 0 && y >= y0 && y <= y1) best = t;
    }
  }
  for (const y of [y0, y1]) {
    const s = raycastSphere(o, d, { x, y, z }, r, Infinity);
    if (s.hit && s.distance < best) best = s.distance;
  }
  return best;
}

/** First zone a ray meets on a target. Targets without `feet` are plain spheres. */
export function hitTarget(o, d, t, max) {
  if (t.spheres) {                       // something that is not a person
    let best = null;
    for (const s of t.spheres) { const h = raycastSphere(o, d, s, s.r, max); if (h.hit && (!best || h.distance < best.distance)) best = { distance: h.distance, zone: s.zone }; }
    return best;
  }
  if (!t.feet) {
    const s = raycastSphere(o, d, t.center, t.radius, max);
    return s.hit ? { distance: s.distance, zone: 'body' } : null;
  }
  const { x, y, z } = t.feet, Z = ZONES;
  const head = raycastSphere(o, d, { x, y: y + Z.head.y, z }, Z.head.r, max);
  const body = raycastCapsule(o, d, x, y + Z.body.from, y + Z.body.to, z, Z.body.r);
  const legs = raycastCapsule(o, d, x, y + Z.legs.from, y + Z.legs.to, z, Z.legs.r);
  const h = head.hit ? head.distance : Infinity, best = Math.min(h, body, legs);
  if (!(best <= max)) return null;
  // the head wins a near tie: the shoulders are generous and must not swallow it
  return { distance: best, zone: h < best + 0.22 ? 'head' : best === body ? 'body' : 'legs' };
}
