// 1.2 in a real browser: hit zones, recoil, drops, sound and auto-smoothness.
import { chromium, devices } from 'playwright';
import { createServer } from 'vite';
const OUT = process.env.OCTAFALL_SHOTS ?? 'tests/screenshots';
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await (await browser.newContext({ ...devices['Pixel 5 landscape'], deviceScaleFactor: 1 })).newPage();
const errors = [], results = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const ok = (name, pass, info = '') => { results.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${info ? ` — ${typeof info === 'string' ? info : JSON.stringify(info)}` : ''}`); };
const ev = (f, a) => page.evaluate(f, a);
const shot = async (n) => { await page.waitForTimeout(350); await page.screenshot({ path: `${OUT}/gun-${n}.png` }); };
try {
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`);
  await page.waitForFunction(() => globalThis.OCTAFALL);
  await ev(() => { const S = OCTAFALL; S.profile.data.storySeen = true; S.profile.data.tutorialDone = true; S.goMenu(); S.startMatch();
    const g = S.game, real = g.update.bind(g); g.update = () => {}; g.audio.unlock();
    globalThis.step = (sec, o = {}, each) => { for (let t = 0; t < sec; t += 1 / 30) { real(1 / 30, { moveX: 0, moveZ: 0, lookDX: 0, lookDY: 0, ...o }); if (each?.() === false) break; } };
    g.startMatch({ ground: true, drop: { x: 75, z: -60 }, power: 'pulse' }); g.setAtmosphere('day'); g.freezeBots = true; step(4);
    globalThis.duel = (d) => { const b = g.bots[0], P = g.player; P.pos.x = 75; P.pos.z = -60; P.pos.y = 0; P.yaw = 0; b.pos.x = 75; b.pos.z = -60 - d; b.pos.y = 0; b.yaw = Math.PI; b.health.reset(); step(0.6); return b; }; });

  const zones = await ev(() => { const g = OCTAFALL.game, out = {}; g.shotSpread = () => 0;
    for (const [name, y] of [['head', 1.73], ['body', 1.2], ['legs', 0.5]]) { const b = duel(14), w = g.player.inventory.weapon; w.mag = 30; w.cooldown = 0; g._fireHeld = false; g.aimAt({ x: b.pos.x, y, z: b.pos.z }); step(1 / 30); g.aimAt({ x: b.pos.x, y, z: b.pos.z }); const hp = b.health.value; g._tryFire(); out[name] = +(hp - b.health.value).toFixed(1); }
    delete g.shotSpread; return { ...out, heads: g.stats.headshots, gold: !!document.querySelector('.dmg-num.head') }; });
  ok('head pays double, legs less, and the number says so', zones.head === 34 && zones.body === 17 && zones.legs < 17 && zones.heads === 1 && zones.gold, zones);

  // the drawn head really is where the zone is
  const drawn = await ev(() => { const g = OCTAFALL.game, b = duel(10), h = g.botViews[0].view.rig.head; g.scene.updateMatrixWorld(true); const e = h.matrixWorld.elements; return { dy: +(e[13] + 0.03 - 1.73).toFixed(3), side: +Math.hypot(e[12] - b.pos.x, e[14] - b.pos.z).toFixed(3) }; });
  ok('the head zone sits on the drawn head', Math.abs(drawn.dy) < 0.08 && drawn.side < 0.14, drawn);

  const spray = await ev(() => { const g = OCTAFALL.game, P = g.player, w = P.inventory.weapon; duel(30); w.mag = 30; w.cooldown = 0; step(0.4, { aim: true }); const p0 = P.pitch, calm = g.shotSpread(); step(1, { fire: true, aim: true }); const up = P.pitch - p0, hot = g.shotSpread(); step(1.2, { aim: true }); return { climb: +up.toFixed(3), left: +(P.pitch - p0).toFixed(3), bloom: +(hot / calm).toFixed(2), rested: Math.abs(g.shotSpread() / calm - 1) < 0.5 }; });
  ok('a burst climbs and spreads, then most of it settles', spray.climb > 0.03 && spray.climb < 0.2 && spray.left < spray.climb * 0.6 && spray.bloom > 1.3, spray);
  await ev(() => { const g = OCTAFALL.game; duel(9); g.player.inventory.weapon.mag = 30; g.aimAt(g.bots[0].chest); step(0.2, { fire: true, aim: true }); }); await shot('fire');

  const loot = await ev(() => { const g = OCTAFALL.game, b = duel(8), n = g.loot.remaining; b.weapon.def; const id = b.weapon.id; g._damageBot(b, 999, b.chest, 'OCTA_AR', 'head');
    const slow = g.timeScale; const gun = g.loot.items.at(-2); g.player.pos.x = gun.x; g.player.pos.z = gun.z; const lv = g.player.inventory.slots.find((w) => w.id === id)?.level ?? 0; step(1.5);
    return { id, dropped: g.loot.remaining >= n, before: lv, after: g.player.inventory.slots.find((w) => w.id === id)?.level, headKills: g.stats.headKills, hud: document.getElementById('weapon-name').textContent, slow }; });
  ok('a beaten rival drops his gun; picking up the same one levels it', loot.id === 'OCTA_AR' && loot.before === 1 && loot.after === 2 && loot.headKills === 1, loot);
  await page.waitForTimeout(300);
  ok('the HUD shows the level', (await page.textContent('#weapon-name')).trim().endsWith('II'));
  await shot('level');

  const sound = await ev(() => { const g = OCTAFALL.game, P = g.player, b = g.bots[1]; P.yaw = 0; const pans = []; const real = g.audio.at.bind(g.audio); g.audio.at = (p, back, f) => { pans.push([+p.toFixed(2), back]); real(p, back, f); };
    const put = (dx, dz) => { b.pos.x = P.pos.x + dx; b.pos.z = P.pos.z + dz; g._botShoot(b, false, 10); return pans.at(-1); };
    const r = { right: put(10, 0), left: put(-10, 0), behind: put(0, 10) };
    b.moving = true; b.vel = { x: 0, y: 0, z: 5 }; b.visibleToPlayer = false; g.noises = []; for (let i = 0; i < 30; i++) g._footsteps(1 / 30); r.steps = g.noises.filter((n) => n.kind === 'step').length; b.moving = false; delete g.audio.at; return r; });
  ok('gunfire is heard from its own side, and footsteps give a rival away', sound.right[0] > 0.6 && sound.left[0] < -0.6 && sound.behind[1] && sound.steps >= 2, sound);

  const smooth = await ev(() => { const g = OCTAFALL.game; g.dynamicResolution = true; const seen = [g.saver]; for (let i = 0; i < 40; i++) { g.adaptResolution(20, 1.6); if (g.saver !== seen.at(-1)) seen.push(g.saver); }
    const s = { seen, shadows: g.sun.castShadow, ratio: g.pixelRatio }; for (let i = 0; i < 20; i++) g.adaptResolution(60, 1.6); s.after = g.saver; g.setQuality('med'); s.reset = g.saver; s.back = g.sun.castShadow; return s; });
  ok('a slow phone gives up shadows step by step, and never flickers back', smooth.seen.join() === '0,1,2' && !smooth.shadows && smooth.after === 2 && smooth.reset === 0 && smooth.back, smooth);
  const off = await ev(() => { const g = OCTAFALL.game; OCTAFALL.settings.set('autoSmooth', false); for (let i = 0; i < 30; i++) g.adaptResolution(20, 1.6); const s = g.saver; OCTAFALL.settings.set('autoSmooth', true); g.setQuality('med'); return s; });
  ok('and the switch in Settings turns that off', off === 0);

  const end = await ev(() => { const g = OCTAFALL.game; g.bots.forEach((b) => { if (b.alive) { b.health.damage(999); g._onBotDeath(b, 'player', 'OCTA_AR'); } }); step(1 / 30); const slow = g.timeScale; step(2); return { state: g.state, slow, after: g.timeScale }; });
  ok('the last elimination plays in slow motion, then time returns', end.state === 'won' && end.slow < 0.5 && end.after === 1, end);
  ok('no script errors', errors.length === 0, errors.slice(0, 2).join(' | '));
} catch (e) { ok('run completed', false, e.message.split('\n')[0]); }
const pass = results.filter(Boolean).length;
console.log(`\n=== GUNPLAY: ${pass}/${results.length} PASS ===`);
await browser.close(); await server.close();
process.exit(pass === results.length ? 0 : 1);
