/**
 * OCTA's powers. The player brings one into a match; it charges over time, by
 * fighting, and instantly from a fallen star. Stars also raise its level
 * (0..3). Pure: the Game applies the effect, this decides when and how much.
 */
export const POWERS = {
  pulse: { duration: [5, 6, 7, 8], range: [40, 48, 56, 66] },     // reveals rivals through walls
  shield: { duration: [6, 7, 8, 9], amount: [45, 60, 75, 95] },   // soaks damage before armour
  leap: { duration: [0, 0, 0, 0], up: [12, 13, 14, 15], push: [15, 17, 19, 21] },  // tentacle jump
};
export const POWER_IDS = Object.keys(POWERS);
export const ENERGY = { max: 100, start: 40, perSecond: 2, perKill: 30, perDamage: 0.2 };
export const MAX_STARS = 3;

export class OctaPower {
  constructor(id = 'pulse') { this.reset(id); }
  reset(id = this.id) {
    this.id = POWERS[id] ? id : 'pulse';
    this.energy = ENERGY.start;
    this.stars = 0;
    this.active = 0;           // seconds of effect left
    this.shield = 0;           // points left in the bubble
    this.uses = 0;
  }
  get def() { return POWERS[this.id]; }
  /** A tuned value at the current star level. */
  value(field) { return this.def[field][this.stars]; }
  get ready() { return this.energy >= ENERGY.max && this.active <= 0; }
  get ratio() { return this.energy / ENERGY.max; }

  gain(n) { if (n > 0) this.energy = Math.min(ENERGY.max, this.energy + n); }
  /** A fallen star: full charge and one level up. Returns true if it levelled. */
  addStar() {
    this.energy = ENERGY.max;
    if (this.stars >= MAX_STARS) return false;
    this.stars += 1;
    return true;
  }
  /** Spend the charge. Returns the effect to apply, or null when not ready. */
  use() {
    if (!this.ready) return null;
    this.energy = 0;
    this.uses += 1;
    this.active = this.value('duration');
    if (this.id === 'shield') { this.shield = this.value('amount'); return { id: 'shield', amount: this.shield }; }
    if (this.id === 'pulse') return { id: 'pulse', range: this.value('range'), duration: this.active };
    return { id: 'leap', up: this.value('up'), push: this.value('push') };
  }
  /** Returns 'expired' on the frame an effect runs out. */
  update(dt) {
    if (this.active > 0) {
      this.active = Math.max(0, this.active - dt);
      if (this.active === 0) { this.shield = 0; return 'expired'; }
      return null;                                   // no charging while it runs
    }
    this.gain(ENERGY.perSecond * dt);
    return null;
  }
  /** Damage left over after the bubble. Breaking it ends the effect. */
  absorb(amount) {
    if (this.shield <= 0 || amount <= 0) return amount;
    const soaked = Math.min(this.shield, amount);
    this.shield -= soaked;
    if (this.shield <= 0) { this.shield = 0; this.active = 0; }
    return amount - soaked;
  }
}
