import { chooseTactic, steering } from './tactics.js';
import { CONFIG } from '../core/config.js';
import { Health } from '../combat/damage.js';
import { WeaponInstance } from '../weapons/weapons.js';
import { groundHeightAt, resolveXZ, segmentBlocked } from '../world/collision.js';
import { normalize2, makeRng, clamp } from '../core/mathx.js';

/**
 * Deliberately small FSM: WANDER -> CHASE -> ENGAGE -> (FLEE_ZONE) -> DEAD.
 * No behaviour trees, no navmesh — waypoint steering with wall-slide, which is
 * enough for a 220m map and cheap enough for phones.
 */
export const BotState = {
  WANDER: 'wander', CHASE: 'chase', ENGAGE: 'engage', FLEE_ZONE: 'flee', DEAD: 'dead',
  ORDERS: 'orders',          // Duo teammate: go where told, shoot on the way
};

let botSeed = 991;

export class Bot {
  constructor({ x, z, name, weaponId = 'OCTA_AR', id }) {
    this.id = id ?? `bot_${name}`;
    this.name = name;
    this.spawn = { x, z };
    this.health = new Health(CONFIG.bots.maxHealth);
    this.weapon = new WeaponInstance(weaponId);
    this.rng = makeRng((botSeed += 7919));
    this.radius = CONFIG.bots.radius;
    this.skill = { aim: 1, react: 1 };        // difficulty, or a teammate's restraint
    this.height = 1.75;
    this.reset();
  }
  reset() {
    this.pos = { x: this.spawn.x, y: 0, z: this.spawn.z };
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = this.rng() * Math.PI * 2;
    this.state = BotState.WANDER;
    this.target = { x: this.spawn.x, z: this.spawn.z };
    this.retargetIn = 0;
    this.sightTimer = 0;
    this.lostTimer = 0;
    this.fireTimer = 0;
    this.burstLeft = 0;
    this.moving = false;
    this.slideTimer = 0;
    this.slideDir = 1;
    this.health.reset();
    this.weapon = new WeaponInstance(this.weapon.id);
    this.lastKnown = null;
    this.orders = null;
    this.prefer = null;
    this.path = null;
    this.team = null;          // rivals of one squad leave each other alone
    this.sight = 1;            // a sandstorm shortens it
    this.kits = 1;             // one bandage a match
    this.mending = 0;
    this.rival = null;
    this.scanIn = 0;
    // Like a real player: loot the landing spot first, then rotate to the zone.
    this.age = 0;
    this.dryFor = 0;
    this.hunting = false;      // Clash: jog toward the nearest enemy instead of strolling
    this.role=['scout','guard','flanker'][Array.from(this.id).reduce((n,c)=>n+c.codePointAt(0),0)%3];
    this.foe=null;this.tactic='patrol';this.turnIn=0;this.flankSide=1;
    this.lootUntil = CONFIG.bots.lootTime[0] + this.rng() * (CONFIG.bots.lootTime[1] - CONFIG.bots.lootTime[0]);
  }
  get alive() { return this.health.alive; }
  get chest() { return { x: this.pos.x, y: this.pos.y + this.height * 0.62, z: this.pos.z }; }
  get eye() { return { x: this.pos.x, y: this.pos.y + this.height * 0.85, z: this.pos.z }; }

  canSee(targetChest, colliders, concealed = false) {
    const dx = targetChest.x - this.pos.x, dz = targetChest.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > CONFIG.bots.viewRange * this.sight) return false;
    // crouched in a bush you are only spotted from close up
    if (concealed && d > CONFIG.bots.concealedRange) return false;
    // Outside close range the bot only notices what is in front of it; up close
    // it "hears" the player, otherwise a wandering bot can stand with its back
    // to you indefinitely.
    if (d > CONFIG.bots.awarenessRange) {
      const f = { x: -Math.sin(this.yaw), z: -Math.cos(this.yaw) };
      const n = normalize2(dx, dz);
      if (f.x * n.x + f.z * n.z < CONFIG.bots.fovCos) return false;
    }
    const e = this.eye;
    return !segmentBlocked(e.x, e.z, e.y, targetChest.x, targetChest.z, targetChest.y, colliders);
  }

  pickWanderTarget(zone) {
    let c, r;
    if (this.age < this.lootUntil) {
      c = this.spawn; r = 22;                                  // search the home location
    } else {
      // head for the NEXT safe circle, so bots converge as the zone closes
      c = zone ? (zone.targetCenter ?? zone.center) : { x: 0, z: 0 };
      r = zone ? Math.min(zone.radius, zone.targetRadius ?? zone.radius) * 0.75 : 80;
    }
    const a = this.rng() * Math.PI * 2;
    const rad = Math.sqrt(this.rng()) * r;
    this.target = { x: c.x + Math.cos(a) * rad, z: c.z + Math.sin(a) * rad };
    // never stroll to somewhere it would have to run straight back from
    this.target = zone?.safePoint(this.target.x, this.target.z, 0.6) ?? this.target;
    this.retargetIn = 4 + this.rng() * 5;
  }

  /** Nearest rival bot in range and in sight, or null. */
  _pickRival(rivals, colliders) {
    let best = null, bd = CONFIG.bots.rivalRange;
    for (const r of rivals) {
      if (r === this || !r.alive || (this.team && r.team === this.team)) continue;
      if (r === this.prefer && this.canSee(r.chest, colliders)) return r;           // an order beats the nearest
      const d = Math.hypot(r.pos.x - this.pos.x, r.pos.z - this.pos.z);
      if (d < bd && this.canSee(r.chest, colliders)) { bd = d; best = r; }
    }
    return best;
  }

  /**
   * @param {object} ctx {player, rivals, colliders, zone, dt, time, onShoot(bot, accurate, d), onShootBot(bot, rival, accurate, d)}
   */
  update(dt, ctx) {
    if (!this.alive) { this.state = BotState.DEAD; this.moving = false; return; }
    const B = CONFIG.bots;
    const { player, colliders, zone } = ctx;
    this.weapon.update(dt);
    this.age += dt;
    this.fireTimer = Math.max(0, this.fireTimer - dt);
    this.retargetIn -= dt;

    const playerAlive = player && player.alive;
    const seesPlayer = playerAlive && !ctx.ignorePlayer && !player.inPlane && !player.dropping && this.canSee(player.chest, colliders, player.concealed);

    // Other bots are enemies too: everyone fights everyone, as in any battle
    // royale. Scan for rivals a few times a second, not every frame.
    this.scanIn -= dt;
    if (ctx.rivals && this.scanIn <= 0) {
      this.scanIn = 0.45 + this.rng() * 0.2;
      this.rival = this._pickRival(ctx.rivals, colliders);
    }
    if (this.rival && (!this.rival.alive || !this.canSee(this.rival.chest,colliders) || Math.hypot(this.rival.pos.x - this.pos.x, this.rival.pos.z - this.pos.z) > B.rivalRange * 1.3)) this.rival = null;

    // Neutral targeting: fight whichever enemy is nearer, player or bot.
    let foe = null;
    if (seesPlayer) foe = player;
    if (this.rival) {
      const dr = Math.hypot(this.rival.pos.x - this.pos.x, this.rival.pos.z - this.pos.z);
      const dp = seesPlayer ? Math.hypot(player.pos.x - this.pos.x, player.pos.z - this.pos.z) : Infinity;
      if (dr < dp) foe = this.rival;
    }
    if (foe !== this.foe) { this.sightTimer = 0; this.foe = foe; }
    const sees = !!foe;
    if (sees) {
      this.sightTimer += dt;
      this.lostTimer = 0;
      if (foe === player) this.lastKnown = { x: player.pos.x, z: player.pos.z };
    } else {
      this.sightTimer = 0;
      this.lostTimer += dt;
    }

    // Zone safety overrides everything
    // ...but only while it is really in danger. A rival with an enemy in sight
    // that merely stands near the edge keeps fighting: it used to stay in
    // "flee" there without ever firing, and the match could not end.
    // The same goes for one following a path round a wall.
    const edge = sees || this.path?.length ? Math.max(zone?.cfg.margin ?? 0, 0.94) : undefined;
    const safe = zone && !this.orders?.urgent ? zone.safePoint(this.pos.x, this.pos.z, edge) : null;
    const outside = !!zone && zone.isOutside(this.pos.x, this.pos.z);
    if (safe) {
      this.state = BotState.FLEE_ZONE;
      this.retargetIn = 0;          // the old destination is behind it now
      this.target = safe;
    } else if (this.orders) {
      this.state = BotState.ORDERS;
      this.target = this.orders;
    } else if (sees) {
      const d = Math.hypot(foe.pos.x - this.pos.x, foe.pos.z - this.pos.z);
      this.state = d < 26 ? BotState.ENGAGE : BotState.CHASE;
      this.target = { x: foe.pos.x, z: foe.pos.z };
    } else if (this.lastKnown && this.lostTimer < B.loseSightTime) {
      this.state = BotState.CHASE;
      this.target = this.lastKnown;
    } else {
      if (this.state !== BotState.WANDER || this.retargetIn <= 0) {
        this.state = BotState.WANDER;
        if (this.retargetIn <= 0) this.pickWanderTarget(zone);
      }
    }

    // Hurt, and nobody has been in sight for a moment: stop and patch up, as a
    // person would. Being found interrupts it.
    if (!sees && !safe && !this.orders && this.kits > 0 && this.health.ratio < 0.5 && this.lostTimer > 2) {
      this.mending += dt;
      this.target = { x: this.pos.x, z: this.pos.z };
      if (this.mending >= 3) { this.kits -= 1; this.mending = 0; this.health.heal(45); }
    } else this.mending = 0;

    // --- steering ---
    const dx = this.target.x - this.pos.x, dz = this.target.z - this.pos.z;
    const distToTarget = Math.hypot(dx, dz);
    let speed = this.state === BotState.WANDER && !this.hunting ? B.walkSpeed : B.chaseSpeed;
    let stopAt = this.state === BotState.ENGAGE ? 12 : 1.4;
    if (this.state === BotState.FLEE_ZONE) { speed = B.chaseSpeed; stopAt = 0.3; }
    if (this.state === BotState.ORDERS) { speed = this.orders.speed; stopAt = this.orders.stop; }

    if (this.slideTimer > 0) this.slideTimer -= dt;

    if (distToTarget > stopAt) {
      let n = normalize2(dx, dz);
      // Wall-slide: when the last step was eaten by geometry, steer sideways for
      // a moment instead of grinding into the wall. Without this a chasing bot
      // pins itself against a building the moment the player breaks line of
      // sight behind one.
      if (this.slideTimer > 0) {
        const a = this.slideDir * 1.15;
        const ca = Math.cos(a), sa = Math.sin(a);
        n = { x: n.x * ca - n.z * sa, z: n.x * sa + n.z * ca };
      }
      this.vel.x = n.x * speed;
      this.vel.z = n.z * speed;
      this.moving = true;
    } else {
      this.vel.x *= 0.82; this.vel.z *= 0.82;
      this.moving = Math.hypot(this.vel.x, this.vel.z) > 0.4;
      if (this.state === BotState.WANDER && this.retargetIn <= 0) this.pickWanderTarget(zone);
    }

    this.tactic=this.state;
    if(this.state===BotState.ENGAGE && this.slideTimer<=0){
      this.turnIn-=dt;
      if(this.turnIn<=0){this.flankSide*=-1;this.turnIn=1.5+(this.role==='guard'?.55:0)}
      this.tactic=chooseTactic({health:this.health.ratio,reloading:this.weapon.reloading||!this.weapon.mag,distance:distToTarget,role:this.role});
      let dir=steering(this.tactic,dx,dz,this.flankSide);
      if(this.tactic==='cover'){
        // Prefer a reachable position breaking the line of sight. Never use an unseen target.
        for(const side of [this.flankSide,-this.flankSide]){
          const q=steering('cover',dx,dz,side), x=this.pos.x+q.x*5,z=this.pos.z+q.z*5,y=this.eye.y;
          if(!segmentBlocked(this.pos.x,this.pos.z,y,x,z,y,colliders)&&segmentBlocked(x,z,y,foe.chest.x,foe.chest.z,foe.chest.y,colliders)){
            dir=q;this.flankSide=side;break;
          }
        }
      }
      if(zone?.safePoint(this.pos.x+dir.x*2,this.pos.z+dir.z*2,edge))dir={x:0,z:0};
      this.vel.x=dir.x*speed;this.vel.z=dir.z*speed;this.moving=Math.hypot(this.vel.x,this.vel.z)>.4;
    }
    // face the player when engaging, else face movement
    if (sees) {
      const fx = foe.pos.x - this.pos.x, fz = foe.pos.z - this.pos.z;
      this.yaw = Math.atan2(-fx, -fz);
    } else if (this.moving) {
      this.yaw = Math.atan2(-this.vel.x, -this.vel.z);
    }

    // --- integrate + collide ---
    const before = { x: this.pos.x, z: this.pos.z };
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    resolveXZ(this.pos, this.radius, colliders, this.pos.y, this.height, 0.55);

    const moved = Math.hypot(this.pos.x - before.x, this.pos.z - before.z);
    const wanted = speed * dt;
    if (this.moving && moved < wanted * 0.5) {
      // blocked: commit to a side and keep it for a beat so we do not dither
      if (this.slideTimer <= 0) {
        // keep going the same way along one wall; only a long failure is worth turning back for
        const fresh = this.age - (this._slidAt ?? -9) > 2.5;
        this._slides = fresh ? 0 : (this._slides ?? 0) + 1;
        if (fresh) this.slideDir = this.rng() < 0.5 ? 1 : -1; else if (this._slides % 9 === 8) this.slideDir *= -1;
        this._slidAt = this.age;
        this.slideTimer = 0.8;
      }
      // still stuck while wandering → just pick somewhere else to go
      if (this.state === BotState.WANDER && moved < wanted * 0.25) this.retargetIn = 0;
    }
    this.vel.y += CONFIG.world.gravity * dt;
    this.pos.y += this.vel.y * dt;
    const gy = groundHeightAt(this.pos.x, this.pos.z, colliders, this.pos.y + 0.55, 0.55, this.radius * 0.6);
    if (this.pos.y <= gy) { this.pos.y = gy; this.vel.y = 0; }

    // zone damage on bots too
    if (zone) {
      const zd = zone.damageFor(this.pos.x, this.pos.z, dt);
      if (zd > 0) this.health.damage(zd, ctx.time ?? 0);
    }

    // --- shooting ---
    // A rival that has shot itself dry finds a couple of magazines off screen
    // after a while, instead of following people round with an empty gun.
    this.dryFor = this.weapon.mag === 0 && this.weapon.reserve === 0 ? this.dryFor + dt : 0;
    if (this.dryFor > 6) this.weapon.reserve = this.weapon.def.magSize * 2;
    if (this.weapon.needsReload() && this.weapon.mag === 0) this.weapon.startReload();
    if (this.alive && !outside && sees && this.sightTimer >= B.reactionTime * this.skill.react && !this.weapon.reloading && !ctx.holdFire) {
      const d = Math.hypot(foe.pos.x - this.pos.x, foe.pos.z - this.pos.z);
      if (d <= this.weapon.def.range * 0.8 && this.fireTimer <= 0) {
        if (this.burstLeft <= 0) this.burstLeft = B.burst;
        if (this.weapon.fire()) {
          this.burstLeft -= 1;
          this.fireTimer = this.burstLeft > 0 ? this.weapon.shotInterval : B.fireInterval + this.rng() * 0.4;
          const accurate = this.rng() < B.accuracy * this.skill.aim * clamp(1 - d / (B.viewRange * 1.4), 0.25, 1);
          if (foe === player) ctx.onShoot?.(this, accurate, d);
          else ctx.onShootBot?.(this, foe, accurate, d);
        } else if (this.weapon.mag === 0) {
          this.weapon.startReload();
        }
      }
    }
  }
}
