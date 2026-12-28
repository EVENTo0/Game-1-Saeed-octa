import { describe, it, expect } from 'vitest';
import { makeMap, MAP_IDS } from '../src/world/maps.js';
import { NavGrid } from '../src/ai/navgrid.js';
import { Control, CONTROL } from '../src/octa/control.js';
import { SafeZone } from '../src/zone/zone.js';
import { Player } from '../src/player/player.js';
import { groundHeightAt } from '../src/world/collision.js';

describe('Beacon Isle', () => {
  const m = makeMap('isle');
  const solid = (p, r = 0.45) => m.colliders.find((c) => c.tag !== 'bounds' && c.top > 0.55 && c.bottom < 1.7 && Math.abs(p.x - c.x) < c.hw + r && Math.abs(p.z - c.z) < c.hd + r);
  it('is the same on every device and has what every island needs', () => {
    expect(JSON.stringify(makeMap('isle'))).toBe(JSON.stringify(m));
    for (const id of MAP_IDS) { const q = makeMap(id); expect(q.id).toBe(id); expect(q.pois.some((p) => p.id === q.arena)).toBe(true); expect(q.pois.some((p) => p.id === 'village')).toBe(true); expect(q.spawns.bots.length).toBe(9); expect(q.oasis.r).toBeGreaterThan(0); }
  });
  it('everyone starts on clear ground, inside the shore', () => {
    const s = m.spawns; for (const p of [s.player, s.npcMansour, s.showcase, s.coffeeDrop, s.coffeeDallah, ...s.botCandidates, ...s.vehicles]) { expect(solid(p), JSON.stringify(p)).toBeFalsy(); expect(Math.max(Math.abs(p.x), Math.abs(p.z))).toBeLessThan(m.half - 16); }
    expect(m.spawns.vehicles.length).toBe(3);
  });
  it('loot lies on floors, roofs or ledges, never inside a wall', () => {
    expect(m.lootSpots.filter((l) => l.kind.startsWith('weapon')).length).toBeGreaterThan(16);
    for (const l of m.lootSpots) { const c = m.colliders.find((k) => ['wall', 'container', 'landmark', 'tower', 'ruin'].includes(k.tag) && k.bottom < 1 && Math.abs(l.x - k.x) < k.hw && Math.abs(l.z - k.z) < k.hd); expect(c, JSON.stringify(l)).toBeFalsy(); }
  });
  it('every location can be walked to from every other', () => {
    const nav = new NavGrid(m.colliders, { x: 0, z: 0 }, m.half - 14, 1.2, 0.5);
    for (const [i, a] of m.spawns.botCandidates.entries()) { const b = m.spawns.botCandidates[(i + 5) % 15]; expect(nav.path(a, b)?.length, `${i}`).toBeGreaterThan(0); }
  });
  it('the lighthouse rock is climbed on foot', () => {
    const p = new Player({ x: 10, z: -66 }); p.pos.z = -66; p.yaw = 0;
    let t = 0; for (; t < 9 && p.pos.y < 3.9; t += 1 / 30) p.update(1 / 30, { moveX: 0, moveZ: 1, jump: Math.round(t * 30) % 12 === 0 }, m.colliders);
    expect(p.pos.y).toBeGreaterThan(3.9);
  });
  it('the piers are walked over, not waded round', () => expect(groundHeightAt(m.oasis.x - 15, m.oasis.z, m.colliders, 0.4)).toBeCloseTo(0.5));
  it('its storm is smaller and still ends in one place', () => { const z = new SafeZone(m.center, m.zone); for (let t = 0; t < 400; t += 0.5) z.update(0.5); expect(z.isFinal).toBe(true); expect(z.radius).toBe(9); expect(Math.hypot(z.center.x, z.center.z)).toBeLessThan(m.half - 30); });
});
describe('Control', () => {
  const spots = [{ x: 0, z: 0 }, { x: 30, z: 0 }, { x: 0, z: 30 }], make = () => { const c = new Control(['a', 'b'], spots, () => 0.4); c.update(CONTROL.first + 0.1); return c; };
  it('pays only the one who is alone inside', () => {
    const c = make(); for (let i = 0; i < 10; i++) c.update(0.5, ['player']); expect(c.score).toBe(5); expect(c.holder).toBe('player');
    c.update(3, ['player', 'a']); expect(c.score).toBe(5); expect(c.contested).toBe(true); c.update(2, []); expect(c.score).toBe(5);
  });
  it('eliminations alone win nothing', () => { const c = make(); c.onDeath('a', 'player'); expect(c.score).toBe(0); expect(c.respawnIn('a')).toBeGreaterThan(0); });
  it('moves somewhere else, and says so once', () => { const c = make(), was = { ...c.hill }; let n = 0; for (let i = 0; i < 90; i++) { c.update(0.5, []); if (c.moved) n++; } expect(n).toBe(1); expect(c.hill).not.toEqual(was); });
  it('ends at the target or the clock, highest first', () => { const c = make(); for (let i = 0; i < 200 && !c.over; i++) c.update(0.5, ['a']); expect(c.over).toBe(true); expect(c.ranking()[0]).toEqual({ id: 'a', score: 60 }); const d = make(); for (let i = 0; i < 500; i++) d.update(1, []); expect(d.over).toBe(true); expect(d.place).toBe(1); });
});
