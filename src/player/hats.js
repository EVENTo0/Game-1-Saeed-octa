import * as THREE from 'three';

/** Headwear for OCTA. The crown is part of the model; the rest replace it. */
export function buildHat(kind) {
  const g = new THREE.Group(), own = [];
  const add = (geo, color, x = 0, y = 0, z = 0, o = {}) => {
    const m = new THREE.Mesh(geo, o.glow ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.7, metalness: o.metal ?? 0 }));
    m.position.set(x, y, z); if (o.r) m.rotation.set(...o.r); if (o.s) m.scale.set(...o.s); m.castShadow = !o.glow;
    g.add(m); own.push(geo, m.material); return m;
  };
  if (kind === 'ghutra') {
    add(new THREE.SphereGeometry(0.268, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.5), 0xf5efe4, 0, 0.01, -0.012);
    add(new THREE.BoxGeometry(0.36, 0.34, 0.05), 0xf5efe4, 0, -0.03, -0.235, { r: [0.2, 0, 0] });
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.05, 0.3, 0.17), 0xf5efe4, s * 0.25, -0.02, -0.09, { r: [0, 0, s * 0.16] });
    for (const y of [0.165, 0.195]) add(new THREE.TorusGeometry(0.19, 0.017, 6, 24), 0x1c1a20, 0, y, -0.01, { r: [Math.PI / 2, 0, 0] });
  } else if (kind === 'captain') {
    add(new THREE.CylinderGeometry(0.235, 0.19, 0.12, 20), 0xf4f7fb, 0, 0.275, -0.01, { r: [-0.1, 0, 0] });
    add(new THREE.CylinderGeometry(0.195, 0.2, 0.065, 20), 0x16264f, 0, 0.195, 0);
    add(new THREE.BoxGeometry(0.24, 0.018, 0.14), 0x10142a, 0, 0.17, 0.215, { r: [0.25, 0, 0] });
    add(new THREE.OctahedronGeometry(0.04), 0xffc94a, 0, 0.235, 0.2, { metal: 0.5, rough: 0.3 });
  } else if (kind === 'horns') {
    for (const s of [-1, 1]) {
      const path = new THREE.CatmullRomCurve3([new THREE.Vector3(s * 0.08, 0.2, 0), new THREE.Vector3(s * 0.12, 0.4, -0.05), new THREE.Vector3(s * 0.15, 0.6, -0.17), new THREE.Vector3(s * 0.16, 0.74, -0.33)]);
      add(new THREE.TubeGeometry(path, 14, 0.021, 7, false), 0x3a2b24);
      for (let i = 0; i < 4; i++) { const p = path.getPoint(0.08 + i * 0.13); add(new THREE.TorusGeometry(0.026, 0.007, 5, 12), 0xe8bd47, p.x, p.y, p.z, { r: [Math.PI / 2 - 0.2, 0, 0], metal: 0.4 }); }
    }
  } else if (kind === 'halo') {
    add(new THREE.TorusGeometry(0.22, 0.014, 8, 40), 0xffe9a8, 0, 0.42, 0, { r: [Math.PI / 2 - 0.18, 0, 0], glow: true });
    for (let i = 0; i < 5; i++) { const a = i * 1.2566; add(new THREE.OctahedronGeometry(0.036), 0xfff6d8, Math.cos(a) * 0.22, 0.42 + Math.sin(a) * 0.04, Math.sin(a) * 0.22, { glow: true }); }
  } else return null;
  return { root: g, dispose() { own.forEach((o) => o.dispose()); g.removeFromParent(); } };
}

/** Put `kind` on an OCTA from buildOcta(). */
export function wearHat(octa, kind) {
  if (octa.hatKind === kind) return;
  octa.hat?.dispose(); octa.hat = null; octa.hatKind = kind;
  const hat = buildHat(kind);
  for (const m of octa.rig.head.children) if (m.userData.crown) m.visible = !hat;
  if (hat) { octa.rig.head.add(hat.root); octa.hat = hat; }
}
