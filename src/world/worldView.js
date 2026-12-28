import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getSharedTextures } from './textures.js';

/**
 * Turns the pure map data into geometry. Everything shares a handful of
 * materials and merges into as few draw calls as InstancedMesh allows, which is
 * what keeps this at 60fps on a mid-range phone.
 */
const C = {
  sand: 0xd9b382,
  sandDark: 0xc09a6b,
  mud: 0xc2a179,
  mudDark: 0x9c7d59,
  concrete: 0x8d8b84,
  tent: 0x9c8262,
  rock: 0x9a8a78,
  wood: 0x7a5533,
  water: 0x2b8fa8,
  palmTrunk: 0x6b4a2f,
  palmLeaf: 0x3f7a3a,
  roof: 0xb08f66,
  plaster: 0xcabda4,
  stone: 0xb59c78,
  metal: 0x7d8790,
  barn: 0x8e3b2c,
  road: 0x9c8a6e,
  bush: 0x5e7a3a,
  sea: 0x1f7f9a,
  window: 0x2a2420,
  canopyA: 0xb5482f, canopyB: 0x2f6fa3, canopyC: 0xd9a63a,
  containers: [0xb3452f, 0x2f6aa0, 0x3e8a4a, 0xc9952e],
};

export function buildWorld(map, { quality = 'med' } = {}) {
  const group = new THREE.Group();
  const disposables = [];
  const textures = getSharedTextures(quality);
  const T = textures.maps;

  /**
   * Physically based material. Falls back to a plain colour on the LOW preset,
   * where no textures are generated at all.
   */
  const M = (color, surface, opts = {}) => {
    const t = surface ? T[surface] : null;
    const m = new THREE.MeshStandardMaterial({
      color,
      roughness: t ? t.roughness : (opts.roughness ?? 0.9),
      metalness: t ? t.metalness : (opts.metalness ?? 0.0),
      map: t && surface !== 'cloth' ? t.map : null,    // cloth's albedo is nearly black: weave only
      normalMap: t ? t.normalMap : null,
      normalScale: t ? new THREE.Vector2(opts.normalScale ?? 1, opts.normalScale ?? 1) : undefined,
      ...opts.material,
    });
    if (opts.weather !== 0 && quality !== 'low') weathered(m, opts.weather ?? 1);
    disposables.push(m);
    return m;
  };

  const matMud = M(C.mud, 'mud'), matMudDark = M(C.mudDark, 'mud');
  const matConcrete = M(C.concrete, 'concrete');
  const matTent = M(C.tent, 'cloth'), matRock = M(C.rock, 'rock');
  const matWood = M(C.wood, 'wood');
  const matRoof = M(C.roof, 'mud');
  const matPlaster = M(C.plaster, 'concrete', { normalScale: 0.5 });
  const matStone = M(C.stone, 'rock', { normalScale: 0.9 });
  const matMetal = M(C.metal, 'concrete', { metalness: 0.35, roughness: 0.55 });
  const matBarn = M(C.barn, 'wood');
  const matRoad = M(C.road, 'sand', { normalScale: 0.4, weather: 0.5 });
  const matBush = M(C.bush, null, { roughness: 0.9 });
  const matFrond = M(0x7d9448, null, { weather: 0, roughness: 0.8, material: { side: THREE.DoubleSide } });
  const matWindow = M(C.window, null, { weather: 0, roughness: 0.35, metalness: 0.1 });
  const matWindowLit = M(C.window, null, { weather: 0, roughness: 0.35, metalness: 0.1, material: { emissive: 0xffa850 } });
  const matHull = M(0xb9875a, null, { roughness: 0.8, material: { side: THREE.DoubleSide } }), matSail = M(0xeadfc4, null, { weather: 0, material: { side: THREE.DoubleSide } });
  const matLamp = M(0xffe9b0, null, { weather: 0, material: { emissive: 0xffc861, emissiveIntensity: 0.4 } });
  const matPlank = M(0xc2a07a, null, { roughness: 0.85 });
  let sweep = null, foam = null;
  let windowN = 0;
  const pane = () => (windowN++ % 5 < 3 ? matWindowLit : matWindow);      // most homes are awake after dark
  const matSandbag = M(0xb9a27a, 'cloth');
  const matContainer = C.containers.map((c) => M(c, 'concrete', { metalness: 0.3, roughness: 0.5 }));
  const matCanopy = [C.canopyA, C.canopyB, C.canopyC].map((c) => M(c, 'cloth'));
  const matHay = M(0xd8b45a, 'cloth');
  const matSteel = M(0x5a6068, null, { metalness: 0.6, roughness: 0.4 });
  const styleMat = { mud: matMud, concrete: matConcrete, tent: matTent, plaster: matPlaster, stone: matStone, metal: matMetal, barn: matBarn };
  const roofMat = { mud: matRoof, concrete: matConcrete, tent: matTent, plaster: matPlaster, stone: matStone, metal: matMetal, barn: matBarn };

  // ---------- ground ----------
  // A displaced plane reaching under the mountain ring (no sky gap from the air),
  // not a flat one: gentle dunes give the sun something to
  // rake across, which is most of what sells "desert" at a distance.
  const SEG = quality === 'low' ? 24 : 64;
  const HALF = map.half ?? 110;
  const groundGeo = new THREE.PlaneGeometry(HALF * 2 + 360, HALF * 2 + 360, SEG * 3, SEG * 3);
  const pos = groundGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    const d = Math.hypot(x, y);
    // keep the playable middle flat so dunes never fight the collision boxes
    const falloff = Math.min(1, Math.max(0, (Math.max(Math.abs(x), Math.abs(y)) - HALF - 6) / 45));
    // gentle swell only: steep out-of-bounds dunes read as a dark band in front of the mountains
    const dune = map.island ? -2 : Math.sin(x * 0.035) * Math.cos(y * 0.028) * 1.2
      + Math.sin(x * 0.011 + y * 0.013) * 1.6 + 0.6;
    pos.setZ(i, dune * falloff);
  }
  groundGeo.computeVertexNormals();
  const matSand = M(map.island ? 0xe6dcc6 : C.sand, 'sand', { normalScale: 0.8, weather: 0.5 });
  const ground = new THREE.Mesh(groundGeo, matSand);
  ground.userData.worldUV = false;          // plane UVs already tile correctly
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);
  disposables.push(groundGeo);

  // darker, packed ground under every named location to break up the expanse
  const patchGeo = new THREE.CircleGeometry(1, 28);
  const matSandDark = M(map.island ? 0xb9b48f : C.sandDark, 'sand', { normalScale: 0.6, weather: 0.5 });
  disposables.push(patchGeo);
  for (const p of map.pois ?? [{ x: -30, z: -40, r: 46 }]) {
    const patch = new THREE.Mesh(patchGeo, matSandDark);
    patch.rotation.x = -Math.PI / 2;
    patch.position.set(p.x, 0.02, p.z);
    patch.scale.setScalar(p.r * 0.95);
    patch.receiveShadow = true;
    group.add(patch);
  }

  // ---------- buildings ----------
  const wallGeo = new THREE.BoxGeometry(1, 1, 1);
  disposables.push(wallGeo);
  const boxMesh = (mat, x, y, z, w, h, d, ry = 0) => {
    const m = new THREE.Mesh(wallGeo, mat);
    m.position.set(x, y, z); m.scale.set(w, h, d); m.rotation.y = ry;
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
    return m;
  };
  /** Frame, sill, and either shutters, a mashrabiya screen or an air conditioner, by style. */
  let trimN = 0;
  const windowTrim = (b, horiz, s, off, wy) => {
    const face = (horiz ? b.d : b.w) / 2;
    // u runs along the wall, `out` away from it
    const at = (mat, u, y, out, w, h, t) => (horiz
      ? boxMesh(mat, b.x + off + u, y, b.z + s * (face + out), w, h, t)
      : boxMesh(mat, b.x + s * (face + out), y, b.z + off + u, t, h, w));
    const n = trimN++;
    if (b.style === 'metal' || b.style === 'barn') { at(matSteel, 0, wy - 0.66, 0.24, 1.3, 0.08, 0.16); return; }
    const frame = b.style === 'concrete' ? matSteel : matWood;
    at(matStone, 0, wy - 0.68, 0.27, 1.42, 0.12, 0.24);                                    // sill
    at(frame, 0, wy + 0.65, 0.23, 1.32, 0.11, 0.14);
    for (const k of [-1, 1]) at(frame, k * 0.6, wy, 0.22, 0.1, 1.24, 0.12);
    at(frame, 0, wy, 0.23, 0.05, 1.2, 0.07);
    if (b.style === 'concrete') {
      if (n % 3 === 0) { at(matPlaster, 0.1, wy - 1.02, 0.42, 0.78, 0.46, 0.4); at(matSteel, 0.1, wy - 1.02, 0.63, 0.5, 0.34, 0.03); }
    } else if (wy > 2.5 && n % 2 === 0) {
      // mashrabiya: a carved screen standing proud of an upper window
      at(matWood, 0, wy - 0.72, 0.42, 1.5, 0.12, 0.62); at(matWood, 0, wy + 0.74, 0.42, 1.5, 0.12, 0.62);
      for (let i = -3; i <= 3; i++) at(matWood, i * 0.22, wy, 0.68, 0.07, 1.36, 0.06);
      for (const y of [-0.34, 0, 0.34]) at(matWood, 0, wy + y, 0.68, 1.46, 0.05, 0.05);
    } else if (n % 3 !== 1) {
      for (const k of [-1, 1]) at(matCanopy[n % 2 ? 1 : 0], k * 0.93, wy, 0.215, 0.52, 1.22, 0.06);   // open shutters
    }
  };
  // Every solid the map defines is drawn from its collider, so what you see is
  // exactly what blocks you.
  const drawnTags = new Set(['wall', 'stair', 'tower', 'ruin', 'container']);
  for (const c of map.colliders) {
    if (!drawnTags.has(c.tag)) continue;
    const mat = c.tag === 'container' ? matContainer[c.color ?? 0]
      : styleMat[c.style] ?? (c.tag === 'ruin' || c.tag === 'tower' ? matStone : matMud);
    boxMesh(mat, c.x, (c.top + c.bottom) / 2, c.z, c.hw * 2, c.top - c.bottom, c.hd * 2);
    if (c.tag === 'container') {
      // corrugation ribs and door bars read as a shipping container at any range
      const long = c.hw > c.hd;
      for (let i = -2; i <= 2; i++) {
        const o = i * (long ? c.hw : c.hd) * 0.38;
        boxMesh(matSteel, c.x + (long ? o : 0), (c.top + c.bottom) / 2, c.z + (long ? 0 : o),
          long ? 0.08 : c.hw * 2 + 0.06, c.top - c.bottom - 0.1, long ? c.hd * 2 + 0.06 : 0.08);
      }
    }
    if (c.tag === 'tower') {
      // crenellations on the fort towers
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]) {
        boxMesh(matStone, c.x + dx * (c.hw - 0.4), c.top + 0.45, c.z + dz * (c.hd - 0.4), 0.8, 0.9, 0.8);
      }
    }
  }
  buildContactShade(map, group, disposables);

  // roofs with a parapet lip, mid-wall trim and windows
  for (const b of map.buildings) {
    const rm = roofMat[b.style] ?? matRoof;
    boxMesh(rm, b.x, b.h + 0.12, b.z, b.w + 0.5, 0.24, b.d + 0.5);
    if (b.style !== 'tent' && b.style !== 'metal') {
      // parapet: four low lips round the roof edge
      const lipH = 0.45, y = b.h + 0.24 + lipH / 2;
      boxMesh(rm, b.x, y, b.z - b.d / 2 - 0.12, b.w + 0.5, lipH, 0.25);
      boxMesh(rm, b.x, y, b.z + b.d / 2 + 0.12, b.w + 0.5, lipH, 0.25);
      boxMesh(rm, b.x - b.w / 2 - 0.12, y, b.z, 0.25, lipH, b.d + 0.5);
      boxMesh(rm, b.x + b.w / 2 + 0.12, y, b.z, 0.25, lipH, b.d + 0.5);
    }
    if (b.style === 'mud' || b.style === 'plaster' || b.style === 'stone') {
      boxMesh(matMudDark, b.x, b.h * 0.55, b.z, b.w + 0.12, 0.18, b.d + 0.12);
    }
    if (b.style === 'mud' || b.style === 'stone') {
      // roof beams poking through the wall: the signature of a mud-brick house
      for (const s of [-1, 1]) {
        for (let i = 0, m = Math.max(2, Math.round(b.w / 1.5)); i < m; i++) {
          boxMesh(matWood, b.x + ((i + 0.5) / m - 0.5) * (b.w - 0.6), b.h - 0.3, b.z + s * (b.d / 2 + 0.42), 0.15, 0.15, 0.55);
        }
      }
    }
    if (b.style !== 'tent' && b.style !== 'metal' && b.style !== 'barn') {
      // stone footing and corner piers give the wall some weight
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        boxMesh(b.style === 'concrete' ? matConcrete : matStone, b.x + sx * (b.w / 2 + 0.04), b.h / 2, b.z + sz * (b.d / 2 + 0.04), 0.5, b.h, 0.5);
      }
    }
    if (b.style === 'metal') {
      // ribbed hangar roof
      for (let i = -3; i <= 3; i++) boxMesh(matSteel, b.x + (i * b.w) / 7.5, b.h + 0.32, b.z, 0.18, 0.16, b.d + 0.6);
    }
    if (b.style === 'tent') continue;
    // windows on every wall except the door side; two rows on tall buildings
    const rows = b.h > 5.4 ? [1.7, b.h - 1.6] : [1.7];
    for (const side of ['n', 's', 'e', 'w']) {
      if (side === b.door) continue;
      const horiz = side === 'n' || side === 's';
      const len = horiz ? b.w : b.d;
      const count = Math.max(1, Math.floor((len - 2) / 3.2));
      for (let i = 0; i < count; i++) {
        const off = -((count - 1) * 3.2) / 2 + i * 3.2;
        for (const wy of rows) {
          if (horiz) boxMesh(pane(), b.x + off, wy, b.z + (side === 'n' ? -1 : 1) * (b.d / 2 + 0.19), 1.1, 1.2, 0.06);
          else boxMesh(pane(), b.x + (side === 'w' ? -1 : 1) * (b.w / 2 + 0.19), wy, b.z + off, 0.06, 1.2, 1.1);
          windowTrim(b, horiz, side === 'n' || side === 'w' ? -1 : 1, off, wy);
        }
      }
    }
    // Jambs and a lintel frame the collision gap without covering the entrance.
    const width = 1.9, height = Math.min(2.4, b.h - 0.4);
    const horizontal = b.door === 'n' || b.door === 's';
    const x = horizontal ? b.x : b.x + (b.door === 'w' ? -1 : 1) * b.w / 2;
    const z = horizontal ? b.z + (b.door === 'n' ? -1 : 1) * b.d / 2 : b.z;
    for (const side of [-1, 1]) {
      const offset = side * (width / 2 + 0.08);
      boxMesh(matWood, x + (horizontal ? offset : 0), height / 2, z + (horizontal ? 0 : offset),
        horizontal ? 0.16 : 0.42, height, horizontal ? 0.42 : 0.16);
    }
    const lintelHeight = b.h - height;
    boxMesh(styleMat[b.style] ?? matMud, x, height + lintelHeight / 2, z,
      horizontal ? width + 0.32 : 0.46, lintelHeight, horizontal ? 0.46 : width + 0.32);

    if (b.cafe) {
      // The north-facing coffee house uses the same batched world materials.
      const front = b.z - b.d / 2;
      boxMesh(matStone, b.x, 0.016, front - 1.08, 8.4, 0.024, 2.3);
      for (const side of [-1, 1]) {
        const wing = b.x + side * 2.85;
        boxMesh(matMudDark, wing, 1.55, front - 0.26, 1.62, 1.32, 0.20);
        for (let rail = -2; rail <= 2; rail++) {
          boxMesh(matWood, wing + rail * 0.27, 1.55, front - 0.39, 0.065, 1.24, 0.08);
        }
        boxMesh(matWood, wing, 0.82, front - 0.30, 1.75, 0.12, 0.38);
        boxMesh(matWood, b.x + side * 4.15, 2.59, front - 1, 0.16, 0.17, 1.9);
        boxMesh(matWood, b.x + side * 1.68, 3, front - 0.32, 0.08, 0.46, 0.12);
      }
      for (let i = -5; i <= 5; i++) {
        const textile = i % 2 ? matCanopy[2] : matCanopy[0];
        boxMesh(textile, b.x + i * 0.76, 2.69, front - 1.03, 0.76, 0.095, 1.75);
        boxMesh(textile, b.x + i * 0.76, 2.57, front - 1.89, 0.76, 0.24, 0.08);
      }
      boxMesh(matWood, b.x, 3.05, front - 0.39, 3.55, 0.45, 0.16);
      // Brass dallah silhouette above the awning marks the building from the square.
      boxMesh(matCanopy[2], b.x, 3.04, front - 0.49, 0.27, 0.23, 0.04);
      boxMesh(matCanopy[2], b.x, 3.17, front - 0.49, 0.11, 0.14, 0.04);
      boxMesh(matCanopy[2], b.x - 0.2, 3.11, front - 0.49, 0.19, 0.07, 0.04);
      boxMesh(matCanopy[2], b.x + 0.17, 3.07, front - 0.49, 0.10, 0.10, 0.04);
    }
  }

  // ---------- props ----------
  const palmTrunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 5.2, 6);
  const palmLeafGeo = buildPalmFrond();
  const crateGeo = new THREE.BoxGeometry(1, 1, 1);
  const rockGeo = roughen(new THREE.IcosahedronGeometry(1, 1), 0.3, 1.7);
  const matPalmT = M(C.palmTrunk, 'wood', { normalScale: 0.7 });
  const matPalmL = M(C.palmLeaf, null, { weather: 0, roughness: 0.78, material: { side: THREE.DoubleSide } });
  const sandbagGeo = new THREE.CapsuleGeometry(0.17, 0.62, 3, 6).rotateZ(Math.PI / 2);
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.3, 10);
  const hayGeo = new THREE.CylinderGeometry(0.85, 0.85, 1.7, 12);
  const bushGeo = roughen(new THREE.IcosahedronGeometry(0.75, 2), 0.3, 5, true);
  const roadGeo = new THREE.PlaneGeometry(1, 1);
  disposables.push(palmTrunkGeo, palmLeafGeo, crateGeo, rockGeo, sandbagGeo, wheelGeo, hayGeo, bushGeo, roadGeo);

  const addPalm = (p) => {
    const g = new THREE.Group();
    const t = new THREE.Mesh(palmTrunkGeo, matPalmT);
    t.position.y = 2.6;
    t.rotation.z = Math.sin(p.rot) * 0.06;
    g.add(t);
    const crownX = -Math.sin(t.rotation.z) * 2.6;
    for (let i = 0; i < 8; i++) {
      const leaf = new THREE.Mesh(palmLeafGeo, matPalmL);
      leaf.position.set(crownX, 5.18, 0);
      leaf.rotation.set(0, i * Math.PI / 4 + p.rot, i % 2 ? -0.35 : 0.12, 'YXZ');
      leaf.scale.setScalar(i % 2 ? 0.86 : 1.05);
      g.add(leaf);
    }
    g.position.set(p.x, 0, p.z);
    g.scale.setScalar(p.scale);
    group.add(g);
  };

  for (const p of map.props) {
    switch (p.kind) {
      case 'palm': addPalm(p); break;
      case 'crate': {
        const m = new THREE.Mesh(crateGeo, matWood);
        const h = p.h ?? 1.2;
        m.position.set(p.x, h / 2, p.z);
        m.scale.set(p.w ?? 2.6, h, p.d ?? 2.6);
        m.castShadow = true; m.receiveShadow = true;
        group.add(m); break;
      }
      case 'rock': {
        const m = new THREE.Mesh(rockGeo, matRock);
        const h = p.h ?? 1.6;
        m.position.set(p.x, h * 0.42, p.z);
        m.scale.set((p.w ?? 3.2) * 0.55, h * 0.68, (p.d ?? 3.0) * 0.55);
        m.rotation.set(0.2, p.rot, 0.1); m.castShadow = true;
        group.add(m); break;
      }
      case 'rock-tier': {
        const m = new THREE.Mesh(wallGeo, p.i === 2 ? matRock : matMudDark);
        m.position.set(p.x, p.h / 2, p.z);
        m.scale.set(p.w, p.h, p.d);
        m.castShadow = true; m.receiveShadow = true;
        group.add(m); break;
      }
      case 'well': {
        const g = new THREE.Group();
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.6, 1.1, 10), matMudDark);
        ring.position.y = 0.55; ring.castShadow = true;
        g.add(ring);
        const post = new THREE.Mesh(wallGeo, matWood);
        post.position.set(0, 1.6, 0); post.scale.set(0.16, 2.2, 0.16);
        g.add(post);
        g.position.set(p.x, 0, p.z);
        group.add(g); break;
      }
      case 'barrier': {
        const m = new THREE.Mesh(wallGeo, matConcrete);
        m.position.set(p.x, 0.65, p.z);
        m.scale.set(4.0, 1.3, 0.6);
        m.castShadow = true; m.receiveShadow = true;
        group.add(m); break;
      }
      case 'tower': {
        const g = new THREE.Group();
        const legs = new THREE.Mesh(wallGeo, matWood);
        legs.position.y = 2.5; legs.scale.set(3.4, 5.0, 3.4);
        legs.castShadow = true;
        g.add(legs);
        const deck = new THREE.Mesh(wallGeo, matConcrete);
        deck.position.y = 5.3; deck.scale.set(4.4, 0.3, 4.4);
        g.add(deck);
        g.position.set(p.x, 0, p.z);
        group.add(g); break;
      }
      case 'water': {
        const wg = new THREE.CircleGeometry(p.scale, 28);
        const wm = new THREE.MeshStandardMaterial({
          color: C.water, transparent: true, opacity: 0.82,
          roughness: 0.08, metalness: 0.1,       // water should actually reflect the sky
        });
        disposables.push(wg, wm);
        const w = new THREE.Mesh(wg, wm);
        w.rotation.x = -Math.PI / 2;
        w.position.set(p.x, 0.06, p.z);
        group.add(w);
        const bankG = new THREE.RingGeometry(p.scale, p.scale + 3.4, 28);
        const bank = new THREE.Mesh(bankG, M(0xa9c27a, null, { roughness: 0.85 }));
        bank.rotation.x = -Math.PI / 2;
        bank.position.set(p.x, 0.03, p.z);
        disposables.push(bankG);
        group.add(bank);
        break;
      }
      case 'sandbag': {
        for (let r = 0; r < 3; r++) {
          for (let k = 0; k < 4 - r; k++) {
            const m = new THREE.Mesh(sandbagGeo, matSandbag);
            m.position.set(p.x + (k - (3 - r) / 2) * 0.9, 0.2 + r * 0.34, p.z);
            m.scale.set(1, 1, p.d ? p.d / 0.9 : 1);
            group.add(m);
          }
        }
        break;
      }
      case 'car': {
        const g = new THREE.Group();
        const body = new THREE.Mesh(wallGeo, matContainer[(Math.abs(Math.round(p.x)) % 4)]);
        body.position.y = 0.6; body.scale.set(4.4, 0.8, 1.9); g.add(body);
        const cab = new THREE.Mesh(wallGeo, matWindow);
        cab.position.set(-0.3, 1.25, 0); cab.scale.set(2.2, 0.6, 1.7); g.add(cab);
        for (const [dx, dz] of [[-1.4, 0.95], [1.4, 0.95], [-1.4, -0.95], [1.4, -0.95]]) {
          const w = new THREE.Mesh(wheelGeo, matWindow);
          w.position.set(dx, 0.35, dz); w.rotation.x = Math.PI / 2; g.add(w);
        }
        g.position.set(p.x, 0, p.z); g.rotation.y = p.rot ?? 0;
        group.add(g); break;
      }
      case 'cart': boxMesh(matWood, p.x, 0.6, p.z, 3, 1.2, 1.6); boxMesh(matCanopy[0], p.x, 1.9, p.z, 3.2, 0.12, 1.8); break;
      case 'stall': {
        boxMesh(matWood, p.x, 0.55, p.z, 3.2, 1.1, 1.2);
        boxMesh(matCanopy[p.canopy ?? 0], p.x, 2.5, p.z, 3.6, 0.1, 2.6);
        for (const dx of [-1.6, 1.6]) boxMesh(matWood, p.x + dx, 1.25, p.z + 1.1, 0.12, 2.5, 0.12);
        break;
      }
      case 'hay': {
        const m = new THREE.Mesh(hayGeo, matHay);
        m.position.set(p.x, 0.7, p.z); m.rotation.z = Math.PI / 2; m.castShadow = true;
        group.add(m); break;
      }
      case 'fountain': {
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(2, 2.2, 1, 16), matStone);
        ring.position.set(p.x, 0.5, p.z); ring.castShadow = true; group.add(ring);
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 2.6, 10), matStone);
        col.position.set(p.x, 1.6, p.z); group.add(col);
        break;
      }
      case 'clocktower': {
        boxMesh(matStone, p.x, 7, p.z, 3.4, 14, 3.4);
        boxMesh(matPlaster, p.x, 14.6, p.z, 3.9, 1.2, 3.9);
        for (const [dx, dz] of [[0, 1.96], [0, -1.96]]) boxMesh(matWindow, p.x + dx, 12.2, p.z + dz, 1.4, 1.4, 0.05);
        for (const [dx, dz] of [[1.96, 0], [-1.96, 0]]) boxMesh(matWindow, p.x + dx, 12.2, p.z + dz, 0.05, 1.4, 1.4);
        const spire = new THREE.Mesh(new THREE.ConeGeometry(2.2, 3.4, 4), matRoof);
        spire.position.set(p.x, 16.9, p.z); spire.rotation.y = Math.PI / 4; group.add(spire);
        break;
      }
      case 'dome': {
        const d = new THREE.Mesh(new THREE.SphereGeometry(p.scale * 0.55, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), matPlaster);
        d.position.set(p.x, p.h + 0.24, p.z); d.castShadow = true; group.add(d);
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.25, 1.4, 6), matSteel);
        tip.position.set(p.x, p.h + 0.24 + p.scale * 0.55 + 0.6, p.z); group.add(tip);
        break;
      }
      case 'silo': {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 10, 16), matMetal);
        c.position.set(p.x, 5, p.z); c.castShadow = true; group.add(c);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(2.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), matSteel);
        cap.position.set(p.x, 10, p.z); group.add(cap);
        break;
      }
      case 'mast': {
        for (let i = 0; i < 6; i++) {
          const w = 2.6 - i * 0.38;
          for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
            boxMesh(matSteel, p.x + dx * w / 2, i * 5 + 2.5, p.z + dz * w / 2, 0.18, 5, 0.18);
          }
          boxMesh(matSteel, p.x, i * 5 + 5, p.z, w, 0.14, w);
        }
        boxMesh(matCanopy[0], p.x, 31, p.z, 0.4, 2, 0.4);
        break;
      }
      case 'crane': {
        boxMesh(matCanopy[2], p.x, 11, p.z, 1.6, 22, 1.6);
        boxMesh(matCanopy[2], p.x - 8, 22, p.z, 22, 1.2, 1.4);
        boxMesh(matSteel, p.x - 16, 17, p.z, 0.1, 10, 0.1);
        boxMesh(matContainer[1], p.x - 16, 12, p.z, 6, 2.4, 2.5);
        break;
      }
      case 'arch': {
        boxMesh(matStone, p.x, 6.3, p.z, 11.4, 1.2, 1.4);
        break;
      }
      case 'bush': {
        for (let k = 0; k < 2; k++) {
          const m = new THREE.Mesh(bushGeo, matBush);
          const a = p.rot + k * 2.1;
          m.position.set(p.x + Math.cos(a) * p.scale * 0.4, p.scale * 0.42, p.z + Math.sin(a) * p.scale * 0.4);
          m.scale.set(p.scale * (0.72 + k * 0.1), p.scale * (0.62 + k * 0.1), p.scale * (0.72 + k * 0.1));
          group.add(m);
        }
        for (let k = 0; k < 9; k++) {
          const leaf = new THREE.Mesh(palmLeafGeo, matFrond);
          const s = p.scale * (0.55 + (k % 3) * 0.1);
          leaf.position.set(p.x, p.scale * 0.12, p.z);
          leaf.rotation.set(0, p.rot + k * 2.4, 0.3 + (k % 4) * 0.2, 'YXZ');
          leaf.scale.set(s, s, s * 1.5);
          group.add(leaf);
        }
        break;
      }
      case 'road': {
        const dx = p.x2 - p.x1, dz = p.z2 - p.z1;
        const len = Math.hypot(dx, dz);
        const m = new THREE.Mesh(roadGeo, matRoad);
        m.rotation.x = -Math.PI / 2;
        m.rotation.z = -Math.atan2(dz, dx);
        m.position.set((p.x1 + p.x2) / 2, 0.025, (p.z1 + p.z2) / 2);
        m.scale.set(len, 6, 1);
        m.receiveShadow = true;
        group.add(m); break;
      }
      case 'pier': {
        boxMesh(matPlank, p.x, 0.42, p.z, p.w, 0.16, p.d);
        const long = p.w > p.d, L = long ? p.w : p.d, n = Math.max(2, Math.round(L / 5));
        for (let i = 0; i <= n; i++) for (const s of [-1, 1]) {
          const o = (i / n - 0.5) * (L - 0.5), e = s * ((long ? p.d : p.w) / 2 - 0.12);
          boxMesh(matPlank, p.x + (long ? o : e), 0.3, p.z + (long ? e : o), 0.22, i % 2 ? 0.6 : 1.5, 0.22);
        }
        break;
      }
      case 'dhow': {
        // hull from five ribs, tapering and rising to a raked bow; a wreck lies heeled over
        const g = new THREE.Group(), ribs = [[-5.2, 0.55, 1.95], [-3.4, 1.25, 1.6], [0, 1.4, 1.45], [3.2, 1.05, 1.75], [5.4, 0.1, 2.5]], v = [];
        const at = (r, s, top) => [r[0], top ? r[2] : 0.02, s * r[1] * (top ? 1 : 0.4)];
        const tri = (...q) => q.forEach((c) => v.push(...c));
        for (let i = 0; i < 4; i++) for (const s of [-1, 1]) {
          const a = at(ribs[i], s, 0), b = at(ribs[i + 1], s, 0), c = at(ribs[i + 1], s, 1), d = at(ribs[i], s, 1);
          if (s > 0) { tri(a, b, c); tri(a, c, d); } else { tri(a, c, b); tri(a, d, c); }
        }
        for (let i = 0; i < 4; i++) { const y = (r, s) => [r[0], r[2] - 0.35, s * r[1] * 0.92]; tri(y(ribs[i], -1), y(ribs[i], 1), y(ribs[i + 1], 1)); tri(y(ribs[i], -1), y(ribs[i + 1], 1), y(ribs[i + 1], -1)); }
        tri(at(ribs[0], -1, 0), at(ribs[0], 1, 0), at(ribs[0], 1, 1)); tri(at(ribs[0], -1, 0), at(ribs[0], 1, 1), at(ribs[0], -1, 1));
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(v.length / 3 * 2), 2)); geo.computeVertexNormals();
        disposables.push(geo); g.add(new THREE.Mesh(geo, matHull));
        const bar = (w, h, d, x, y, z, rz = 0) => { const m = new THREE.Mesh(wallGeo, matWood); m.scale.set(w, h, d); m.position.set(x, y, z); m.rotation.z = rz; g.add(m); };
        bar(1.7, 0.9, 1.5, -3.9, 1.95, 0);
        if (p.wreck) { bar(0.18, 3, 0.18, 0.6, 2.4, 0, -0.5); g.rotation.set(0.3, p.rot, 0, 'YXZ'); g.position.set(p.x, -0.15, p.z); } else {
          bar(0.2, 6.4, 0.2, 0.6, 4.3, 0, -0.12); bar(6.6, 0.13, 0.13, 0.6, 6.1, 0, 0.62);
          const sail = new THREE.BufferGeometry(); sail.setAttribute('position', new THREE.Float32BufferAttribute([-2, 4.2, 0.1, 3.2, 8, 0.1, -1.6, 2.2, 0.55], 3)); sail.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(6), 2)); sail.computeVertexNormals();
          disposables.push(sail); g.add(new THREE.Mesh(sail, matSail)); g.rotation.y = p.rot; g.position.set(p.x, 0, p.z);
        }
        group.add(g); break;
      }
      case 'lighthouse': {
        const K = 1.4;                      // tall enough to see from every shore
        const cyl = (r0, r1, h, y, mat, n = 18) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h * K, n), mat); m.position.set(p.x, p.base + y * K, p.z); m.castShadow = true; group.add(m); };
        for (let i = 0; i < 6; i++) cyl(2.55 - i * 0.17, 2.72 - i * 0.17, 2.9, 1.45 + i * 2.9, i % 2 ? matBarn : matPlaster);
        cyl(2.7, 1.8, 0.7, 17.7, matStone); cyl(2.75, 2.75, 0.12, 18.6, matSteel);
        cyl(1.15, 1.15, 2, 19.2, matLamp, 12); cyl(0.12, 1.75, 1.3, 20.9, matBarn, 12);
        for (let i = 0; i < 8; i++) { const a = i * 0.785; boxMesh(matSteel, p.x + Math.cos(a) * 1.35, p.base + 19.2 * K, p.z + Math.sin(a) * 1.35, 0.1, 2 * K, 0.1); }
        // two sweeping shafts: additive cones, no real light, so night stays cheap
        const cone = new THREE.CylinderGeometry(1, 11, 150, 14, 1, true).rotateZ(Math.PI / 2).translate(-75, 0, 0);
        const ray = new THREE.MeshBasicMaterial({ color: 0xffe6a8, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
        sweep = new THREE.Group(); sweep.position.set(p.x, p.base + 19.2 * K, p.z); sweep.rotation.order = 'YXZ'; sweep.rotation.z = 0.05; sweep.userData.ray = ray;
        const twin = mergeGeometries([cone, cone.clone().rotateY(Math.PI)], false); disposables.push(twin); sweep.add(new THREE.Mesh(twin, ray)); group.add(sweep);
        const orb = new THREE.SphereGeometry(4.2, 14, 10), om = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
        sweep.add(new THREE.Mesh(orb, om)); disposables.push(orb, om);
        disposables.push(cone, ray); break;
      }
      case 'ocean': {
        const sm = new THREE.MeshStandardMaterial({ color: C.sea, transparent: true, opacity: 0.93, roughness: 0.08, metalness: 0.15 }); disposables.push(sm);
        const F = 900, h = p.half;
        const sheets = [[0, -h - F / 2, 2 * (h + F), F], [0, h + F / 2, 2 * (h + F), F], [-h - F / 2, 0, F, 2 * h], [h + F / 2, 0, F, 2 * h]].map(([x, z, w, d]) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, 0.3, z));
        const water = mergeGeometries(sheets, false); sheets.forEach((g) => g.dispose()); disposables.push(water);
        const wm = new THREE.Mesh(water, sm); wm.frustumCulled = false; group.add(wm);
        // shallows and a line of foam: two square rings, one mesh each
        const band = (a, b, y, color, opacity) => {
          const v = []; for (let i = 0; i < 4; i++) { const c = (r, j) => { const q = Math.PI / 4 + j * Math.PI / 2; return [Math.cos(q) * r * Math.SQRT2, y, Math.sin(q) * r * Math.SQRT2]; }; v.push(...c(a, i), ...c(a, i + 1), ...c(b, i + 1), ...c(a, i), ...c(b, i + 1), ...c(b, i)); }
          const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
          const mt = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }); disposables.push(g, mt);
          const m = new THREE.Mesh(g, mt); m.renderOrder = 1; group.add(m); return m;
        };
        band(h - 11, h + 26, 0.33, 0x5fd6cf, 0.3); foam = band(h - 12.5, h - 10.6, 0.35, 0xffffff, 0.55);
        break;
      }
      case 'sea': {
        const W = 180, D = (map.half ?? 260) * 2 + 200;
        const sg = new THREE.PlaneGeometry(W, D);
        const sm = new THREE.MeshStandardMaterial({ color: C.sea, transparent: true, opacity: 0.9, roughness: 0.06, metalness: 0.15 });
        disposables.push(sg, sm);
        const sea = new THREE.Mesh(sg, sm);
        sea.rotation.x = -Math.PI / 2;
        sea.position.set(p.x0 + W / 2, 0.35, p.z);
        group.add(sea); break;
      }
      default: break;
    }
  }

  // ---------- boundary marker fence (visual only) ----------
  const bGeo = new THREE.BoxGeometry(1, 1, 1);
  disposables.push(bGeo);
  const bMat = M(0xc7a273, 'sand');                // a low sand berm, not a dark wall
  for (const c of map.colliders) {
    if (c.tag !== 'bounds' || map.island) continue;           // an island ends in water, not a berm
    const m = new THREE.Mesh(bGeo, bMat);
    m.position.set(c.x, 0.5, c.z);
    m.scale.set(c.hw * 2 + 4, 1.0, c.hd * 2 + 4);
    group.add(m);
  }

  const stats = mergeStatics(group);

  const lamps = buildLamps(map, group, disposables);
  return {
    group,
    stats,
    /** 0 by day; windows and lanterns come on after sunset. */
    setGlow(k) {
      matWindowLit.emissiveIntensity = k * 1.5;
      lamps.set(k);
      matLamp.emissiveIntensity = 0.4 + k * 2.4;
      if (sweep) { sweep.visible = k > 0.1; sweep.userData.ray.opacity = Math.min(0.2, k * 0.14); }
    },
    /** Moving parts: the lighthouse beam. */
    animate(t) { if (sweep) sweep.rotation.y = t * 0.45; if (foam) { const s = 1 + Math.sin(t * 0.7) * 0.006; foam.scale.set(s, 1, s); } },
    textures,
    dispose() {
      group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      disposables.forEach((d) => d.dispose?.());
      // textures are shared with the characters; the Game disposes them
    },
  };
}

/** Push a smooth lump about so it reads as broken rock (or foliage). Same result every time. */
function roughen(geo, amount, freq, smooth = false) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = Math.sin(x * freq * 2.1 + 1.3) * Math.cos(y * freq * 1.7 + z * freq) + 0.5 * Math.sin((x + z) * freq * 3.3 + y * 2);
    const k = 1 + n * amount * 0.6;
    p.setXYZ(i, x * k, y * k, z * k);
  }
  geo.computeVertexNormals();
  if (smooth) {                         // unindexed, so faceted: point the normals outward for a soft leafy lump
    const n = geo.attributes.normal;
    for (let i = 0; i < p.count; i++) { const l = Math.hypot(p.getX(i), p.getY(i), p.getZ(i)) || 1; n.setXYZ(i, p.getX(i) / l, p.getY(i) / l, p.getZ(i) / l); }
  }
  return geo;
}

/**
 * Age for the world's surfaces, in the shader so it costs no texture: walls
 * darken and gather sand toward the ground, and broad uneven patches break up
 * the tiling. Without it buildings looked pasted onto the desert.
 */
function weathered(m, amount) {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vOW;
      // a few crossed waves: uneven enough to hide tiling, and cheap on a phone
      float owBroad(vec3 p) { return 0.5 + 0.25 * (sin(p.x * 0.31 + 1.7 * sin(p.z * 0.23 + p.y * 0.4)) + sin(p.z * 0.37 - p.x * 0.17 + p.y * 0.6)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { float broad = owBroad(vOW);
        ${amount >= 1 ? `float foot = 1.0 - smoothstep(0.0, 1.5, vOW.y + broad * 0.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.66, 0.6, 0.55), foot * 0.75);` : ''}
        diffuseColor.rgb *= ${(1 - 0.17 * amount).toFixed(3)} + broad * ${(0.34 * amount).toFixed(3)}; }`);
  };
  m.customProgramCacheKey = () => `weathered${amount}`;
}

/**
 * A soft dark skirt on the sand round every building and prop: the ambient
 * shadow a phone cannot afford to compute. One mesh for the whole island.
 */
function buildContactShade(map, group, disposables) {
  const pos = [], col = [];
  const quad = (a, b, c, d, ka, kb) => {            // a,b inner edge (dark), c,d outer edge (clear)
    for (const [p, k] of [[a, ka], [d, kb], [b, ka], [b, ka], [d, kb], [c, kb]]) { pos.push(p[0], 0.045, p[1]); col.push(0.05, 0.025, 0.04, k); }
  };
  for (const c of map.colliders) {
    if (c.bottom > 0.2 || c.top < 0.4 || c.tag === 'bounds' || c.hw * c.hd > 1500) continue;
    const r = Math.min(1.5, 0.45 + c.top * 0.28), k = Math.min(0.5, 0.26 + c.top * 0.06);
    const x0 = c.x - c.hw, x1 = c.x + c.hw, z0 = c.z - c.hd, z1 = c.z + c.hd;
    const I = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], O = [[x0 - r, z0 - r], [x1 + r, z0 - r], [x1 + r, z1 + r], [x0 - r, z1 + r]];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad(I[i], I[j], O[j], O[i], k, 0); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -1;
  group.add(mesh);
  disposables.push(geo, mat);
}

/** Curved spine and individual leaflets, baked into the shared palm batch. */
function buildPalmFrond() {
  const points = [];
  const height = (x) => 0.69 * x - 0.26 * x * x;
  for (let i = 0; i < 8; i++) {
    const x = i * 0.26;
    const y = height(x);
    const t = x + 0.26;
    const width = 0.025 * (1 - i / 8);
    points.push(x, y, -width, t, height(t), 0, x, y, width);
    if (i === 0) continue;
    const span = 0.57 * Math.sin(Math.PI * (i + 1) / 10);
    for (const side of [-1, 1]) {
      const tip = x + span * 0.86;
      points.push(x - 0.17, height(x - 0.17), 0, x + 0.058, y, 0, tip, height(tip) - 0.08, side * span);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  // The statics merger projects world-space UVs for this material family.
  geo.computeVertexNormals();
  return geo;
}

/**
 * Re-project UVs from world position so texel density is constant everywhere.
 *
 * A BoxGeometry scaled into a 9m x 3.4m wall drags its 0..1 UVs across the
 * whole face, so brickwork smears. Picking the dominant axis of each face and
 * projecting world coordinates onto the other two fixes that for all the
 * axis-aligned architecture in this map, with no extra draw cost.
 */
function applyWorldUVs(geometry, scale = 1) {
  const pos = geometry.attributes.position;
  const nor = geometry.attributes.normal;
  if (!pos || !nor) return;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    let u, v;
    if (ny >= nx && ny >= nz) { u = x; v = z; }        // floor / ceiling
    else if (nx >= nz) { u = z; v = y; }               // wall facing X
    else { u = x; v = y; }                             // wall facing Z
    uv[i * 2] = u / scale;
    uv[i * 2 + 1] = v / scale;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/**
 * The map is static, so every mesh sharing a material can become ONE mesh.
 * This is the single biggest mobile win here: ~150 draw calls drop to ~10.
 * Transparent meshes (water, the zone wall) are left alone — merging them
 * would break their draw order.
 */
function mergeStatics(group) {
  group.updateMatrixWorld(true);
  const byMaterial = new Map();
  const originals = [];

  group.traverse((o) => {
    if (!o.isMesh || !o.geometry || Array.isArray(o.material)) return;
    if (o.material.transparent) return;
    if (!byMaterial.has(o.material)) byMaterial.set(o.material, []);
    // Box/Cylinder geometries are indexed, Dodecahedron is not — mergeGeometries
    // refuses mixed sets, so normalise everything to non-indexed first.
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone());
    g.applyMatrix4(o.matrixWorld);
    if (o.userData.worldUV !== false) applyWorldUVs(g);
    byMaterial.get(o.material).push(g);
    originals.push(o);
  });

  const before = originals.length;
  for (const o of originals) o.parent?.remove(o);

  let after = 0;
  for (const [material, geos] of byMaterial) {
    if (!geos.length) continue;
    const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    geos.forEach((g) => { if (g !== merged) g.dispose(); });
    if (!merged) continue;                       // attribute mismatch: skip, keep it safe
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    after += 1;
  }
  return { meshesBefore: before, meshesAfter: after };
}

/**
 * A lantern beside every door with a pool of warm light on the sand: three
 * instanced batches and no real lights, so night costs a phone nothing.
 */
function buildLamps(map, group, disposables) {
  const spots = map.buildings.filter((b) => b.style !== 'tent').map((b) => {
    const h = b.door === 'n' || b.door === 's', s = b.door === 'n' || b.door === 'w' ? -1 : 1;
    const out = (h ? b.d : b.w) / 2 + 0.3;
    return h ? { x: b.x + 1.45, z: b.z + s * out, ox: 0, oz: s } : { x: b.x + s * out, z: b.z + 1.45, ox: s, oz: 0 };
  });
  const c = 64, cv = document.createElement('canvas'); cv.width = cv.height = c;
  const g = cv.getContext('2d'), rg = g.createRadialGradient(c / 2, c / 2, 0, c / 2, c / 2, c / 2);
  rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.4, 'rgba(255,255,255,.35)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg; g.fillRect(0, 0, c, c);
  const tex = new THREE.CanvasTexture(cv);
  const cageMat = new THREE.MeshStandardMaterial({ color: 0x3a2c22, roughness: 0.6, metalness: 0.5 });
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffa040, emissiveIntensity: 0 });
  const poolMat = new THREE.MeshBasicMaterial({ color: 0xff9a45, map: tex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const parts = [
    [new THREE.BoxGeometry(0.2, 0.08, 0.2), cageMat, 2.42],
    [new THREE.OctahedronGeometry(0.14), bulbMat, 2.24],
    [new THREE.PlaneGeometry(7, 7).rotateX(-Math.PI / 2), poolMat, 0.06],
  ];
  const m = new THREE.Matrix4();
  const meshes = parts.map(([geo, mat, y], k) => {
    const inst = new THREE.InstancedMesh(geo, mat, spots.length);
    spots.forEach((s, i) => { const o = k === 2 ? 1.5 : 0; inst.setMatrixAt(i, m.makeTranslation(s.x + s.ox * o, y, s.z + s.oz * o)); });
    inst.frustumCulled = false;
    group.add(inst);
    disposables.push(mat, inst);
    return inst;
  });
  disposables.push(tex);
  return {
    set(k) {
      bulbMat.emissiveIntensity = k * 3;
      poolMat.opacity = Math.min(0.6, k * 0.42);
      meshes[2].visible = k > 0;
    },
  };
}

/** Translucent cylinder marking the safe-zone boundary. */
export function buildZoneVisual() {
  // Kept deliberately short: a tall wall would tint the whole sky from the
  // inside and read as fog rather than as a boundary.
  const WALL_H = 22;
  const geo = new THREE.CylinderGeometry(1, 1, WALL_H, 48, 1, true);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x35d6d0, transparent: true, opacity: 0.10,
    side: THREE.DoubleSide, depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = WALL_H / 2;
  const ringGeo = new THREE.RingGeometry(0.985, 1, 64);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x9ff7ee, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.08;
  const group = new THREE.Group();
  group.add(mesh); group.add(ring);
  return {
    group,
    update(zone) {
      mesh.scale.set(zone.radius, 1, zone.radius);
      ring.scale.set(zone.radius, zone.radius, 1);
      group.position.set(zone.center.x, 0, zone.center.z);
      const danger = zone.state === 'shrinking';
      mat.color.setHex(danger ? 0xff4d6d : 0x35d6d0);
      ringMat.color.setHex(danger ? 0xff90a5 : 0x9ff7ee);
    },
    dispose() { geo.dispose(); mat.dispose(); ringGeo.dispose(); ringMat.dispose(); },
  };
}
