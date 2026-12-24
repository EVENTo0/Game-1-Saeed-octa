import { describe, it, expect } from 'vitest';
import { RANKS, rankOf, rankDelta, applyRank } from '../src/meta/rank.js';
import { Sandstorm, STORM } from '../src/world/storm.js';
import { Bot } from '../src/ai/bot.js';
import { Profile } from '../src/meta/progression.js';

describe('the ladder', () => {
  it('better placements and more eliminations never pay less', () => {
    const d = Array.from({ length: 10 }, (_, i) => rankDelta({ placement: i + 1, kills: 0 }));
    expect([...d].sort((a, b) => b - a)).toEqual(d);
    expect(rankDelta({ placement: 5, kills: 3 })).toBeGreaterThan(rankDelta({ placement: 5, kills: 2 }));
  });
  it('a rank once reached is never lost', () => {
    let p = RANKS[2].at + 5;
    for (let i = 0; i < 20; i++) p = applyRank(p, { placement: 10, kills: 0 }).points;
    expect(rankOf(p).id).toBe('silver');
  });
  it('promotes once, and tops out', () => {
    expect(applyRank(RANKS[1].at - 10, { placement: 1, kills: 5 }).promoted).toBe(true);
    expect(rankOf(99999)).toMatchObject({ id: 'octa', next: null, k: 1 });
  });
  it('difficulty scales gains only', () => {
    expect(rankDelta({ placement: 1 }, 'hard')).toBeGreaterThan(rankDelta({ placement: 1 }, 'easy'));
    expect(rankDelta({ placement: 10 }, 'hard')).toBe(rankDelta({ placement: 10 }, 'easy'));
  });
  it('old saves without a rank start at the bottom and keep the rest', () => {
    const p = new Profile({ getItem: () => JSON.stringify({ xp: 700, wins: 2 }), setItem() {} });
    const r = p.recordMatch({ won: true, placement: 1, kills: 4, damage: 300, time: 200, level: 'normal' });
    expect(r.rank.delta).toBe(66); expect(p.data.rank).toBe(66); expect(p.data.wins).toBe(3);
  });
});
describe('sandstorm', () => {
  it('warns first, builds, passes, once', () => {
    const s = new Sandstorm(), ev = []; let peak = 0;
    s.reset(true, () => 0.1);
    for (let t = 0; t < 300; t += 0.5) { const e = s.update(t); if (e) ev.push([e, s.k]); peak = Math.max(peak, s.k); }
    expect(ev).toEqual([['warn', 0], ['over', 0]]); expect(peak).toBe(1);
  });
  it('some matches stay calm, and modes without it always do', () => {
    const s = new Sandstorm(); s.reset(true, () => STORM.chance + 0.01); expect(s.at).toBe(Infinity);
    s.reset(false, () => 0); expect(s.update(100)).toBeNull(); expect(s.sight).toBe(1);
  });
  it('rivals see less in it too', () => {
    const b = new Bot({ x: 0, z: 0, name: 'a' }); b.yaw = 0;
    expect(b.canSee({ x: 0, y: 1, z: -50 }, [])).toBe(true); b.sight = STORM.sight;
    expect(b.canSee({ x: 0, y: 1, z: -50 }, [])).toBe(false); expect(b.canSee({ x: 0, y: 1, z: -25 }, [])).toBe(true);
  });
});
describe('rivals patch themselves up', () => {
  const run = (b, s, rivals = []) => { for (let t = 0; t < s; t += 0.05) b.update(0.05, { player: null, colliders: [], zone: null, time: 0, rivals }); };
  it('once, when hurt and out of sight', () => {
    const b = new Bot({ x: 0, z: 0, name: 'a' }); b.health.value = 30; run(b, 6); expect(b.health.value).toBe(75);
    b.health.value = 20; run(b, 8); expect(b.health.value).toBe(20);
  });
  it('not in the middle of a fight', () => {
    const b = new Bot({ x: 0, z: 0, name: 'a' }), foe = new Bot({ x: 0, z: -12, name: 'b' }); b.yaw = 0; b.health.value = 30;
    run(b, 5, [foe]); expect(b.health.value).toBe(30);
  });
});
