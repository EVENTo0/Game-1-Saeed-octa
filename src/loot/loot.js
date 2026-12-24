import { CONFIG } from '../core/config.js';

let nextId = 1;
export function makeLootItem(spot, jitter = 0) {
  const [type, weaponId] = spot.kind.split(':');
  return {
    id: `loot_${nextId++}`,
    type,                       // 'weapon' | 'ammo' | 'medkit' | 'armor' | 'grenade' | 'dallah'
    special: !!spot.special,    // supply-drop loot gets a light beam
    weaponId: weaponId ?? null,
    level: spot.level ?? 1,
    ammoType: spot.ammoType ?? 'rifle',
    x: spot.x + jitter, z: spot.z + jitter,
    y: 0.5,
    taken: false,
  };
}

export class LootManager {
  constructor(spots = []) {
    this.items = spots.map((s) => makeLootItem(s));
  }
  /** Nearest un-taken item within pickup range of (x,z). */
  nearest(x, z, range = CONFIG.loot.pickupRange, y = null) {
    let best = null, bestD = range;
    for (const it of this.items) {
      if (it.taken) continue;
      if (y !== null && Math.abs((it.ground ?? 0) - y) > 2.2) continue;   // a rock top is not in reach from below
      const d = Math.hypot(it.x - x, it.z - z);
      if (d < bestD) { bestD = d; best = it; }
    }
    return best;
  }
  /** Apply an item to an Inventory. @returns {?{type:string,label:string,item:object}} */
  pickup(item, inventory) {
    if (!item || item.taken) return null;
    if (item.type === 'weapon') {
      const r = inventory.addWeapon(item.weaponId, item.level);
      if (!r.taken) return null;
      item.taken = true;
      return { type: 'weapon', weaponId: item.weaponId, replaced: r.replaced ?? null, replacedLevel: r.replacedLevel ?? 1, upgraded: r.upgraded ?? 0, item };
    }
    if (item.type === 'medkit') {
      if (!inventory.addMedkit()) return null;
      item.taken = true;
      return { type: 'medkit', item };
    }
    if (item.type === 'armor') {
      if (!inventory.addArmor()) return null;
      item.taken = true;
      return { type: 'armor', item };
    }
    if (item.type === 'grenade') {
      if (!inventory.addGrenade()) return null;
      item.taken = true;
      return { type: 'grenade', item };
    }
    if (item.type === 'dallah') {                 // Uncle Mansour's coffee pot: a quest item
      item.taken = true;
      return { type: 'dallah', item };
    }
    if (item.type === 'ammo') {
      if (!inventory.slots.length) return null;   // nothing to load
      const given = inventory.addAmmo(inventory.weapon.def.ammoType);
      if (given <= 0) return null;
      item.taken = true;
      return { type: 'ammo', amount: given, item };
    }
    return null;
  }
  /** Drop a weapon back into the world (when swapping a full loadout). */
  dropWeapon(weaponId, x, z, level = 1) {
    const it = makeLootItem({ kind: `weapon:${weaponId}`, x, z, level });
    this.items.push(it);
    return it;
  }
  /** What a beaten rival leaves: the gun, and something for the next fight. */
  dropFrom(weaponId, x, z, rng = Math.random) {
    const extra = ['medkit', 'ammo', 'armor', 'ammo', 'grenade', 'medkit'][Math.floor(rng() * 6)];
    const made = [{ kind: `weapon:${weaponId}`, x: x - 0.55, z }, { kind: extra, x: x + 0.55, z: z + 0.2 }].map((s) => makeLootItem(s));
    this.items.push(...made);
    return made;
  }
  get remaining() { return this.items.filter((i) => !i.taken).length; }
  reset(spots) { this.items = spots.map((s) => makeLootItem(s)); }
}
