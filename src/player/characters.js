import { buildDallahGeometry } from '../world/dallah.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { getSharedTextures } from '../world/textures.js';

/**
 * Placeholder low-poly characters, built from primitives at runtime (zero asset
 * download, ~300 tris each). They expose the SAME rig part names a real GLB
 * skeleton would, so `Animator` keeps working when art is swapped in later —
 * see ARCHITECTURE.md "Replacing placeholder characters".
 */

export const PALETTE = {
  armor: 0x3a3452,
  armorLight: 0x3a3055,
  purple: 0x8250ff,
  purpleLight: 0x9b7bff,
  gold: 0xe8bd47,
  skin: 0xb07a4e,
  cloth: 0x463d63,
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
 * @param {{primary?:number, accent?:number, cloth?:number, emblem?:boolean, scale?:number}} opts
 * @returns {{root:THREE.Group, rig:Record<string,THREE.Object3D>, dispose:Function}}
 */
export function buildHumanoid(opts = {}) {
  const primary = opts.primary ?? PALETTE.armor;
  const accent = opts.accent ?? PALETTE.purple;
  const gold = opts.gold ?? PALETTE.gold;
  const cloth = opts.cloth ?? PALETTE.cloth;

  const root = new THREE.Group();
  const mArmor = mat(primary, { family: 'hard' });
  const mAccent = mat(accent, { family: 'hard' });
  const mGold = mat(gold, { family: 'hard' });
  const mSkin = mat(PALETTE.skin, { family: 'soft' });
  const mCloth = mat(cloth, { family: 'soft' });
  const mRubber = mat(0x26242e, { family: 'hard' });
  // the visor glows, so it stays unlit and emissive
  const mVisor = new THREE.MeshStandardMaterial({
    color: opts.visor ?? PALETTE.visor,
    emissive: new THREE.Color(opts.visor ?? PALETTE.visor),
    emissiveIntensity: 1.4, roughness: 0.15, metalness: 0.1,
  });
  const materials = [mArmor, mAccent, mGold, mSkin, mCloth, mVisor, mRubber];

  // hips -> spine -> chest -> head, arms and legs hang off spine/hips.
  // v2.2 body: capsule limbs, a shaped torso, helmet, plate carrier and a
  // backpack. Same rig node names as before, so animation is unchanged.
  const hips = new THREE.Group(); hips.position.y = 0.92; root.add(hips);
  const spine = new THREE.Group(); hips.add(spine);
  const cap = (r, len, m, x, y, z, sx = 1, sz = 1) => {
    const mesh = part(new THREE.CapsuleGeometry(r, len, 3, 10), m, x, y, z);
    mesh.scale.set(sx, 1, sz);
    return mesh;
  };
  const ball = (r, m, x, y, z, sx = 1, sy = 1, sz = 1) => {
    const mesh = part(new THREE.SphereGeometry(r, 12, 8), m, x, y, z);
    mesh.scale.set(sx, sy, sz);
    return mesh;
  };

  // pelvis and torso
  spine.add(part(RB(0.36, 0.2, 0.24), mCloth, 0, 0.06, 0));                    // pelvis
  spine.add(cap(0.19, 0.26, mCloth, 0, 0.38, 0, 1.28, 0.78));                  // shirt torso
  // plate carrier: front and back plates, side cummerbund, shoulder straps
  spine.add(part(RB(0.42, 0.36, 0.07), mArmor, 0, 0.42, 0.135));
  spine.add(part(RB(0.42, 0.38, 0.07), mArmor, 0, 0.43, -0.13));
  spine.add(part(RB(0.47, 0.16, 0.3), mArmor, 0, 0.3, 0));
  for (const sx of [-0.13, 0.13]) spine.add(part(RB(0.07, 0.05, 0.3), mArmor, sx, 0.62, 0));
  // magazine pouches and radio
  for (let i = -1; i <= 1; i++) spine.add(part(RB(0.1, 0.13, 0.06), mRubber, i * 0.12, 0.33, 0.18));
  spine.add(part(RB(0.06, 0.14, 0.06), mRubber, -0.2, 0.5, 0.15));
  spine.add(part(RB(0.44, 0.04, 0.32), mGold, 0, 0.215, 0));                  // trim
  spine.add(part(RB(0.4, 0.07, 0.27), mRubber, 0, 0.12, 0));                  // belt
  // backpack with a bedroll on top: the silhouette that reads "battle royale"
  spine.add(part(RB(0.34, 0.4, 0.17), mAccent, 0, 0.42, -0.25));
  spine.add(part(RB(0.26, 0.16, 0.08), mCloth, 0, 0.33, -0.36));
  const roll = part(new THREE.CylinderGeometry(0.07, 0.07, 0.36, 10), mCloth, 0, 0.67, -0.25);
  roll.rotation.z = Math.PI / 2; spine.add(roll);
  // shoulders
  spine.add(ball(0.1, mAccent, -0.29, 0.6, 0, 1.15, 0.85, 1.1));
  spine.add(ball(0.1, mAccent, 0.29, 0.6, 0, 1.15, 0.85, 1.1));
  // neck
  spine.add(cap(0.06, 0.06, mSkin, 0, 0.71, 0));

  const head = new THREE.Group(); head.position.y = 0.8; spine.add(head);
  head.add(ball(0.125, mSkin, 0, 0.02, 0, 0.95, 1.08, 1));                    // head
  head.add(ball(0.055, mSkin, 0, -0.06, 0.08, 1.1, 0.8, 0.9));               // jaw
  // shemagh round the neck and lower face
  head.add(part(new THREE.CylinderGeometry(0.115, 0.13, 0.1, 12), mCloth, 0, -0.09, 0));
  // helmet: shell, brim and side rails
  head.add(part(new THREE.SphereGeometry(0.152, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mArmor, 0, 0.04, -0.005));
  head.add(part(new THREE.CylinderGeometry(0.158, 0.158, 0.035, 14), mArmor, 0, 0.045, -0.005));
  for (const sx of [-1, 1]) head.add(part(RB(0.02, 0.05, 0.16), mRubber, sx * 0.152, 0.07, 0));
  // The copper falcon. A broad visor and wing-shaped gold trim give the
  // hero a readable silhouette even at phone resolution.
  if(opts.emblem!==false){
    head.scale.setScalar(1.24);
    head.add(part(RB(.316,.147,.115),mRubber,0,.027,.104));
    head.add(part(RB(.258,.095,.125),mArmor,0,-.056,.086));
    for(const side of [-1,1]){
      const lens=part(RB(.110,.040,.025),mVisor,side*.07,.028,.165);
      lens.rotation.z=side*.22;head.add(lens);
      const brow=part(RB(.17,.023,.04),mGold,side*.073,.083,.151);
      brow.rotation.z=side*.19;head.add(brow);
      const wing=part(RB(.048,.139,.09),mAccent,side*.156,.105,-.01);
      wing.rotation.z=-side*.36;head.add(wing);
      head.add(ball(.05,mGold,side*.159,.011,.012,.52,1,1));
      head.add(ball(.034,mRubber,side*.175,.011,.012,.54,1,1));
      const plate=part(RB(.22,.055,.083),mAccent,side*.11,.54,.175);
      plate.rotation.z=side*.47;spine.add(plate);
      const line=part(RB(.19,.013,.045),mGold,side*.115,.49,.19);
      line.rotation.z=side*.47;spine.add(line);
      for(let j=0;j<3;j++)head.add(part(RB(.011,.043,.013),mRubber,side*(.021+j*.022),-.058,.148));
    }
    const crest=part(new THREE.OctahedronGeometry(.063),mGold,0,.128,.122);
    crest.scale.set(.53,1,.59);head.add(crest);
    head.add(part(RB(.039,.035,.21),mGold,0,.184,-.01));
    const jewel=part(new THREE.OctahedronGeometry(.058),mGold,0,.48,.21);
    jewel.scale.z=.45;spine.add(jewel);
    spine.add(part(RB(.15,.15,.025),mGold,0,.46,-.348));
    spine.add(part(RB(.113,.113,.026),mArmor,0,.46,-.352));
    spine.add(part(new THREE.OctahedronGeometry(.05),mVisor,0,.46,-.37));
    const wrap=ball(.163,mAccent,0,.69,.01,1.4,.47,1.2);wrap.rotation.z=.1;spine.add(wrap);
  }else{
    head.add(part(RB(.25,.067,.05),mRubber,0,.03,.105));
    head.add(part(RB(.195,.024,.024),mVisor,0,.03,.135));
  }

  // Arms: sleeve, forearm, glove; pivot at the shoulder.
  const buildArm = (side) => {
    const g = new THREE.Group();
    g.position.set(side * 0.33, 0.6, 0);
    g.add(cap(0.068, 0.16, mCloth, 0, -0.14, 0));
    g.add(part(RB(0.15, 0.1, 0.15), mAccent, 0, -0.07, 0));                  // upper arm guard
    g.add(cap(0.058, 0.18, mCloth, 0, -0.37, 0));
    g.add(part(new THREE.CylinderGeometry(0.066, 0.066, 0.05, 10), mGold, 0, -0.475, 0));   // cuff
    g.add(ball(0.062, mRubber, 0, -0.545, 0.01, 1, 1.15, 1.1));              // glove
    spine.add(g);
    return g;
  };
  const armL = buildArm(-1);
  const armR = buildArm(1);

  // Legs: thigh, knee pad, shin, boot; pivot at the hip.
  const buildLeg = (side) => {
    const g = new THREE.Group();
    g.position.set(side * 0.12, 0, 0);
    g.add(cap(0.088, 0.2, mCloth, 0, -0.18, 0));
    g.add(part(RB(0.06, 0.12, 0.13), mRubber, side * 0.085, -0.2, 0.02));    // thigh pocket
    g.add(cap(0.072, 0.2, mCloth, 0, -0.45, 0));
    g.add(ball(0.07, mArmor, 0, -0.32, 0.055, 1.05, 1.05, 0.7));             // knee pad
    g.add(part(RB(0.15, 0.12, 0.26), mRubber, 0, -0.615, 0.035));            // boot
    g.add(part(RB(0.155, 0.035, 0.27), mArmor, 0, -0.665, 0.035));           // sole
    hips.add(g);
    return g;
  };
  const legL = buildLeg(-1);
  const legR = buildLeg(1);

  // Weapon socket on the right hand. The arm hangs down the -Y axis, so the
  // socket is rotated a quarter turn: a weapon modelled pointing down its own
  // +Z then points wherever the arm points.
  const weaponSocket = new THREE.Group();
  weaponSocket.position.set(0, -0.56, 0.05);
  weaponSocket.rotation.x = Math.PI / 2;
  armR.add(weaponSocket);

  const scale = opts.scale ?? 1;
  root.scale.setScalar(scale);

  compactRig({ hips, spine, head, armL, armR, legL, legR });

  return {
    root,
    rig: { hips, spine, head, armL, armR, legL, legR, weaponSocket },
    materials,
    dispose() {
      root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      materials.forEach((m) => m.dispose());
    },
  };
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
    visor: skin?.visor, emblem: true,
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
export function buildBotModel(index) {
  const skin = BOT_SKINS[index % BOT_SKINS.length];
  return buildHumanoid({ ...skin, emblem: false, visor: 0xff5a4a });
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
    head.add(spike);
  }
  band.position.y=.181;band.scale.setScalar(.92);
  const ruby=part(new THREE.OctahedronGeometry(.039),new THREE.MeshBasicMaterial({color:0x83fff6}),0,.186,.193);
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
