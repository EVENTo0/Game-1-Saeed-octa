/**
 * Clash: three minutes in the Old Town, everyone comes back, most
 * eliminations wins. Pure scoring and timing; the Game does the respawning.
 */
export const CLASH = {
  duration: 180,
  target: 15,            // first to this many ends it early
  playerRespawn: 3,
  botRespawn: 4.5,
  radius: 72,            // fixed ring round the arena
  zoneDps: 8,
  protect: 2.5,          // seconds of safety after a respawn
  minSpawnDist: 26,
};
export const PLAYER = 'player';

export class Clash {
  constructor(ids, cfg = CLASH) {
    this.cfg = cfg;
    this.time = cfg.duration;
    this.over = false;
    this.scores = new Map([[PLAYER, 0], ...ids.map((id) => [id, 0])]);
    this.deaths = 0;
    this.queue = new Map();         // id -> seconds until respawn
  }
  /** `killer` null for the zone, a crash or one's own grenade: no point given. */
  onDeath(id, killer) {
    if (this.over || this.queue.has(id)) return false;
    if (id === PLAYER) this.deaths += 1;
    if (killer && killer !== id && this.scores.has(killer)) this.scores.set(killer, this.scores.get(killer) + 1);
    this.queue.set(id, id === PLAYER ? this.cfg.playerRespawn : this.cfg.botRespawn);
    return true;
  }
  /** @returns {string[]} ids to bring back this frame */
  update(dt) {
    if (this.over) return [];
    this.time = Math.max(0, this.time - dt);
    if (this.time === 0 || Math.max(...this.scores.values()) >= this.cfg.target) { this.over = true; return []; }
    const back = [];
    for (const [id, t] of this.queue) {
      if (t - dt <= 0) { this.queue.delete(id); back.push(id); } else this.queue.set(id, t - dt);
    }
    return back;
  }
  get score() { return Math.floor(this.scores.get(PLAYER)); }
  respawnIn(id = PLAYER) { return this.queue.get(id) ?? 0; }
  /** Highest first; the player takes ties so a shared top score is a win. */
  ranking() {
    return [...this.scores].map(([id, score]) => ({ id, score: Math.floor(score) }))
      .sort((a, b) => b.score - a.score || (a.id === PLAYER ? -1 : b.id === PLAYER ? 1 : 0));
  }
  get place() { return this.ranking().findIndex((r) => r.id === PLAYER) + 1; }
}

/** The spawn point furthest from every threat, among those far enough from `avoid`. */
export function pickSpawn(points, threats, rng = Math.random, minDist = CLASH.minSpawnDist) {
  let best = points[0], bestScore = -Infinity;
  for (const p of points) {
    let near = Infinity;
    for (const t of threats) near = Math.min(near, Math.hypot(t.x - p.x, t.z - p.z));
    // past the minimum, distance stops mattering much: keeps spawns varied
    const score = Math.min(near, minDist) + rng() * 8;
    if (score > bestScore) { bestScore = score; best = p; }
  }
  return best;
}
