import * as THREE from 'three';
import { CONFIG } from '../core/config.js';
import { Bot } from '../ai/bot.js';
import { segmentBlocked } from '../world/collision.js';
import { buildMeera, buildWingman, buildParachute } from '../player/characters.js';
import { ProceduralAnimator, AnimState, resolveState } from '../player/animator.js';
import { buildWeaponModel } from '../weapons/weaponModels.js';

export const DUO = {
  revive: 3, reviveRange: 2.3, mateBleed: 45, mateHealth: 60,
  follow: 3.2, leash: 15, lost: 60, regenAfter: 5, regen: 7,
  skill: { aim: 0.62, react: 1.1 },
};

/**
 * One fighter's knock-down: bleeding while alone, recovering while a teammate
 * stays close. Leaving lets the progress drain away rather than vanish. Pure.
 */
export class Knock {
  constructor(bleed) { this.max = bleed; this.reset(); }
  reset() { this.active = false; this.left = 0; this.progress = 0; }
  begin() { this.active = true; this.left = this.max; this.progress = 0; }
  /** @returns {'revived'|'out'|null} */
  update(dt, helped) {
    if (!this.active) return null;
    if (helped) {
      this.progress += dt / DUO.revive;
      if (this.progress >= 1) { this.reset(); return 'revived'; }
      return null;                       // no bleeding while someone holds the bandage
    }
    this.progress = Math.max(0, this.progress - dt / DUO.revive);
    this.left -= dt;
    if (this.left <= 0) { this.active = false; this.left = 0; return 'out'; }
    return null;
  }
}

/** The path the leader walked: following it needs no map of the island. Pure. */
export class Trail {
  constructor(gap = 1.4, size = 70) { this.gap = gap; this.size = size; this.points = []; }
  reset(p) { this.points = p ? [{ ...p }] : []; }
  add(p) {
    const l = this.points[this.points.length - 1];
    if (l && Math.hypot(p.x - l.x, p.z - l.z) < this.gap) return;
    this.points.push({ x: p.x, y: p.y, z: p.z });
    if (this.points.length > this.size) this.points.shift();
  }
  /**
   * Next point to walk to from `p`. Points are taken in the order he walked
   * them; it only cuts ahead to one she could walk straight to (`open`).
   */
  next(p, open = () => false) {
    const pts = this.points;
    while (pts.length && Math.hypot(pts[0].x - p.x, pts[0].z - p.z) < 1.1) pts.shift();
    for (let i = Math.min(7, pts.length - 1); i > 0; i--) if (open(pts[i])) { pts.splice(0, i); break; }
    return pts[0] ?? null;
  }
}

/** Who can come along. `side`/`fwd` is each one's place around Saeed. */
export const CREW = {
  meera: { id: 'mate', name: 'Meera', gun: 'OCTA_AR', side: 3.2, fwd: 1.4, color: 0x4dffe3, build: buildMeera },
  hamad: { id: 'hamad', name: 'Hamad', gun: 'SARB_9', side: -3.6, fwd: 2.2, color: 0x8fc4ff, build: () => buildWingman('hamad') },
  shamma: { id: 'shamma', name: 'Shamma', gun: 'SAQR_DMR', side: 6.2, fwd: -0.6, color: 0xffd27a, build: () => buildWingman('shamma') },
};
export const ORDER = { hold: 22, reach: 75, recall: 5, focus: 14 };

/** Duo mode: Meera drops with Saeed, fights beside him, and each can pick the other up. */
export class Duo {
  /** @param {object} [who] a CREW entry @param {Duo} [lead] the one who also looks after Saeed's own knock-down */
  constructor(game, who = CREW.meera, lead = null) {
    this.game = game;
    this.who = who; this.lead = lead;
    this.command = null;                     // lead only: the order everyone follows
    this.active = false;
    this.mate = null;
    this.trail = new Trail();
    this.player = new Knock(CONFIG.downed.bleed);
    this.friend = new Knock(DUO.mateBleed);
  }

  _build() {
    const g = this.game;
    this.mate = new Bot({ x: 0, z: 0, name: this.who.name, weaponId: this.who.gun, id: this.who.id });
    this.mate.skill = DUO.skill;
    this.view = this.who.build();
    this.anim = new ProceduralAnimator(this.view.rig);
    this.weapon = buildWeaponModel(this.who.gun);
    this.view.rig.weaponSocket.add(this.weapon.root);
    this.chute = buildParachute();
    // a small marker over her head, seen through walls, so she is never lost
    this.tag = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.2, 4).rotateX(Math.PI),
      new THREE.MeshBasicMaterial({ color: this.who.color, depthTest: false, transparent: true, opacity: 0.9, fog: false }));
    this.tag.renderOrder = 11;
    g.scene.add(this.view.root, this.chute.root, this.tag);
  }

  start(on) {
    this.active = on;
    this.command = null;
    if (on && !this.mate) this._build();
    if (!this.mate) return;
    this.view.root.visible = this.tag.visible = this.chute.root.visible = false;
    if (!on) return;
    const m = this.mate;
    m.reset();
    m.lootUntil = 0; m.grenades = 0;
    this.player.reset(); this.friend.reset();
    this.out = false; this.landed = false; this.hop = null;
    this.quiet = 0; this.stuck = 0; this._spotAt = -99; this.spent = false; this.falls = 0; this.riding = false;
    this.anim = new ProceduralAnimator(this.view.rig);
    this.trail.reset(this.game.player.pos);
    if (!this.game.player.inPlane) this._landBeside();
  }

  /** On her feet and able to help? */
  get up() { return this.active && !!this.mate && this.mate.alive && !this.friend.active && !this.out; }
  /** The whole crew in this match, Meera first. */
  get crew() { return this.lead ? this.lead.crew : [this, ...(this.game.wing ?? [])].filter((u) => u.active); }
  /** Those on their feet and on the ground. */
  get ready() { return this.crew.filter((u) => u.up && u.landed); }
  get fighters() { return this.ready.map((u) => u.mate); }
  unitOf(bot) { return this.crew.find((u) => u.mate === bot) ?? null; }
  /** Everyone rivals may shoot at besides Saeed and each other. */
  rivals(bots) { const f = this.active ? this.fighters : []; return f.length ? [...bots, ...f] : bots; }

  // ------------------------------------------------------------ orders
  /**
   * One button, read from where Saeed is looking: a rival under the crosshair
   * is everyone's target, a place is where to go and hold, and his own feet (or
   * the same place again) means come back.
   */
  order() {
    const g = this.game, p = g.player;
    if (this.lead || !this.active || !p.canAct || !this.ready.length) return null;
    const hit = g.lookingAt(ORDER.reach), was = this.command;
    const say = (k) => { g.hud.toast(`${g.i18n.t(`bot_${this.ready[0].who.name}`)}: ${g.i18n.t(k)}`, ''); g.audio.pickup(); g.events.emit('squad:order', this.command); };
    if (hit.bot) { this.command = { kind: 'focus', bot: hit.bot, left: ORDER.focus }; g.octaRun.revealed.set(hit.bot.id, 5); say('ordFocus'); return this.command; }
    const near = Math.hypot(hit.x - p.pos.x, hit.z - p.pos.z) < ORDER.recall, again = was?.kind === 'go' && Math.hypot(hit.x - was.x, hit.z - was.z) < ORDER.recall;
    if (near || again) { this.command = null; say('ordBack'); return null; }
    this.command = { kind: 'go', x: hit.x, z: hit.z, left: ORDER.hold }; say('ordGo');
    return this.command;
  }
  _tickOrder(dt) {
    const c = this.command;
    if (!c) return;
    c.left -= dt;
    if (c.left <= 0 || this.game.player.downed || (c.kind === 'focus' && !c.bot.alive)) this.command = null;
  }

  // ------------------------------------------------------------ knock-downs
  /** Saeed's health ran out. True when Meera can still save him. */
  playerDown() {
    const g = this.game, p = g.player;
    if (!this.active || !this.ready.length || p.downed || this.spent) return false;
    if (p.vehicle) g._exitBuggy();
    this.player.max = CONFIG.downed.bleed * 0.75 ** this.falls++;      // each fall leaves less time
    this.player.begin();
    p.downed = true; p.aiming = false; p.slideTime = 0; p.climb = null; p.cancelHeal();
    p.health.revive(p.health.max);       // from here the bar shows time left, not health
    g.hud.banner(g.i18n.t('downedTitle'), g.i18n.t('downedSub'), 'bad');
    g.audio.hurt();
    g.events.emit('duo:downed');
    return true;
  }
  mateDown(killer) {
    const g = this.game;
    this.friend.begin();
    this.hop = null;
    this.mate.orders = null;
    g.hud.killFeed(killer ? g.botName(killer) : g.i18n.t('zoneKiller'), g.i18n.t(`bot_${this.who.name}`), '', false);
    g.hud.toast(`${g.i18n.t(`bot_${this.who.name}`)}: ${g.i18n.t('mateDown')}`, 'bad');
    g.audio.hurt();
    g.events.emit('duo:mate-down');
  }

  _tickKnocks(dt) {
    const g = this.game, p = g.player, m = this.mate;
    const near = Math.hypot(p.pos.x - m.pos.x, p.pos.z - m.pos.z) < DUO.reviveRange && Math.abs(p.pos.y - m.pos.y) < 1.6;
    if (p.downed && !this.lead) {
      const close = (u) => Math.hypot(p.pos.x - u.mate.pos.x, p.pos.z - u.mate.pos.z) < DUO.reviveRange && Math.abs(p.pos.y - u.mate.pos.y) < 1.6;
      const ev = this.player.update(dt, this.ready.some(close));
      if (this.player.active) p.health.value = Math.min(p.health.value, Math.max(1, p.health.max * this.player.left / this.player.max));
      if (ev === 'revived') {
        p.downed = false;
        p.health.revive(CONFIG.downed.health);
        g.octaRun.protect(1.5);
        g.hud.banner(g.i18n.t('revived'), g.i18n.t('revivedSub'));
        g.audio.heal();
        g.stats.revives += 1;
        g.events.emit('duo:revived', { who: 'player' });
      } else if (ev === 'out' || !this.ready.length) {
        p.downed = false; p.health.value = 0; p.health.alive = false;
        this.player.reset();
        this.spent = true;                 // no second chance from this one
        g._lose();
      }
    }
    if (this.friend.active) {
      const pal = this.ready.some((u) => u !== this && !u.mate.foe && Math.hypot(u.mate.pos.x - m.pos.x, u.mate.pos.z - m.pos.z) < DUO.reviveRange);
      const helping = ((near && p.canAct && !p.vehicle) || pal) && g.state === 'playing';
      const ev = this.friend.update(dt, helping);
      if (ev === 'revived') {
        m.health.revive(DUO.mateHealth);
        this.anim = new ProceduralAnimator(this.view.rig);
        this.trail.reset(p.pos);
        g.hud.toast(`${g.i18n.t(`bot_${this.who.name}`)}: ${g.i18n.t('mateBack')}`, 'kill');
        g.audio.heal();
        g.stats.revives += 1;
        g.events.emit('duo:revived', { who: 'mate' });
      } else if (ev === 'out') {
        this.out = true;
        g.hud.toast(`${g.i18n.t(`bot_${this.who.name}`)}: ${g.i18n.t('mateLost')}`, 'bad');
      }
    }
  }
  /** What the HUD shows: who is being picked up and how far along it is. */
  get revive() {
    if (this.active && this.player.active) return { who: 'player', k: this.player.progress, left: this.player.left };
    const u = this.active && this.crew.find((x) => x.friend.active && x.friend.progress > 0);
    if (u) return { who: 'mate', name: u.who.name, k: u.friend.progress, left: u.friend.left };
    return null;
  }

  // ------------------------------------------------------------ per frame
  update(dt) {
    if (!this.active) return;
    const g = this.game, p = g.player, m = this.mate;
    m.sight = g.storm.sight;
    if (!this.lead) this._tickOrder(dt);
    if (p.inPlane) return;
    if (!this.landed) {
      if (p.dropping) {
        // she falls just off his shoulder
        const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
        const o = Math.sign(this.who.side) * 5, q = this.who.fwd < 0 ? -4 : 3;
        m.pos.x = p.pos.x - c * o - s * q; m.pos.z = p.pos.z + s * o - c * q; m.pos.y = p.pos.y + 1.2;
        m.yaw = p.yaw;
        return;
      }
      this._landBeside();
    }
    if (p.vehicle) {                       // she rides along
      m.pos.x = p.pos.x; m.pos.z = p.pos.z; m.pos.y = 0; this.riding = true;
      m.rival = m.foe = null;
      this._tickKnocks(dt);
      return;
    }
    if (this.riding) { this.riding = false; this._landBeside(); }
    this.trail.add(p.pos);
    if (this.up) {
      this._lead(dt);
      if (this.hop) this._hop(dt);
      else {
        m.update(dt, {
          player: null, colliders: g.colliders, zone: g.zone, time: g.time, rivals: g.guardian.awake ? [...g.bots, g.guardian] : g.bots,
          onShootBot: (bot, rival, accurate, dist) => g._botShootBot(bot, rival, accurate, dist),
        });
        if (!m.alive) this.mateDown(null);
      }
      this.quiet = m.foe ? 0 : this.quiet + dt;
      if (this.quiet > DUO.regenAfter && m.alive) m.health.heal(DUO.regen * dt);
      this._callOut();
    }
    this._tickKnocks(dt);
  }

  /** Decide where she should be: at his side, or on her way to pick him up. */
  _lead(dt) {
    const g = this.game, p = g.player, m = this.mate;
    m.target ??= { ...p.pos };
    const cmd = (this.lead ?? this).command, team = this.ready;
    const nearest = (q) => team.reduce((a, u) => { const n = Math.hypot(u.mate.pos.x - q.x, u.mate.pos.z - q.z); return n < a[1] ? [u, n] : a; }, [null, Infinity])[0] === this;
    // the closest one goes to whoever is down; the others keep fighting
    const fallen = p.downed ? null : this.crew.find((u) => u !== this && u.friend.active && nearest(u.mate.pos));
    const rescue = (p.downed && nearest(p.pos)) || (!!fallen && !m.foe);
    m.prefer = cmd?.kind === 'focus' ? cmd.bot : null;
    // Her place is off his left shoulder and a little ahead: in view, never in
    // the way of the camera or the crosshair.
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw), side = rescue ? 0 : this.who.side, fwd = rescue ? 0 : this.who.fwd;
    let goal = { x: p.pos.x - c * side - s * fwd, y: p.pos.y, z: p.pos.z + s * side - c * fwd };
    if (fallen && rescue) goal = { ...fallen.mate.pos };
    else if (!rescue && cmd?.kind === 'go') goal = { x: cmd.x + side * 0.7, y: 0, z: cmd.z + fwd };
    else if (!rescue && cmd?.kind === 'focus') { const b = cmd.bot.pos, k = Math.hypot(b.x - m.pos.x, b.z - m.pos.z); goal = k > 20 ? { x: b.x + side, y: b.y, z: b.z + fwd } : { ...m.pos }; }
    const away = goal.x !== p.pos.x && !!cmd && !rescue || !!fallen;       // working apart from Saeed
    const keep = rescue ? 1.3 : 1.5;
    const d = Math.hypot(goal.x - m.pos.x, goal.z - m.pos.z);
    if (!away && d > DUO.lost && !this._onScreen(m.pos)) { this._landBeside(true); return; }
    if (!rescue && (d < keep || (m.foe && d < DUO.leash))) { m.orders = null; m.retargetIn = 1; m.target = { x: m.pos.x, z: m.pos.z }; this.stuck = 0; return; }
    const y = m.pos.y + 0.9;
    const clear = Math.abs(goal.y - m.pos.y) < 0.6 && !segmentBlocked(m.pos.x, m.pos.z, y, goal.x, goal.z, y, g.colliders);
    if (clear && !away) this.trail.reset(p.pos);
    const open = (q) => Math.abs(q.y - m.pos.y) < 0.6 && !segmentBlocked(m.pos.x, m.pos.z, y, q.x, q.z, y, g.colliders);
    const to = clear || away ? goal : this.trail.next(m.pos, open) ?? p.pos;
    // a ledge he climbed: she climbs it too
    if (!clear && !away && to.y - m.pos.y > CONFIG.player.stepHeight && Math.hypot(to.x - m.pos.x, to.z - m.pos.z) < 2.2) {
      this.hop = { from: { ...m.pos }, to: { ...to }, t: 0 };
      return;
    }
    m.orders = { x: to.x, z: to.z, stop: clear ? keep : 0.5, urgent: rescue, speed: rescue ? 8 : away ? 6.4 : d > 14 ? 10 : d > 2.5 ? Math.max(p.speed * 1.15, 4.2) : 3 };
    // Falling behind: skip ahead once nobody can see it. A rescue cannot wait.
    this.stuck = rescue || (!away && d > 13) ? this.stuck + dt : 0;
    if (fallen && rescue) { if (this.stuck > 9) { m.pos.x = fallen.mate.pos.x + 0.8; m.pos.z = fallen.mate.pos.z; m.pos.y = fallen.mate.pos.y; this.stuck = 0; } return; }
    if (rescue ? this.stuck > 4 : this.stuck > 2 && !this._onScreen(m.pos)) { this._landBeside(true); this.stuck = 0; }
  }
  _hop(dt) {
    const h = this.hop, m = this.mate;
    h.t = Math.min(1, h.t + dt / 0.45);
    const up = Math.min(1, h.t / 0.7), over = Math.max(0, (h.t - 0.5) * 2);
    m.pos.y = h.from.y + (h.to.y - h.from.y) * up;
    m.pos.x = h.from.x + (h.to.x - h.from.x) * over; m.pos.z = h.from.z + (h.to.z - h.from.z) * over;
    m.vel.x = m.vel.y = m.vel.z = 0;
    if (h.t >= 1) this.hop = null;
  }

  /** "Enemy!": marks a rival she sees that Saeed cannot, now and then. */
  _callOut() {
    const g = this.game, foe = this.mate.foe;
    if (!foe || foe.visibleToPlayer || g.matchTime - this._spotAt < 14) return;
    this._spotAt = g.matchTime;
    g.octaRun.revealed.set(foe.id, 3.5);
    g.hud.toast(`${g.i18n.t(`bot_${this.who.name}`)}: ${g.i18n.t('mateSpots')}`, '');
    g.audio.pickup();
  }

  _onScreen(q) {
    const c = this.game._toScreen({ x: q.x, y: q.y + 1, z: q.z });
    const e = this.game.cam.camera.position;
    return !!c && c.x > 0 && c.x < innerWidth && !segmentBlocked(e.x, e.z, e.y, q.x, q.z, q.y + 1.2, this.game.colliders);
  }

  /** Clear floor at this spot? Roofs overhead do not matter, so it works indoors. */
  _canStand(x, z) {
    return !this.game.colliders.some((k) => k.top > 0.3 && k.bottom < 1.7 && Math.abs(x - k.x) < k.hw + 0.5 && Math.abs(z - k.z) < k.hd + 0.5);
  }

  /** Put her on clear ground near Saeed, behind him when possible. */
  _landBeside(behind = false) {
    const g = this.game, p = g.player, m = this.mate;
    let spot = null, second = null;
    for (let i = 0; i < 60 && !spot; i++) {
      const r = (p.downed ? 1.5 : 2.4 + (this.lead ? 1.6 : 0)) + (i / 60) * 9, a = p.yaw + (behind ? 0 : Math.PI / 2 * -Math.sign(this.who.side) * -1) + (i % 2 ? 1 : -1) * i * 0.35;
      const x = p.pos.x + Math.sin(a) * r, z = p.pos.z + Math.cos(a) * r;
      if (!this._canStand(x, z)) continue;
      // on his side of any wall, or she could never reach him
      if (segmentBlocked(x, z, 0.9, p.pos.x, p.pos.z, p.pos.y + 0.9, g.colliders)) second ??= { x, z };
      else spot = { x, z };
    }
    spot ??= p.downed ? { x: p.pos.x, z: p.pos.z } : second ?? { x: p.pos.x, z: p.pos.z };
    m.pos.x = spot.x; m.pos.z = spot.z; m.pos.y = p.downed && spot.x === p.pos.x ? p.pos.y : 0;
    m.vel.x = m.vel.y = m.vel.z = 0; m.yaw = p.yaw;
    m.target = { ...spot }; m.lastKnown = null; m.orders = null;
    this.hop = null;
    this.landed = true;
    this.trail.reset(spot);
    this.trail.points.push({ ...p.pos });
  }

  draw(dt) {
    if (!this.mate) return;
    const g = this.game, p = g.player, m = this.mate, root = this.view.root;
    const live = this.active && g.state !== 'idle' && !p.inPlane && !this.riding;
    const falling = live && !this.landed;
    root.visible = live;
    this.chute.root.visible = falling && p.chute;
    this.tag.visible = live && !falling && !this.out && !p.scopeFov;
    if (!live) return;
    root.position.set(m.pos.x, m.pos.y, m.pos.z);
    root.rotation.y = m.yaw + Math.PI;
    if (this.chute.root.visible) this.chute.root.position.copy(root.position);
    if (this.tag.visible) {
      const cam = g.cam.camera.position, far = Math.max(1, cam.distanceTo(root.position) / 9);
      this.tag.position.set(m.pos.x, m.pos.y + (this.friend.active ? 1.1 : 2.15) + far * 0.1, m.pos.z);
      this.tag.scale.setScalar(far);
      this.tag.rotation.y = g.time * 2;
      this.tag.material.color.setHex(this.friend.active ? 0xff6a6a : this.who.color);
    }
    const speed = this.hop || falling ? 0 : Math.hypot(m.vel.x, m.vel.z);
    const st = g.state === 'won' && !g.replay && this.up ? AnimState.VICTORY : resolveState({
      alive: !this.out, downed: this.friend.active, falling, chute: p.chute, climbing: !!this.hop, grounded: true,
      reloading: m.weapon.reloading, crouching: p.downed && (this.lead ?? this).player.progress > 0, aiming: !!m.foe, speed,
    });
    this.anim.play(st);
    this.anim.update(dt, { speed: this.friend.active ? 0 : speed, aiming: !!m.foe && !this.friend.active, armed: true, moveAngle: bodyAngle(m) });
  }
}

/** Which way an AI fighter is walking relative to where it faces. */
export function bodyAngle(b) {
  const s = Math.sin(b.yaw), c = Math.cos(b.yaw);
  return Math.atan2(b.vel.x * c - b.vel.z * s, -b.vel.x * s - b.vel.z * c);
}
