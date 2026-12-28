import { box, building, mulberry } from './mapData.js';

// "جزيرة المنارة" — Beacon Isle: 320 m across, sea on every side, a third of
// the ground of the big island. Shorter walks, taller sight lines, and one
// light everyone can see. Same shape of data as buildMap(). Pure.
export const ISLE_HALF = 160;

export function buildIsle() {
  const H = ISLE_HALF, rng = mulberry(77120);
  const colliders = [], buildings = [], props = [], lootSpots = [], bushes = [], pois = [];
  const add = (spec) => { const b = building(spec); buildings.push(b.spec); colliders.push(...b.walls); };
  const cover = (x, z, w, d, h, kind, extra = {}) => { colliders.push(box(x, z, w, d, h, 'cover')); props.push({ kind, x, z, w, d, h, rot: 0, scale: 1, ...extra }); };
  const tier = (x, z, w, d, h, i = 1) => { colliders.push(box(x, z, w, d, h, 'ground')); props.push({ kind: 'rock-tier', x, z, w, d, h, i, rot: 0, scale: 1 }); };
  const loot = (o, ...list) => list.forEach(([dx, dz, kind]) => lootSpots.push({ x: o.x + dx, z: o.z + dz, kind }));
  const poi = (id, nameAr, nameEn, x, z, r) => { const p = { id, nameAr, nameEn, x, z, r }; pois.push(p); return p; };
  const palm = (x, z, s = 1) => { props.push({ kind: 'palm', x, z, rot: rng() * 6.28, scale: s }); colliders.push(box(x, z, 0.7, 0.7, 5.5, 'prop')); };
  const bush = (x, z, r = 1.5) => { bushes.push({ x, z, r }); props.push({ kind: 'bush', x, z, rot: rng() * 6.28, scale: r }); };
  const pier = (x, z, w, d) => { colliders.push(box(x, z, w, d, 0.5, 'pier')); props.push({ kind: 'pier', x, z, w, d, rot: 0, scale: 1 }); };
  const dhow = (x, z, along, wreck = false) => {
    const w = along ? 2.8 : 10.5, d = along ? 10.5 : 2.8;
    colliders.push(box(x, z, w, d, 1.7, 'cover'));
    props.push({ kind: 'dhow', x, z, rot: along ? Math.PI / 2 : 0, scale: 1, wreck });
  };

  // ---------- 1. المنارة — the Lighthouse, on its rock (north) ----------
  const light = poi('beacon', 'المنارة', 'The Beacon', 10, -92, 34);
  tier(light.x, light.z, 46, 38, 2.0, 1); tier(light.x, light.z - 2, 30, 26, 4.0, 2);
  tier(light.x, light.z + 21, 12, 5, 1.0, 1); tier(light.x, light.z + 13.4, 10, 4, 3.0, 1);
  colliders.push(box(light.x, light.z - 4, 5.6, 5.6, 34, 'landmark'));
  props.push({ kind: 'lighthouse', x: light.x, z: light.z - 4, rot: 0, scale: 1, base: 4 });
  for (const [dx, dz] of [[-9, 5], [9, 5], [-9, -11], [9, -11]]) { const c = box(light.x + dx, light.z + dz, 3.6, 0.6, 5.1, 'ruin', 4); c.style = 'stone'; colliders.push(c); }
  add({ x: light.x - 32, z: light.z + 8, w: 10, d: 8, h: 3.6, door: 's', style: 'plaster', stairs: true });     // keeper's house
  loot(light, [5, 4, 'weapon:SAEED_50'], [-6, 5, 'armor'], [-32, 8, 'weapon:SAQR_DMR'], [-30, 10, 'medkit'], [16, 15, 'ammo'], [-14, -14, 'ammo'], [0, 9, 'medkit']);

  // ---------- 2. الفرضة — the Harbour (south-east) ----------
  const har = poi('harbour', 'الفرضة', 'The Harbour', 84, 72, 46);
  for (let i = 0; i < 9; i++) {
    const x = har.x - 28 + (i % 3) * 13, z = har.z - 24 + Math.floor(i / 3) * 11, n = rng() < 0.4 ? 2 : 1;
    if (i === 4) continue;
    for (let k = 0; k < n; k++) { const c = box(x, z, 6.1, 2.5, 2.6 * (k + 1), 'container', 2.6 * k); c.color = Math.floor(rng() * 4); colliders.push(c); }
  }
  add({ x: har.x - 12, z: har.z + 22, w: 24, d: 14, h: 7, door: 'n', style: 'metal' });
  add({ x: har.x + 14, z: har.z - 24, w: 9, d: 8, h: 3.6, door: 's', style: 'plaster', stairs: true });
  props.push({ kind: 'crane', x: har.x + 26, z: har.z - 4, rot: 0, scale: 1 }); colliders.push(box(har.x + 26, har.z - 4, 1.6, 1.6, 22, 'landmark'));
  dhow(har.x + 26, har.z + 18, true); dhow(har.x + 33, har.z + 30, true);
  [[2, 2], [-22, 10], [18, 8]].forEach(([dx, dz]) => cover(har.x + dx, har.z + dz, 1.4, 1.4, 1.2, 'crate'));
  loot(har, [-12, 22, 'weapon:DESERT_CLAW'], [-18, 20, 'armor'], [14, -24, 'weapon:SARB_9'], [16, -22, 'medkit'], [2, -14, 'weapon:OCTA_AR'], [-8, 6, 'ammo'], [20, 2, 'medkit'], [-38, -4, 'ammo']);

  // ---------- 3. هير اللؤلؤ — the Pearl Beds: a lagoon crossed by piers (centre-west) ----------
  const lag = poi('pearls', 'هير اللؤلؤ', 'Pearl Beds', -62, 6, 40);
  const oasis = { x: lag.x, z: lag.z, r: 24 };
  props.push({ kind: 'water', x: lag.x, z: lag.z, rot: 0, scale: oasis.r });
  pier(lag.x, lag.z, 56, 2.6); pier(lag.x + 6, lag.z, 2.6, 52); pier(lag.x + 6, lag.z, 8, 8);
  add({ x: lag.x + 6, z: lag.z - 32, w: 9, d: 8, h: 3.4, door: 's', style: 'barn' });
  add({ x: lag.x - 34, z: lag.z + 6, w: 8, d: 9, h: 3.4, door: 'e', style: 'barn' });
  dhow(lag.x - 9, lag.z + 9, false); dhow(lag.x + 16, lag.z - 8, true);
  [[7.8, 2.2], [4, -2.4]].forEach(([dx, dz]) => { colliders.push(box(lag.x + dx, lag.z + dz, 1.2, 1.2, 1.5, 'cover')); props.push({ kind: 'crate', x: lag.x + dx, z: lag.z + dz, w: 1.2, d: 1.2, h: 1.5, rot: 0, scale: 1 }); });
  loot(lag, [6, 0, 'weapon:SAEED_50'], [6, -32, 'weapon:SARB_9'], [-34, 6, 'weapon:OCTA_AR'], [-32, 8, 'medkit'], [-20, 0, 'ammo'], [24, 0, 'armor'], [6, 22, 'ammo']);

  // ---------- 4. قرية الغواصين — Divers' Village (south-west) ----------
  const vil = poi('village', 'قرية الغواصين', "Divers' Village", -74, 96, 38);
  [[-18, -10, 9, 8, 3.4, 'e'], [-4, -18, 8, 8, 4.2, 's'], [14, -12, 10, 9, 3.6, 'w'], [-16, 10, 8, 9, 3.8, 'n'], [4, 13, 10, 8, 3.4, 'n'], [22, 8, 8, 8, 5.6, 'w']]
    .forEach(([dx, dz, w, d, h, door], i) => add({ x: vil.x + dx, z: vil.z + dz, w, d, h, door, style: i % 3 === 1 ? 'plaster' : 'mud', stairs: i === 1 || i === 5, cafe: i === 4 }));
  colliders.push(box(vil.x - 1, vil.z - 2, 3, 3, 1.1, 'prop')); props.push({ kind: 'well', x: vil.x - 1, z: vil.z - 2, rot: 0, scale: 1 });
  [[-8, 2], [10, 1], [-24, 2], [28, -4], [-6, 24]].forEach(([dx, dz]) => palm(vil.x + dx, vil.z + dz, 1 + rng() * 0.3));
  loot(vil, [-18, -10, 'weapon:OCTA_AR'], [14, -12, 'weapon:DESERT_CLAW'], [-4, -18, 'armor'], [22, 8, 'weapon:SAQR_DMR'], [-16, 10, 'medkit'], [8, 3, 'medkit'], [-10, -4, 'ammo']);

  // ---------- 5. الحصن البحري — the Sea Fort (north-east) ----------
  const fort = poi('seafort', 'الحصن البحري', 'The Sea Fort', 96, -58, 30), F = 17, wt = 1.3, hh = 5;
  for (const [side, len] of [['n', 1], ['s', 0], ['e', 1], ['w', 0]]) {
    const horiz = side === 'n' || side === 's', off = side === 'n' || side === 'w' ? -F : F;
    const parts = len ? [[0, 2 * F]] : [[-(F + 2.4) / 2, F - 2.4], [(F + 2.4) / 2, F - 2.4]];
    for (const [p, l] of parts) { const c = horiz ? box(fort.x + p, fort.z + off, l, wt, hh, 'wall') : box(fort.x + off, fort.z + p, wt, l, hh, 'wall'); c.style = 'stone'; colliders.push(c); }
  }
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const t = box(fort.x + sx * F, fort.z + sz * F, 5, 5, 7, 'tower'); t.style = 'stone'; colliders.push(t); }
  for (let i = 0; i < 10; i++) { const s = box(fort.x + F - 3.2 - i * 0.62, fort.z - F + 1.5, 0.64, 1.6, (10 - i) * 0.49, 'stair'); s.style = 'stone'; colliders.push(s); }
  add({ x: fort.x + 3, z: fort.z + 3, w: 10, d: 9, h: 4, door: 'w', style: 'stone', stairs: true });
  [[-9, -6], [-7, 9]].forEach(([dx, dz]) => cover(fort.x + dx, fort.z + dz, 3.6, 1, 1.1, 'sandbag'));
  loot(fort, [3, 3, 'weapon:SAEED_50'], [5, 5, 'armor'], [-10, -10, 'weapon:SAQR_DMR'], [-10, 11, 'medkit'], [10, -9, 'ammo']);

  // ---------- 6. السفينة الغارقة — the Wreck (west shore) ----------
  const wreck = poi('wreck', 'السفينة الغارقة', 'The Wreck', -108, -62, 30);
  dhow(wreck.x, wreck.z, false, true); dhow(wreck.x + 17, wreck.z + 14, true, true);
  tier(wreck.x - 14, wreck.z - 12, 14, 8, 2.1, 1); tier(wreck.x + 14, wreck.z - 14, 10, 9, 3.4, 0); tier(wreck.x + 14, wreck.z - 8.4, 6, 2.6, 1.6, 1);
  [[-8, 9], [8, 4], [-16, 4]].forEach(([dx, dz]) => cover(wreck.x + dx, wreck.z + dz, 1.5, 1.5, 1.2, 'crate'));
  loot(wreck, [0, 5, 'weapon:DESERT_CLAW'], [14, -14, 'weapon:OCTA_AR'], [-12, -5, 'armor'], [20, 4, 'medkit'], [-6, 13, 'ammo']);

  // ---------- 7. السوق الساحلي — Tide Market (centre-east), the arena for Clash and Control ----------
  const mk = poi('market', 'سوق المرسى', 'Tide Market', 20, -8, 44);
  for (const [gx, gz, door, st] of [[-1, -1, 'e', 1], [0, -1, 's', 0], [1, -1, 'w', 1], [-1, 0, 'e', 0], [1, 0, 'w', 0], [-1, 1, 'n', 1], [0, 1, 'n', 0], [1, 1, 'w', 1]]) {
    add({ x: mk.x + gx * 21, z: mk.z + gz * 20, w: 9 + Math.round(rng() * 3), d: 8 + Math.round(rng() * 2), h: 3.4 + Math.round(rng() * 2) * 0.9, door, style: rng() < 0.5 ? 'plaster' : 'mud', stairs: !!st });
  }
  colliders.push(box(mk.x, mk.z, 4, 4, 1, 'prop')); props.push({ kind: 'fountain', x: mk.x, z: mk.z, rot: 0, scale: 1 });
  [[-10, -9, 0], [10, -9, 1], [-10, 9, 2], [10, 9, 0]].forEach(([dx, dz, c]) => cover(mk.x + dx, mk.z + dz, 3.2, 1.2, 1.1, 'stall', { canopy: c }));
  [[-33, 10], [33, -10], [0, -32], [0, 32]].forEach(([dx, dz]) => cover(mk.x + dx, mk.z + dz, 1.4, 1.4, 1.2, 'crate'));
  loot(mk, [-21, -20, 'weapon:OCTA_AR'], [21, 20, 'weapon:SARB_9'], [0, 20, 'weapon:SAQR_DMR'], [21, 0, 'armor'], [-21, 0, 'medkit'], [4, -4, 'medkit'], [0, -20, 'ammo'], [-21, 20, 'ammo']);

  // ---------- paths, open ground, craft ----------
  const at = Object.fromEntries(pois.map((p) => [p.id, p]));
  for (const [a, b] of [['beacon', 'market'], ['market', 'harbour'], ['market', 'pearls'], ['pearls', 'village'], ['market', 'seafort'], ['wreck', 'pearls'], ['village', 'harbour'], ['wreck', 'beacon']]) props.push({ kind: 'road', x1: at[a].x, z1: at[a].z, x2: at[b].x, z2: at[b].z, x: 0, z: 0 });
  const nearPoi = (x, z, pad) => pois.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + pad), lim = H - 24;
  for (let i = 0, n = 0; i < 500 && n < 52; i++) {
    const x = (rng() * 2 - 1) * lim, z = (rng() * 2 - 1) * lim;
    if (nearPoi(x, z, 3)) continue;
    const r = rng();
    if (r < 0.4) cover(x, z, 3.2, 3, 1.6 + rng() * 0.8, 'rock'); else if (r < 0.55) cover(x, z, 3.6, 1, 1.1, 'sandbag'); else if (r < 0.8) palm(x, z, 1 + rng() * 0.3); else bush(x, z, 1.3 + rng() * 0.6);
    n++;
  }
  for (let i = 0; i < 10; i++) { const x = (rng() * 2 - 1) * lim, z = (rng() * 2 - 1) * lim; if (!nearPoi(x, z, 0)) lootSpots.push({ x, z, kind: i % 3 ? 'ammo' : 'medkit' }); }
  let ammoN = 0;
  for (const s of lootSpots) if (s.kind === 'ammo' && ammoN++ % 3 === 1) s.kind = 'grenade';
  const clear = (x, z, r) => !colliders.some((c) => c.top > 0.55 && Math.abs(x - c.x) < c.hw + r && Math.abs(z - c.z) < c.hd + r);
  /** Nearest clear spot to where something should stand. */
  const spot = (x, z, r = 1.2) => { for (let d = 0; d < 16; d += 1) for (let a = 0; a < 8; a++) { const q = { x: x + Math.cos(a * 0.785) * d, z: z + Math.sin(a * 0.785) * d }; if (clear(q.x, q.z, r)) return q; } return { x, z }; };
  const vehicles = [['market', -26, 34], ['village', 34, -22], ['harbour', -42, 4]].map(([id, dx, dz], i) => ({ ...spot(at[id].x + dx, at[id].z + dz, 2.6), yaw: i * 1.3 }));

  // a belt of palms along the shore
  for (let i = 0; i < 34; i++) { const a = (i / 34) * Math.PI * 2, k = 133 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) * (0.93 + rng() * 0.05), x = Math.cos(a) * k, z = Math.sin(a) * k; if (!nearPoi(x, z, -4) && clear(x, z, 1.5)) palm(x, z, 0.95 + rng() * 0.45); }

  // sea on every side, and the edge of the walkable island
  props.push({ kind: 'ocean', x: 0, z: 0, half: H - 20 });
  const S = H - 14;
  for (const [x, z, w, d] of [[0, -S, S * 2, 2], [0, S, S * 2, 2], [-S, 0, 2, S * 2], [S, 0, 2, S * 2]]) colliders.push(box(x, z, w, d, 12, 'bounds'));

  const botNames = ['Fahad', 'Nasser', 'Layla', 'Salem', 'MansourBot', 'Huda', 'Majid', 'Rashid', 'Noura'];
  const botCandidates = [['beacon', 16, 22], ['beacon', -24, 14], ['harbour', -4, -2], ['harbour', 8, 12], ['pearls', 30, 14], ['pearls', -26, -16], ['village', 0, -8], ['village', 12, 20],
    ['seafort', -8, 0], ['seafort', -24, 10], ['wreck', 4, 10], ['wreck', 24, 0], ['market', 0, -9], ['market', 10, 24], ['market', -30, -10]].map(([id, dx, dz]) => spot(at[id].x + dx, at[id].z + dz));
  const show = spot(vil.x + 6, vil.z + 1);
  const spawns = {
    player: spot(20, 44), npcMansour: spot(vil.x + 2, vil.z + 4), showcase: show, coffeeDrop: spot(vil.x + 30, vil.z + 18), coffeeDallah: spot(vil.x + 31, vil.z + 12),
    bots: [0, 2, 4, 6, 8, 10, 12, 13, 5].map((i, k) => ({ ...botCandidates[i], name: botNames[k] })), botCandidates, botNames, vehicles,
  };
  return { id: 'isle', arena: 'market', sky: 'night', island: true, colliders, buildings, props, lootSpots, bushes, pois, spawns, oasis, half: H, center: { x: 0, z: 0 },
    zone: { startRadius: 205, phases: [{ wait: 42, shrink: 34, radius: 120, dps: 2 }, { wait: 30, shrink: 28, radius: 72, dps: 3 }, { wait: 24, shrink: 24, radius: 42, dps: 5 }, { wait: 20, shrink: 20, radius: 22, dps: 8 }, { wait: 15, shrink: 17, radius: 9, dps: 12 }] } };
}
