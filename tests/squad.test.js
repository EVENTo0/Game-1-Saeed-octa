import { describe, it, expect } from 'vitest';
import { Bot } from '../src/ai/bot.js';
import { Replay, TAPE } from '../src/core/replay.js';
import { CREW } from '../src/octa/duo.js';

const bot = (id, x, z, team) => { const b = new Bot({ x, z, name: id, id }); b.team = team ?? null; return b; };
describe('squads', () => {
  const see = (b, others) => { b.yaw = 0; b.update(0.05, { player: null, colliders: [], zone: null, time: 0, rivals: [b, ...others] }); return b.rival?.id; };
  it('rivals of one squad leave each other alone', () => { expect(see(bot('a', 0, 0, 's0'), [bot('b', 0, -6, 's0'), bot('c', 0, -14, 's1')])).toBe('c'); expect(see(bot('a', 0, 0), [bot('b', 0, -6)])).toBe('b'); });
  it('an order to focus beats the nearest rival', () => { const a = bot('a', 0, 0), far = bot('far', 2, -20); a.prefer = far; expect(see(a, [bot('near', 0, -7), far])).toBe('far'); far.health.damage(999); a.scanIn = 0; expect(see(a, [bot('near', 0, -7), far])).toBe('near'); });
  it('each of the crew has a place, a gun and a colour of their own', () => { const c = Object.values(CREW); expect(c.length).toBe(3); for (const k of ['id', 'name', 'gun', 'color']) expect(new Set(c.map((u) => u[k])).size).toBe(3); for (const u of c) for (const v of c) if (u !== v) expect(Math.hypot(u.side - v.side, u.fwd - v.fwd)).toBeGreaterThan(3); });
});
describe('the last elimination, again', () => {
  const world = () => {
    const mk = (x, z) => ({ pos: { x, y: 0, z }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, health: { alive: true }, get alive() { return this.health.alive; }, foe: null, moving: false });
    const player = { ...mk(0, 0), alive: true, pitch: 0, aiming: false, crouching: false, speed: 0, grounded: true }, log = [];
    const g = { state: 'playing', player, bots: [mk(0, -10), mk(9, 9)], colliders: [], effects: { tracer: () => log.push('t'), impact() {} }, events: { emit: (e) => log.push(e) }, resetBotPose() {}, resetPlayerPose() {} };
    g.tape = new Replay(g); return { g, log };
  };
  const play = (g, s) => { for (let t = 0; t < s; t += 1 / 30) { g.player.pos.x = t; g.bots[0].pos.x = t * 2; g.tape.step(1 / 30); } };
  const win = (g) => { g.tape.shot({ x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: -10 }); g.bots[0].health.alive = false; g.tape.victim = g.bots[0]; g.tape.byPlayer = true; g.state = 'won'; };
  it('keeps only the last seconds, as plain numbers', () => { const { g } = world(); play(g, 20); expect(g.tape.length).toBeLessThanOrEqual(TAPE.seconds + 0.06); expect(g.tape.frames.length).toBeLessThan(TAPE.seconds * TAPE.rate + 4); });
  it('shows the fall, fires the same shots, and puts everyone back exactly', () => {
    const { g, log } = world(); play(g, 5); win(g); const was = JSON.stringify([g.player, g.bots]); let alive = 0, dead = 0, shown = 0;
    for (let i = 0; i < 400; i++) if (g.tape.step(1 / 30)) { shown++; if (g.bots[0].health.alive) alive++; else dead++; }
    expect(shown / 30).toBeCloseTo((TAPE.seconds + TAPE.tail) / TAPE.speed, 0); expect(alive).toBeGreaterThan(30); expect(dead).toBeGreaterThan(10);
    expect(log).toEqual(['replay:start', 't', 'replay:end']); expect(JSON.stringify([g.player, g.bots])).toBe(was);
  });
  it('skipping restores too, and it never plays twice', () => { const { g } = world(); play(g, 5); win(g); const was = JSON.stringify([g.player, g.bots]); for (let i = 0; i < 50; i++) g.tape.step(1 / 30); expect(g.tape.on).toBe(true); g.tape.stop(); expect(JSON.stringify([g.player, g.bots])).toBe(was); for (let i = 0; i < 90; i++) expect(g.tape.step(1 / 30)).toBe(false); });
  it('stays out of the way when it was not his shot, or is turned off', () => { const { g } = world(); play(g, 5); win(g); g.tape.byPlayer = false; expect(g.tape.ready).toBe(false); g.tape.byPlayer = true; g.tape.enabled = false; expect(g.tape.ready).toBe(false); });
});
