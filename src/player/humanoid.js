import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * The jointed body every fighter shares: hips, spine, head, and two-part arms
 * and legs. Parts are authored on their joint, then baked into one skinned mesh
 * per surface (hard, soft, glow), so a whole character is three draw calls
 * however detailed it gets. The old body cost about fifteen.
 *
 * Model space: feet at y 0, facing +Z, so the RIGHT hand is on -X.
 */
export const BODY = {
  hip: 0.92, thigh: 0.43, shin: 0.42, sole: 0.07, legX: 0.105,
  shoulderX: 0.255, shoulderY: 0.565, upperArm: 0.28, foreArm: 0.28,
};

/** Vertex colours are stored at 0.74 so the glow surface can go above 1; the material multiplies it back. */
const TINT = new THREE.Color(1 / 0.74, 1 / 0.74, 1 / 0.74);
let shared = null;
/** One material per surface, shared by every character on the map. */
function materials(textures) {
  if (shared) return shared;
  const rim = (m, power) => {
    // A soft sky-coloured edge light. It is what keeps a dark outfit readable
    // against a dark wall on a phone.
    m.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>',
        `float rimK = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 3.0);
         outgoingLight += (vec3(0.42, 0.5, 0.66) * 0.55 + diffuseColor.rgb * 0.5) * rimK * ${power.toFixed(2)};
         #include <opaque_fragment>`);
    };
    return m;
  };
  shared = {
    hard: rim(new THREE.MeshStandardMaterial({ vertexColors: true, color: TINT, roughness: 0.46, metalness: 0.14, normalMap: textures?.armour?.normalMap ?? null }), 0.62),
    soft: rim(new THREE.MeshStandardMaterial({ vertexColors: true, color: TINT, roughness: 0.92, metalness: 0, normalMap: textures?.cloth?.normalMap ?? null }), 0.4),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, color: TINT }),
  };
  return shared;
}
export function disposeHumanoidMaterials() {
  if (shared) Object.values(shared).forEach((m) => m.dispose());
  shared = null;
}

// ---------------------------------------------------------------- shapes
/** Bevelled box; the corner radius follows the smallest side. `bevel` is 2 for the hero, 1 for the crowd. */
let bevel = 1;
const slab = (w, h, d) => new RoundedBoxGeometry(w, h, d, bevel, Math.min(0.045, Math.min(w, h, d) * 0.34));
const ball = (r, seg = 12) => new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7));
const tube = (r0, r1, len, seg = 12) => new THREE.CylinderGeometry(r0, r1, len, seg);
/** A limb hanging down -Y from its joint: [[y, radius], ...] from top to bottom. */
const limb = (profile, seg = 10) => new THREE.LatheGeometry(
  [...profile].reverse().map(([y, r]) => new THREE.Vector2(r, y)), seg);

const RUBBER = 0x25232d, SKIN = 0xb07a4e;

/**
 * @param {{primary:number, accent:number, cloth:number, gold:number, visor:number,
 *   head?:'falcon'|'helmet'|'shemagh'|'cap', pack?:0|1|2, scale?:number, textures?:object}} o
 */
export function buildHumanoid(o) {
  const { primary, accent, cloth, gold, visor } = o;
  bevel = o.head === 'falcon' ? 2 : 1;
  const root = new THREE.Group();
  const node = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
  const B = BODY;
  const hips = node(root, 0, B.hip, 0);
  const spine = node(hips, 0, 0, 0);
  const head = node(spine, 0, 0.79, 0);
  const armR = node(spine, -B.shoulderX, B.shoulderY, 0), foreR = node(armR, 0, -B.upperArm, 0);
  const armL = node(spine, B.shoulderX, B.shoulderY, 0), foreL = node(armL, 0, -B.upperArm, 0);
  const legR = node(hips, -B.legX, 0, 0), shinR = node(legR, 0, -B.thigh, 0);
  const legL = node(hips, B.legX, 0, 0), shinL = node(legL, 0, -B.thigh, 0);
  const weaponSocket = node(spine, -0.1, 0.4, 0.25);
  weaponSocket.rotation.order = 'YXZ';
  const bones = [hips, spine, head, armL, foreL, armR, foreR, legL, shinL, legR, shinR];

  const parts = { hard: [], soft: [], glow: [] };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  /** Put a shape on a joint. `t`: [x, y, z, rx, ry, rz, sx, sy, sz] */
  const add = (bone, surface, color, geo, t = []) => {
    const [x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx] = t;
    m4.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    geo.dispose();
    g.applyMatrix4(m4);
    parts[surface].push({ g, color, bone });
  };

  // ---- torso
  add(hips, 'soft', cloth, slab(0.33, 0.2, 0.22), [0, 0.03, 0]);
  add(spine, 'soft', cloth, limb([[0.64, 0.05], [0.61, 0.13], [0.52, 0.19], [0.36, 0.182], [0.2, 0.15], [0.08, 0.158], [0.04, 0.1]], 14), [0, 0, 0, 0, 0, 0, 1.2, 1, 0.8]);
  add(spine, 'hard', RUBBER, tube(0.168, 0.172, 0.06, 16), [0, 0.105, 0, 0, 0, 0, 1.14, 1, 0.8]);        // belt
  add(spine, 'hard', gold, slab(0.07, 0.045, 0.02), [0, 0.105, 0.142]);                                // buckle
  // plate carrier, curved round the chest rather than two flat boards
  add(spine, 'hard', primary, limb([[0.585, 0.1], [0.57, 0.17], [0.46, 0.212], [0.3, 0.2], [0.2, 0.178], [0.185, 0.14]], 16), [0, 0, 0, 0, 0, 0, 1.13, 1, 0.84]);
  add(spine, 'hard', primary, slab(0.29, 0.27, 0.05), [0, 0.42, 0.172, -0.06]);
  for (const s of [-1, 1]) {
    add(spine, 'hard', primary, slab(0.075, 0.05, 0.3), [s * 0.125, 0.605, 0, 0, 0, -s * 0.16]);       // straps
    add(spine, 'hard', RUBBER, slab(0.05, 0.1, 0.16), [s * 0.215, 0.27, 0.0]);                         // side pouches
  }
  for (let i = -1; i <= 1; i++) {
    add(spine, 'hard', RUBBER, slab(0.082, 0.125, 0.055), [i * 0.096, 0.275, 0.18]);
    add(spine, 'hard', accent, slab(0.084, 0.03, 0.058), [i * 0.096, 0.325, 0.18]);
  }
  add(spine, 'hard', RUBBER, slab(0.05, 0.12, 0.045), [0.15, 0.49, 0.165]);                             // radio
  add(spine, 'hard', RUBBER, tube(0.006, 0.006, 0.16, 5), [0.165, 0.62, 0.16, 0, 0, -0.14]);
  add(spine, 'soft', SKIN, tube(0.052, 0.06, 0.12, 10), [0, 0.68, 0.005]);                              // neck

  // ---- pack
  const pack = o.pack ?? 0;
  if (pack !== 2) {
    add(spine, 'hard', accent, slab(0.3, 0.36, 0.15), [0, 0.42, -0.225]);
    add(spine, 'soft', cloth, slab(0.23, 0.15, 0.07), [0, 0.33, -0.32]);
    for (const s of [-1, 1]) add(spine, 'hard', RUBBER, slab(0.028, 0.34, 0.02), [s * 0.085, 0.43, -0.305]);
    if (pack === 0) add(spine, 'soft', cloth, tube(0.062, 0.062, 0.34, 12), [0, 0.645, -0.215, 0, 0, Math.PI / 2]);
  } else {
    add(spine, 'soft', accent, slab(0.24, 0.24, 0.09), [0, 0.42, -0.195]);
    add(spine, 'hard', RUBBER, slab(0.05, 0.42, 0.05), [0.05, 0.43, -0.25, 0, 0, 0.5]);                 // slung tube
  }

  // ---- head
  add(head, 'soft', SKIN, ball(0.108, 14), [0, 0.02, 0.005, 0, 0, 0, 0.94, 1.12, 1]);
  add(head, 'soft', SKIN, ball(0.05), [0, -0.055, 0.066, 0, 0, 0, 1.15, 0.8, 0.9]);
  const style = o.head ?? 'helmet';
  if (style === 'falcon') falconHead(add, head, spine, { primary, accent, gold, visor, cloth });
  else if (style === 'shemagh') {
    add(head, 'soft', accent, ball(0.132, 14), [0, 0.055, -0.008, 0, 0, 0, 1, 0.92, 1.04]);
    add(head, 'soft', accent, tube(0.105, 0.17, 0.13, 14), [0, -0.095, 0.0]);                          // wrap over jaw and neck
    add(head, 'soft', accent, slab(0.16, 0.27, 0.035), [0, -0.13, -0.135, 0.16]);                      // tail down the back
    add(head, 'hard', RUBBER, new THREE.TorusGeometry(0.122, 0.012, 6, 20), [0, 0.105, -0.006, Math.PI / 2]);
    add(head, 'hard', RUBBER, slab(0.2, 0.066, 0.05), [0, 0.03, 0.098]);
    add(head, 'glow', visor, slab(0.158, 0.028, 0.02), [0, 0.032, 0.124]);
  } else if (style === 'cap') {
    add(head, 'soft', primary, new THREE.SphereGeometry(0.126, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), [0, 0.045, -0.004]);
    add(head, 'soft', primary, slab(0.17, 0.018, 0.13), [0, 0.056, 0.15, 0.14]);
    add(head, 'soft', cloth, tube(0.095, 0.115, 0.09, 12), [0, -0.085, 0.01]);
    for (const s of [-1, 1]) add(head, 'hard', RUBBER, tube(0.042, 0.042, 0.035, 12), [s * 0.118, 0.015, 0, 0, 0, Math.PI / 2]);
    add(head, 'hard', RUBBER, slab(0.18, 0.052, 0.045), [0, 0.02, 0.095]);
    add(head, 'glow', visor, slab(0.14, 0.022, 0.02), [0, 0.022, 0.118]);
  } else {
    add(head, 'hard', primary, new THREE.SphereGeometry(0.146, 16, 9, 0, Math.PI * 2, 0, Math.PI / 1.9), [0, 0.035, -0.006, 0, 0, 0, 0.98, 1, 1.06]);
    add(head, 'hard', primary, slab(0.2, 0.02, 0.06), [0, 0.066, 0.142, 0.2]);
    for (const s of [-1, 1]) add(head, 'hard', RUBBER, slab(0.018, 0.045, 0.15), [s * 0.144, 0.062, 0]);
    add(head, 'hard', RUBBER, slab(0.05, 0.05, 0.03), [0, 0.125, 0.128, -0.5]);
    add(head, 'soft', cloth, tube(0.1, 0.12, 0.1, 12), [0, -0.09, 0.006]);
    add(head, 'hard', RUBBER, slab(0.205, 0.075, 0.05), [0, 0.022, 0.098]);
    add(head, 'glow', visor, slab(0.162, 0.034, 0.02), [0, 0.024, 0.124]);
  }

  // ---- arms
  for (const [s, up, fore] of [[-1, armR, foreR], [1, armL, foreL]]) {
    add(up, 'soft', cloth, limb([[0.05, 0.02], [0.04, 0.062], [-0.06, 0.075], [-0.2, 0.06], [-0.28, 0.054], [-0.3, 0.02]]));
    add(up, 'hard', primary, ball(0.08, 12), [s * 0.008, 0.0, 0, 0, 0, 0, 1, 0.95, 1.08]);
    add(up, 'hard', accent, slab(0.045, 0.11, 0.13), [s * 0.062, -0.085, 0, 0, 0, s * 0.1]);
    add(up, 'hard', gold, slab(0.048, 0.014, 0.132), [s * 0.062, -0.128, 0, 0, 0, s * 0.1]);
    add(fore, 'soft', cloth, limb([[0.03, 0.03], [0.0, 0.057], [-0.09, 0.056], [-0.2, 0.043], [-0.22, 0.02]]));
    add(fore, 'hard', primary, slab(0.085, 0.13, 0.05), [0, -0.12, -0.034]);                            // bracer
    add(fore, 'hard', RUBBER, slab(0.075, 0.055, 0.045), [0, 0.0, -0.045]);                            // elbow pad
    add(fore, 'hard', gold, tube(0.05, 0.05, 0.028, 12), [0, -0.205, 0]);
    add(fore, 'hard', RUBBER, slab(0.072, 0.085, 0.05), [0, -0.262, 0.004]);                           // hand
    add(fore, 'hard', RUBBER, slab(0.066, 0.045, 0.062), [0, -0.305, 0.022, 0.5]);                      // fingers
    add(fore, 'hard', RUBBER, slab(0.024, 0.055, 0.026), [-s * 0.042, -0.262, 0.026, 0.4, 0, s * 0.3]); // thumb
  }

  // ---- legs
  for (const [s, up, low] of [[-1, legR, shinR], [1, legL, shinL]]) {
    add(up, 'soft', cloth, limb([[0.06, 0.03], [0.04, 0.09], [-0.08, 0.102], [-0.26, 0.082], [-0.43, 0.064], [-0.46, 0.03]], 12));
    add(up, 'hard', RUBBER, slab(0.05, 0.14, 0.11), [s * 0.092, -0.17, 0.0, 0, 0, s * 0.05]);
    add(up, 'hard', RUBBER, tube(0.095, 0.092, 0.022, 14), [0, -0.12, 0]);
    add(low, 'soft', cloth, limb([[0.05, 0.03], [0.02, 0.066], [-0.1, 0.073], [-0.22, 0.06], [-0.32, 0.05], [-0.34, 0.03]], 12));
    add(low, 'hard', primary, slab(0.115, 0.13, 0.055), [0, -0.005, 0.052, -0.1]);                      // knee pad
    add(low, 'hard', primary, slab(0.09, 0.19, 0.03), [0, -0.17, 0.062]);                               // shin guard
    add(low, 'hard', RUBBER, limb([[-0.25, 0.03], [-0.255, 0.066], [-0.34, 0.068], [-0.42, 0.074], [-0.43, 0.03]], 12));  // boot shaft
    add(low, 'hard', RUBBER, slab(0.12, 0.09, 0.27), [0, -0.415, 0.058]);
    add(low, 'hard', accent, slab(0.122, 0.022, 0.1), [0, -0.375, 0.105, 0.3]);
    add(low, 'hard', 0x14131a, slab(0.13, 0.034, 0.285), [0, -0.472, 0.058]);                           // sole
  }
  if (o.decorate) o.decorate(add, { spine, head, hips, slab, ball, tube });

  // ---- bake
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const mats = materials(o.textures);
  const meshes = [];
  const c = new THREE.Color();
  for (const [surface, list] of Object.entries(parts)) {
    if (!list.length) continue;
    const geos = list.map(({ g, color, bone }) => {
      const n = g.attributes.position.count, N = g.attributes.normal;
      const col = new Uint16Array(n * 4), idx = new Uint8Array(n * 4), w = new Uint8Array(n * 4);   // compact: ten bodies share the phone's memory
      const b = bones.indexOf(bone);
      c.set(color);
      for (let i = 0; i < n; i++) {
        // cheap occlusion: undersides are darker, whatever the light does
        const k = surface === 'glow' ? 1.35 : 0.72 + 0.28 * Math.min(1, Math.max(0, N.getY(i) * 0.7 + 0.75));
        const u = (v) => Math.round(Math.min(1, v * k * 0.74) * 65535);   // glow runs past 1, see the material tint
        col[i * 4] = u(c.r); col[i * 4 + 1] = u(c.g); col[i * 4 + 2] = u(c.b); col[i * 4 + 3] = 65535;
        idx[i * 4] = b; w[i * 4] = 255;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
      g.setAttribute('skinIndex', new THREE.BufferAttribute(idx, 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4, true));
      g.applyMatrix4(bone.matrixWorld);
      return g;
    });
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    list.length = 0;                 // the closures below would otherwise keep every loose part in memory
    const mesh = new THREE.SkinnedMesh(merged, mats[surface]);
    mesh.castShadow = surface !== 'glow';
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.7);   // any pose fits
    root.add(mesh);
    mesh.bind(skeleton, new THREE.Matrix4());
    meshes.push(mesh);
  }
  root.scale.setScalar(o.scale ?? 1);

  return {
    root,
    rig: { hips, spine, head, armL, armR, foreL, foreR, legL, legR, shinL, shinR, weaponSocket },
    dispose() { meshes.forEach((m) => m.geometry.dispose()); skeleton.dispose(); },
  };
}

/** Saeed's copper falcon: broad visor, swept brows and wing-shaped trim. */
function falconHead(add, head, spine, { primary, accent, gold, visor, cloth }) {
  const k = 1.16;                       // a slightly heroic head reads better at phone size
  const at = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => [x * k, y * k, z * k, rx, ry, rz, sx * k, sy * k, sz * k];
  add(head, 'hard', primary, new THREE.SphereGeometry(0.15, 18, 10, 0, Math.PI * 2, 0, Math.PI / 1.85), at(0, 0.04, -0.005, 0, 0, 0, 0.98, 1.02, 1.06));
  add(head, 'hard', RUBBER, slab(0.27, 0.125, 0.1), at(0, 0.026, 0.09));
  add(head, 'hard', primary, slab(0.2, 0.085, 0.11), at(0, -0.058, 0.076));
  add(head, 'hard', accent, slab(0.045, 0.036, 0.21), at(0, 0.186, -0.015));
  add(head, 'hard', gold, new THREE.OctahedronGeometry(0.06), at(0, 0.128, 0.126, 0, 0, 0, 0.5, 1, 0.55));
  for (const s of [-1, 1]) {
    add(head, 'glow', visor, slab(0.1, 0.036, 0.02), at(s * 0.062, 0.028, 0.142, 0, s * 0.2, s * 0.2));
    add(head, 'hard', gold, slab(0.15, 0.02, 0.035), at(s * 0.066, 0.077, 0.134, 0, s * 0.18, s * 0.19));
    add(head, 'hard', accent, slab(0.034, 0.15, 0.1), at(s * 0.15, 0.1, -0.02, -0.25, 0, -s * 0.3));
    add(head, 'hard', gold, slab(0.02, 0.1, 0.03), at(s * 0.168, 0.125, 0.026, -0.25, 0, -s * 0.3));
    add(head, 'hard', gold, tube(0.036, 0.036, 0.03, 12), at(s * 0.146, 0.008, 0.006, 0, 0, Math.PI / 2));
    for (let j = 0; j < 3; j++) add(head, 'hard', RUBBER, slab(0.01, 0.038, 0.012), at(s * (0.018 + j * 0.02), -0.06, 0.132));
    add(spine, 'hard', accent, slab(0.19, 0.05, 0.06), [s * 0.095, 0.545, 0.17, 0, 0, s * 0.42]);
    add(spine, 'hard', gold, slab(0.17, 0.012, 0.04), [s * 0.1, 0.505, 0.186, 0, 0, s * 0.42]);
  }
  // shemagh wrap round the neck with a tail that hangs over the pack
  add(spine, 'soft', accent, ball(0.15, 14), [0, 0.665, 0.012, 0.1, 0, 0.08, 1.18, 0.46, 1.08]);
  add(spine, 'soft', accent, slab(0.13, 0.24, 0.03), [0.1, 0.55, -0.31, -0.1, 0, 0.16]);
  // chest jewel, and OCTA's crest on the back
  add(spine, 'hard', gold, new THREE.OctahedronGeometry(0.05), [0, 0.475, 0.205, 0, 0, 0, 1, 1, 0.45]);
  add(spine, 'hard', gold, slab(0.14, 0.14, 0.02), [0, 0.45, -0.312, 0, 0, Math.PI / 4]);
  add(spine, 'hard', primary, slab(0.108, 0.108, 0.022), [0, 0.45, -0.317, 0, 0, Math.PI / 4]);
  add(spine, 'glow', visor, new THREE.OctahedronGeometry(0.042), [0, 0.45, -0.33, 0, 0, 0, 1, 1, 0.5]);
}
