import { SafeZone } from '../zone/zone.js';
import { makeLootItem } from '../loot/loot.js';

export const RANGE = { distances: [9, 18, 30, 45, 62], side: [0.9, -4.2, 6.9, -5.4, 7], back: 1.4, guns: ['SARB_9', 'DESERT_CLAW', 'SAQR_DMR', 'SAEED_50', 'OCTA_AR'] };

/** The training ground: targets at known distances, every gun, endless ammunition, nobody shooting back. */
export class Range {
  constructor(game) { this.game = game; this.active = false; }

  /** A clear strip of flat desert, long enough for the far target. */
  _strip() {
    if (this.spot) return this.spot;
    const g = this.game, wet = g.map.pois.find((p) => p.id === 'oasis');
    const clear = (x, z) => g.octaRun.isClear(x, z, 1.2) && !(wet && Math.hypot(x - wet.x, z - wet.z) < wet.r + 8);
    for (let x = -200; x <= 180; x += 10) for (let z = -120; z <= 210; z += 10) {
      let free = true;
      for (let d = -6; d <= 68 && free; d += 2) for (const o of [-7, -3.5, 0, 3.5, 7]) if (!clear(x + o, z - d)) { free = false; break; }
      if (free) return (this.spot = { x, z });
    }
    return (this.spot = { ...g.map.spawns.player });
  }

  start(on) {
    this.active = on;
    if (!on) return;
    const g = this.game, s = this._strip(), p = g.player;
    p.pos.x = s.x; p.pos.z = s.z; p.pos.y = 0; p.yaw = 0; p.pitch = 0;
    g.zone = new SafeZone(s, { startRadius: 9000, phases: [] });
    g.quest = { state: 'done' };
    g.loot.reset(RANGE.guns.map((id, i) => ({ kind: `weapon:${id}`, x: s.x - 3 - i * 1.6, z: s.z - 3 })));
    g._groundLoot(g.loot.items);
    g.lootView.clear(); g.lootView.sync(g.loot.items);
    this.dead = new Map();
    g.bots.forEach((b, i) => { if (i < RANGE.distances.length) this._stand(b, i); else { b.health.value = 0; b.health.alive = false; b.pos.x = b.pos.z = -900; } });
  }
  _stand(b, i) {
    const s = this.spot;
    b.health.reset(); b.vel = { x: 0, y: 0, z: 0 }; b.moving = false; b.foe = null;
    b.pos.x = b.spawn.x = s.x + RANGE.side[i]; b.pos.z = b.spawn.z = s.z - Math.sqrt(RANGE.distances[i] ** 2 - RANGE.side[i] ** 2); b.pos.y = 0;
    b.yaw = Math.PI;
  }
  update(dt) {
    const g = this.game;
    for (const w of g.player.inventory.slots) w.reserve = Math.max(w.reserve, w.def.magSize * 2);
    g.octaRun.power.energy = Math.min(100, g.octaRun.power.energy + dt * 25);
    RANGE.distances.forEach((_, i) => {
      const b = g.bots[i];
      if (!b.alive) {
        const t = (this.dead.get(b.id) ?? RANGE.back) - dt;
        if (t <= 0) { this.dead.delete(b.id); this._stand(b, i); g.resetBotPose(i); } else this.dead.set(b.id, t);
        return;
      }
      if (i % 2) {                       // every other one walks from side to side
        const v = Math.cos(g.matchTime * 0.9 + i) * 1.3;
        b.vel.x = v; b.pos.x += v * dt; b.moving = Math.abs(v) > 0.4;
      }
    });
  }
}
