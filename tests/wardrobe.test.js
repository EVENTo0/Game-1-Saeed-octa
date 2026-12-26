import { describe, it, expect } from 'vitest';
import { Wardrobe, ITEMS, DEFAULTS, SLOTS, TIERS, TIER_XP, prize, itemById } from '../src/meta/wardrobe.js';
import { Profile, SKINS } from '../src/meta/progression.js';

describe('Path of Stars', () => {
  it('thirty tiers, every prize real, unique, and worth reaching', () => {
    const items = []; for (let n = 1; n <= TIERS; n++) { const p = prize(n); if (p.item) items.push(p.item); else expect(p.pearls).toBeGreaterThan(0); }
    expect(items.length).toBe(15); expect(new Set(items).size).toBe(15); items.forEach((i) => expect(itemById(i), i).toBeTruthy());
  });
  it('everything can be had by playing: a price, a tier, or worn from the start', () => {
    const w = new Wardrobe({}); for (const i of ITEMS) { const s = w.source(i.id); expect(s.price > 0 || s.tier > 0 || w.owns(i.id), i.id).toBe(true); }
  });
  it('a big match pays every tier it crosses, once', () => {
    const w = new Wardrobe({}), r = w.earn({ xp: TIER_XP * 4 + 5 }); expect(r.tier).toBe(4); expect(r.items).toEqual(['tr_teal', 'wrap_sand']);
    expect(w.earn({ xp: 1 }).items).toEqual([]); w.earn({ xp: 1e6 }); expect(w.tier).toBe(TIERS); expect(w.progress).toBe(1); expect(w.earn({ xp: 500 }).items).toEqual([]);
  });
  it('something already bought comes back as pearls', () => {
    const w = new Wardrobe({ path: { pearls: 500 } }); w.buy('tr_teal'); const a = w.state.pearls; const r = w.earn({ xp: TIER_XP * 2 }); expect(r.items).toEqual([]); expect(w.state.pearls - a).toBeGreaterThan(100); expect(w.state.owned.filter((i) => i === 'tr_teal').length).toBe(1);
  });
});
describe('wardrobe', () => {
  it('buys only what is for sale, once, and never into debt', () => {
    const w = new Wardrobe({ path: { pearls: 100 } }); expect(w.buy('wrap_ruby')).toBe(false); expect(w.buy('wrap_gold')).toBe(false); expect(w.buy('wrap_teal')).toBe(true); expect(w.buy('wrap_teal')).toBe(false); expect(w.state.pearls).toBe(10);
  });
  it('wears only what is owned; trying on changes nothing', () => {
    const w = new Wardrobe({}); expect(w.wear('hat_halo')).toBe(false); expect(w.look({ hat: 'hat_halo' }).hat).toBe('halo'); expect(w.look().hat).toBe('crown');
  });
  it('a damaged save cannot grant or crash anything', () => {
    const w = new Wardrobe({ path: { points: 'x', pearls: -50, owned: ['nope', 'tr_teal', 'tr_teal'], wear: { hat: 'hat_halo', wrap: 'tr_teal', pose: null } } });
    expect(w.state).toMatchObject({ points: 0, pearls: 0, owned: ['tr_teal'], wear: DEFAULTS });
  });
  it('old saves keep everything and the choice survives a reload', () => {
    let disk = JSON.stringify({ xp: 700, wins: 3, skin: 'dune', rank: 90 }); const st = { getItem: () => disk, setItem: (_, v) => { disk = v; } };
    const p = new Profile(st); expect(p.data).toMatchObject({ skin: 'dune', wins: 3, rank: 90 }); p.wardrobe.state.pearls = 400; p.wardrobe.buy('pearl'); expect(p.setSkin('pearl')).toBe(true); p.wardrobe.buy('hat_ghutra'); p.wardrobe.wear('hat_ghutra');
    const q = new Profile(st); expect(q.data.skin).toBe('pearl'); expect(q.wardrobe.look().hat).toBe(q.wardrobe.owns('hat_ghutra') ? 'ghutra' : 'crown'); expect(q.wardrobe.state.pearls).toBe(p.wardrobe.state.pearls);
  });
  it('no item carries anything that could affect a match', () => {
    const allowed = new Set(['id', 'slot', 'ar', 'en', 'price', 'value', 'nameAr', 'nameEn', 'primary', 'accent', 'gold', 'cloth', 'visor']);
    for (const i of ITEMS) { expect(SLOTS).toContain(i.slot); expect(Object.keys(i).every((k) => allowed.has(k))).toBe(true); }
    expect(new Set([...ITEMS, ...SKINS].map((i) => i.id)).size).toBe(ITEMS.length + SKINS.length);
  });
});
