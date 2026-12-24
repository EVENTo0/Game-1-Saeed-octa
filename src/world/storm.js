import * as THREE from 'three';

export const STORM = { chance: 0.6, from: 75, to: 125, length: 38, ramp: 6, sight: 0.55, near: 6, far: 52 };

/** When the sandstorm blows and how hard, 0..1. Pure. */
export class Sandstorm {
  constructor() { this.reset(false); }
  reset(on, rng = Math.random) {
    this.at = on && rng() < STORM.chance ? STORM.from + rng() * (STORM.to - STORM.from) : Infinity;
    this.k = 0; this.phase = 'calm';
  }
  /** @returns {'warn'|'over'|null} */
  update(t) {
    const S = STORM, a = t - this.at;
    this.k = a <= 0 || a >= S.length ? 0 : Math.min(1, a / S.ramp, (S.length - a) / S.ramp);
    if (this.phase === 'calm' && a > -8 && a < S.length) { this.phase = 'coming'; return 'warn'; }
    if (this.phase === 'coming' && a >= S.length) { this.phase = 'done'; return 'over'; }
    return null;
  }
  /** Everyone sees less, rivals included. */
  get sight() { return 1 - (1 - STORM.sight) * this.k; }
}

/** A wall of sand round the camera and streaks blowing through it. */
export function buildStormView(scene) {
  const N = 260;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(STORM.far + 3, 20, 12),
    new THREE.MeshBasicMaterial({ color: 0xc89a62, side: THREE.BackSide, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  dome.renderOrder = 5;
  const pos = new Float32Array(N * 6), seed = Array.from({ length: N }, () => [Math.random() * 30, Math.random() * 7, Math.random() * 30, 0.7 + Math.random()]);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const streaks = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xf0cf9a, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  streaks.frustumCulled = false;
  dome.visible = streaks.visible = false;
  scene.add(dome, streaks);
  const c = new THREE.Color();
  return {
    update(k, t, camera, tint) {
      dome.visible = streaks.visible = k > 0.01;
      if (!dome.visible) return;
      const p = camera.position;
      dome.position.copy(p);
      dome.material.color.copy(c.set(0xd8a86c).lerp(tint, 0.35)); dome.material.opacity = Math.min(1, k * 1.1);
      streaks.material.opacity = k * 0.5;
      const wrap = (v) => ((v % 30) + 30) % 30 - 15;
      seed.forEach(([x, y, z, v], i) => {
        const wx = p.x + wrap(x + t * 17 * v - p.x), wz = p.z + wrap(z + t * 6 * v - p.z), wy = Math.max(0.1, p.y - 2.5 + y);
        pos.set([wx, wy, wz, wx - 0.75 * v, wy + 0.03, wz - 0.26 * v], i * 6);
      });
      geo.attributes.position.needsUpdate = true;
    },
    color: () => dome.material.color,
    dispose() { for (const o of [dome, streaks]) { o.geometry.dispose(); o.material.dispose(); o.removeFromParent(); } },
  };
}
