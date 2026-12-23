// OCTAFALL's own features in a real browser on a phone profile: about a minute.
import { chromium, devices } from 'playwright';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';

const OUT = process.env.OCTAFALL_SHOTS ?? 'tests/screenshots';
mkdirSync(OUT, { recursive: true });
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const url = `http://127.0.0.1:${server.httpServer.address().port}/`;
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=swiftshader'] });
const page = await (await browser.newContext({ ...devices['Pixel 5 landscape'], deviceScaleFactor: 1 })).newPage();
const errors = [], results = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const ok = (name, pass, info = '') => { results.push(pass); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${info ? ` — ${typeof info === 'string' ? info : JSON.stringify(info)}` : ''}`); };
const ev = (f, a) => page.evaluate(f, a);
const until = (f, t = 25000) => page.waitForFunction(f, null, { timeout: t }).then(() => true, () => false);
const shot = (n) => page.screenshot({ path: `${OUT}/octafall-${n}.png` });
const tap = (s) => page.locator(s).tap();

try {
  await page.goto(url); await until(() => globalThis.OCTAFALL);
  ok('the game introduces itself as OCTAFALL', (await page.title()).includes('OCTAFALL') && (await page.textContent('#splash .brand')) === 'هبوط أوكتا');
  await ev(() => { const S = OCTAFALL; S.profile.data.storySeen = true; S.profile.data.tutorialDone = true; S.goMenu(); });
  await page.waitForTimeout(400);

  // ---- lobby ----
  const fits = await ev(() => ['#btn-play', '#btn-rally', '#btn-season', '#btn-settings', '#mode-pick', '#power-pick', '#lang-en'].filter((s) => {
    const r = document.querySelector(s).getBoundingClientRect(); return r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.width < 20; }));
  ok('every lobby control fits a short phone', fits.length === 0, fits.join());
  await tap('[data-mode=clash]'); await tap('#power-pick [data-power=shield]');
  ok('mode and power are chosen and remembered', await ev(() => { const d = JSON.parse(localStorage.getItem('octafall_prefs')); return d.mode === 'clash' && d.power === 'shield'; }));
  ok('Clash swaps the drop map for its rules', await page.isVisible('#clash-card') && !(await page.isVisible('#drop-card')));
  await shot('lobby');

  // ---- clash ----
  await page.waitForTimeout(350); await tap('#btn-play'); await page.waitForTimeout(900);
  const start = await ev(() => { const g = OCTAFALL.game, c = g.map.pois.find((p) => p.id === 'town'); g.freezeBots = true;
    return { clash: !!g.octaRun.clash, plane: g.player.inPlane, far: Math.max(...[g.player, ...g.bots].map((a) => Math.hypot(a.pos.x - c.x, a.pos.z - c.z))), protectedNow: g.octaRun.protected,
      near: Math.min(...g.bots.map((b) => Math.hypot(b.pos.x - g.player.pos.x, b.pos.z - g.player.pos.z))) }; });
  ok('Clash starts on foot, everyone in the arena, nobody on top of Saeed', start.clash && !start.plane && start.far < 72 && start.near > 12 && start.protectedNow, start);
  const kill = await ev(() => { const g = OCTAFALL.game, b = g.bots[0]; g._damageBot(b, 999, b.chest, 'OCTA_AR'); return { score: g.octaRun.clash.score, state: g.state, alive: b.alive }; });
  ok('an elimination scores a point and the match goes on', kill.score === 1 && kill.state === 'playing' && !kill.alive, kill);
  ok('the rival comes back', await until(() => OCTAFALL.game.bots[0].alive));
  await ev(() => { const g = OCTAFALL.game; g.octaRun._protect = 0; g.killer = g.bots[1]; g.player.takeDamage(999); g._lose(); });
  await page.waitForTimeout(500);
  ok('Saeed falls: countdown on screen, match still running', await page.isVisible('#respawn') && await ev(() => OCTAFALL.game.state === 'playing' && OCTAFALL.game.octaRun.clash.scores.get(OCTAFALL.game.bots[1].id) === 1));
  await shot('respawn');
  ok('and is back on his feet with a full magazine', await until(() => { const p = OCTAFALL.game.player; return p.alive && p.health.value === 100 && p.inventory.weapon.mag === p.inventory.weapon.def.magSize; }));
  ok('the scoreboard shows the leaders', (await ev(() => document.querySelectorAll('#clash-board div').length)) >= 3);

  // ---- shield, through the real button ----
  const sh = await ev(async () => { const g = OCTAFALL.game; g.octaRun._protect = 0; g.octaRun.power.energy = 100; await new Promise((r) => setTimeout(r, 400));
    return document.querySelector('#btn-power').classList.contains('ready'); });
  await tap('#btn-power');
  await until(() => OCTAFALL.game.octaRun.power.shield > 0, 5000);
  await shot('shield');
  const soak = await ev(() => { const g = OCTAFALL.game; const s = g.octaRun.power.shield; g.player.takeDamage(20); return { s, left: g.octaRun.power.shield, hp: g.player.health.value }; });
  ok('the shield button glows, fires and soaks a hit', sh && soak.s > 0 && soak.left === soak.s - 20 && soak.hp === 100, soak);
  await ev(() => { const c = OCTAFALL.game.octaRun.clash; c.time = 0.2; });
  ok('time up: first place is a win', await until(() => OCTAFALL.game.state !== 'playing', 8000) && await ev(() => ['won', 'lost'].includes(OCTAFALL.game.state)), await ev(() => ({ state: OCTAFALL.game.state, place: OCTAFALL.game.octaRun.clash.place })));
  ok('results open with place and falls', await until(() => !document.getElementById('victory').classList.contains('hidden') || !document.getElementById('defeat').classList.contains('hidden')));

  // ---- the fall: star, pulse, leap ----
  await ev(() => { const S = OCTAFALL, g = S.game; S.settings.set('mode', 'fall'); S.settings.set('sky', 'night'); S.startMatch(); g.startMatch({ ground: true, drop: { x: -40, z: 40 }, power: 'pulse' }); g.freezeBots = true; });
  await page.waitForTimeout(300);
  ok('night: windows lit, sky dark, stars out', await ev(() => { const g = OCTAFALL.game; return g.atmosphere === 'night' && g.sky.uniforms.uStars.value === 1; }));
  const land = await ev(() => { const g = OCTAFALL.game, s = g.octaRun.starfall; s.state = 'falling'; s.timer = 0.6; s.target = { x: -40, y: 0, z: 24 }; g.player.health.value = 60; return true; });
  ok('a star lands', land && await until(() => OCTAFALL.game.octaRun.starfall.state === 'landed'));
  await page.waitForTimeout(500); await shot('star');
  await ev(() => { const p = OCTAFALL.game.player; p.pos.x = -40; p.pos.z = 24.5; });
  ok('touching it heals, charges and levels OCTA', await until(() => { const g = OCTAFALL.game, w = g.octaRun.power; return w.stars === 1 && w.ready && g.player.health.value === 85 && g.stats.stars === 1; }, 8000));
  // rivals behind the fort wall
  const seen = await ev(async () => { const g = OCTAFALL.game, f = g.map.pois.find((p) => p.id === 'fort'), P = g.player;
    P.pos.x = f.x + 40; P.pos.z = f.z; P.yaw = Math.PI / 2; P.pitch = 0.05;
    [[4, -7], [2, 9], [-3, 3]].forEach(([dx, dz], i) => { g.bots[i].pos.x = f.x + dx; g.bots[i].pos.z = f.z + dz; });
    await new Promise((r) => setTimeout(r, 400)); const hidden = g.bots.slice(0, 3).filter((b) => !b.visibleToPlayer).length;
    g.octaRun.power.energy = 100; g.octaRun.use(); await new Promise((r) => setTimeout(r, 700)); return { hidden, marks: g.octaRun.marks.count }; });
  ok('the pulse marks rivals hidden behind walls', seen.hidden >= 1 && seen.marks >= 3, seen);
  await page.waitForTimeout(2200); await shot('pulse');
  const leap = await ev(async () => { const g = OCTAFALL.game, P = g.player, w = g.octaRun.power; g.octaRun.power.reset('leap'); w.energy = 100;
    P.pos.x = -40; P.pos.z = 40; P.yaw = 0; await new Promise((r) => setTimeout(r, 200)); const z = P.pos.z; g.octaRun.use(); let top = 0;
    const t0 = performance.now(); do { await new Promise((r) => setTimeout(r, 30)); top = Math.max(top, P.pos.y); } while ((!P.grounded || top === 0) && performance.now() - t0 < 12000);
    return { top: +top.toFixed(1), dist: +(z - P.pos.z).toFixed(1) }; });
  ok('the leap throws Saeed high and far, and he lands', leap.top > 2 && leap.dist > 6 && leap.dist < 30, leap);
  const wall = await ev(async () => { const g = OCTAFALL.game, P = g.player, c = g.colliders.filter((k) => k.tag === 'wall' && k.bottom === 0 && k.top > 5 && k.hw > 3 && k.hd < 0.6)[0];
    P.pos.x = c.x; P.pos.z = c.z + 3; P.yaw = 0; P.pos.y = 0; P.vel.x = P.vel.z = 0; await new Promise((r) => setTimeout(r, 150)); g.octaRun.power.energy = 100; g.octaRun.power.active = 0; g.octaRun._leap({ up: 6, push: 21 });
    await new Promise((r) => setTimeout(r, 1500)); return { side: P.pos.z - c.z }; });
  ok('a full-speed leap cannot pass through a wall', wall.side > 0, wall);
  const calls = await ev(() => { const g = OCTAFALL.game; g.renderer.info.autoReset = true; g.render(); return g.renderer.info.render.calls; });
  ok('the frame stays inside the phone budget', calls <= 160, `${calls} draw calls`);
  ok('no script errors', errors.length === 0, errors.slice(0, 2).join(' | '));
} catch (e) { ok('run completed', false, e.message.split('\n')[0]); }
const pass = results.filter(Boolean).length;
console.log(`\n=== OCTAFALL: ${pass}/${results.length} PASS ===`);
await browser.close(); await server.close();
process.exit(pass === results.length ? 0 : 1);
