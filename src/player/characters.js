import { buildDallahGeometry } from '../world/dallah.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { getSharedTextures } from '../world/textures.js';
import { buildHumanoid, disposeHumanoidMaterials } from './humanoid.js';

/**
 * The cast: Saeed, Meera, the rivals, Uncle Mansour and OCTA, all built in code
 * at runtime. Fighters share the jointed body in humanoid.js.
 */

export const PALETTE = {
  armor: 0x2e3350,
  armorLight: 0x3a3055,
  purple: 0x8250ff,
  purpleLight: 0x9b7bff,
  gold: 0xe8bd47,
  skin: 0xb07a4e,
  cloth: 0x4a5270,
  octa: 0x8b4cf0,
  visor: 0x39e0d0,
};

/**
 * Characters use the same PBR pipeline as the world. With MeshLambertMaterial
 * they ignored the environment map entirely and read as flat black cut-outs
 * next to textured terrain.
 */
function mat(color, opts = {}) {
  const { surface, family = 'hard', ...rest } = opts;
  const t = surface ? getSharedTextures(CHAR_QUALITY).maps?.[surface] : null;
  const m = new THREE.MeshStandardMaterial({
    color,
    roughness: rest.roughness ?? (t ? t.roughness : 0.78),
    metalness: rest.metalness ?? (t ? t.metalness : 0.0),
    map: t ? t.map : null,
    normalMap: t ? t.normalMap : null,
    ...rest,
  });
  // Authoring material: its colour is baked into vertex colours at build time
  // and it is then thrown away (see compactRig).
  m.userData.family = family;
  return m;
}

/**
 * One material per SURFACE FAMILY, shared by every character on the map.
 *
 * Detailed characters were costing ~25 draw calls each (7 materials x 7
 * animated nodes), which put the frame at 178 calls with six of them on
 * screen. Baking each part's colour into vertex colours collapses that to two
 * materials per node without losing a single visual detail.
 */
let familyMaterials = null;
function getFamilyMaterials() {
  if (familyMaterials) return familyMaterials;
  const t = getSharedTextures(CHAR_QUALITY).maps ?? {};
  familyMaterials = {
    hard: new THREE.MeshStandardMaterial({
      // Metalness above ~0.2 turns dark tactical colours into pure silhouette,
      // because metals have no diffuse term.
      vertexColors: true, roughness: 0.48, metalness: 0.14,
      // colour comes from the vertex colours; the dark albedo map would
      // multiply every outfit towards black, so only the surface detail is used
      normalMap: t.armour?.normalMap ?? null,
    }),
    soft: new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.93, metalness: 0.0,
      normalMap: t.cloth?.normalMap ?? null,
    }),
  };
  return familyMaterials;
}
export function clearCharacterMaterials() {
  disposeHumanoidMaterials();
  if (!familyMaterials) return;
  Object.values(familyMaterials).forEach((m) => m.dispose());
  familyMaterials = null;
}

/** Quality the character textures were built at; set once by the Game. */
let CHAR_QUALITY = 'med';
export function setCharacterQuality(q) { CHAR_QUALITY = q; }

/**
 * Bevelled box: the corner radius scales with the part, so limbs read as
 * rounded forms and thin trim keeps a crisp edge. Hard 90-degree corners are
 * what made the first-generation characters look like crates.
 */
function RB(w, h, d) {
  const r = Math.min(0.045, Math.min(w, h, d) * 0.34);
  return new RoundedBoxGeometry(w, h, d, 2, r);
}

function part(geo, material, x, y, z) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

/**
 * Collapse each animated rig node's own meshes down to one mesh per material.
 * The nodes still rotate independently, so animation is unaffected, but a
 * character drops from ~25 draw calls to ~12 — with six of them on screen that
 * is the difference between 30 and 60fps on a mid-range phone.
 */
function compactRig(rig) {
  const fam = getFamilyMaterials();
  for (const node of Object.values(rig)) {
    const meshes = node.children.filter((c) => c.isMesh && c.geometry && !Array.isArray(c.material));
    if (!meshes.length) continue;
    const groups = new Map();                 // family key -> geometries
    const keep = [];
    for (const m of meshes) {
      const family = m.material.userData?.family;
      if (!family || !fam[family]) { keep.push(m); continue; }   // e.g. the emissive visor
      const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone());
      m.updateMatrix();
      g.applyMatrix4(m.matrix);
      // bake this part's colour into the geometry
      const c = m.material.color.clone();
      const n = g.attributes.position.count;
      const colors = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      if (!groups.has(family)) groups.set(family, []);
      groups.get(family).push(g);
    }
    if (!groups.size) continue;
    const removedGeometries = new Set();
    for (const mesh of meshes) {
      if (keep.includes(mesh)) continue;
      node.remove(mesh);
      removedGeometries.add(mesh.geometry);
    }
    for (const mesh of keep) removedGeometries.delete(mesh.geometry);
    removedGeometries.forEach((geometry) => geometry.dispose());
    for (const [family, geos] of groups) {
      const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
      geos.forEach((g) => { if (g !== merged) g.dispose(); });
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, fam[family]);
      mesh.castShadow = true;
      node.add(mesh);
    }
  }
}

/** SAEED — hero colours: black/deep-purple tactical armour with gold detail. */
export function buildSaeed(skin = null) {
  return buildHumanoid({
    primary: skin?.primary ?? PALETTE.armor, accent: skin?.accent ?? PALETTE.purple,
    gold: skin?.gold ?? PALETTE.gold, cloth: skin?.cloth ?? PALETTE.cloth,
    visor: skin?.visor ?? PALETTE.visor, head: 'falcon', textures: getSharedTextures(CHAR_QUALITY).maps,
  });
}

/** Meera, the Duo teammate: teal scarf and visor, so she never reads as a rival. */
export function buildWingman(id) {
  const look = id === 'hamad'
    ? { primary: 0x34506e, accent: 0x4f8fd6, gold: 0xcfe2ff, cloth: 0x27364a, visor: 0x9fd0ff, head: 'cap', pack: 0 }
    : { primary: 0x6a5632, accent: 0xe0b050, gold: 0xfff0c8, cloth: 0x4a3d28, visor: 0xffe08a, head: 'shemagh', pack: 2, scale: 0.96 };
  return buildHumanoid({ ...look, textures: getSharedTextures(CHAR_QUALITY).maps });
}
/** Meera leads the crew: teal scarf and visor. */
export function buildMeera() {
  return buildHumanoid({
    primary: 0x3d5a66, accent: 0x1fae9f, gold: 0xf1d79a, cloth: 0x2c3f4d, visor: 0x7dffe9,
    head: 'shemagh', pack: 1, scale: 0.97, textures: getSharedTextures(CHAR_QUALITY).maps,
  });
}

/**
 * Parachute canopy in EVENTO purple and gold panels, with rigging lines down
 * to the harness. One shared material and vertex colours: two draw calls.
 */
export function buildParachute() {
  const root = new THREE.Group();
  const geo = new THREE.SphereGeometry(2.6, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2.4);
  geo.scale(1, 0.5, 1);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const purple = new THREE.Color(0x7a4dff);
  const gold = new THREE.Color(0xe8bd47);
  for (let i = 0; i < pos.count; i++) {
    const a = Math.atan2(pos.getZ(i), pos.getX(i)) + Math.PI;
    const c = Math.floor(a / (Math.PI * 2) * 8) % 2 ? gold : purple;
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const canopyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide });
  const canopy = new THREE.Mesh(geo, canopyMat);
  canopy.position.y = 4.2;
  canopy.castShadow = true;
  root.add(canopy);
  const lineMat = new THREE.MeshBasicMaterial({ color: 0x2a2238 });
  const lines = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const top = new THREE.Vector3(Math.cos(a) * 2.2, 4.4, Math.sin(a) * 2.2);
    const bottom = new THREE.Vector3(0, 1.45, 0);
    const len = top.distanceTo(bottom);
    const g = new THREE.CylinderGeometry(0.012, 0.012, len, 3);
    g.translate(0, len / 2, 0);
    const dir = top.clone().sub(bottom).normalize();
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    g.translate(bottom.x, bottom.y, bottom.z);
    lines.push(g);
  }
  const rig = new THREE.Mesh(mergeGeometries(lines, false), lineMat);
  lines.forEach((g) => g.dispose());
  root.add(rig);
  root.visible = false;
  return {
    root,
    dispose() { geo.dispose(); rig.geometry.dispose(); canopyMat.dispose(); lineMat.dispose(); },
  };
}

// Distinct tactical palettes so ten players read apart at a glance: desert
// tan, urban grey, olive, navy, maroon, multicam-ish brown...
const BOT_SKINS = [
  { primary: 0x8a7350, accent: 0x5c4a30, gold: 0xc9b07a, cloth: 0x6e5d43 },
  { primary: 0x5d6670, accent: 0x2b7f8c, gold: 0xa8c0c4, cloth: 0x4a5058 },
  { primary: 0x56613f, accent: 0x3d4a2a, gold: 0xb6c47a, cloth: 0x4b5536 },
  { primary: 0x2f3e5c, accent: 0x4a6aa0, gold: 0xa0b4d8, cloth: 0x2a3550 },
  { primary: 0x6a2f34, accent: 0x9a3b3b, gold: 0xd9a08a, cloth: 0x4f2a2d },
  { primary: 0x7a6248, accent: 0x9a7a4a, gold: 0xd8c08a, cloth: 0x5a4a38 },
  { primary: 0x40464c, accent: 0xc9772b, gold: 0xe8b060, cloth: 0x33383d },
  { primary: 0x4a3b5c, accent: 0x7a5aa0, gold: 0xc4a0e0, cloth: 0x3a2f48 },
  { primary: 0x5a5a48, accent: 0x8a8a5a, gold: 0xd0d0a0, cloth: 0x484838 },
];
const HEADS = ['helmet', 'shemagh', 'cap'];
export function buildBotModel(index) {
  const skin = BOT_SKINS[index % BOT_SKINS.length];
  return buildHumanoid({ ...skin, visor: 0xff5a4a, head: HEADS[index % 3], pack: (index * 2 + 1) % 3, textures: getSharedTextures(CHAR_QUALITY).maps });
}

/** Mansour has a civilian thobe, ghutra and brass serving dallah. */
export function buildMansour() {
  const root = new THREE.Group();
  const robe = mat(0xeee3cd, { family: 'soft' });
  const seam = mat(0xcfc0a5, { family: 'soft' });
  const scarf = mat(0xeee7da, { family: 'soft' });
  const skin = mat(0xa76c46, { family: 'soft' });
  const hair = mat(0x51443d, { family: 'soft' });
  const dark = mat(0x272324);
  const brass = mat(0xc68d3b);
  const materials = [robe, seam, scarf, skin, hair, dark, brass];
  const group = (parent, x, y, z) => {
    const node = new THREE.Group();
    node.position.set(x, y, z);
    parent.add(node);
    return node;
  };
  const oval = (material, x, y, z, sx, sy, sz) => {
    const mesh = part(new THREE.SphereGeometry(1, 12, 8), material, x, y, z);
    mesh.scale.set(sx, sy, sz);
    return mesh;
  };
  const profile = (points, material, x, y, z, depth = 1) => {
    const geometry = new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 16);
    geometry.scale(1, 1, depth);
    return part(geometry, material, x, y, z);
  };

  const hips = group(root, 0, 0.92, 0);
  const spine = group(hips, 0, 0, 0);
  spine.add(profile([
    [0, -0.8], [0.28, -0.8], [0.275, -0.58], [0.248, -0.22], [0.226, 0.10],
    [0.233, 0.41], [0.25, 0.54], [0.17, 0.61], [0.075, 0.64], [0, 0.64],
  ], robe, 0, 0, 0, 0.68));
  spine.add(part(RB(0.026, 0.29, 0.01), seam, 0, 0.47, 0.164));
  spine.add(part(RB(0.096, 0.086, 0.014), seam, -0.12, 0.42, 0.155));
  spine.add(profile([[0, 0], [0.077, 0], [0.067, 0.13], [0, 0.13]], skin, 0, 0.59, 0));
  spine.add(part(new THREE.CylinderGeometry(0.078, 0.091, 0.045, 12), seam, 0, 0.645, 0));

  const head = group(spine, 0, 0.78, 0.008);
  head.add(oval(skin, 0, 0, 0, 0.111, 0.135, 0.106));
  head.add(oval(skin, 0, -0.001, 0.108, 0.021, 0.035, 0.031));
  head.add(oval(hair, 0, -0.078, 0.044, 0.093, 0.069, 0.085));
  for (const side of [-1, 1]) {
    head.add(oval(dark, side * 0.043, 0.025, 0.099, 0.017, 0.008, 0.012));
    head.add(oval(hair, side * 0.043, 0.049, 0.096, 0.024, 0.007, 0.012));
    const fold = oval(scarf, side * 0.099, -0.082, -0.037, 0.042, 0.22, 0.085);
    fold.rotation.z = side * 0.12;
    head.add(fold);
  }
  head.add(oval(scarf, 0, -0.105, -0.087, 0.11, 0.24, 0.06));
  head.add(oval(scarf, 0, 0.09, -0.006, 0.132, 0.072, 0.122));
  for (const y of [0.12, 0.139]) {
    const agal = part(new THREE.TorusGeometry(0.111, 0.011, 6, 20), dark, 0, y, -0.007);
    agal.rotation.x = Math.PI / 2;
    agal.scale.y = 0.91;
    head.add(agal);
  }

  function arm(side) {
    const node = group(spine, side * 0.239, 0.54, 0);
    node.add(profile([[0, -0.43], [0.055, -0.43], [0.071, -0.23], [0.091, -0.05], [0, 0.04]], robe, 0, 0, 0, 0.95));
    node.add(part(new THREE.CylinderGeometry(0.057, 0.053, 0.032, 12), seam, 0, -0.423, 0));
    node.add(oval(skin, 0, -0.473, 0.008, 0.045, 0.063, 0.035));
    return node;
  }
  function foot(side) {
    const node = group(hips, side * 0.113, 0, 0);
    node.add(part(RB(0.13, 0.067, 0.22), dark, 0, -0.878, 0.041));
    return node;
  }
  const armL = arm(-1), armR = arm(1), legL = foot(-1), legR = foot(1);
  // Rotate the socket relative to the idle arm so the dallah stays upright.
  const pot = group(armR, 0.045, -0.50, 0.087);
  pot.rotation.x = 0.12;
  pot.add(part(buildDallahGeometry(), brass, 0, 0, 0));
  const rig = { hips, spine, head, armL, armR, legL, legR };
  compactRig({ ...rig, pot });
  return {
    root, rig, pot,
    dispose() {
      root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      materials.forEach((m) => m.dispose());
    },
  };
}

/** OCTA — small purple octopus companion. */
export function buildOcta() {
  const root = new THREE.Group();
  const body = mat(PALETTE.octa,{roughness:.35});
  const eye = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pupil = new THREE.MeshBasicMaterial({ color: 0x140f22 });
  const goldM = mat(PALETTE.gold);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), body);
  head.scale.set(1, 1.15, 1);
  head.castShadow = true;
  root.add(head);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.022, 6, 14), goldM);
  band.position.y = 0.1;
  band.rotation.x = Math.PI / 2;
  head.add(band);

  const eL = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), eye);
  eL.position.set(-0.1, 0.06, 0.2); head.add(eL);
  const eR = eL.clone(); eR.position.x = 0.1; head.add(eR);
  const pL = new THREE.Mesh(new THREE.SphereGeometry(0.038, 6, 5), pupil);
  pL.position.set(-0.1, 0.06, 0.26); head.add(pL);
  const pR = pL.clone(); pR.position.x = 0.1; head.add(pR);

  const tentacles = [];
  const path=new THREE.CatmullRomCurve3([new THREE.Vector3(),new THREE.Vector3(.035,-.12,0),new THREE.Vector3(.094,-.23,0),new THREE.Vector3(.178,-.24,0),new THREE.Vector3(.215,-.17,0)]);
  const tgeo=new THREE.TubeGeometry(path,12,.047,7,false);
  for(let k=0;k<8;k++){
    const a=k*Math.PI/4;
    const spike=part(new THREE.ConeGeometry(.054,k%2?.101:.158,5),goldM,.152*Math.sin(a),.247,.152*Math.cos(a));
    spike.userData.crown = true;
    head.add(spike);
  }
  band.position.y=.181;band.scale.setScalar(.92);
  const ruby=part(new THREE.OctahedronGeometry(.039),new THREE.MeshBasicMaterial({color:0x83fff6}),0,.186,.193);
  ruby.userData.crown = band.userData.crown = true;
  head.add(ruby);
  for(const x of [-.1,.1]){
    const shine=part(new THREE.SphereGeometry(.014,8,6),eye,x-.011,.074,.296);
    head.add(shine);
  }
  const smile=part(new THREE.TorusGeometry(.044,.009,6,18,Math.PI),pupil,0,-.033,.254);
  smile.rotation.z=Math.PI;head.add(smile);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const t = new THREE.Group();
    t.position.set(Math.cos(a) * 0.15, -0.2, Math.sin(a) * 0.15);
    const m = new THREE.Mesh(tgeo, body);
    m.rotation.y = -a;
    t.add(m);
    t.userData.phase = a;
    root.add(t);
    tentacles.push(t);
  }
  return {
    root,
    rig: { head, tentacles },
    materials: [body, eye, pupil, goldM],
    dispose() {
      root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    },
  };
}
