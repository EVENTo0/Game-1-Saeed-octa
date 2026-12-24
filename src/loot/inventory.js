import { WeaponInstance, WEAPONS, AMMO_PICKUP } from '../weapons/weapons.js';
import { CONFIG } from '../core/config.js';
import { GRENADE } from '../combat/grenade.js';

/** Two weapon slots + medkits. Deliberately tiny — no grid, no stash. */
export class Inventory {
  constructor() {
    this.slots = [];           // WeaponInstance[]
    this.active = 0;
    this.medkits = 0;
    this.armor = 0;
    this.grenades = 0;
    this.maxSlots = CONFIG.match.maxWeapons;
  }
  get weapon() { return this.slots[this.active] ?? null; }

  /** @returns {{taken:boolean, replaced:?string}} */
  addWeapon(id, level = 1) {
    if (!WEAPONS[id]) return { taken: false, replaced: null };
    const existing = this.slots.find((w) => w.id === id);
    if (existing) {                       // duplicate: ammo, and the gun levels up
      existing.addAmmo(AMMO_PICKUP[existing.def.ammoType] ?? 0);
      const upgraded = existing.upgrade(level) ? existing.level : 0;
      return { taken: true, replaced: null, asAmmo: true, upgraded };
    }
    if (this.slots.length < this.maxSlots) {
      this.slots.push(new WeaponInstance(id, null, null, level));
      this.active = this.slots.length - 1;
      return { taken: true, replaced: null };
    }
    const old = this.slots[this.active];
    this.slots[this.active] = new WeaponInstance(id, null, null, level);
    return { taken: true, replaced: old.id, replacedLevel: old.level };
  }
  addAmmo(type) {
    const amount = AMMO_PICKUP[type] ?? 0;
    let given = 0;
    for (const w of this.slots) if (w.def.ammoType === type) { w.addAmmo(amount); given += amount; }
    if (given === 0 && this.slots.length) {   // generic crate: top up what we carry
      for (const w of this.slots) {
        const a = AMMO_PICKUP[w.def.ammoType] ?? 0;
        w.addAmmo(a); given += a;
      }
    }
    return given;
  }
  addMedkit() {
    if (this.medkits >= CONFIG.match.maxMedkits) return false;
    this.medkits += 1;
    return true;
  }
  useMedkit() {
    if (this.medkits <= 0) return false;
    this.medkits -= 1;
    return true;
  }
  switchTo(index) {
    if (index < 0 || index >= this.slots.length) return false;
    if (index === this.active) return false;
    this.active = index;
    return true;
  }
  cycle() {
    if (this.slots.length < 2) return false;
    this.active = (this.active + 1) % this.slots.length;
    return true;
  }
  /** A vest pickup refills armour to full; refused when already full. */
  addArmor() {
    if (this.armor >= CONFIG.armor.max) return false;
    this.armor = CONFIG.armor.max;
    return true;
  }
  addGrenade(n = 1) {
    if (this.grenades >= GRENADE.max) return false;
    this.grenades = Math.min(GRENADE.max, this.grenades + n);
    return true;
  }
  useGrenade() {
    if (this.grenades <= 0) return false;
    this.grenades -= 1;
    return true;
  }
  reset() { this.slots = []; this.active = 0; this.medkits = 0; this.armor = 0; this.grenades = 0; }
}
