/**
 * The ladder. Points rise with placement and eliminations and dip after an
 * early exit, but a rank once reached is never lost: a bad evening costs a few
 * points, not a badge. Pure.
 */
export const RANKS = [
  { id: 'sand', at: 0, color: '#d9b382' }, { id: 'copper', at: 120, color: '#d08a4e' },
  { id: 'silver', at: 300, color: '#c4d0e4' }, { id: 'gold', at: 560, color: '#ffcf5a' },
  { id: 'pearl', at: 900, color: '#9beaff' }, { id: 'octa', at: 1350, color: '#b48bff' },
];
const PLACE = [0, 50, 32, 24, 14, 10, 2, 0, -8, -12, -15];
const LEVEL = { easy: 0.7, normal: 1, hard: 1.3 };

export function rankOf(points) {
  let i = RANKS.length - 1;
  while (i > 0 && points < RANKS[i].at) i--;
  const next = RANKS[i + 1] ?? null;
  return { ...RANKS[i], index: i, next, k: next ? (points - RANKS[i].at) / (next.at - RANKS[i].at) : 1 };
}
/** Points for one match. Gains follow the difficulty; losses do not. */
export function rankDelta({ placement = 10, kills = 0 }, level = 'normal') {
  const raw = (PLACE[Math.min(10, Math.max(1, placement))] ?? 0) + Math.min(24, kills * 4);
  return Math.round(raw > 0 ? raw * (LEVEL[level] ?? 1) : raw);
}
export function applyRank(points, match, level) {
  const before = rankOf(points);
  const after = Math.max(before.at, points + rankDelta(match, level));
  return { points: after, delta: after - points, before, rank: rankOf(after), promoted: rankOf(after).index > before.index };
}
