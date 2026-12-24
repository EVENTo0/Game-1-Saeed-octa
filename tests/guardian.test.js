import { describe, it, expect } from 'vitest';
import { Guardian, GUARD, CORE, STONE } from '../src/octa/guardian.js';
import { hitTarget } from '../src/combat/hitZones.js';

const up = () => { const g = new Guardian(); g.appear({ x: 0, z: 0 }); return g; };
const run = (g, s, prey, cols = [], each) => { const ev = []; for (let t = 0; t < s; t += 1 / 30) { ev.push(...g.update(1 / 30, { prey, colliders: cols })); each?.(); } return ev; };
const man = (x, z) => ({ pos: { x, y: 0, z } });

describe('the Sand Guardian', () => {
  it('sleeps until someone comes close or shoots it', () => {
    const g = up(); run(g, 5, [man(0, -20)]); expect(g.state).toBe('asleep');
    g.hurt(1, 'stone', true); expect(run(g, 0.1, []).map((e) => e.type)).toContain('wake'); expect(g.awake).toBe(true);
    const h = up(); expect(run(h, 0.1, [man(0, -9)])[0].type).toBe('wake');
  });
  it('announces every blow with a mark that is exactly where it lands', () => {
    const g = up(), who = man(0, -20); g.hurt(1, 'stone'); let mark = null; const hits = [];
    for (let t = 0; t < 14; t += 1 / 30) { for (const e of g.update(1 / 30, { prey: [who], colliders: [] })) if (e.type === 'impact') hits.push([mark, e]); if (g.mark) mark = { ...g.mark }; }
    expect(hits.length).toBeGreaterThan(2);
    for (const [m, e] of hits) { expect(Math.hypot(m.x - e.pos.x, m.z - e.pos.z)).toBeLessThan(0.01); expect(m.r).toBe(e.radius); expect(m.time).toBeGreaterThan(1); }
  });
  it('a player who runs when the ring appears gets clear in time', () => {
    const run7 = 7.4;                       // sprint, m/s
    expect(run7 * (GUARD.slam.windup - 0.25)).toBeGreaterThan(GUARD.slam.radius - 0.5);
    expect(run7 * (GUARD.boulder.windup + GUARD.boulder.flight - 0.25)).toBeGreaterThan(GUARD.boulder.radius);
  });
  it('is open after a blow, and the core is the place to hit', () => {
    const g = up(), hp = () => g.health.value; let a = hp(); g.hurt(10, 'stone'); expect(a - hp()).toBeCloseTo(10 * STONE);
    a = hp(); g.hurt(10, 'core'); const calm = a - hp(); expect(calm).toBeCloseTo(10 * CORE);
    g.state = 'rest'; a = hp(); g.hurt(10, 'core'); expect(a - hp()).toBeGreaterThan(calm);
  });
  it('the core can be hit from the front and is covered from behind', () => {
    const g = up(), shot = (z, d) => hitTarget({ x: 0, y: g.core.y, z }, { x: 0, y: 0, z: d }, g.target(), 99);
    expect(shot(-20, 1).zone).toBe('core'); expect(shot(20, -1).zone).toBe('stone');
  });
  it('does not chase past its leash, throw through walls, or walk through them', () => {
    const g = up(); g.hurt(1, 'stone'); run(g, 20, [man(0, -(GUARD.leash + 10))]); expect(Math.hypot(g.pos.x, g.pos.z)).toBeLessThan(2);
    const w = up(), wall = [{ x: 0, z: -8, hw: 40, hd: 0.5, top: 7, bottom: 0, tag: 'wall' }]; w.hurt(1, 'stone');
    const ev = run(w, 12, [man(0, -18)], wall); expect(ev.some((e) => e.type === 'impact')).toBe(false); expect(w.pos.z).toBeGreaterThan(-7.6);
  });
  it('dies once, stops, and comes back whole next match', () => {
    const g = up(); g.hurt(1e5, 'core', true); expect(g.alive).toBe(false); expect(g.hurt(10, 'core')).toBe(0);
    expect(run(g, 3, [man(0, -3)])).toEqual([]); g.appear({ x: 5, z: 5 }); expect(g.health.value).toBe(GUARD.health); expect(g.byPlayer).toBe(0);
  });
});
