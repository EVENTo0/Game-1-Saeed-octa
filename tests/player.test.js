import { describe, it, expect, beforeEach } from 'vitest';
import { Player } from '../src/player/player.js';
import { CONFIG } from '../src/core/config.js';
import { box, buildMap } from '../src/world/mapData.js';
import { groundHeightAt, resolveXZ, segmentBlocked } from '../src/world/collision.js';
import { createInputState } from '../src/ui/input.js';

const IN = (over = {}) => ({ ...createInputState(), ...over });
const run = (p, input, colliders, seconds, dt = 1 / 60) => {
  for (let t = 0; t < seconds; t += dt) p.update(dt, input, colliders);
};

describe('Player movement', () => {
  let p;
  beforeEach(() => { p = new Player({ x: 0, z: 0 }); });

  it('spawns alive at full health on the ground', () => {
    expect(p.alive).toBe(true);
    expect(p.health.value).toBe(CONFIG.player.maxHealth);
    expect(p.pos.y).toBe(0);
  });

  it('walks forward when the stick is pushed up', () => {
    run(p, IN({ moveZ: 1 }), [], 1);
    expect(p.pos.z).toBeLessThan(-2);     // -Z is forward at yaw 0
    expect(Math.abs(p.pos.x)).toBeLessThan(0.01);
    expect(p.moving).toBe(true);
  });

  it('moves relative to where the camera is looking', () => {
    p.yaw = Math.PI / 2;                   // turned left: forward is now -X
    run(p, IN({ moveZ: 1 }), [], 1);
    expect(p.pos.x).toBeLessThan(-2);
    expect(Math.abs(p.pos.z)).toBeLessThan(0.3);
  });

  it('runs faster than it walks, and crouching is slowest', () => {
    const walk = new Player({ x: 0, z: 0 });
    const runner = new Player({ x: 0, z: 0 });
    const crouch = new Player({ x: 0, z: 0 });
    run(walk, IN({ moveZ: 1 }), [], 2);
    run(runner, IN({ moveZ: 1, run: true }), [], 2);
    run(crouch, IN({ moveZ: 1, crouch: true }), [], 2);
    expect(Math.abs(runner.pos.z)).toBeGreaterThan(Math.abs(walk.pos.z));
    expect(Math.abs(crouch.pos.z)).toBeLessThan(Math.abs(walk.pos.z));
    expect(crouch.crouching).toBe(true);
    expect(crouch.height).toBeLessThan(CONFIG.player.height);
  });

  it('aiming slows the player down', () => {
    const a = new Player({ x: 0, z: 0 });
    const b = new Player({ x: 0, z: 0 });
    run(a, IN({ moveZ: 1 }), [], 2);
    run(b, IN({ moveZ: 1, aim: true }), [], 2);
    expect(Math.abs(b.pos.z)).toBeLessThan(Math.abs(a.pos.z));
    expect(b.aiming).toBe(true);
  });

  it('jumps and lands back on the ground', () => {
    p.update(1 / 60, IN({ jump: true }), []);
    expect(p.grounded).toBe(false);
    let peak = 0;
    for (let i = 0; i < 120; i++) { p.update(1 / 60, IN(), []); peak = Math.max(peak, p.pos.y); }
    expect(peak).toBeGreaterThan(0.8);
    expect(p.pos.y).toBeCloseTo(0, 2);
    expect(p.grounded).toBe(true);
  });

  it('clamps pitch and wraps look input', () => {
    p.look(0, -99);
    expect(p.pitch).toBe(CONFIG.camera.maxPitch);
    p.look(0, 99);
    expect(p.pitch).toBe(CONFIG.camera.minPitch);
  });

  it('cannot walk through a wall', () => {
    const wall = [box(0, -3, 10, 0.5, 4, 'wall')];
    run(p, IN({ moveZ: 1, run: true }), wall, 3);
    expect(p.pos.z).toBeGreaterThan(-3);
  });

  it('stops moving once dead', () => {
    p.takeDamage(999);
    const z0 = p.pos.z;
    run(p, IN({ moveZ: 1 }), [], 1);
    expect(p.alive).toBe(false);
    expect(p.pos.z).toBe(z0);
  });

  it('heals with a med kit and cancels healing when shot', () => {
    p.inventory.addMedkit();
    p.takeDamage(60);
    expect(p.beginHeal()).toBe(true);
    expect(p.inventory.medkits).toBe(0);
    run(p, IN(), [], CONFIG.match.medkitUseTime + 0.1);
    expect(p.healTimer).toBe(0);
    expect(p.finishHeal()).toBe(CONFIG.match.medkitHeal);

    p.inventory.addMedkit();
    p.beginHeal();
    p.takeDamage(5);
    expect(p.healTimer).toBe(0);           // interrupted
  });

  it('refuses to heal with no kit or at full health', () => {
    expect(p.beginHeal()).toBe(false);
    p.inventory.addMedkit();
    expect(p.beginHeal()).toBe(false);     // already full HP
  });
});

describe('collision helpers', () => {
  it('lets an actor stand on top of a box', () => {
    const b = [box(0, 0, 8, 8, 2.2, 'ground')];
    expect(groundHeightAt(0, 0, b, 3)).toBe(2.2);
    expect(groundHeightAt(20, 20, b, 3)).toBe(0);
  });
  it('will not teleport an actor onto a box that is too tall to step on', () => {
    const b = [box(0, 0, 8, 8, 6, 'wall')];
    expect(groundHeightAt(0, 0, b, 0)).toBe(0);
  });
  it('pushes a circle out of a box', () => {
    const b = [box(0, 0, 4, 4, 3, 'wall')];
    const pos = { x: 0.5, z: 0.5 };
    resolveXZ(pos, 0.42, b, 0, 1.75);
    expect(Math.max(Math.abs(pos.x), Math.abs(pos.z))).toBeGreaterThanOrEqual(2.0);
  });
  it('reports line of sight blocked by geometry', () => {
    const b = [box(0, 0, 6, 1, 4, 'wall')];
    expect(segmentBlocked(0, -8, 1.2, 0, 8, 1.2, b)).toBe(true);
    expect(segmentBlocked(-20, -8, 1.2, -20, 8, 1.2, b)).toBe(false);
  });
});

describe('camera collision', () => {
  it('never leaves the camera inside a wall', async () => {
    const { ThirdPersonCamera } = await import('../src/camera/thirdPersonCamera.js');
    const { pointInsideBoxes } = await import('../src/world/collision.js');
    const map = buildMap();
    const cam = new ThirdPersonCamera(1.8);
    const p = new Player({ x: 0, z: 0 });
    // sweep the player through building interiors across the map
    const spots = map.buildings.filter((_, i) => i % 5 === 0).map((b) => [b.x, b.z]);
    for (const [x, z] of spots) {
      p.pos.x = x; p.pos.z = z; p.pos.y = 0;
      for (let yaw = 0; yaw < Math.PI * 2; yaw += Math.PI / 6) {
        p.yaw = yaw; p.pitch = 0;
        for (let i = 0; i < 10; i++) cam.update(1 / 60, p, map.colliders);
        const c = cam.camera.position;
        expect(pointInsideBoxes({ x: c.x, y: c.y, z: c.z }, map.colliders),
          `camera inside geometry at ${x},${z} yaw=${yaw.toFixed(2)}`).toBe(false);
      }
    }
  });
});

describe('line of sight agrees with bullets', () => {
  // Regression: LOS used to march the segment in ~1.2m steps and stepped clean
  // over 0.35m-thick walls, so bots shot players through buildings.
  it('a thin wall blocks sight, at every angle and distance', async () => {
    const { segmentBlocked } = await import('../src/world/collision.js');
    const wall = [box(0, 0, 14, 0.35, 4, 'wall')];
    for (let d = 3; d <= 40; d += 1) {
      for (let off = -5; off <= 5; off += 0.5) {
        expect(segmentBlocked(off, -d, 1.2, off, d, 1.2, wall),
          `offset ${off} distance ${d}`).toBe(true);
      }
    }
  });
  it('agrees with a bullet fired along the same line', async () => {
    const { segmentBlocked } = await import('../src/world/collision.js');
    const { traceShot } = await import('../src/combat/hitscan.js');
    const { WEAPONS } = await import('../src/weapons/weapons.js');
    const map = buildMap();
    const rng = (() => { let s = 5; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    let checked = 0;
    for (let i = 0; i < 400; i++) {
      const a = { x: (rng() - 0.5) * 160, z: (rng() - 0.5) * 160, y: 1.13 };
      const b = { x: (rng() - 0.5) * 160, z: (rng() - 0.5) * 160, y: 1.08 };
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const len = Math.hypot(dx, dy, dz);
      if (len < 4 || len > 70) continue;
      checked++;
      const los = segmentBlocked(a.x, a.z, a.y, b.x, b.z, b.y, map.colliders);
      const shot = traceShot(a, { x: dx / len, y: dy / len, z: dz / len }, map.colliders,
        [{ id: 't', center: b, radius: 0.62, alive: true }], WEAPONS.OCTA_AR);
      // if sight is clear the bullet must reach the target, and vice versa
      expect(los, `los=${los} shot=${shot.kind}`).toBe(shot.kind !== 'actor');
    }
    expect(checked).toBeGreaterThan(50);
  });
});

describe('Skydive', () => {
  it('freefalls, opens the canopy low, lands in a few seconds and stays on the ground', () => {
    const p = new Player({ x: 0, z: 0 });
    p.startDrop(10, -10);
    expect(p.dropping).toBe(true);
    let chuteSeenAt = null, t = 0, landed = false;
    const dt = 1 / 60;
    for (; t < 40 && !landed; t += dt) {
      p.update(dt, IN(), [], dt);
      if (p.chute && chuteSeenAt === null) chuteSeenAt = p.pos.y;
      if (p.justLanded) landed = true;
    }
    expect(landed).toBe(true);
    expect(t).toBeLessThan(20);           // ~15 s from 170 m: long enough to choose, short enough to play
    expect(chuteSeenAt).toBeLessThanOrEqual(CONFIG.drop.chuteAt + 0.5);
    expect(p.pos.y).toBe(0);
    expect(p.dropping).toBe(false);
    expect(p.grounded).toBe(true);
  });

  it('steers toward where the stick points while falling', () => {
    const p = new Player({ x: 0, z: 0 });
    p.startDrop(0, 0);
    run(p, IN({ moveZ: 1 }), [], 2);
    expect(p.pos.z).toBeLessThan(-8);
    expect(p.dropping).toBe(true);
  });

  it('lands on a roof rather than falling through it', () => {
    const roof = [box(0, 0, 6, 6, 4)];
    const p = new Player({ x: 0, z: 0 });
    p.startDrop(0, 0);
    run(p, IN(), roof, 30);
    expect(p.dropping).toBe(false);
    expect(p.pos.y).toBeCloseTo(4, 1);
  });
});

describe('Skydive edge cases', () => {
  it('the landing event lasts one frame even if Saeed dies on touchdown', () => {
    const p = new Player({ x: 0, z: 0 });
    p.startDrop(0, 0, 1);
    for (let i = 0; i < 120 && !p.justLanded; i++) p.update(1 / 60, IN(), []);
    expect(p.justLanded).toBe(true);
    p.takeDamage(999);
    p.update(1 / 60, IN(), []);
    expect(p.justLanded).toBe(false);
  });
});

describe('Skydive v2.2', () => {
  it('jump opens the canopy early, and a marked spot steers the fall', () => {
    const p = new Player({ x: 0, z: 0 });
    p.startDrop(0, 0);
    p.dropTarget = { x: 60, z: 0 };
    p.update(1 / 60, IN({ jump: true }), []);
    expect(p.chute).toBe(true);
    for (let i = 0; i < 60 * 30 && p.dropping; i++) p.update(1 / 60, IN(), []);
    expect(p.dropping).toBe(false);
    expect(Math.hypot(p.pos.x - 60, p.pos.z)).toBeLessThan(3);
  });

  it('ignores physics while riding the plane', () => {
    const p = new Player({ x: 5, z: 5 });
    p.inPlane = true; p.pos.y = 170;
    p.update(1 / 60, IN({ moveZ: 1 }), []);
    expect(p.pos).toEqual({ x: 5, y: 170, z: 5 });
  });
});

describe('Medkit completion', () => {
  function start() {
    const p = new Player();
    p.takeDamage(50);
    p.inventory.addMedkit();
    expect(p.beginHeal()).toBe(true);
    return p;
  }

  it('cannot reward a cancelled kit when explosion or zone damage zeros the timer', () => {
    const p = start();
    p.takeDamage(8);
    const hp = p.health.value;
    expect(p.healTimer).toBe(0);
    expect(p.finishHeal()).toBe(0);
    expect(p.health.value).toBe(hp);
    p.inventory.addMedkit();
    expect(p.beginHeal()).toBe(true);
    run(p, IN(), [], CONFIG.match.medkitUseTime + 0.1);
    expect(p.finishHeal()).toBeGreaterThan(0);
  });

  it('heals only once and only after the full timer', () => {
    const p = start();
    expect(p.finishHeal()).toBe(0);
    run(p, IN(), [], CONFIG.match.medkitUseTime + 0.1);
    expect(p.finishHeal()).toBeGreaterThan(0);
    expect(p.finishHeal()).toBe(0);
  });

  it('clears an unfinished kit between matches', () => {
    const p = start();
    p.reset();
    p.health.damage(30);
    expect(p.finishHeal()).toBe(0);
  });
});
