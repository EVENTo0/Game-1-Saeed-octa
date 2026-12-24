// 1.4 in a real browser: the Sand Guardian, start to finish.
import { chromium, devices } from 'playwright';
import { createServer } from 'vite';
const OUT = process.env.OCTAFALL_SHOTS ?? 'tests/screenshots';
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' }); await server.listen();
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=swiftshader'] });
const page = await (await browser.newContext({ ...devices['Pixel 5 landscape'], deviceScaleFactor: 1 })).newPage();
const errors = [], results = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const ok = (n, p, i = '') => { results.push(!!p); console.log(`${p ? 'PASS' : 'FAIL'}  ${n}${i ? ` — ${typeof i === 'string' ? i : JSON.stringify(i)}` : ''}`); };
const ev = (f, a) => page.evaluate(f, a); const shot = async (n) => { await page.waitForTimeout(400); await page.screenshot({ path: `${OUT}/guard-${n}.png` }); };
try {
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`); await page.waitForFunction(() => globalThis.OCTAFALL);
  const born = await ev(() => { const S = OCTAFALL, g = S.game; S.profile.data.storySeen = S.profile.data.tutorialDone = true; S.goMenu(); S.startMatch(); const real = g.update.bind(g); g.update = () => {};
    globalThis.step = (s, o = {}, each) => { for (let t = 0; t < s; t += 1 / 30) { real(1 / 30, { moveX: 0, moveZ: 0, lookDX: 0, lookDY: 0, ...o }); if (each?.() === false) break; } };
    g.startMatch({ ground: true, drop: { x: -40, z: 40 } }); g.setAtmosphere('day'); g.freezeBots = true; g.guardAwakeInTests = true; g.storm.at = Infinity; const before = g.guardian.state; g._guardAt = 1; step(2);
    const G = g.guardian; return { before, state: G.state, inZone: !g.zone.isOutside(G.pos.x, G.pos.z), clear: g.octaRun.isClear(G.pos.x, G.pos.z, 2), far: Math.round(Math.hypot(G.pos.x - g.player.pos.x, G.pos.z - g.player.pos.z)) }; });
  ok('it appears asleep, in the zone, on open ground, away from Saeed', born.before === 'absent' && born.state === 'asleep' && born.inZone && born.clear && born.far >= 32, born);
  await ev(() => { const g = OCTAFALL.game, G = g.guardian, P = g.player; globalThis.stand = (d) => { P.pos.x = G.pos.x; P.pos.z = G.pos.z - d; P.pos.y = 0; P.yaw = Math.PI; P.pitch = 0.12; P.vel = { x: 0, y: 0, z: 0 }; P.health.revive(100); }; stand(15); step(0.4); });
  await shot('asleep');
  const wake = await ev(() => { const g = OCTAFALL.game, G = g.guardian, w = g.player.inventory.weapon; g.shotSpread = () => 0; const fire = () => { w.mag = 30; w.cooldown = 0; g._fireHeld = false; g.aimAt(G.core); step(1 / 30); g.aimAt(G.core); const h = G.health.value; g._tryFire(); return +(h - G.health.value).toFixed(1); };
    globalThis.fire = fire; const first = fire(); step(0.8); return { first, awake: G.awake, bar: !document.getElementById('boss').classList.contains('hidden') }; });
  ok('a shot wakes it', wake.first > 0 && wake.awake, wake);
  const slam = await ev(() => { const g = OCTAFALL.game, G = g.guardian, P = g.player; let blown = 0; stand(4); step(6, {}, () => { stand(4); return !(G.state === 'slam' && G.t > 0.6); }); const seen = g.guardianView.root.visible && !!G.mark; return { seen, state: G.state, r: G.mark?.r, blown }; });
  await shot('slam');
  ok('the slam is announced on the ground', slam.seen && slam.state === 'slam', slam);
  const blow = await ev(() => { const g = OCTAFALL.game, G = g.guardian, P = g.player; const hp = P.health.value; step(1.2, {}, () => G.state === 'slam'); step(0.05); const hurt = hp - P.health.value; const open = G.state;
    // the next one: jump as it lands
    P.health.revive(100); step(8, {}, () => { if (G.state !== 'slam') stand(4); return G.state !== 'slam'; }); step(2, {}, () => { const jump = G.t > 0.95; return !jump; }); const h2 = P.health.value; step(1 / 30, { jump: true }); step(0.35); return { hurt: Math.round(hurt), open, jumped: Math.round(h2 - P.health.value) }; });
  ok('standing in it hurts; jumping clears it', blow.hurt >= 25 && blow.open === 'rest' && blow.jumped === 0, blow);
  const heart = await ev(() => { const g = OCTAFALL.game, G = g.guardian; stand(12); step(0.2); G.state = 'walk'; G.t = 0; const calm = fire(); G.state = 'rest'; G.t = 0; G.rest = 3; const open = fire(); return { calm, open }; });
  ok('its heart takes more, most of all while it recovers', heart.calm > 30 && heart.open > heart.calm, heart);
  await ev(() => { const g = OCTAFALL.game; stand(9); step(0.4); }); await shot('fight');
  const end = await ev(() => { const g = OCTAFALL.game, G = g.guardian, n = g.loot.remaining, stars = g.octaRun.power.stars; let shots = 0; while (G.alive && shots < 80) { stand(12); G.state = 'walk'; G.t = 0; fire(); shots++; }
    const got = g.loot.items.slice(-6).map((i) => [i.type, i.level]); step(1); return { shots, more: g.loot.remaining - n, got, star: g.octaRun.power.stars - stars, stat: g.stats.guardian, state: g.state }; });
  await shot('down');
  ok('it falls, and leaves level III guns, supplies and a star', end.shots < 60 && end.more >= 5 && end.got[0][1] === 3 && end.star === 1 && end.stat === 1 && end.state === 'playing', end);
  const modes = await ev(() => { const g = OCTAFALL.game, out = {}; for (const mode of ['clash', 'range']) { g.startMatch({ mode }); g._protect; step(1); out[mode] = g.guardian.state + g._guardAt; } g.startMatch({ mode: 'duo', ground: true }); out.duo = g._guardAt; return out; });
  ok('only The Fall and Duo have one', modes.clash === 'absentInfinity' && modes.range === 'absentInfinity' && modes.duo === 55, modes);
  const live = await ev(() => { const g = OCTAFALL.game; g.freezeBots = false; delete g.shotSpread; g.render = () => {}; g.startMatch({ mode: 'duo', ground: true, drop: { x: -40, z: 40 } }); let bad = false; step(150, {}, () => { const p = g.guardian.pos; if (![p.x, p.z].every(Number.isFinite)) bad = true; g.player.health.revive(100); g.player.downed = false; return g.state === 'playing'; }); return { bad, guard: g.guardian.state, t: Math.round(g.matchTime) }; });
  ok('a live match with it runs clean', !live.bad && live.t > 50, live);
  ok('no script errors', errors.length === 0, errors.slice(0, 2).join(' | '));
} catch (e) { ok('run completed', false, e.message.split('\n')[0]); }
const pass = results.filter(Boolean).length; console.log(`\n=== GUARDIAN: ${pass}/${results.length} PASS ===`);
await browser.close(); await server.close(); process.exit(pass === results.length ? 0 : 1);
