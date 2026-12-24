import { CONFIG } from '../core/config.js';

/**
 * A ledge straight ahead that a person could pull themselves onto: higher than
 * a step, no higher than `max`, with room to stand on top. Pure.
 * @returns {{x:number,y:number,z:number}|null} where the feet end up
 */
export function findLedge(pos, fx, fz, colliders, max = CONFIG.climb.max) {
  const P = CONFIG.player, reach = P.radius + CONFIG.climb.reach;
  let best = null, bestD = Infinity;
  for (const c of colliders) {
    if (c.tag === 'bounds') continue;
    const rise = c.top - pos.y;
    if (rise <= P.stepHeight || rise > max || c.bottom > pos.y + 1.2) continue;
    // where does the way ahead enter this box?
    const d = enter(pos.x, pos.z, fx, fz, c);
    if (d === null || d > reach || d >= bestD) continue;
    // stand just inside the edge, or on the middle of something thin
    const deep = Math.min(0.5, thickness(pos.x, pos.z, fx, fz, c) / 2);
    const to = { x: pos.x + fx * (d + deep), y: c.top, z: pos.z + fz * (d + deep) };
    if (colliders.some((k) => k !== c && k.tag !== 'bounds' && k.top > to.y + P.stepHeight && k.bottom < to.y + P.height
      && Math.abs(to.x - k.x) < k.hw + P.radius * 0.8 && Math.abs(to.z - k.z) < k.hd + P.radius * 0.8)) continue;
    // and nothing overhead on the way up
    if (colliders.some((k) => k !== c && k.tag !== 'bounds' && k.bottom >= pos.y + 1 && k.bottom < to.y + P.height
      && Math.abs(pos.x - k.x) < k.hw + P.radius * 0.5 && Math.abs(pos.z - k.z) < k.hd + P.radius * 0.5)) continue;
    best = to; bestD = d;
  }
  return best;
}

function span(px, pz, fx, fz, c) {
  let t0 = -Infinity, t1 = Infinity;
  for (const [p, f, lo, hi] of [[px, fx, c.x - c.hw, c.x + c.hw], [pz, fz, c.z - c.hd, c.z + c.hd]]) {
    if (Math.abs(f) < 1e-6) { if (p < lo || p > hi) return null; continue; }
    let a = (lo - p) / f, b = (hi - p) / f;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
  }
  return t0 > t1 || t1 < 0 ? null : [t0, t1];
}
const enter = (px, pz, fx, fz, c) => { const s = span(px, pz, fx, fz, c); return s && s[0] >= 0 ? s[0] : null; };
const thickness = (px, pz, fx, fz, c) => { const s = span(px, pz, fx, fz, c); return s ? s[1] - s[0] : 0; };
