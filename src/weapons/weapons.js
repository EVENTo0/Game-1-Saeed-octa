// Original fictional weapons for OCTAFALL. Pure logic — no rendering.

export const WEAPONS = {
  OCTA_AR: {
    id: 'OCTA_AR', nameAr: 'أوكتا-إيه آر', nameEn: 'OCTA-AR', class: 'rifle',
    damage: 17, rpm: 620, magSize: 30, reserveStart: 90, reloadTime: 2.0,
    spread: 0.018, aimSpread: 0.006, range: 120, pellets: 1, auto: true,
    recoil: 0.014, ammoType: 'rifle', color: 0x7a5cff, rarity: 'common',
  },
  DESERT_CLAW: {
    id: 'DESERT_CLAW', nameAr: 'مخلب الصحراء', nameEn: 'DESERT CLAW', class: 'shotgun',
    damage: 11, rpm: 95, magSize: 6, reserveStart: 24, reloadTime: 2.6,
    spread: 0.085, aimSpread: 0.055, range: 34, pellets: 7, auto: false,
    recoil: 0.05, ammoType: 'shell', color: 0xc9a227, rarity: 'rare',
  },
  SAEED_50: {
    id: 'SAEED_50', nameAr: 'سعيد-٥٠', nameEn: 'SAEED-50', class: 'marksman',
    damage: 78, rpm: 48, magSize: 5, reserveStart: 20, reloadTime: 3.0,
    spread: 0.05, aimSpread: 0.0012, range: 220, pellets: 1, auto: false,
    recoil: 0.08, ammoType: 'heavy', color: 0x2fd4c4, rarity: 'epic',
    scope: { fov: 20 },
  },
  SARB_9: {
    id: 'SARB_9', nameAr: 'سرب-٩', nameEn: 'SARB-9', class: 'smg',
    damage: 13, rpm: 860, magSize: 32, reserveStart: 96, reloadTime: 1.8,
    spread: 0.026, aimSpread: 0.012, range: 70, pellets: 1, auto: true,
    recoil: 0.010, ammoType: 'light', color: 0x3fb0ff, rarity: 'common',
  },
  SAQR_DMR: {
    id: 'SAQR_DMR', nameAr: 'الصقر', nameEn: 'SAQR DMR', class: 'dmr',
    damage: 42, rpm: 210, magSize: 10, reserveStart: 40, reloadTime: 2.4,
    spread: 0.03, aimSpread: 0.0025, range: 180, pellets: 1, auto: false,
    recoil: 0.045, ammoType: 'heavy', color: 0xe07b39, rarity: 'rare',
    scope: { fov: 34 },
  },
  OCTA_BLADE: {
    id: 'OCTA_BLADE', nameAr: 'نصل أوكتا', nameEn: 'OCTA BLADE', class: 'melee',
    damage: 55, rpm: 110, magSize: Infinity, reserveStart: 0, reloadTime: 0,
    spread: 0, aimSpread: 0, range: 2.6, pellets: 1, auto: false,
    recoil: 0.02, ammoType: 'none', color: 0x9b7bff, rarity: 'rare',
  },
};

/** Finding the same gun again improves it: level II, then III. */
export const MAX_LEVEL = 3;
const tuned = new Map();
export function tune(id, level = 1) {
  const key = `${id}:${level}`, d = WEAPONS[id], k = level - 1;
  if (k <= 0 || d.class === 'melee') return d;
  if (!tuned.has(key)) {
    tuned.set(key, Object.freeze({
      ...d, damage: +(d.damage * (1 + 0.07 * k)).toFixed(2), magSize: Math.round(d.magSize * (1 + 0.2 * k)),
      reloadTime: +(d.reloadTime * (1 - 0.12 * k)).toFixed(2), recoil: d.recoil * (1 - 0.15 * k),
      spread: d.spread * (1 - 0.1 * k), aimSpread: d.aimSpread * (1 - 0.1 * k),
    }));
  }
  return tuned.get(key);
}

/**
 * How shot `n` of a burst moves the aim, in radians. A pattern, not dice: it
 * climbs, then settles into a slow weave, so it can be learnt and countered.
 */
export function recoilKick(def, n) {
  const climb = def.auto ? (n < 7 ? 1 : 0.45) : 1;
  const weave = def.auto ? Math.min(1, n / 5) * Math.sin(n * 0.62 + (def.class === 'smg' ? 1.4 : 0)) * 0.6 : (n % 2 ? 0.18 : -0.18);
  return { pitch: def.recoil * climb, yaw: def.recoil * weave };
}

export const AMMO_PICKUP = { rifle: 30, light: 40, shell: 8, heavy: 6, none: 0 };

export class WeaponInstance {
  constructor(id, ammoInMag = null, reserve = null, level = 1) {
    if (!WEAPONS[id]) throw new Error(`unknown weapon ${id}`);
    this.level = level;
    const def = tune(id, level);
    this.heat = 0;                 // 0 rested .. 1 hosing
    this.burst = 0;                // shots since the trigger rested
    this.def = def;
    this.id = id;
    this.mag = ammoInMag ?? def.magSize;
    this.reserve = reserve ?? def.reserveStart;
    this.cooldown = 0;
    this.reloadTimer = 0;
  }
  get isMelee() { return this.def.class === 'melee'; }
  get reloading() { return this.reloadTimer > 0; }
  get shotInterval() { return 60 / this.def.rpm; }

  update(dt) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.idle = (this.idle ?? 0) + dt;
    if (this.idle > this.shotInterval + 0.06) { this.heat = Math.max(0, this.heat - dt * 3); if (this.idle > 0.32) this.burst = 0; }
    if (this.reloadTimer > 0) {
      this.reloadTimer = Math.max(0, this.reloadTimer - dt);
      if (this.reloadTimer === 0) this.finishReload();
    }
  }
  canFire() {
    return this.cooldown <= 0 && !this.reloading && (this.isMelee || this.mag > 0);
  }
  /** @returns {boolean} true if a shot was actually fired */
  fire() {
    if (!this.canFire()) return false;
    if (!this.isMelee) this.mag -= 1;
    this.cooldown = this.shotInterval;
    this.idle = 0; this.burst += 1;
    this.heat = Math.min(1, this.heat + (this.def.auto ? 0.09 : 0.3));
    return true;
  }
  needsReload() { return !this.isMelee && this.mag < this.def.magSize && this.reserve > 0; }
  startReload() {
    if (this.reloading || !this.needsReload()) return false;
    this.reloadTimer = this.def.reloadTime;
    return true;
  }
  finishReload() {
    const want = this.def.magSize - this.mag;
    const take = Math.min(want, this.reserve);
    this.mag += take;
    this.reserve -= take;
    this.reloadTimer = 0;
  }
  addAmmo(n) { this.reserve += n; return this.reserve; }
  /** One better, with a full magazine to show for it. */
  upgrade(level = this.level + 1) {
    const to = Math.min(MAX_LEVEL, Math.max(this.level + 1, level));
    if (this.isMelee || to <= this.level) return false;
    this.level = to; this.def = tune(this.id, to);
    this.mag = this.def.magSize; this.reloadTimer = 0;
    return true;
  }
  /** Shot cone right now: rested shots are tight, long bursts and moving open it up. */
  spreadFor(aiming, { move = 0, air = false, low = false } = {}) {
    const base = aiming ? this.def.aimSpread : this.def.spread;
    return base * (0.75 + this.heat * 0.75) * (1 + move * (aiming ? 0.35 : 0.6)) * (air ? 1.8 : 1) * (low ? 0.75 : 1);
  }
}
