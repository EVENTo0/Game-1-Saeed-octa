// 1.6 in a real browser: two islands and Control.
import { chromium, devices } from 'playwright';
import { createServer } from 'vite';
const OUT = process.env.OCTAFALL_SHOTS ?? 'tests/screenshots';
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' }); await server.listen();
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=swiftshader'] });
const page = await (await browser.newContext({ ...devices['Pixel 5 landscape'], deviceScaleFactor: 1 })).newPage();
const errors = [], results = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const ok = (n, p, i = '') => { results.push(!!p); console.log(`${p ? 'PASS' : 'FAIL'}  ${n}${i ? ` — ${typeof i === 'string' ? i : JSON.stringify(i)}` : ''}`); };
const ev = (f, a) => page.evaluate(f, a); const shot = async (n) => { await page.waitForTimeout(500); await page.screenshot({ path: `${OUT}/isle-${n}.png` }); };
try {
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`); await page.waitForFunction(() => globalThis.OCTAFALL);
  await ev(() => { const S = OCTAFALL; S.profile.data.storySeen = S.profile.data.tutorialDone = true; S.goMenu(); }); await page.waitForTimeout(400);
  await page.locator('[data-map=isle]').tap(); await page.waitForFunction(() => OCTAFALL.game.map.id === 'isle');
  const fits = await ev(() => { const out = ['#btn-play', '#btn-settings', '#map-pick', '#drop-map', '#drop-auto', '#mode-pick', '#lang-en'].filter((s) => { const r = document.querySelector(s).getBoundingClientRect(); return r.top < 0 || r.bottom > innerHeight || r.right > innerWidth || r.left < 0; }); const row = document.getElementById('mode-pick').getBoundingClientRect().height; const cut = [...document.querySelectorAll('#mode-pick button,#map-pick button')].filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent); return { out, row, cut }; });
  ok('five modes and two islands fit a short phone', !fits.out.length && fits.row < 50 && !fits.cut.length, fits); await shot('lobby');
  await page.waitForTimeout(350); await page.locator('#btn-play').tap(); await page.waitForTimeout(300);
  const drop = await ev(() => { const g = OCTAFALL.game, real = g.update.bind(g); globalThis.drawn = g.render.bind(g); g.update = () => {}; globalThis.step = (s, o = {}, each) => { for (let t = 0; t < s; t += 1 / 30) { real(1 / 30, { moveX: 0, moveZ: 0, lookDX: 0, lookDY: 0, ...o }); if (each?.() === false) break; } }; g.freezeBots = true; g.storm.at = Infinity;
    const plane = g.player.inPlane; step(90, {}, () => !g.player.grounded || g.player.inPlane || g.player.dropping); const p = g.player.pos; return { map: g.map.id, sky: g.atmosphere, plane, at: [Math.round(p.x), Math.round(p.z)], shore: Math.max(Math.abs(p.x), Math.abs(p.z)) < 147, zone: g.zone.cfg.startRadius }; });
  ok('the Fall drops onto Beacon Isle, at night, inside the shore', drop.map === 'isle' && drop.sky === 'night' && drop.plane && drop.shore && drop.zone === 205, drop);
  const views = { beacon: [28, -40, 10, -92, 0.22], pearls: [-34, 6, -80, 6, -0.02], harbour: [92, 78, 116, 96, 0.03], shore: [-20, 134, -60, 165, 0.0] };
  for (const [n, v] of Object.entries(views)) { await ev(([x, z, tx, tz, pitch]) => { const g = OCTAFALL.game, P = g.player; P.pos.x = x; P.pos.z = z; P.pos.y = 0; P.vel = { x: 0, y: 0, z: 0 }; P.yaw = Math.atan2(-(tx - x), -(tz - z)); P.pitch = pitch; step(0.6); }, v); await shot(n); }
  const cost = await ev(() => { const g = OCTAFALL.game; let worst = 0; for (const p of g.map.pois) for (let a = 0; a < 6.2; a += 1.57) { g.player.pos.y = 0; g.player.pos.x = p.x + 14; g.player.pos.z = p.z + 14; g.player.yaw = a; step(0.05); drawn(); worst = Math.max(worst, g.renderer.info.render.calls); } return { calls: worst, tris: g.renderer.info.render.triangles, geo: g.renderer.info.memory.geometries, tex: g.renderer.info.memory.textures }; });
  ok('no view of the island is heavier than a phone can take', cost.calls <= 165, cost);
  const swap = await ev(() => { const g = OCTAFALL.game, m = () => [g.renderer.info.memory.geometries, g.renderer.info.memory.textures], see = () => { step(0.05); drawn(); }; for (const a of ['dusk', 'night', 'day']) { g.setAtmosphere(a); see(); } const seen = []; for (let i = 0; i < 4; i++) { g.startMatch({ ground: true, map: 'desert' }); see(); g.startMatch({ ground: true, map: 'isle' }); see(); seen.push(m()); } return seen; });
  ok('going back and forth leaves nothing behind on the graphics card', swap[3][0] <= swap[1][0] && swap[3][1] <= swap[1][1], swap);

  // ---- Control ----
  const con = await ev(() => { const g = OCTAFALL.game, P = g.player; g.startMatch({ mode: 'control', map: 'isle' }); g.freezeBots = true; step(8); const K = g.octaRun.clash, h = K.hill, out = { hill: !!h, clear: g.octaRun.isClear(h.x, h.z, 0.5) }; g.bots.forEach((b) => { b.pos.x = h.x + 40; }); g.octaRun._protect = 0; P.pos.x = h.x; P.pos.z = h.z; P.pos.y = 0; step(5); out.score = K.score; out.label = document.getElementById('zone-label').textContent; g.bots[0].pos.x = h.x + 2; g.bots[0].pos.z = h.z; step(3); out.shared = K.score; out.contested = K.contested; return out; });
  await page.waitForTimeout(300); const label = await ev(() => document.getElementById('zone-label').textContent);
  ok('alone in the circle scores; company stops it', con.hill && con.clear && con.score >= 4 && con.shared - con.score <= 1 && con.contested && label === 'أخرج الخصم', { ...con, label });
  await ev(() => { const g = OCTAFALL.game, P = g.player, h = g.octaRun.clash.hill; g.bots[0].pos.x = h.x + 40; P.pos.x = h.x + 14; P.pos.z = h.z + 3; P.yaw = Math.PI / 2; P.pitch = 0; g.setAtmosphere('dusk'); step(0.4); }); await shot('control');
  const live = await ev(() => { const g = OCTAFALL.game, out = []; g.freezeBots = false; const old = g.render; g.render = () => {}; for (const map of ['isle', 'desert']) { g.startMatch({ mode: 'control', map }); let bad = false; step(260, {}, () => { if (g.bots.some((b) => !Number.isFinite(b.pos.x))) bad = true; return g.state === 'playing'; }); out.push({ map, end: g.state, top: g.octaRun.clash.ranking()[0].score, second: g.octaRun.clash.ranking()[1].score, bad }); }
    for (const seed of [1, 2]) { g.startMatch({ map: 'isle', ground: true }); step(330, {}, () => { g.player.health.revive(100); return g.state === 'playing' && g.aliveBots > 0; }); out.push({ fall: g.state, left: g.aliveBots, t: Math.round(g.matchTime) }); } g.render = old; return out; });
  ok('rivals play for the circle on both islands', live.slice(0, 2).every((m) => ['won', 'lost'].includes(m.end) && m.top >= 15 && !m.bad), live);
  ok('a Fall on the isle runs its course', live.slice(2).every((m) => m.left <= 3), live.slice(2));
  const home = await ev(() => { const g = OCTAFALL.game; g.startMatch({ mode: 'range' }); const range = g.map.id; OCTAFALL.goMenu(); return { range, menu: g.map.id }; });
  ok('the range stays on the big island, and the lobby remembers the choice', home.range === 'desert' && home.menu === 'isle', home);
  ok('no script errors', errors.length === 0, errors.slice(0, 2).join(' | '));
} catch (e) { ok('run completed', false, e.message.split('\n')[0]); }
const pass = results.filter(Boolean).length; console.log(`\n=== ISLE: ${pass}/${results.length} PASS ===`);
await browser.close(); await server.close(); process.exit(pass === results.length ? 0 : 1);
