import * as THREE from 'three';

/**
 * Pooled combat VFX: muzzle flashes, tracers, impact sparks, damage popups.
 * Pooling matters here — a shotgun burst spawns 7 tracers per trigger pull and
 * allocating those per shot causes GC hitches on phones.
 */
const POOL = { tracer: 48, impact: 32, flash: 8 };

function paint(draw, size = 64) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  draw(cv.getContext('2d'), size);
  return new THREE.CanvasTexture(cv);
}

export class EffectsSystem {
  constructor(scene) {
    this.scene = scene;
    this.time = 0;

    this.tracerGeo = new THREE.BoxGeometry(0.022, 0.022, 1);
    this.tracerMat = new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false });
    this.mineMat = this.tracerMat.clone();        // Saeed's own, in the colour he chose
    this.tracers = [];
    for (let i = 0; i < POOL.tracer; i++) {
      const m = new THREE.Mesh(this.tracerGeo, this.tracerMat);
      m.visible = false; m.frustumCulled = false;
      scene.add(m);
      this.tracers.push({ mesh: m, life: 0 });
    }

    this.impactGeo = new THREE.SphereGeometry(0.11, 6, 4);
    this.impactMat = new THREE.MeshBasicMaterial({ color: 0xffc069, transparent: true });
    this.bloodMat = new THREE.MeshBasicMaterial({ color: 0xff4d6d, transparent: true });
    this.impacts = [];
    for (let i = 0; i < POOL.impact; i++) {
      const m = new THREE.Mesh(this.impactGeo, this.impactMat);
      m.visible = false;
      scene.add(m);
      this.impacts.push({ mesh: m, life: 0 });
    }

    // painted once: a ragged star for the muzzle, a soft puff for dust
    this.flashTex = paint((c, n) => {
      c.translate(n / 2, n / 2);
      for (let i = 0; i < 9; i++) {
        const l = n * (i % 2 ? 0.24 : 0.48); c.rotate(Math.PI * 2 / 9 + (i % 3) * 0.08);
        const g = c.createLinearGradient(0, 0, l, 0); g.addColorStop(0, 'rgba(255,246,214,1)'); g.addColorStop(1, 'rgba(255,150,40,0)');
        c.fillStyle = g; c.beginPath(); c.moveTo(0, -n * 0.055); c.lineTo(l, 0); c.lineTo(0, n * 0.055); c.fill();
      }
    });
    this.dustTex = paint((c, n) => {
      const g = c.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
      g.addColorStop(0, 'rgba(255,255,255,.8)'); g.addColorStop(0.5, 'rgba(255,255,255,.34)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(0, 0, n, n);
    });
    this.dust = [];
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.dustTex, color: 0xd8b98a, transparent: true, depthWrite: false }));
      m.visible = false; scene.add(m);
      this.dust.push({ mesh: m, life: 0 });
    }
    this.flashMat = new THREE.SpriteMaterial({ map: this.flashTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.flashes = [];
    for (let i = 0; i < POOL.flash; i++) {
      const m = new THREE.Sprite(this.flashMat);
      m.visible = false;
      scene.add(m);
      this.flashes.push({ mesh: m, life: 0 });
    }

    // grenade / vehicle blasts: an additive fireball and a smoke shell, pooled
    this.blastGeo = new THREE.SphereGeometry(1, 14, 10);
    this.fireMat = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.smokeMat = new THREE.MeshLambertMaterial({ color: 0x4a3c30, emissive: 0x2a1c10, transparent: true, opacity: 0.85, depthWrite: false, fog: false });
    this.blasts = [];
    for (let i = 0; i < 3; i++) {
      const fire = new THREE.Mesh(this.blastGeo, this.fireMat.clone());
      const smoke = new THREE.Mesh(this.blastGeo, this.smokeMat.clone());
      fire.visible = smoke.visible = false;
      scene.add(fire, smoke);
      this.blasts.push({ fire, smoke, life: 0, r: 1 });
    }
  }
  /** A grenade or vehicle going off: fireball, smoke and a ring of sparks. */
  explosion(point, radius = 6) {
    const e = this.blasts.find((b) => b.life <= 0) ?? this.blasts[0];
    e.fire.position.set(point.x, point.y + 0.4, point.z);
    e.smoke.position.set(point.x, point.y + 0.8, point.z);
    e.fire.visible = e.smoke.visible = true;
    e.life = 1.4; e.r = radius;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      this.impact({ x: point.x + Math.cos(a) * radius * 0.35, y: point.y + 0.3 + Math.random() * 1.2, z: point.z + Math.sin(a) * radius * 0.35 }, false);
    }
  }
  /** Something very heavy hits the ground: a ring of sand rolls outward. */
  quake(point, radius) {
    const n = this.dust.length;
    this.dust.forEach((d, i) => {
      const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      d.mesh.position.set(point.x + c * radius * 0.35, 0.5, point.z + s * radius * 0.35);
      d.out = { x: c * radius * 1.3, z: s * radius * 1.3 }; d.big = 3.4; d.life = 0.62; d.mesh.visible = true;
    });
    for (let i = 0; i < 8; i++) { const a = i * 0.785; const e = this._take(this.impacts); e.mesh.position.set(point.x + Math.cos(a) * 1.2, 0.4 + Math.random(), point.z + Math.sin(a) * 1.2); e.mesh.material = this.impactMat; e.mesh.scale.setScalar(1.4); e.mesh.visible = true; e.life = 0.2; }
  }
  _take(arr) {
    for (const e of arr) if (e.life <= 0) return e;
    return arr[0];
  }
  tracer(from, to, mine = false) {
    const e = this._take(this.tracers);
    e.mesh.material = mine ? this.mineMat : this.tracerMat;
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    const len = Math.max(0.2, Math.hypot(dx, dy, dz));
    e.mesh.position.set(from.x + dx / 2, from.y + dy / 2, from.z + dz / 2);
    e.mesh.scale.set(1, 1, len);
    e.mesh.lookAt(to.x, to.y, to.z);
    e.mesh.visible = true;
    e.life = 0.06;
  }
  impact(point, isFlesh = false) {
    const e = this._take(this.impacts);
    e.mesh.position.set(point.x, point.y, point.z);
    e.mesh.material = isFlesh ? this.bloodMat : this.impactMat;
    e.mesh.scale.setScalar(isFlesh ? 0.9 : 0.45);
    e.mesh.visible = true;
    e.life = isFlesh ? 0.18 : 0.1;
    if (isFlesh) return;
    const d = this._take(this.dust);           // sand and plaster kicked off the surface
    d.mesh.position.set(point.x, point.y + 0.05, point.z);
    d.mesh.scale.setScalar(0.25); d.mesh.visible = true; d.life = 0.5; d.big = 1; d.out = null;
  }
  muzzleFlash(worldPos, scale = 1) {
    const e = this._take(this.flashes);
    e.mesh.position.copy(worldPos);
    e.mesh.scale.setScalar(scale * (0.7 + Math.random() * 0.45));
    this.flashMat.rotation = Math.random() * 6.28;
    e.mesh.visible = true;
    e.life = 0.06;
  }
  update(dt) {
    for (const group of [this.tracers, this.impacts, this.flashes]) {
      for (const e of group) {
        if (e.life <= 0) continue;
        e.life -= dt;
        if (e.life <= 0) { e.mesh.visible = false; continue; }
      }
    }
    for (const e of this.impacts) {
      if (e.life > 0) e.mesh.scale.multiplyScalar(1 + dt * 3);
    }
    for (const e of this.dust) {
      if (e.life <= 0) continue;
      e.life -= dt;
      if (e.life <= 0) { e.mesh.visible = false; continue; }
      e.mesh.position.y += dt * 0.7;
      e.mesh.scale.setScalar((0.25 + (0.5 - Math.min(0.5, e.life)) * 1.7) * e.big);
      if (e.out) { e.mesh.position.x += e.out.x * dt; e.mesh.position.z += e.out.z * dt; }
      e.mesh.material.opacity = Math.min(0.85, e.life * 1.6);
    }
    for (const e of this.blasts) {
      if (e.life <= 0) continue;
      e.life -= dt;
      const k = 1 - Math.max(0, e.life) / 1.4;             // 0 -> 1 over the blast
      const fk = Math.min(1, k * 6);
      e.fire.scale.setScalar(e.r * (0.25 + 0.5 * fk));
      e.fire.material.opacity = Math.max(0, 1 - k * 3.2);
      e.smoke.scale.setScalar(e.r * (0.3 + 0.7 * Math.sqrt(k)));
      e.smoke.position.y += dt * 1.4;
      e.smoke.material.opacity = 0.85 * (1 - k * k);
      if (e.life <= 0) e.fire.visible = e.smoke.visible = false;
    }
  }
  dispose() {
    [...this.tracers, ...this.impacts, ...this.flashes].forEach((e) => this.scene.remove(e.mesh));
    this.tracerGeo.dispose(); this.tracerMat.dispose(); this.mineMat.dispose();
    this.impactGeo.dispose(); this.impactMat.dispose(); this.bloodMat.dispose();
    this.flashMat.dispose(); this.flashTex.dispose(); this.dustTex.dispose();
    for (const e of this.dust) { this.scene.remove(e.mesh); e.mesh.material.dispose(); }
    for (const b of this.blasts) { this.scene.remove(b.fire, b.smoke); b.fire.material.dispose(); b.smoke.material.dispose(); }
    this.blastGeo.dispose(); this.fireMat.dispose(); this.smokeMat.dispose();
  }
}
