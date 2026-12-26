import { ITEMS, SLOTS, TIERS, prize, itemById } from '../meta/wardrobe.js';
import { SKINS } from '../meta/progression.js';

const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
const ICON = { crown: '♛', ghutra: '◠', captain: '⚓', horns: '⑂', halo: '✧', cheer: '🙌', salute: '🫡', flex: '💪', ayyala: '🎶' };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

/** Path of Stars and wardrobe. Tapping an item tries it on; a second tap wears or buys it. */
export function buildWardrobe({ profile, i18n, onLook, onDone, audio }) {
  const $ = (id) => document.getElementById(id), W = profile.wardrobe, t = (k) => i18n.t(k);
  const name = (i) => (i18n.lang === 'ar' ? i.ar ?? i.nameAr : i.en ?? i.nameEn);
  let tab = 'path', trying = null;
  const swatch = (i) => (i.slot === 'skin' || i.primary != null
    ? `linear-gradient(135deg, ${hex(i.primary)} 0 45%, ${hex(i.accent)} 45% 75%, ${hex(i.gold)} 75%)`
    : typeof i.value === 'number' ? `linear-gradient(90deg, #0000, ${hex(i.value)})` : 'linear-gradient(135deg,#2a3568,#4a3f8c)');
  const all = () => (tab === 'skin' ? [...SKINS.map((s) => ({ ...s, slot: 'skin' })), ...ITEMS.filter((i) => i.slot === 'skin')] : ITEMS.filter((i) => i.slot === tab));
  const owns = (i) => (i.slot === 'skin' ? profile.isUnlocked(i.id) : W.owns(i.id));
  const worn = (i) => (i.slot === 'skin' ? profile.data.skin === i.id : W.state.wear[i.slot] === i.id);
  const label = (i) => {
    if (worn(i)) return t('wearing');
    if (owns(i)) return t('wear');
    if (i.level) return `${t('atLevel')} ${i.level}`;
    const s = W.source(i.id);
    return [s.tier && `${t('atTier')} ${s.tier}`, s.price && `${s.price} ◉`].filter(Boolean).join(' · ');
  };
  const show = () => onLook(trying);

  function pick(i) {
    const second = trying?.id === i.id;
    trying = i;
    let note = `${t('wdTry')}: ${name(i)}`;
    if (owns(i)) {
      if (i.slot === 'skin') profile.setSkin(i.id); else W.wear(i.id);
      note = `${t('wearing')}: ${name(i)}`; audio.pickup();
    } else if (second && i.price) {
      if (W.buy(i.id)) { if (i.slot === 'skin') profile.setSkin(i.id); else W.wear(i.id); note = `${t('wdBought')}: ${name(i)}`; audio.upgrade(); }
      else { note = `${t('needPearls')} (${W.state.pearls} / ${i.price})`; audio.empty(); }
    } else audio.pickup();
    render(); $('wd-note').textContent = note; show();
  }
  function path() {
    const box = el('div'), n = W.tier;
    box.append(el('div', 'path-row', n >= TIERS ? t('pathDone') : `${t('atTier')} ${n} / ${TIERS}`));
    const bar = el('div', 'wd-bar'), fill = el('i'); fill.style.width = `${W.progress * 100}%`; bar.append(fill); box.append(bar);
    const row = el('div', 'wd-path');
    for (let k = 1; k <= TIERS; k++) {
      const p = prize(k), it = p.item && itemById(p.item), c = el('div', `wd-tier${k <= n ? ' done' : k === n + 1 ? ' next' : ''}`);
      const pic = el('i', '', it ? ICON[it.value] ?? '' : '◉'); pic.style.setProperty('--sw', it ? swatch(it) : 'linear-gradient(135deg,#2f6f8c,#cfeef6)');
      c.append(el('b', '', k <= n ? `✓ ${k}` : k), pic, el('span', '', it ? name(it) : `${p.pearls} ${t('pearls')}`));
      row.append(c);
    }
    box.append(row);
    requestAnimationFrame(() => { const c = row.children[Math.min(TIERS - 1, n)]; if (c) row.scrollLeft += c.getBoundingClientRect().left - row.getBoundingClientRect().left - row.clientWidth / 2 + 42; });
    return box;
  }
  function render() {
    $('wd-pearls').textContent = `◉ ${W.state.pearls}`;
    $('wd-tabs').replaceChildren(...['path', ...SLOTS].map((s) => {
      const b = el('button', '', t(`tab_${s}`)); b.type = 'button'; b.dataset.tab = s; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(s === tab));
      b.onclick = () => { tab = s; trying = null; render(); show(); };
      return b;
    }));
    $('wd-note').textContent = t('wdHint');
    if (tab === 'path') { $('wd-body').replaceChildren(path()); return; }
    const grid = el('div', 'wd-grid');
    grid.append(...all().map((i) => {
      const b = el('button', `wd-item${owns(i) ? ' own' : ' locked'}${worn(i) ? ' on' : ''}`); b.type = 'button'; b.dataset.item = i.id;
      const pic = el('i', '', ICON[i.value] ?? ''); pic.style.setProperty('--sw', swatch(i));
      b.append(pic, el('b', '', name(i)), el('small', '', label(i)));
      b.onclick = () => pick(i);
      return b;
    }));
    const keep = $('wd-body').scrollTop; $('wd-body').replaceChildren(grid); $('wd-body').scrollTop = keep;
  }
  $('wd-back').onclick = () => { trying = null; show(); onDone(); };
  return { open() { tab = 'path'; trying = null; render(); show(); }, get trying() { return trying; }, render, name };
}
