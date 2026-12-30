import * as THREE from 'three';
import { CONFIG } from '../core/config.js';
import { OctaPower, ENERGY } from './powers.js';
import { Starfall, STARFALL } from './starfall.js';
import { Clash, CLASH, PLAYER, pickSpawn } from './clash.js';
import { Control } from './control.js';
import { SafeZone } from '../zone/zone.js';
import { NavGrid } from '../ai/navgrid.js';
import { haptics } from '../ui/haptics.js';

const TINT = { pulse: 0x3ff0dc, shield: 0x8fa2ff, leap: 0xff8f6b };
const MAX_MARKS = 9;

/**
 * Everything that makes a match OCTAFALL rather than a plain battle royale:
 * OCTA's power, falling stars and the Clash rules. Holds the views too, all
 * built once and pooled, so a match allocates nothing on the GPU.
 */
export class OctaRuntime {
  constructor(game) {
    this.game = game;
    this.power = new OctaPower('pulse');
    this.starfall = new Starfall();
    this.clash = null;
    this.revealed = new Map();        // bot id -> seconds left
    this._ring = 0;                   // pulse wave progress, 1 -> 0
    this._protect = 0;
    this._build(game.scene);
  }

  _build(scene) {
    const basic = (color, opacity, extra = {}) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, ...extra });
    const add = (o) => { o.visible = false; scene.add(o); return o; };
    // shield bubble
    // glass-like: clear in the middle, bright at the rim, with a slow hexagonal shimmer
    this.bubble = add(new THREE.Mesh(new THREE.SphereGeometry(1.2, 28, 18), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: new THREE.Color(TINT.shield) }, uTime: { value: 0 }, uPower: { value: 1 } },
      vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP;
        void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uColor; uniform float uTime; uniform float uPower; varying vec3 vN; varying vec3 vV; varying vec3 vP;
        void main() { float rim = pow(1.0 - abs(dot(vN, vV)), 2.6);
          float cell = sin(vP.x * 14.0 + uTime) * sin(vP.y * 14.0 - uTime * 0.7) * sin(vP.z * 14.0);
          gl_FragColor = vec4(uColor * (rim * 1.5 + smoothstep(0.35, 0.6, abs(cell)) * 0.16 + 0.05), (rim + 0.12) * uPower); }`,
    })));
    // sonar wave
    this.wave = add(new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 72).rotateX(-Math.PI / 2), basic(TINT.pulse, 0.8, { side: THREE.DoubleSide, fog: false })));
    // markers over revealed rivals, drawn through walls
    this.marks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.24), new THREE.MeshBasicMaterial({ color: 0xff5a6e, depthTest: false, transparent: true, fog: false }), MAX_MARKS);
    this.marks.frustumCulled = false; this.marks.renderOrder = 12; this.marks.count = 0;
    scene.add(this.marks);
    // the star: hot core, soft halo, trail while it falls, beam once it is down
    this.hillRing = add(new THREE.Mesh(new THREE.RingGeometry(0.955, 1, 64).rotateX(-Math.PI / 2), basic(0xffffff, 0.95, { side: THREE.DoubleSide, fog: false })));
    this.hillWall = add(new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 9, 48, 1, true).translate(0, 4.5, 0), basic(0xffffff, 0.12, { side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false })));
    this.star = add(new THREE.Group());
    this.core = new THREE.Mesh(new THREE.OctahedronGeometry(0.62), new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffc95a, emissiveIntensity: 2.2, flatShading: true, fog: false }));
    this.halo = new THREE.Mesh(new THREE.SphereGeometry(1.15, 14, 10), basic(0xffd88a, 0.28, { blending: THREE.AdditiveBlending, fog: false }));
    this.trail = new THREE.Mesh(new THREE.ConeGeometry(1.1, 34, 10, 1, true).translate(0, 17, 0), basic(0xffc36b, 0.42, { blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.6, 60, 10, 1, true).translate(0, 30, 0), basic(0xffd88a, 0.3, { blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
    this.star.add(this.core, this.halo, this.trail, this.beam);
    // where it will hit
    this.warn = add(new THREE.Mesh(new THREE.RingGeometry(STARFALL.blast.radius * 0.9, STARFALL.blast.radius, 48).rotateX(-Math.PI / 2), basic(0xff8f6b, 0.7, { side: THREE.DoubleSide })));
    this.warn.add(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 60, 6, 1, true).translate(0, 30, 0), basic(0xff8f6b, 0.35, { blending: THREE.AdditiveBlending, fog: false })));
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
  }

  // ------------------------------------------------------------ match setup
  start({ power, clash, control = false }) {
    this.power.reset(power);
    this.starfall.reset(clash ? 18 : STARFALL.first);
    this.revealed.clear();
    this._ring = 0;
    this._protect = 0;
    this.game.player.guard = this.power;
    this.clash = null;
    this.endNav = null;
    if (clash) this._startClash(control);
  }

  _arena() { return this.game.map.pois.find((p) => p.id === this.game.map.arena) ?? { x: 0, z: 0, r: 60 }; }

  /** The arena ring, pulled in where an island is smaller than the old town. */
  _radius() { return Math.min(CLASH.radius, this.game.map.island ? 56 : CLASH.radius); }

  _startClash(control) {
    const g = this.game, c = this._arena();
    g.zone = new SafeZone({ x: c.x, z: c.z }, { startRadius: this._radius(c), phases: [], margin: 0.95 });
    g.zone.dps = CLASH.zoneDps;
    this.points = this._spawnPoints(c);
    const ids = g.bots.map((b) => b.id);
    const spots = this.points.filter((p) => Math.hypot(p.x - c.x, p.z - c.z) < 44);
    this.clash = control ? new Control(ids, spots.length ? spots : this.points, g.rng) : new Clash(ids);
    this.nav ??= new NavGrid(g.colliders, c, this._radius(c) + 6);
    const taken = [];
    const first = pickSpawn(this.points, [], g.rng);
    this._place(g.player, first); taken.push(first);
    g.player.yaw = Math.atan2(-(c.x - first.x), -(c.z - first.z));
    for (const b of g.bots) {
      const s = pickSpawn(this.points, taken, g.rng, 40);
      taken.push(s);
      this._place(b, s);
      b.spawn = { ...s }; b.target = { ...s }; b.lootUntil = 0;
    }
    this._protect = CLASH.protect + 1;
  }

  /** Open ground in a ring round the arena, clear of walls and props. */
  _spawnPoints(c) {
    const pts = [];
    for (let ring = 0; ring < 3; ring++) {
      const r = 22 + ring * 17;
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + ring * 0.2;
        const p = { x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r };
        if (this.isClear(p.x, p.z, 0.9)) pts.push(p);
      }
    }
    return pts.length ? pts : [{ x: c.x, z: c.z }];
  }
  isClear(x, z, pad = 1.6) {
    return !this.game.colliders.some((k) => k.tag !== 'ground' && Math.abs(x - k.x) < k.hw + pad && Math.abs(z - k.z) < k.hd + pad)
      && Math.max(Math.abs(x), Math.abs(z)) < (this.game.map.half ?? 260) - (this.game.map.island ? 20 : 14) && x < 222;
  }
  _place(a, p) { a.pos.x = p.x; a.pos.z = p.z; a.pos.y = 0; a.vel.x = a.vel.y = a.vel.z = 0; }

  /** Nobody can be hurt in the moment after a respawn. */
  get protected() { return this._protect > 0; }
  protect(seconds) { this._protect = Math.max(this._protect, seconds); }

  // ------------------------------------------------------------ rules
  /** Clash: a death queues a respawn instead of ending the match. */
  playerDown(killerId) {
    if (!this.clash || this.clash.over) return false;
    const g = this.game;
    if (this.clash.onDeath(PLAYER, killerId)) {
      g.audio.hurt(); haptics.death();
      const name = g.killer ? g.botName(g.killer) : g.i18n.t(g._deathCause ?? 'zoneKiller');
      g.hud.killFeed(name, g.i18n.t('saeed'), '', false);
      g.hud.banner(g.i18n.t('eliminatedBy'), name, 'bad');
      g.timeScale = 1;
    }
    return true;
  }
  botDown(bot, killerId) { this.clash?.onDeath(bot.id, killerId); }

  onKill() { this.power.gain(ENERGY.perKill); }
  onDamage(n) { this.power.gain(n * ENERGY.perDamage); }

  _respawnPlayer() {
    const g = this.game, p = g.player, keep = p.inventory;
    const c = this._arena();
    const s = pickSpawn(this.points, g.bots.filter((b) => b.alive).map((b) => b.pos), g.rng);
    p.health.reset(); p.cancelHeal();
    if (p.vehicle) p.vehicle.driver = null;
    p.grounded = true; p.crouching = false; p.dropping = false; p.vehicle = null; p.slideTime = 0; p.climb = null;
    this._place(p, s);
    p.yaw = Math.atan2(-(c.x - s.x), -(c.z - s.z)); p.pitch = 0;
    for (const w of keep.slots) { w.mag = w.def.magSize; w.reserve = Math.max(w.reserve, w.def.magSize * 2); w.reloadTimer = 0; }
    keep.medkits = Math.max(1, keep.medkits);
    g.killer = null; g._deathCause = null;
    this._protect = CLASH.protect;
    g.resetPlayerPose();
    g.events.emit('clash:respawn');
  }
  _respawnBot(id) {
    const g = this.game, b = g.bots.find((x) => x.id === id);
    if (!b) return;
    const s = pickSpawn(this.points, [g.player.pos, ...g.bots.filter((o) => o !== b && o.alive).map((o) => o.pos)], g.rng);
    b.spawn = { ...s };
    const cd = b.grenadeCd;
    b.reset();
    b.lootUntil = 0; b.grenades = 0; b.grenadeCd = cd;
    this._place(b, s);
    const i = g.bots.indexOf(b);
    g.resetBotPose(i);
  }

  // ------------------------------------------------------------ per frame
  update(dt, input) {
    const g = this.game, p = g.player;
    this._protect = Math.max(0, this._protect - dt);
    this.power.update(dt);
    const grounded = p.canAct && !p.vehicle;
    if (input.power && grounded) this.use();
    for (const [id, t] of this.revealed) { if (t - dt <= 0) this.revealed.delete(id); else this.revealed.set(id, t - dt); }
    this._updateStar(dt, !p.inPlane && !p.dropping);
    // Last circle: nobody waits behind a wall for the other to blink.
    if (!this.clash && !g.range.active && g.zone.radius < 30) {
      if (!this.endNav) this.endNav = new NavGrid(g.colliders, g.zone.targetCenter ?? g.zone.center, 44);
      this._hunt(this.endNav);
    }
    if (this.clash) {
      this._hunt(this.nav);
      const K = this.clash;
      const held = K.control ? [p, ...g.bots].filter((a) => a.alive && K.inside(a.pos)).map((a) => (a === p ? PLAYER : a.id)) : [];
      const back = K.update(dt, held);
      if (K.moved) { g.hud.banner(g.i18n.t('hillTitle'), g.i18n.t('hillSub')); g.audio.zoneWarn(); for (const b of g.bots) b.replanAt = 0; }
      for (const id of back) { if (id === PLAYER) this._respawnPlayer(); else this._respawnBot(id); }
    }
  }

  /**
   * Clash has nothing to loot and no storm pushing people together, so rivals
   * with nobody in sight path round the buildings toward the nearest enemy.
   */
  _hunt(nav) {
    const g = this.game, S = this.starfall;
    let planned = false;                       // at most one path a frame
    for (const b of g.bots) {
      if (!b.alive) continue;
      b.hunting = true;
      if (b.foe || b.lostTimer < CONFIG.bots.loseSightTime && b.lastKnown) { b.path = null; continue; }
      while (b.path?.length && Math.hypot(b.path[0].x - b.pos.x, b.path[0].z - b.pos.z) < 1.5) b.path.shift();
      if (!planned && (!b.path?.length || g.matchTime > b.replanAt)) {
        planned = true;
        let to = null, bd = Infinity;
        for (const o of [g.player, ...g.bots]) {
          if (o === b || !o.alive || (o.team && o.team === b.team) || o.downed) continue;
          const d = Math.hypot(o.pos.x - b.pos.x, o.pos.z - b.pos.z);
          if (d < bd) { bd = d; to = o.pos; }
        }
        if (S.state === 'landed' && Math.hypot(S.pos.x - b.pos.x, S.pos.z - b.pos.z) < Math.min(35, bd)) to = S.pos;
        if (this.clash?.hill) {                  // Control: get in the circle, and stay there once in
          const h = this.clash.hill;
          to = this.clash.inside(b.pos) ? null : { x: h.x + (g.rng() - 0.5) * 6, z: h.z + (g.rng() - 0.5) * 6 };
          if (!to) { b.path = null; b.target = { x: h.x + (g.rng() - 0.5) * 8, z: h.z + (g.rng() - 0.5) * 8 }; b.retargetIn = 2; b.replanAt = g.matchTime + 2; continue; }
        }
        b.path = to ? nav.path(b.pos, to) : null;
        b.replanAt = g.matchTime + 3 + g.rng() * 2;
      }
      if (b.path?.length) { b.target = b.path[0]; b.retargetIn = 1; }
    }
  }

  use() {
    const g = this.game, p = g.player, fx = this.power.use();
    if (!fx) { if (!this._denied || g.time - this._denied > 0.8) { this._denied = g.time; g.audio.empty(); } return false; }
    g.octaMood = 0.9;
    haptics.hitDealt();
    if (fx.id === 'pulse') {
      this._ring = 1; this._range = fx.range;
      this.wave.position.set(p.pos.x, p.pos.y + 0.25, p.pos.z);
      let n = 0;
      for (const b of g.bots) {
        if (b.alive && Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z) <= fx.range) { this.revealed.set(b.id, fx.duration); n++; }
      }
      g.hud.toast(n ? `${g.i18n.t('pulseFound')} ${n}` : g.i18n.t('pulseClear'), n ? 'kill' : '');
      g.audio.pulse();
    } else if (fx.id === 'shield') {
      g.audio.shield();
    } else {
      this._leap(fx);
      g.audio.leap();
    }
    g.stats.powers += 1;
    g.events.emit('octa:power', { id: fx.id });
    return true;
  }

  /** Fling Saeed along his stick (or his view), capped by any roof overhead. */
  _leap({ up, push }) {
    const g = this.game, p = g.player;
    let dx = -Math.sin(p.yaw), dz = -Math.cos(p.yaw);
    const sp = Math.hypot(p.vel.x, p.vel.z);
    if (sp > 1.5) { dx = p.vel.x / sp; dz = p.vel.z / sp; }
    let room = Infinity;
    for (const c of g.colliders) {
      if (c.bottom <= p.pos.y + 1 || Math.abs(p.pos.x - c.x) > c.hw + 0.5 || Math.abs(p.pos.z - c.z) > c.hd + 0.5) continue;
      room = Math.min(room, c.bottom - p.pos.y - CONFIG.player.height - 0.1);
    }
    if (room < Infinity) up = Math.min(up, Math.sqrt(Math.max(0, room) * 2 * -CONFIG.world.gravity));
    p.vel.x = dx * push; p.vel.z = dz * push; p.vel.y = up;
    p.grounded = false; p.crouching = false;
    g.effects.impact({ x: p.pos.x, y: p.pos.y + 0.1, z: p.pos.z }, false);
    g.cam.addShake(0.2);
  }

  _updateStar(dt, playing) {
    const g = this.game, p = g.player, S = this.starfall;
    if (!playing || !p.alive) return;
    const ev = S.update(dt, { player: p.pos, zone: g.zone, isClear: (x, z) => this.isClear(x, z), rng: g.rng });
    if (ev === 'incoming') {
      g.hud.banner(g.i18n.t('starIncoming'), g.i18n.t('starSub'));
      g.audio.starFall(S.cfg.fallTime);
      haptics.zone();
      g.events.emit('star:incoming');
    } else if (ev === 'landed') {
      g.effects.explosion(S.pos, S.cfg.blast.radius);
      this._blast(S.pos, S.cfg.blast);
      const d = Math.hypot(S.pos.x - p.pos.x, S.pos.z - p.pos.z);
      g.audio.explosion(d);
      g.cam.addShake(Math.max(0, 0.7 - d / 90));
      // rivals saw it fall as well: whoever is free runs for it
      for (const b of g.bots) {
        if (b.alive && !b.foe && Math.hypot(b.pos.x - S.pos.x, b.pos.z - S.pos.z) < 85) { b.target = { x: S.pos.x, z: S.pos.z }; b.retargetIn = 14; b.lootUntil = 0; b.lastKnown = null; }
      }
    } else if (ev === 'faded') g.hud.toast(g.i18n.t('starFaded'));
    if (S.state !== 'landed') return;
    if (S.inReach(p.pos) && !p.vehicle && !p.downed) {
      S.take();
      const up = this.power.addStar();
      p.health.heal(25);
      g.stats.stars += 1;
      g.hud.banner(g.i18n.t(up ? 'starLevel' : 'starFull'), '★'.repeat(this.power.stars));
      g.audio.starTake(); haptics.kill();
      g.octaMood = 2;
      g.events.emit('star:taken', { by: PLAYER, stars: this.power.stars });
      return;
    }
    for (const b of g.bots) {
      if (!b.alive || !S.inReach(b.pos)) continue;
      S.take();
      b.health.heal(100);
      b.grenades = Math.min(2, (b.grenades ?? 0) + 1);
      g.hud.toast(`${g.botName(b)} ${g.i18n.t('starLost')}`, 'bad');
      g.events.emit('star:taken', { by: b.id });
      break;
    }
  }

  /** The landing shockwave: a warning ring gives everyone time to step out. */
  _blast(pos, { radius, maxDamage, minDamage }) {
    const g = this.game, p = g.player;
    const dmg = (d) => (d >= radius ? 0 : minDamage + (maxDamage - minDamage) * (1 - d / radius));
    for (const b of g.bots) {
      const n = b.alive ? dmg(Math.hypot(b.pos.x - pos.x, b.pos.z - pos.z)) : 0;
      if (n <= 0) continue;
      b.health.damage(n, g.time);
      if (!b.alive) g._onBotDeath(b, 'zone');
    }
    const n = p.pos.y < 3 ? dmg(Math.hypot(p.pos.x - pos.x, p.pos.z - pos.z)) : 0;
    if (n > 0) {
      p.takeDamage(n, g.time);
      g.hud.flashDamage(); haptics.hitTaken();
      if (!p.alive) { g.killer = null; g._deathCause = 'deathStar'; g._lose(); }
    }
  }

  // ------------------------------------------------------------ drawing
  draw(dt) {
    const g = this.game, p = g.player, t = g.time, live = g.state !== 'idle';
    const S = this.starfall;
    // bubble: also shows the brief respawn protection
    const guard = this.power.shield > 0 || this.protected;
    this.bubble.visible = live && p.alive && guard && !g.cam.eyeMode;
    if (this.bubble.visible) {
      this.bubble.position.set(p.pos.x, p.pos.y + 0.95, p.pos.z);
      this.bubble.rotation.y = t * 0.7;
      this.bubble.scale.setScalar(1 + Math.sin(t * 5) * 0.025);
      const u = this.bubble.material.uniforms;
      u.uTime.value = t;
      // thins out as it soaks damage, so its strength reads without a number
      u.uPower.value = this.power.shield > 0 ? 0.45 + 0.55 * (this.power.shield / this.power.value('amount')) : 0.6;
    }
    this.wave.visible = live && this._ring > 0;
    if (this.wave.visible) {
      this._ring = Math.max(0, this._ring - dt * 1.1);
      const r = Math.max(0.1, (1 - this._ring) * this._range);
      this.wave.scale.set(r, 1, r);
      this.wave.material.opacity = this._ring * 0.85;
    }
    let n = 0;
    if (live) {
      const cam = g.cam.camera.position;
      for (const b of g.bots) {
        if (!b.alive || !this.revealed.has(b.id) || n >= MAX_MARKS) continue;
        // keep roughly the same size on screen at any distance
        const k = Math.max(1, Math.hypot(b.pos.x - cam.x, b.pos.z - cam.z) / 11);
        this._q.setFromAxisAngle(this._up, t * 2.5);
        this._m.compose(this._v.set(b.pos.x, b.pos.y + 2.25 + k * 0.12, b.pos.z), this._q, this._s.set(k, k * 1.35, k));
        this.marks.setMatrixAt(n++, this._m);
      }
    }
    this.marks.count = n; this.marks.visible = n > 0;
    if (n) this.marks.instanceMatrix.needsUpdate = true;

    this.star.visible = live && S.active;
    this.warn.visible = live && S.state === 'falling';
    if (this.warn.visible) {
      this.warn.position.set(S.target.x, 0.1, S.target.z);
      this.warn.material.opacity = 0.35 + 0.35 * Math.sin(t * (6 + (S.cfg.fallTime - S.timer) * 2));
    }
    if (this.star.visible) {
      const down = S.state === 'landed';
      this.star.position.set(S.pos.x, S.pos.y + (down ? 1.1 + Math.sin(t * 2.2) * 0.15 : 0.6), S.pos.z);
      this.core.rotation.set(t * 1.3, t * 1.9, 0);
      const k = down ? 1 : 2.6;
      this.core.scale.setScalar(k); this.halo.scale.setScalar(k * (1 + Math.sin(t * 6) * 0.08));
      this.beam.visible = down; this.trail.visible = !down;
      if (!down) {
        // the trail points back up the way it came
        this._v.set(Math.cos(S.angle) * S.cfg.slant, S.cfg.height, Math.sin(S.angle) * S.cfg.slant).normalize();
        this.trail.quaternion.setFromUnitVectors(this._up, this._v);
      }
    }
    const hill = live && this.clash?.hill;
    this.hillRing.visible = this.hillWall.visible = !!hill;
    if (hill) {
      const K = this.clash, c = K.contested ? 0xffc34d : K.holder === PLAYER ? 0x3ff0dc : K.holder ? 0xff5a6e : 0xe8eeff;
      for (const m of [this.hillRing, this.hillWall]) { m.position.set(hill.x, m === this.hillRing ? 0.13 : 0, hill.z); m.scale.set(K.cfg.hill, 1, K.cfg.hill); m.material.color.setHex(c); }
    }
    this.star.scale.setScalar(1);
    if (!live && g.cinematic?.panel === 1) this._storyStar(g.cinematic.elapsed);
  }

  /** Story panel 2: stars come down over the sleeping island, one after another. */
  _storyStar(t) {
    const every = 3.2, i = Math.floor(t / every), k = (t % every) / every;
    const a = i * 2.4 + 0.6, x = Math.cos(a) * 70, z = Math.sin(a) * 50 + 40;
    this._v.set(-0.55, 1, -0.25).normalize();
    const up = (1 - k) * 190;
    this.star.visible = true;
    this.star.position.set(x + this._v.x * up, this._v.y * up, z + this._v.z * up);
    this.star.scale.setScalar(3.2);
    this.core.rotation.set(t * 1.3, t * 1.9, 0);
    this.core.scale.setScalar(1); this.halo.scale.setScalar(1.6 + Math.sin(t * 9) * 0.15);
    this.beam.visible = false; this.trail.visible = true;
    this.trail.quaternion.setFromUnitVectors(this._up, this._v);
  }

  dispose() {
    for (const o of [this.bubble, this.wave, this.marks, this.star, this.warn, this.hillRing, this.hillWall]) {
      o.traverse((m) => { m.geometry?.dispose(); m.material?.dispose(); });
      o.removeFromParent();
    }
  }
}
