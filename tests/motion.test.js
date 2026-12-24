import { describe, it, expect } from 'vitest';
import { Player } from '../src/player/player.js';
import { findLedge } from '../src/player/ledge.js';
import { resolveXZ } from '../src/world/collision.js';
import { shoulderPoint, crosshairPoint, convergedDir } from '../src/combat/aimRay.js';
import { traceShot } from '../src/combat/hitscan.js';
import { ProceduralAnimator, AnimState, resolveState } from '../src/player/animator.js';
import { buildHumanoid, BODY } from '../src/player/humanoid.js';
import { Knock, Trail, DUO } from '../src/octa/duo.js';
import { Bot, BotState } from '../src/ai/bot.js';
import { LEVELS } from '../src/core/levels.js';
import { CONFIG } from '../src/core/config.js';
import { WEAPONS } from '../src/weapons/weapons.js';

const IN = (o = {}) => ({ moveX: 0, moveZ: 0, ...o });
const box = (x, z, w, d, top, bottom = 0, tag = 'cover') => ({ x, z, hw: w / 2, hd: d / 2, top, bottom, tag });
const run = (p, input, cols, secs, dt = 1 / 30) => { for (let t = 0; t < secs; t += dt) p.update(dt, typeof input === 'function' ? input(t) : input, cols); };

describe('shots land on the crosshair', () => {
  const p = new Player({ x: 0, z: 0 });
  const def = WEAPONS.OCTA_AR;
  const shoot = (targets, cols = []) => {
    const from = shoulderPoint(p), aim = p.aimDir(), gun = { x: p.pos.x, y: p.eyeY, z: p.pos.z };
    return traceShot(gun, convergedDir(gun, crosshairPoint(from, aim, cols, targets), aim), cols, targets, def);
  };
  it('at every range, for a small target on the crosshair', () => {
    const from = shoulderPoint(p);
    for (const d of [4, 10, 30, 60]) {
      const t = { id: 'a', alive: true, radius: 0.12, center: { x: from.x, y: from.y, z: -d } };
      expect(shoot([t]).targetId, `${d} m`).toBe('a');
    }
  });
  it('misses what the crosshair is not on, even dead ahead of the gun', () => {
    const t = { id: 'a', alive: true, radius: 0.12, center: { x: 0, y: p.eyeY, z: -12 } };
    // the crosshair is on a wall just behind it, off to the side
    expect(shoot([t], [box(0, -34, 40, 1, 9)]).kind).toBe('world');
  });
  it('stops at cover between the gun and the target', () => {
    const from = shoulderPoint(p);
    const t = { id: 'a', alive: true, radius: 0.3, center: { x: from.x, y: from.y, z: -20 } };
    expect(shoot([t], [box(0, -2, 0.7, 0.3, 3)]).kind).toBe('world');
  });
  it('clears a crate that he can see over', () => {
    const from = shoulderPoint(p);
    const t = { id: 'a', alive: true, radius: 0.4, center: { x: from.x, y: 1.2, z: -20 } };
    const aim = { x: 0, y: (1.2 - from.y) / 20, z: -1 };
    p.pitch = Math.atan(aim.y);
    expect(shoot([t], [box(0, -1.2, 3, 1, 1.2)]).targetId).toBe('a');
    p.pitch = 0;
  });
});

describe('slide', () => {
  const sprint = () => { const p = new Player({ x: 0, z: 0 }); run(p, IN({ moveZ: 1, run: true }), [], 1); return p; };
  it('starts from a sprint, is faster than running, then ends in a crouch', () => {
    const p = sprint(), z = p.pos.z;
    p.update(1 / 30, IN({ moveZ: 1, run: true, crouch: true }), []);
    expect(p.sliding).toBe(true);
    run(p, IN({ moveZ: 1, run: true, crouch: true }), [], CONFIG.slide.time / 2);
    expect(Math.abs(p.pos.z - z)).toBeGreaterThan(CONFIG.player.runSpeed * CONFIG.slide.time / 2);
    run(p, IN({ crouch: true }), [], 1);
    expect(p.sliding).toBe(false);
    expect(p.crouching).toBe(true);
  });
  it('is only a crouch when walking, and cannot be chained at once', () => {
    const w = new Player({ x: 0, z: 0 });
    run(w, IN({ moveZ: 1 }), [], 1);
    w.update(1 / 30, IN({ moveZ: 1, crouch: true }), []);
    expect(w.sliding).toBe(false);
    const p = sprint();
    run(p, IN({ moveZ: 1, run: true, crouch: true }), [], 0.2);
    p.update(1 / 30, IN({ moveZ: 1, run: true }), []);
    p.update(1 / 30, IN({ moveZ: 1, run: true, crouch: true }), []);
    expect(p.sliding).toBe(false);
  });
  it('stops at a wall', () => {
    const p = sprint(), wall = [box(0, p.pos.z - 3, 20, 0.4, 3, 0, 'wall')];
    run(p, IN({ moveZ: 1, run: true, crouch: true }), wall, 1);
    expect(p.pos.z).toBeGreaterThan(wall[0].z);
  });
});

describe('climbing', () => {
  it('jump pulls him onto a crate he could not step on', () => {
    const p = new Player({ x: 0, z: 0 }), crate = [box(0, -1.6, 2, 2, 2)];
    p.update(1 / 30, IN({ jump: true, moveZ: 1 }), crate);
    expect(p.climbing).toBe(true);
    expect(p.canAct).toBe(false);
    run(p, IN(), crate, 0.7);
    expect(p.climbing).toBe(false);
    expect(p.pos.y).toBeCloseTo(2, 1);
  });
  it('a thin wall is crossed, not stood inside', () => {
    const p = new Player({ x: 0, z: 0 }), wall = [box(0, -1, 10, 0.35, 1.3)];
    p.update(1 / 30, IN({ jump: true, moveZ: 1 }), wall);
    run(p, IN({ moveZ: 1 }), wall, 1.5);
    expect(p.pos.z).toBeLessThan(-1.4);
    const at = { ...p.pos };
    expect(resolveXZ({ ...at }, CONFIG.player.radius, wall, p.pos.y, 1.75)).toMatchObject({ x: at.x, z: at.z });
  });
  it('refuses walls that are too high, blocked on top, or under a roof', () => {
    const at = { x: 0, y: 0, z: 0 };
    expect(findLedge(at, 0, -1, [box(0, -1, 4, 1, 3)])).toBeNull();
    expect(findLedge(at, 0, -1, [box(0, -1, 4, 1, 1.5), box(0, -1, 4, 1, 4, 1.5)])).toBeNull();
    expect(findLedge(at, 0, -1, [box(0, -1, 4, 1, 1.5), box(0, 0, 6, 6, 2.9, 2.6)])).toBeNull();
    expect(findLedge(at, 0, -1, [box(0, -1, 4, 1, 1.5)])).toMatchObject({ y: 1.5 });
    expect(findLedge(at, 0, 1, [box(0, -1, 4, 1, 1.5)])).toBeNull();
  });
  it('jumping in the open is still a jump', () => {
    const p = new Player({ x: 0, z: 0 });
    p.update(1 / 30, IN({ jump: true }), []);
    expect(p.vel.y).toBeGreaterThan(5);
  });
});

describe('the jointed body', () => {
  const COLORS = { primary: 0x333333, accent: 0x8250ff, cloth: 0x444444, gold: 0xe8bd47, visor: 0x39e0d0 };
  const settle = (state, ctx, secs = 1.2) => {
    const h = buildHumanoid(COLORS), a = new ProceduralAnimator(h.rig);
    a.play(state);
    for (let t = 0; t < secs; t += 1 / 30) { a.play(state); a.update(1 / 30, ctx); }
    h.root.updateMatrixWorld(true);
    return { h, a };
  };
  const world = (o) => { const e = o.matrixWorld.elements; return { x: e[12], y: e[13], z: e[14] }; };
  it('is one mesh per surface', () => {
    const h = buildHumanoid(COLORS);
    expect(h.root.children.filter((c) => c.isSkinnedMesh).length).toBe(3);
  });
  it('keeps a foot on the ground in every standing pose', () => {
    for (const [st, ctx] of [[AnimState.IDLE, {}], [AnimState.WALK, { speed: 4 }], [AnimState.CROUCH, {}], [AnimState.AIM, { aiming: true, armed: true }]]) {
      const { h } = settle(st, ctx);
      const feet = [h.rig.shinL, h.rig.shinR].map((s) => s.localToWorld(s.position.clone().set(0, -BODY.shin, 0)).y);
      expect(Math.min(...feet), st).toBeGreaterThan(-0.02);
      expect(Math.min(...feet), st).toBeLessThan(0.17);
    }
  });
  it('both hands are on the weapon while aiming, at any pitch', () => {
    for (const pitch of [-0.8, 0, 0.6]) {
      const { h } = settle(AnimState.AIM, { aiming: true, armed: true, pitch });
      const w = world(h.rig.weaponSocket);
      for (const f of [h.rig.foreR, h.rig.foreL]) {
        const hand = f.localToWorld(f.position.clone().set(0, -BODY.foreArm, 0));
        expect(Math.hypot(hand.x - w.x, hand.y - w.y, hand.z - w.z)).toBeLessThan(0.36);
      }
    }
  });
  it('urgent states interrupt a reload, and every flag maps to a pose', () => {
    const { a } = settle(AnimState.IDLE, {}, 0.1);
    a.play(AnimState.RELOAD, 2);
    expect(a.play(AnimState.WALK)).toBe(false);
    expect(a.play(AnimState.SLIDE)).toBe(true);
    const base = { alive: true, grounded: true, speed: 0 };
    expect(['downed', 'seated', 'falling', 'climbing', 'sliding'].map((k) => resolveState({ ...base, [k]: true })))
      .toEqual([AnimState.DOWNED, AnimState.SIT, AnimState.FALL, AnimState.CLIMB, AnimState.SLIDE]);
  });
});

describe('Duo rules', () => {
  it('bleeds out alone, recovers beside a teammate', () => {
    const k = new Knock(10);
    k.begin();
    let ev = null;
    for (let t = 0; t < 9.5; t += 0.1) ev = k.update(0.1, false) ?? ev;
    expect(ev).toBeNull();
    for (let t = 0; t < 1; t += 0.1) ev = k.update(0.1, false) ?? ev;
    expect(ev).toBe('out');
    k.begin(); ev = null;
    for (let t = 0; t <= DUO.revive + 0.2; t += 0.1) ev = k.update(0.1, true) ?? ev;
    expect(ev).toBe('revived');
    expect(k.active).toBe(false);
  });
  it('an interrupted revive drains instead of finishing by itself', () => {
    const k = new Knock(30);
    k.begin();
    for (let i = 0; i < 20; i++) k.update(0.1, true);
    const half = k.progress;
    k.update(0.5, false);
    expect(k.progress).toBeLessThan(half);
    expect(k.active).toBe(true);
  });
  it('the trail leads round a corner in order', () => {
    const t = new Trail(1);
    t.reset({ x: 0, y: 0, z: 0 });
    for (let i = 1; i <= 5; i++) t.add({ x: i, y: 0, z: 0 });
    for (let i = 1; i <= 5; i++) t.add({ x: 5, y: 0, z: i });
    const at = { x: 0, y: 0, z: 0 }, seen = [];
    for (let i = 0; i < 12; i++) { const n = t.next(at); if (!n) break; seen.push([n.x, n.z]); at.x = n.x; at.z = n.z; }
    expect(seen[0]).toEqual([2, 0]);              // 1 m away counts as already there
    expect(seen.at(-1)).toEqual([5, 5]);
    // never a point round the corner that is closer as the crow flies
    expect(seen.findIndex(([, z]) => z > 0)).toBeGreaterThanOrEqual(seen.findIndex(([x]) => x >= 4));
  });
  it('the trail cuts ahead only where the way is open', () => {
    const t = new Trail(1);
    t.points = [2, 3, 4, 5, 6].map((x) => ({ x, y: 0, z: 0 }));
    expect(t.next({ x: 0, z: 0 }, (q) => q.x <= 4).x).toBe(4);
    expect(t.next({ x: 0, z: 0 }, () => false).x).toBe(4);
  });
  it('a teammate follows orders and still shoots what she sees', () => {
    const m = new Bot({ x: 0, z: 0, name: 'Meera' }), foe = new Bot({ x: 0, z: -14, name: 'x' });
    m.yaw = 0; m.orders = { x: 12, z: 0, stop: 0.5, speed: 6 };
    let shots = 0;
    for (let i = 0; i < 60; i++) m.update(1 / 30, { player: null, colliders: [], zone: null, time: 0, rivals: [foe], onShootBot() { shots++; } });
    expect(m.state).toBe(BotState.ORDERS);
    expect(m.pos.x).toBeGreaterThan(9);
    expect(shots).toBeGreaterThan(0);
  });
  it('knocked down he can only crawl', () => {
    const p = new Player({ x: 0, z: 0 });
    p.downed = true;
    run(p, IN({ moveZ: 1, run: true, aim: true, jump: true }), [], 2);
    expect(Math.abs(p.pos.z)).toBeLessThan(CONFIG.downed.crawl * 2.1);
    expect(p.aiming).toBe(false);
    expect(p.pos.y).toBe(0);
    expect(p.canAct).toBe(false);
  });
});

it('difficulty only ever scales the rivals, in order', () => {
  const { easy, normal, hard } = LEVELS;
  expect(easy.skill.aim < normal.skill.aim && normal.skill.aim < hard.skill.aim).toBe(true);
  expect(easy.skill.react > normal.skill.react && normal.skill.react > hard.skill.react).toBe(true);
  expect(easy.damage < normal.damage && normal.damage < hard.damage).toBe(true);
});
