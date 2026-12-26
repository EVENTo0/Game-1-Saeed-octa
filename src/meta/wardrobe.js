/**
 * The Path of Stars and the wardrobe. Everything is earned by playing: there
 * is no purchase, no expiry date, and nothing here changes how a match plays.
 * Pure and storage-agnostic.
 */
const S = (id, ar, en, price, primary, accent, gold, cloth, visor) => ({ id, slot: 'skin', ar, en, price, nameAr: ar, nameEn: en, primary, accent, gold, cloth, visor });
const I = (slot, id, ar, en, price, value) => ({ id, slot, ar, en, price, value });
export const SLOTS = ['skin', 'wrap', 'tracer', 'hat', 'pose'];
export const DEFAULTS = { wrap: 'wrap_plain', tracer: 'tr_gold', hat: 'hat_crown', pose: 'pose_cheer' };

export const ITEMS = [
  S('pearl', 'غوّاص اللؤلؤ', 'Pearl Diver', 260, 0x2b5a73, 0xe9f4f2, 0xbfe9e4, 0x1f3d52, 0x9dfff0),
  S('falconer', 'الصقّار', 'Falconer', 240, 0x5a3d28, 0xe7d6b4, 0xc08a3e, 0x7a5a3a, 0xffb347),
  S('oasis', 'حارس الواحة', 'Oasis Warden', 260, 0x2f5a3c, 0x7fc36a, 0xe9d27a, 0x3b4a34, 0xc8ff8a),
  S('storm', 'ابن العاصفة', 'Stormborn', 320, 0x7a5a38, 0xd8a86c, 0xffe0a0, 0x5c4630, 0xff9b4a),
  S('ember', 'جمرة', 'Ember', 340, 0x2a1a1c, 0xff5a34, 0xffb05a, 0x3a2224, 0xff7a3c),
  S('ice', 'فجر الشتاء', 'Winter Dawn', 360, 0xdfe8f4, 0x6fa8ff, 0xffffff, 0x9fb2cc, 0x4da3ff),
  S('guardian', 'قلب الحارس', 'Guardian Heart', 0, 0x8a6a45, 0x2fd4c0, 0x4dffe3, 0x5d4631, 0x4dffe3),
  S('starfall', 'ليلة النجوم', 'Night of Stars', 0, 0x141a44, 0xffd98a, 0xfff3c4, 0x232c66, 0xffe9a8),
  I('wrap', 'wrap_plain', 'الأصلي', 'Factory', 0, null), I('wrap', 'wrap_sand', 'رملي', 'Sand', 90, 0xd2a86a), I('wrap', 'wrap_teal', 'فيروزي', 'Teal', 90, 0x19b8a6),
  I('wrap', 'wrap_ruby', 'ياقوتي', 'Ruby', 140, 0xd8324e), I('wrap', 'wrap_ice', 'ثلجي', 'Ice', 140, 0xe6f1ff), I('wrap', 'wrap_gold', 'ذهبي', 'Gold', 0, 0xffc13d),
  I('tracer', 'tr_gold', 'ذهبي', 'Gold', 0, 0xffd98a), I('tracer', 'tr_teal', 'فيروزي', 'Teal', 80, 0x4dffe3), I('tracer', 'tr_violet', 'بنفسجي', 'Violet', 80, 0xb48bff),
  I('tracer', 'tr_ruby', 'ياقوتي', 'Ruby', 120, 0xff5570), I('tracer', 'tr_star', 'نجمي', 'Starlight', 0, 0xffffff),
  I('hat', 'hat_crown', 'التاج', 'Crown', 0, 'crown'), I('hat', 'hat_ghutra', 'الغترة', 'Ghutra', 150, 'ghutra'), I('hat', 'hat_captain', 'القبطان', 'Captain', 180, 'captain'),
  I('hat', 'hat_horns', 'قرون المها', 'Oryx Horns', 220, 'horns'), I('hat', 'hat_halo', 'هالة النجوم', 'Star Halo', 0, 'halo'),
  I('pose', 'pose_cheer', 'هتاف', 'Cheer', 0, 'cheer'), I('pose', 'pose_salute', 'تحية', 'Salute', 110, 'salute'), I('pose', 'pose_flex', 'قوة', 'Flex', 130, 'flex'),
  I('pose', 'pose_ayyala', 'العيّالة', 'Ayyala', 0, 'ayyala'),
];
export const itemById = (id) => ITEMS.find((i) => i.id === id) ?? null;

export const TIERS = 30, TIER_XP = 450;
const PRIZES = { 2: 'tr_teal', 4: 'wrap_sand', 6: 'pose_salute', 8: 'falconer', 10: 'hat_ghutra', 12: 'wrap_teal', 14: 'tr_violet', 16: 'oasis', 18: 'pose_ayyala', 20: 'hat_halo', 22: 'wrap_gold', 24: 'storm', 26: 'tr_star', 28: 'guardian', 30: 'starfall' };
/** What tier n (1..30) gives: a named thing on even tiers, pearls between them. */
export const prize = (n) => (PRIZES[n] ? { item: PRIZES[n] } : { pearls: 40 + Math.floor(n / 6) * 10 });
export const tierOf = (points) => Math.min(TIERS, Math.floor(points / TIER_XP));

export class Wardrobe {
  /** @param {object} data the profile's plain data; `path` is added to it @param {Function} save */
  constructor(data, save = () => {}) {
    const p = data.path && typeof data.path === 'object' ? data.path : {};
    this.data = data; this.save = save;
    const owned = Array.isArray(p.owned) ? p.owned.filter(itemById) : [];
    data.path = { points: Math.max(0, +p.points || 0), pearls: Math.max(0, Math.floor(+p.pearls || 0)), owned: [...new Set(owned)], wear: { ...DEFAULTS } };
    for (const s in DEFAULTS) if (p.wear && this.owns(p.wear[s]) && itemById(p.wear[s]).slot === s) data.path.wear[s] = p.wear[s];
  }
  get state() { return this.data.path; }
  get tier() { return tierOf(this.state.points); }
  /** 0..1 toward the next tier. */
  get progress() { return this.tier >= TIERS ? 1 : (this.state.points % TIER_XP) / TIER_XP; }
  owns(id) { return Object.values(DEFAULTS).includes(id) || !!this.data.path?.owned?.includes(id); }

  /** A finished match: XP moves the path, and tiers pay out by themselves. */
  earn({ xp = 0, kills = 0, won = false }) {
    const from = this.tier, st = this.state, got = [];
    let pearls = 6 + Math.min(20, kills * 2) + (won ? 20 : 0);
    st.points += Math.max(0, Math.round(xp));
    for (let n = from + 1; n <= this.tier; n++) {
      const p = prize(n);
      if (p.pearls) pearls += p.pearls;
      else if (this.owns(p.item)) pearls += Math.max(60, Math.round((itemById(p.item).price || 120) / 2));   // bought it already: pearls back
      else { st.owned.push(p.item); got.push(p.item); }
    }
    st.pearls += pearls;
    this.save();
    return { from, tier: this.tier, pearls, items: got };
  }
  buy(id) {
    const it = itemById(id);
    if (!it || !it.price || this.owns(id) || this.state.pearls < it.price) return false;
    this.state.pearls -= it.price; this.state.owned.push(id); this.save();
    return true;
  }
  wear(id) {
    const it = itemById(id);
    if (!it || it.slot === 'skin' || !this.owns(id)) return false;
    this.state.wear[it.slot] = id; this.save();
    return true;
  }
  /** Values the game draws with. `over` tries something on without owning it. */
  look(over = {}) {
    const w = { ...this.state.wear, ...over };
    return Object.fromEntries(Object.keys(DEFAULTS).map((s) => [s, itemById(w[s]).value]));
  }
  /** Where an item comes from, for its label. */
  source(id) {
    const tier = Object.keys(PRIZES).find((n) => PRIZES[n] === id);
    return { price: itemById(id)?.price || 0, tier: tier ? +tier : 0 };
  }
}
