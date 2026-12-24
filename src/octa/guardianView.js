import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GUARD } from './guardian.js';

/** A block of worn sandstone: a box with its corners knocked about. */
function stone(w, h, d, x = 0, y = 0, z = 0, r = 0, seed = 1) {
  const g = new THREE.BoxGeometry(w, h, d, 2, 2, 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = p.getX(i), b = p.getY(i), c = p.getZ(i);
    const n = Math.sin(a * 7.1 + b * 5.3 + c * 6.7 + seed * 2.7) * 0.075 * Math.min(w, h, d);
    const cut = 1 - 0.13 * (Math.abs(a / w) + Math.abs(b / h) + Math.abs(c / d) > 1.4 ? 1 : 0);
    p.setXYZ(i, (a + n) * cut, (b + n) * cut, (c - n) * cut);
  }
  g.rotateZ(r); g.translate(x, y, z);
  const out = g.toNonIndexed(); g.dispose(); out.computeVertexNormals();
  return out;
}

/** The giant itself: jointed stone, light in its seams, plus the rings that announce each blow. Faces +Z. */
export function buildGuardianView(scene) {
  const rock = new THREE.MeshStandardMaterial({ color: 0xb8905f, roughness: 0.94, flatShading: true });
  const dark = new THREE.MeshStandardMaterial({ color: 0x5d4631, roughness: 0.95, flatShading: true });
  const glow = new THREE.MeshBasicMaterial({ color: 0x4dffe3 });
  const root = new THREE.Group(); root.visible = false; scene.add(root);
  const owned = [];
  const part = (parent, list, mat) => { const g = mergeGeometries(list, false); list.forEach((x) => x.dispose()); owned.push(g); const m = new THREE.Mesh(g, mat); m.castShadow = mat !== glow; m.receiveShadow = true; parent.add(m); return m; };
  const joint = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
  const hips = joint(root, 0, 1.75, 0), chest = joint(hips, 0, 0.35, 0), head = joint(chest, 0, 2.15, 0.2);
  part(hips, [stone(1.35, 0.6, 0.95, 0, 0, 0, 0, 3)], dark);
  part(chest, [stone(2.3, 1.25, 1.3, 0, 1.15, 0, 0, 1), stone(1.6, 0.75, 1.05, 0, 0.3, 0, 0, 5), stone(0.95, 0.75, 0.95, -1.15, 1.75, 0, 0.25, 7), stone(0.95, 0.75, 0.95, 1.15, 1.75, 0, -0.25, 9)], rock);
  part(chest, [stone(1.25, 0.28, 0.4, 0, 0.55, 0.62, 0, 2), stone(0.3, 0.9, 0.35, -0.62, 1.1, 0.62, 0.1, 4), stone(0.3, 0.9, 0.35, 0.62, 1.1, 0.62, -0.1, 6)], dark);
  part(head, [stone(0.8, 0.62, 0.78, 0, 0.22, 0, 0, 8), stone(0.95, 0.2, 0.9, 0, 0.58, 0.02, 0, 11)], rock);
  part(head, [new THREE.BoxGeometry(0.17, 0.09, 0.06).translate(-0.19, 0.24, 0.39).toNonIndexed(), new THREE.BoxGeometry(0.17, 0.09, 0.06).translate(0.19, 0.24, 0.39).toNonIndexed()], glow);
  const core = part(chest, [new THREE.OctahedronGeometry(0.42).scale(1, 1.15, 0.6)], glow); core.position.set(0, 1.05, 0.78);
  const arm = (s) => { const u = joint(chest, s * 1.45, 1.65, 0); part(u, [stone(0.62, 1.25, 0.66, s * 0.1, -0.6, 0, 0, 12 + s)], rock); const f = joint(u, s * 0.12, -1.25, 0); part(f, [stone(0.78, 1.2, 0.82, 0, -0.55, 0.05, 0, 15 + s), stone(1, 0.75, 1, 0, -1.35, 0.08, 0, 18 + s)], rock); part(f, [stone(0.86, 0.16, 0.9, 0, -0.15, 0.04, 0, 20)], dark); return [u, f]; };
  const leg = (s) => { const u = joint(hips, s * 0.48, -0.1, 0); part(u, [stone(0.62, 0.95, 0.7, 0, -0.42, 0, 0, 22 + s)], rock); const f = joint(u, 0, -0.85, 0); part(f, [stone(0.7, 0.75, 0.75, 0, -0.32, 0, 0, 25 + s), stone(0.86, 0.26, 1.1, 0, -0.68, 0.12, 0, 28 + s)], dark); return [u, f]; };
  const aL = arm(1), aR = arm(-1), lL = leg(1), lR = leg(-1);
  const extra = (geo, mat) => { owned.push(geo); const m = new THREE.Mesh(geo, mat); m.visible = false; scene.add(m); return m; };
  const boulder = extra(stone(1.3, 1.2, 1.3, 0, 0, 0, 0, 31), rock); boulder.castShadow = true;
  const red = (o) => new THREE.MeshBasicMaterial({ color: 0xff5a3c, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide });
  const ring = extra(new THREE.RingGeometry(0.94, 1, 56).rotateX(-Math.PI / 2), red(0.95)), fill = extra(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), red(0.28));
  const beam = extra(new THREE.CylinderGeometry(0.35, 0.9, 70, 10, 1, true).translate(0, 35, 0), new THREE.MeshBasicMaterial({ color: 0x4dffe3, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
  const P = { lean: 0.9, arms: 0.2, fore: -0.3, sink: 0, tilt: 0 };
  let phase = 0;
  return {
    root,
    update(g, dt, time, live) {
      const on = live && g.state !== 'absent' && !(g.state === 'dead' && g.t > 5);
      root.visible = on; beam.visible = on && g.state === 'asleep';
      boulder.visible = on && !!g.rock; ring.visible = fill.visible = on && !!g.mark;
      if (!on) return;
      const T = { lean: 0.1, arms: 0.05, fore: -0.35, sink: 0, tilt: 0 };
      if (g.state === 'asleep') Object.assign(T, { lean: 0.95, arms: -0.7, fore: -0.5, sink: 1.0 });
      else if (g.state === 'slam') Object.assign(T, { lean: -0.3, arms: -2.9, fore: -0.4 });
      else if (g.state === 'boulder') Object.assign(T, { lean: -0.2, arms: -2.5, fore: -0.9 });
      else if (g.state === 'rest') Object.assign(T, { lean: 0.75, arms: -0.95, fore: -0.15, sink: 0.25 });
      else if (g.state === 'dead') Object.assign(T, { lean: 0.5, arms: 0.4, sink: 1.1, tilt: 1.35 });
      const k = 1 - Math.exp(-dt * (g.state === 'rest' && g.t < 0.3 ? 26 : g.state === 'dead' ? 3 : 6));
      for (const q in P) P[q] += (T[q] - P[q]) * k;
      phase += dt * g.speed * 1.5;
      const w = g.speed > 0 ? Math.sin(phase) : 0;
      root.position.set(g.pos.x, -P.sink * 0.9 - Math.max(0, g.state === 'dead' ? (g.t - 3) * 1.4 : 0), g.pos.z);
      root.rotation.set(0, g.yaw + Math.PI, 0);
      hips.position.y = 1.75 + Math.abs(w) * 0.1; hips.rotation.x = P.tilt;
      chest.rotation.set(P.lean, w * 0.12, w * 0.04); head.rotation.x = -P.lean * 0.6;
      aL[0].rotation.x = P.arms - w * 0.45; aR[0].rotation.x = P.arms + w * 0.45; aL[1].rotation.x = aR[1].rotation.x = P.fore;
      lL[0].rotation.x = -w * 0.55 - P.sink * 0.9; lR[0].rotation.x = w * 0.55 - P.sink * 0.9;
      lL[1].rotation.x = Math.max(0, w) * 0.6 + P.sink * 1.3; lR[1].rotation.x = Math.max(0, -w) * 0.6 + P.sink * 1.3;
      const beat = g.state === 'rest' ? 1.25 + Math.sin(time * 18) * 0.15 : 1 + Math.sin(time * 3) * 0.06;
      core.scale.setScalar(beat);
      glow.color.setHex(g.state === 'dead' ? 0x3a4a48 : g.state === 'rest' ? 0xffe27a : g.state === 'slam' || g.state === 'boulder' ? 0xff7a4a : g.state === 'asleep' ? 0x1f8f80 : 0x4dffe3);
      beam.position.set(g.pos.x, 0, g.pos.z);
      if (g.rock) { boulder.position.set(g.rock.pos.x, g.rock.pos.y, g.rock.pos.z); boulder.rotation.x += dt * 7; }
      if (g.mark) {
        const left = g.rock ? 1 - Math.min(1, g.rock.t / GUARD.boulder.flight) : 1;
        ring.position.set(g.mark.x, 0.12, g.mark.z); fill.position.set(g.mark.x, 0.1, g.mark.z);
        ring.scale.setScalar(g.mark.r);
        fill.scale.setScalar(g.mark.r * (g.state === 'slam' ? Math.min(1, g.t / GUARD.slam.windup) : 1 - left * 0.8));
      }
    },
    dispose() { owned.forEach((g) => g.dispose()); [rock, dark, glow, ring.material, fill.material, beam.material].forEach((m) => m.dispose()); [root, boulder, ring, fill, beam].forEach((o) => o.removeFromParent()); },
  };
}
