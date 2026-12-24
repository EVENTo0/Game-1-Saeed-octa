import { describe, it, expect } from 'vitest';
import { fighterTarget, hitTarget, zoneDamage, HEAD, ZONES } from '../src/combat/hitZones.js';
import { traceShot } from '../src/combat/hitscan.js';
import { WEAPONS, WeaponInstance, tune, recoilKick, MAX_LEVEL } from '../src/weapons/weapons.js';
import { Inventory } from '../src/loot/inventory.js';
import { LootManager } from '../src/loot/loot.js';
import { Bot } from '../src/ai/bot.js';
import { xpForMatch } from '../src/meta/progression.js';

const rival = () => { const b = new Bot({ x: 0, z: -20, name: 'a', id: 'a' }); return b; };
/** Fire level from the shooter's side at height y, offset x. */
const at = (y, x = 0, def = WEAPONS.OCTA_AR) => traceShot({ x, y, z: 0 }, { x: 0, y: 0, z: -1 }, [], [fighterTarget(rival())], def);

describe('hit zones', () => {
  it('head, body and legs are where they are drawn', () => {
    expect([1.75, 1.2, 0.5].map((y) => at(y).zone)).toEqual(['head', 'body', 'legs']);
    expect(at(2.0).kind).toBe('miss');
    expect(at(1.2, 0.45).kind).toBe('miss');        // the old 0.62 m ball hit this
  });
  it('there is no gap between the zones', () => {
    for (let y = 0.05; y < 1.9; y += 0.05) expect(at(y).kind, y.toFixed(2)).toBe('actor');
  });
  it('the head pays, the legs do not', () => {
    const [h, b, l] = [1.75, 1.2, 0.5].map((y) => at(y).damage);
    expect(h).toBeCloseTo(b * HEAD.rifle);
    expect(l).toBeLessThan(b);
    expect(zoneDamage('head', 'shotgun')).toBeLessThan(1.5);
  });
  it('a marksman head shot is always enough', () => {
    expect(WEAPONS.SAEED_50.damage * HEAD.marksman).toBeGreaterThan(100);
  });
  it('steep shots from a roof still find the head', () => {
    const o = { x: 0, y: 8, z: -15 }, to = { x: 0, y: ZONES.head.y, z: -20 }, l = Math.hypot(to.y - o.y, to.z - o.z);
    expect(hitTarget(o, { x: 0, y: (to.y - o.y) / l, z: (to.z - o.z) / l }, fighterTarget(rival()), 50).zone).toBe('head');
  });
});

describe('gun handling', () => {
  const fire = (w, n) => { for (let i = 0; i < n; i++) { w.cooldown = 0; w.fire(); w.update(w.shotInterval); } };
  it('a rested shot is tight, a long burst opens up, and rest brings it back', () => {
    const w = new WeaponInstance('OCTA_AR'), calm = w.spreadFor(true);
    fire(w, 12);
    expect(w.spreadFor(true)).toBeGreaterThan(calm * 1.5);
    for (let i = 0; i < 40; i++) w.update(1 / 30);
    expect(w.spreadFor(true)).toBeCloseTo(calm);
    expect(w.burst).toBe(0);
  });
  it('moving and jumping cost accuracy, crouching buys it', () => {
    const w = new WeaponInstance('OCTA_AR'), s = (o) => w.spreadFor(false, o);
    expect(s({ move: 1 })).toBeGreaterThan(s());
    expect(s({ air: true })).toBeGreaterThan(s({ move: 1 }));
    expect(s({ low: true })).toBeLessThan(s());
  });
  it('the recoil pattern is the same every time and stays controllable', () => {
    const run = () => Array.from({ length: 30 }, (_, i) => recoilKick(WEAPONS.OCTA_AR, i + 1));
    expect(run()).toEqual(run());
    const yaw = run().reduce((a, k) => a + k.yaw, 0), pitch = run().reduce((a, k) => a + k.pitch, 0);
    expect(Math.abs(yaw)).toBeLessThan(0.08);
    expect(pitch).toBeGreaterThan(0.1);
    expect(pitch).toBeLessThan(0.35);
  });
});

describe('weapon levels and rival drops', () => {
  it('the same gun again is ammo and a better gun, up to level III', () => {
    const inv = new Inventory();
    inv.addWeapon('OCTA_AR');
    expect(inv.addWeapon('OCTA_AR')).toMatchObject({ asAmmo: true, upgraded: 2 });
    expect(inv.addWeapon('OCTA_AR').upgraded).toBe(3);
    expect(inv.addWeapon('OCTA_AR').upgraded).toBe(0);
    expect(inv.slots.length).toBe(1);
    expect(inv.weapon.mag).toBe(inv.weapon.def.magSize);
  });
  it('every level is better in every way and leaves the original alone', () => {
    const before = JSON.stringify(WEAPONS);
    for (const id of Object.keys(WEAPONS)) for (let l = 2; l <= MAX_LEVEL; l++) {
      const a = tune(id, l - 1), b = tune(id, l);
      if (a.class === 'melee') continue;
      expect(b.damage > a.damage && b.magSize > a.magSize && b.reloadTime < a.reloadTime && b.recoil < a.recoil && b.aimSpread < a.aimSpread, id).toBe(true);
    }
    expect(JSON.stringify(WEAPONS)).toBe(before);
  });
  it('a levelled gun that is dropped keeps its level', () => {
    const inv = new Inventory(), loot = new LootManager([]);
    inv.addWeapon('OCTA_AR'); inv.addWeapon('OCTA_AR'); inv.addWeapon('SARB_9'); inv.switchTo(0);
    const r = loot.pickup(loot.dropWeapon('SAEED_50', 0, 0), inv);
    expect(r).toMatchObject({ replaced: 'OCTA_AR', replacedLevel: 2 });
    loot.pickup(loot.dropWeapon(r.replaced, 0, 0, r.replacedLevel), inv);
    expect(inv.weapon.level).toBe(2);
  });
  it('a beaten rival leaves his gun and one more thing', () => {
    const loot = new LootManager([]);
    for (let i = 0; i < 6; i++) {
      const [gun, extra] = loot.dropFrom('SAQR_DMR', 5, 5, () => i / 6);
      expect(gun.weaponId).toBe('SAQR_DMR');
      expect(['medkit', 'ammo', 'armor', 'grenade']).toContain(extra.type);
    }
    expect(loot.remaining).toBe(12);
  });
  it('head shot eliminations are rewarded', () => {
    const base = { won: false, placement: 5, kills: 2, damage: 200, time: 60 };
    expect(xpForMatch({ ...base, headKills: 2 }).total - xpForMatch(base).total).toBe(30);
  });
});
