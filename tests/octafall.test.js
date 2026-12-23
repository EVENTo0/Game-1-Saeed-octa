import { describe, it, expect } from 'vitest';
import { OctaPower, POWER_IDS, POWERS, ENERGY, MAX_STARS } from '../src/octa/powers.js';
import { Starfall, STARFALL } from '../src/octa/starfall.js';
import { Clash, CLASH, PLAYER, pickSpawn } from '../src/octa/clash.js';
import { ATMOSPHERES, ATMOSPHERE_IDS, nextAtmosphere } from '../src/world/atmosphere.js';
import { bar, freq, SCENES } from '../src/audio/music.js';
import { Player } from '../src/player/player.js';
import { Profile } from '../src/meta/progression.js';
import { NavGrid } from '../src/ai/navgrid.js';
import { buildMap, box } from '../src/world/mapData.js';
import { makeRng } from '../src/core/mathx.js';

describe("OCTA's powers", () => {
  it('charge over time, fire once, then need charging again', () => {
    const p = new OctaPower('pulse');
    expect(p.use()).toBeNull();
    for (let i = 0; i < 60 * 40; i++) p.update(1 / 60);
    expect(p.ready).toBe(true);
    expect(p.use()).toMatchObject({ id: 'pulse', range: POWERS.pulse.range[0] });
    expect(p.energy).toBe(0);
    expect(p.use()).toBeNull();
  });
  it('charge faster by fighting', () => {
    const p = new OctaPower('leap');
    p.gain(ENERGY.perKill * 2);
    expect(p.ready).toBe(true);
  });
  it('the shield soaks damage before anything else, then breaks', () => {
    const p = new OctaPower('shield');
    p.gain(100); p.use();
    expect(p.absorb(30)).toBe(0);
    expect(p.absorb(30)).toBe(15);          // 45-point bubble
    expect(p.active).toBe(0);
    expect(p.absorb(10)).toBe(10);
  });
  it('the shield runs out on its own', () => {
    const p = new OctaPower('shield');
    p.gain(100); p.use();
    let end = null;
    for (let i = 0; i < 60 * 7 && end !== 'expired'; i++) end = p.update(1 / 60);
    expect(end).toBe('expired');
    expect(p.shield).toBe(0);
  });
  it('stars fill the charge and level every power up, to a cap', () => {
    for (const id of POWER_IDS) {
      const p = new OctaPower(id);
      for (let i = 0; i < MAX_STARS; i++) expect(p.addStar()).toBe(true);
      expect(p.addStar()).toBe(false);
      expect(p.ready).toBe(true);
      for (const f of Object.keys(p.def)) expect(p.value(f)).toBeGreaterThanOrEqual(p.def[f][0]);
    }
  });
  it('an unknown power falls back to the pulse', () => expect(new OctaPower('nope').id).toBe('pulse'));
  it('the bubble guards Saeed from bullets but not from the storm', () => {
    const pl = new Player(); pl.guard = new OctaPower('shield'); pl.guard.gain(100); pl.guard.use();
    pl.takeDamage(20);
    expect(pl.health.value).toBe(100);
    pl.takeDamage(20, 0, { pierce: true });
    expect(pl.health.value).toBe(80);
  });
});

describe('starfall', () => {
  const zone = { center: { x: 0, z: 0 }, radius: 100 };
  const run = (s, seconds, extra = {}) => {
    const evs = [], rng = makeRng(5);
    for (let i = 0; i < seconds * 30; i++) { const e = s.update(1 / 30, { player: { x: 0, z: 0 }, zone, isClear: () => true, rng, ...extra }); if (e) evs.push(e); }
    return evs;
  };
  it('warns, lands where it said, then fades if nobody comes', () => {
    const s = new Starfall();
    expect(run(s, STARFALL.first + 1)).toEqual(['incoming']);
    const t = { ...s.target };
    expect(s.pos.y).toBeGreaterThan(20);
    expect(run(s, STARFALL.fallTime)).toEqual(['landed']);
    expect(s.pos).toEqual(t);
    expect(run(s, STARFALL.life)).toEqual(['faded']);
  });
  it('always lands inside the zone, a worthwhile run away', () => {
    for (let k = 1; k < 200; k++) {
      const p = new Starfall().choose({ x: 40, z: 10 }, zone, () => true, makeRng(k));
      expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(85);
      expect(Math.hypot(p.x - 40, p.z - 10)).toBeGreaterThanOrEqual(STARFALL.minDist - 1e-9);
    }
  });
  it('waits when there is no clear ground', () => {
    const s = new Starfall();
    expect(run(s, 60, { isClear: () => false })).toEqual([]);
    expect(s.state).toBe('idle');
  });
  it('can be taken once, only when it is down and close', () => {
    const s = new Starfall();
    run(s, STARFALL.first + 2);
    expect(s.inReach(s.target)).toBe(false);
    run(s, STARFALL.fallTime);
    expect(s.inReach({ ...s.pos, x: s.pos.x + 5 })).toBe(false);
    expect(s.inReach(s.pos)).toBe(true);
    expect(s.take()).toBe(true);
    expect(s.take()).toBe(false);
  });
});

describe('clash', () => {
  it('scores the killer, queues the fallen and brings them back', () => {
    const c = new Clash(['a', 'b']);
    c.onDeath('a', PLAYER);
    expect(c.score).toBe(1);
    expect(c.onDeath('a', PLAYER)).toBe(false);     // already down
    expect(c.score).toBe(1);
    expect(c.update(CLASH.botRespawn - 0.1)).toEqual([]);
    expect(c.update(0.2)).toEqual(['a']);
  });
  it('gives no point for the storm or for oneself', () => {
    const c = new Clash(['a']);
    c.onDeath(PLAYER, null); c.update(5); c.onDeath(PLAYER, PLAYER);
    expect([...c.scores.values()]).toEqual([0, 0]);
    expect(c.deaths).toBe(2);
  });
  it('ends on the clock or at the target, and Saeed wins ties', () => {
    const c = new Clash(['a']);
    c.update(CLASH.duration + 1);
    expect(c.over).toBe(true);
    expect(c.place).toBe(1);
    const d = new Clash(['a']);
    for (let i = 0; i < CLASH.target; i++) { d.onDeath(PLAYER, 'a'); d.update(CLASH.playerRespawn); }
    d.update(0.01);
    expect(d.over).toBe(true);
    expect(d.place).toBe(2);
  });
  it('spawns away from threats', () => {
    const pts = [{ x: 0, z: 0 }, { x: 60, z: 0 }];
    for (let k = 1; k < 50; k++) expect(pickSpawn(pts, [{ x: 3, z: 0 }], makeRng(k))).toBe(pts[1]);
  });
  it('does not overwrite the survival record', () => {
    const p = new Profile();
    p.recordMatch({ mode: 'clash', won: true, placement: 1, kills: 12, damage: 900, time: 150 }, 1);
    expect(p.data.bestPlacement).toBe(0);
    p.recordMatch({ mode: 'fall', won: false, placement: 4, kills: 1, damage: 90, time: 150 }, 1);
    expect(p.data.bestPlacement).toBe(4);
  });
});

describe('paths round buildings', () => {
  const walk = (nav, a, path) => [a, ...path].every((p, i, all) => !i || nav._line(nav._near(all[i - 1].x, all[i - 1].z), nav._near(p.x, p.z)));
  it('goes round a wall, not through it', () => {
    const nav = new NavGrid([box(0, 0, 16, 0.5, 4, 'wall')], { x: 0, z: 0 }, 20);
    const p = nav.path({ x: 0, z: 6 }, { x: 0, z: -6 });
    expect(p.some((q) => Math.abs(q.x) > 8)).toBe(true);
    expect(walk(nav, { x: 0, z: 6 }, p)).toBe(true);
  });
  it('gives up when sealed in', () => {
    const ring = [box(0, 5, 12, 1, 4, 'wall'), box(0, -5, 12, 1, 4, 'wall'), box(5, 0, 1, 12, 4, 'wall'), box(-5, 0, 1, 12, 4, 'wall')];
    expect(new NavGrid(ring, { x: 0, z: 0 }, 20).path({ x: 0, z: 0 }, { x: 15, z: 0 })).toBeNull();
  });
  it('connects the Old Town across its whole width', () => {
    const map = buildMap(), c = map.pois.find((q) => q.id === 'town'), nav = new NavGrid(map.colliders, c, 78);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2, A = { x: c.x + Math.cos(a) * 55, z: c.z + Math.sin(a) * 55 }, B = { x: c.x - Math.cos(a) * 55, z: c.z - Math.sin(a) * 55 };
      const p = nav.path(A, B);
      expect(p, `direction ${k}`).not.toBeNull();
      expect(walk(nav, A, p)).toBe(true);
    }
  });
});

describe('time of day', () => {
  it('every preset defines the same settings and a sun above the horizon', () => {
    const keys = Object.keys(ATMOSPHERES.day).sort();
    for (const a of Object.values(ATMOSPHERES)) { expect(Object.keys(a).sort()).toEqual(keys); expect(a.sun[1]).toBeGreaterThan(0.2); }
  });
  it('varied mode opens at dusk and never repeats', () => {
    let prev = null; const rng = makeRng(9);
    expect(nextAtmosphere('auto', null, rng)).toBe('dusk');
    for (let i = 0; i < 50; i++) { const n = nextAtmosphere('auto', prev, rng); expect(n).not.toBe(prev); expect(ATMOSPHERE_IDS).toContain(n); prev = n; }
    expect(nextAtmosphere('night', 'night', rng)).toBe('night');
  });
});

describe('music', () => {
  it('stays on the grid and in an audible range', () => {
    const rng = makeRng(3);
    for (const s of Object.keys(SCENES)) {
      let last = 7;
      for (let i = 0; i < 40; i++) {
        const b = bar(s, rng, last); last = b.last;
        for (const n of b.notes) { expect(n.step).toBeLessThan(16); expect(freq(n.degree)).toBeGreaterThan(100); expect(freq(n.degree)).toBeLessThan(1400); }
      }
    }
  });
  it('only fights get the full percussion', () => {
    expect(bar('lobby', makeRng(1)).hits).toEqual([]);
    expect(bar('fight', makeRng(1)).hits.length).toBeGreaterThan(4);
  });
});
