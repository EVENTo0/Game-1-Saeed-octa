// 1.1 in a real browser: aiming, movement and Duo, on a phone profile. The
// match clock is stepped by hand, so the run is quick and never timing-bound.
import { chromium, devices } from 'playwright';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';

const OUT = process.env.OCTAFALL_SHOTS ?? 'tests/screenshots';
mkdirSync(OUT, { recursive: true });
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=swiftshader'] });
const page = await (await browser.newContext({ ...devices['Pixel 5 landscape'], deviceScaleFactor: 1 })).newPage();
const errors = [], results = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const ok = (name, pass, info = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${info ? ` — ${typeof info === 'string' ? info : JSON.stringify(info)}` : ''}`); };
const ev = (f, a) => page.evaluate(f, a);
const shot = async (n) => { await page.waitForTimeout(350); await page.screenshot({ path: `${OUT}/duo-${n}.png` }); };

try {
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`);
  await page.waitForFunction(() => globalThis.OCTAFALL);
  await ev(() => { const S = OCTAFALL; S.profile.data.storySeen = true; S.profile.data.tutorialDone = true; S.goMenu(); });
  await page.waitForTimeout(400);
  await page.locator('[data-mode=duo]').tap();
  ok('Duo is a mode in the lobby, with its own card', await page.isVisible('#duo-card') && await page.isVisible('#drop-card'));
  ok('three modes fit the picker', await ev(() => [...document.querySelectorAll('#mode-pick button')].every((b) => b.scrollWidth <= b.clientWidth + 1)));
  await shot('lobby');
  await page.waitForTimeout(350);
  await page.locator('#btn-play').tap();
  await page.waitForTimeout(300);
  ok('the play button starts a Duo drop from the plane', await ev(() => { const g = OCTAFALL.game; return g.duo.active && g.player.inPlane && g.stats.mode === 'duo'; }));

  // ---- the drop, on a manual clock ----
  const drop = await ev(() => {
    const g = OCTAFALL.game, real = g.update.bind(g);
    g.update = () => {};
    globalThis.I = (o) => ({ moveX: 0, moveZ: 0, lookDX: 0, lookDY: 0, ...o });
    globalThis.step = (seconds, o = {}, each) => { for (let t = 0; t < seconds; t += 1 / 30) { real(1 / 30, I(typeof o === 'function' ? o(t) : o)); if (each?.() === false) break; } };
    g.freezeBots = true;
    step(120, {}, () => !g.duo.landed);
    const m = g.duo.mate.pos, p = g.player.pos;
    return { landed: g.duo.landed, apart: +Math.hypot(m.x - p.x, m.z - p.z).toFixed(1), inWall: !g.octaRun.isClear(m.x, m.z, 0.1) };
  });
  ok('Meera lands beside Saeed, on clear ground', drop.landed && drop.apart < 14 && !drop.inWall, drop);

  // ---- the crosshair ----
  const aim = await ev(() => {
    const g = OCTAFALL.game, P = g.player; g.duo.active = false; g.duo.draw(0);
    const cols = g.colliders.splice(0); const worst = {};
    P.pos.x = 0; P.pos.y = 0; P.pos.z = 0;
    for (const [name, o] of [['hip', {}], ['aim', { aim: true }]]) {
      for (const d of [6, 15, 30, 60]) {
        const b = g.bots[0]; b.pos.x = 0; b.pos.z = -d; b.pos.y = 0;
        P.yaw = 0; step(1, o); g.aimAt(b.chest); step(0.4, o); g.aimAt(b.chest); step(1 / 30, o);
        g.cam.camera.updateMatrixWorld();
        const s = g._toScreen(b.chest);
        const off = Math.hypot(s.x - innerWidth / 2, s.y - innerHeight / 2);
        worst[name] = Math.max(worst[name] ?? 0, off);
        // and the shot goes there: no spread, one bullet
        const hp = b.health.value, w = P.inventory.weapon, keep = w.spreadFor;
        w.spreadFor = () => 0; w.cooldown = 0; w.mag = 30; g._fireHeld = false; g._tryFire(); w.spreadFor = keep;
        if (!(b.health.value < hp)) worst.missed = `${name} ${d}m`;
        b.health.reset();
      }
    }
    g.colliders.push(...cols); g.duo.active = true;
    return worst;
  });
  ok('what is under the crosshair is what gets hit, 6 to 60 m', !aim.missed && aim.hip < 4 && aim.aim < 4, aim);

  // ---- movement, through the real buttons ----
  const slide = await ev(() => {
    const g = OCTAFALL.game, P = g.player; P.pos.x = 75; P.pos.z = -60; P.pos.y = 0; P.yaw = 0; g.duo._landBeside();
    step(1, { moveZ: 1, run: true }); const z = P.pos.z;
    step(0.3, { moveZ: 1, run: true, crouch: true }); const mid = { sliding: P.sliding, pose: g.playerAnim.state };
    step(0.3, { moveZ: 1, run: true, crouch: true });
    return { ...mid, dist: +(z - P.pos.z).toFixed(1) };
  });
  ok('crouching at a sprint slides', slide.sliding && slide.pose === 'Slide' && slide.dist > 4.6, slide);
  await ev(() => { const g = OCTAFALL.game; step(1.5, {}); step(1, { moveZ: 1, run: true }); step(0.25, { moveZ: 1, run: true, crouch: true }); });
  await shot('slide');
  const climb = await ev(() => {
    const g = OCTAFALL.game, P = g.player; step(1.2, {});
    const crate = g.colliders.find((c) => c.tag === 'cover' && c.top > 1.1 && c.top < 2.1 && c.hw > 0.5 && c.hd > 0.5 && g.octaRun.isClear(c.x, c.z + c.hd + 1.2, 0.5));
    P.pos.x = crate.x; P.pos.z = crate.z + crate.hd + 0.7; P.pos.y = 0; P.yaw = 0; P.vel = { x: 0, y: 0, z: 0 };
    step(1 / 30, { jump: true, moveZ: 1 }); const pose = P.climbing; step(0.6, {});
    return { pose, top: crate.top, y: +P.pos.y.toFixed(2) };
  });
  ok('jump climbs a crate', climb.pose && Math.abs(climb.y - climb.top) < 0.05, climb);

  // ---- teammate ----
  const follow = await ev(async () => {
    const { NavGrid } = await import('/src/ai/navgrid.js');
    const g = OCTAFALL.game, P = g.player, t = g.map.pois.find((p) => p.id === 'town'), m = g.duo.mate.pos;
    const nav = new NavGrid(g.colliders, { x: t.x, z: t.z }, 60), stops = [[32, 0], [-30, 12], [6, -34], [30, 30]].map(([x, z]) => ({ x: t.x + x, z: t.z + z }));
    P.pos.x = stops[0].x; P.pos.z = stops[0].z; P.pos.y = 0; P.vel = { x: 0, y: 0, z: 0 }; g.duo._landBeside();
    let far = 0, jumps = 0, last = { ...m }, ran = 0, at = { ...P.pos };
    for (const to of stops.slice(1)) {
      const path = nav.path(P.pos, to) ?? [];
      step(16, () => { while (path.length && Math.hypot(path[0].x - P.pos.x, path[0].z - P.pos.z) < 1.2) path.shift();
        if (!path.length) return {}; P.yaw = Math.atan2(-(path[0].x - P.pos.x), -(path[0].z - P.pos.z)); return { moveZ: 1, run: true }; }, () => {
        ran += Math.hypot(P.pos.x - at.x, P.pos.z - at.z); at = { ...P.pos };
        far = Math.max(far, Math.hypot(m.x - P.pos.x, m.z - P.pos.z)); if (Math.hypot(m.x - last.x, m.z - last.z) > 2) jumps++; last = { ...m }; return path.length > 0; });
    }
    step(3, {});
    return { ran: Math.round(ran), far: +far.toFixed(1), end: +Math.hypot(m.x - P.pos.x, m.z - P.pos.z).toFixed(1), teleports: jumps };
  });
  ok('Meera keeps up through the Old Town', follow.ran > 80 && follow.far < 25 && follow.end < 8 && follow.teleports <= 1, follow);
  await shot('beside');
  const down = await ev(() => {
    const g = OCTAFALL.game, P = g.player; g.octaRun._protect = 0; g.duo.quiet = 0; g.killer = g.bots[2]; P.takeDamage(999); g._lose();
    const r = { downed: P.downed, state: g.state }; step(0.4, {}); const mag = P.inventory.weapon.mag; step(0.3, { fire: true, power: true });
    return { ...r, shot: P.inventory.weapon.mag !== mag, bar: !document.getElementById('revive').classList.contains('hidden') };
  });
  ok('at zero health Saeed is knocked down, not out, and cannot shoot', down.downed && down.state === 'playing' && !down.shot, down);
  await page.evaluate(() => { const g = OCTAFALL.game; step(1, {}); }); await shot('downed');
  const up = await ev(() => { const g = OCTAFALL.game, P = g.player; step(12, {}, () => P.downed); return { downed: P.downed, hp: P.health.value, state: g.state, revives: g.stats.revives }; });
  ok('Meera revives him', !up.downed && up.hp >= 40 && up.state === 'playing' && up.revives === 1, up);
  // the same again with a wall between them
  const wall = await ev(() => { const g = OCTAFALL.game, P = g.player, m = g.duo.mate.pos, b = g.map.buildings.find((q) => q.style !== 'tent' && q.w > 7);
    P.pos.x = b.x; P.pos.z = b.z; P.pos.y = 0; m.x = b.x + b.w / 2 + 4; m.z = b.z; m.y = 0; g.duo.trail.reset({ ...m }); g.octaRun._protect = 0; P.takeDamage(999); g._lose();
    let t = 0; step(18, {}, () => { t += 1 / 30; return P.downed; }); return { downed: P.downed, seconds: +t.toFixed(1), state: g.state }; });
  ok('even with a wall between them', !wall.downed && wall.state === 'playing', wall);
  const her = await ev(() => { const g = OCTAFALL.game, m = g.duo.mate; m.health.damage(999); g.duo.mateDown(g.bots[1]); step(0.2, {}); const was = g.duo.friend.active;
    g.player.pos.x = m.pos.x + 1; g.player.pos.z = m.pos.z; g.player.pos.y = m.pos.y; step(4, {}); return { was, up: g.duo.up, hp: Math.round(m.health.value), rivals: g.duo.rivals(g.bots).length }; });
  ok('standing by her revives Meera', her.was && her.up && her.hp >= 60 && her.rivals === 10, her);
  const both = await ev(() => { const g = OCTAFALL.game, m = g.duo.mate; m.health.damage(999); g.duo.mateDown(null); g.octaRun._protect = 0; g.player.takeDamage(999); g._lose(); return g.state; });
  ok('with both down the match is over', both === 'lost', both);

  // ---- whole matches, rivals live, a simple player ----
  const sim = await ev(() => {
    const g = OCTAFALL.game, out = []; g.freezeBots = false; g.render = () => {};
    for (let n = 0; n < 4; n++) {
      g.startMatch({ mode: 'duo', ground: true, drop: { x: [-40, 75, 20, -90][n], z: [40, -60, 90, -120][n] }, power: 'shield' });
      const P = g.player; let t = 0, knocked = 0, nan = false; const count = () => { knocked++; };
      g.events.on('duo:downed', count);
      while (g.state === 'playing' && t < 600) {
        step(0.2, () => {
          const i = { power: true }; let best = null, bd = 60;
          for (const b of g.bots) { const d = Math.hypot(b.pos.x - P.pos.x, b.pos.z - P.pos.z); if (b.alive && b.visibleToPlayer && d < bd) { bd = d; best = b; } }
          if (best && P.canAct) { const y = P.yaw; g.aimAt(best.chest); P.yaw += Math.sin(t * 7) * 0.02; i.fire = Math.abs(Math.atan2(Math.sin(P.yaw - y), Math.cos(P.yaw - y))) < 0.4; i.aim = bd > 14; i.moveX = Math.sin(t * 2); }
          else { const c = g.zone.targetCenter; P.yaw = Math.atan2(-(c.x - P.pos.x), -(c.z - P.pos.z)) + Math.sin(t * 0.7) * 0.8; i.moveZ = 1; i.run = true; i.jump = Math.sin(t * 3) > 0.95; }
          if (P.health.value < 50) i.use = true; t += 1 / 30; return i;
        });
        if (![P.pos.x, P.pos.y, g.duo.mate.pos.x, g.duo.mate.pos.y].every(Number.isFinite)) { nan = true; break; }
      }
      out.push({ end: g.state, t: Math.round(t), kills: P.kills, knocked, revives: g.stats.revives, place: g.aliveBots + 1, nan });
    }
    return out;
  });
  ok('four whole Duo matches play to the end', sim.every((m) => ['won', 'lost'].includes(m.end) && !m.nan), sim);
  ok('no script errors', errors.length === 0, errors.slice(0, 2).join(' | '));
} catch (e) { ok('run completed', false, e.message.split('\n')[0]); }
const pass = results.filter(Boolean).length;
console.log(`\n=== DUO: ${pass}/${results.length} PASS ===`);
await browser.close(); await server.close();
process.exit(pass === results.length ? 0 : 1);
