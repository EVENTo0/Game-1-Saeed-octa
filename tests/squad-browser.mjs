// 1.7 in a real browser: the squad, one-button orders, and the replay.
import { chromium, devices } from 'playwright';
import { createServer } from 'vite';
const OUT = process.env.OCTAFALL_SHOTS ?? 'tests/screenshots';
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' }); await server.listen();
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=swiftshader'] });
const page = await (await browser.newContext({ ...devices['Pixel 5 landscape'], deviceScaleFactor: 1 })).newPage();
const errors = [], results = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const ok = (n, p, i = '') => { results.push(!!p); console.log(`${p ? 'PASS' : 'FAIL'}  ${n}${i ? ` — ${typeof i === 'string' ? i : JSON.stringify(i)}` : ''}`); };
const ev = (f, a) => page.evaluate(f, a); const shot = async (n) => { await page.waitForTimeout(450); await page.screenshot({ path: `${OUT}/squad-${n}.png` }); };
try {
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`); await page.waitForFunction(() => globalThis.OCTAFALL);
  await ev(() => { const S = OCTAFALL; S.profile.data.storySeen = S.profile.data.tutorialDone = true; S.goMenu(); }); await page.waitForTimeout(400);
  await page.locator('[data-mode=squad]').tap();
  const fits = await ev(() => ['#btn-play', '#btn-rally', '#btn-settings', '#lang-en', '#mode-pick', '#squad-card', '#drop-auto'].filter((s) => { const r = document.querySelector(s).getBoundingClientRect(), box = document.querySelector('.lobby-side').getBoundingClientRect(); return r.top < 0 || r.bottom > Math.min(innerHeight, s === '#drop-auto' ? box.bottom : 999) || r.width < 20; }));
  ok('six modes and the squad card fit a short phone', !fits.length, fits.join()); await shot('lobby');
  await page.waitForTimeout(350); await page.locator('#btn-play').tap(); await page.waitForTimeout(300);
  const drop = await ev(() => { const g = OCTAFALL.game, real = g.update.bind(g); globalThis.live = real; g.update = () => {}; globalThis.step = (s, o = {}, each) => { for (let t = 0; t < s; t += 1 / 30) { real(1 / 30, { moveX: 0, moveZ: 0, lookDX: 0, lookDY: 0, ...o }); if (each?.() === false) break; } }; g.freezeBots = true; g.storm.at = Infinity; g._guardAt = Infinity;
    step(120, {}, () => g.duo.ready.length < 3); const p = g.player.pos, at = g.duo.crew.map((u) => +Math.hypot(u.mate.pos.x - p.x, u.mate.pos.z - p.z).toFixed(1)); let gap = 99; g.duo.fighters.forEach((a, i, l) => l.slice(i + 1).forEach((b) => { gap = Math.min(gap, Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z)); })); return { ready: g.duo.ready.length, at, gap: +gap.toFixed(1), mode: g.stats.mode }; });
  ok('four land together, each on their own spot', drop.ready === 3 && drop.at.every((d) => d < 16) && drop.gap > 0.9 && drop.mode === 'squad', drop);
  const foes = await ev(() => { const g = OCTAFALL.game; return [0, 1, 2].map((k) => { const t = g.bots.filter((b) => b.team === `s${k}`), l = t[0].spawn; return Math.max(...t.map((b) => Math.hypot(b.spawn.x - l.x, b.spawn.z - l.z))); }); });
  ok('the rivals are three squads of three', foes.every((d) => d > 0 && d < 16), foes.map((d) => +d.toFixed(1)));

  await ev(() => { const g = OCTAFALL.game, P = g.player; P.pos.x = 75; P.pos.z = 20; P.pos.y = 0; P.yaw = 0; P.pitch = 0; g.bots.forEach((b, i) => { b.pos.x = -200; b.pos.z = -200 + i * 4; }); g.duo.crew.forEach((u) => u._landBeside()); g.setAtmosphere('day'); step(3); }); await shot('together');
  const go = await ev(() => { const g = OCTAFALL.game, P = g.player; P.pitch = -0.06; step(0.1); const btn = !document.getElementById('btn-ping').classList.contains('ctx-off'); step(1 / 30, { ping: true }); const c = g.duo.command && { ...g.duo.command }; const mark = g.orderMark.root.visible; step(9); const near = g.duo.fighters.map((m) => +Math.hypot(m.pos.x - c.x, m.pos.z - c.z).toFixed(1)); return { btn, kind: c?.kind, away: Math.round(Math.hypot(c.x - P.pos.x, c.z - P.pos.z)), near, mark }; });
  ok('the pin on a place sends all three there', go.kind === 'go' && go.away > 8 && go.near.every((d) => d < 7) && go.mark, go); await shot('go');
  const back = await ev(() => { const g = OCTAFALL.game, P = g.player; P.pitch = -1.1; step(0.1); step(1 / 30, { ping: true }); const none = g.duo.command === null; P.pitch = 0; step(9); return { none, near: g.duo.fighters.map((m) => +Math.hypot(m.pos.x - P.pos.x, m.pos.z - P.pos.z).toFixed(1)) }; });
  ok('the pin at his feet brings them back', back.none && back.near.every((d) => d < 8), back);
  const focus = await ev(() => { const g = OCTAFALL.game, P = g.player, a = g.bots[0], b = g.bots[3]; P.pos.y = 0; a.pos.x = P.pos.x - 5; a.pos.z = P.pos.z - 14; b.pos.x = P.pos.x + 4; b.pos.z = P.pos.z - 26; g.aimAt(b.chest); step(1 / 30); g.aimAt(b.chest); step(1 / 30, { ping: true }); const kind = g.duo.command?.kind, right = g.duo.command?.bot === b; step(0.9); const on = g.duo.fighters.filter((m) => m.rival === b).length; step(6); return { kind, right, on, fell: !b.alive, other: a.alive }; });
  ok('the pin on a rival turns every gun on him', focus.kind === 'focus' && focus.right && focus.on >= 2 && focus.fell, focus);

  const save = await ev(() => { const g = OCTAFALL.game, P = g.player; g.bots.forEach((b) => { b.pos.x = -200; b.pos.z = -200; }); step(2); g.duo.command = null; g.octaRun._protect = 0; P.takeDamage(999); g._lose(); let n = 0; step(14, {}, () => { n++; return P.downed; }); const hp = P.health.value; const u = g.duo.crew[1]; P.pos.x += 18; u.mate.health.damage(999); u.mateDown(null); step(16, {}, () => u.friend.active); return { hp, up: !P.downed, seconds: +(n / 30).toFixed(1), pal: u.up, revives: g.stats.revives }; });
  ok('the nearest one revives Saeed, and they revive each other', save.up && save.hp >= 40 && save.pal && save.revives === 2, save);
  const lone = await ev(() => { const g = OCTAFALL.game, P = g.player; const [m, h, s] = g.duo.crew; s.mate.pos.x += 40; for (const u of [m, h]) { u.mate.health.damage(999); u.mateDown(null); u.friend.left = 0.05; } P.pos.x += 40; step(0.3); const out = [m.out, h.out]; g.octaRun._protect = 0; P.takeDamage(999); g._lose(); const still = g.state, d = P.downed; s.mate.health.damage(999); s.mateDown(null); step(0.2); return { out, still, d, end: g.state }; });
  ok('while one stands there is hope; when all are down it is over', lone.out.every(Boolean) && lone.still === 'playing' && lone.d && lone.end === 'lost', lone);

  const sim = await ev(() => { const g = OCTAFALL.game, out = [], keep = g.render; g.render = () => {}; g.freezeBots = false; for (let n = 0; n < 4; n++) { g.startMatch({ mode: 'squad', ground: true, map: n >= 2 ? 'isle' : 'desert', drop: n >= 2 ? null : { x: [-40, 20][n], z: [40, 90][n] } }); const P = g.player; let t = 0, bad = false; while (g.state === 'playing' && t < 420) { let best = null, bd = 55; for (const b of g.bots) { const d = Math.hypot(b.pos.x - P.pos.x, b.pos.z - P.pos.z); if (b.alive && b.visibleToPlayer && d < bd) { bd = d; best = b; } } const i = {}; if (best && P.canAct) { g.aimAt(best.chest); P.yaw += Math.sin(t * 7) * 0.03; i.fire = true; i.moveX = Math.sin(t * 2); } else { const c = g.zone.targetCenter; P.yaw = Math.atan2(-(c.x - P.pos.x), -(c.z - P.pos.z)) + Math.sin(t * 0.7) * 0.8; i.moveZ = 1; i.run = true; } step(0.1, i); t += 0.1; if (g.duo.crew.some((u) => !Number.isFinite(u.mate.pos.x))) bad = true; } out.push({ end: g.state, t: Math.round(t), mine: P.kills, place: g.aliveBots + 1, bad }); g.tape.stop(); } g.render = keep; return out; });
  ok('whole squad matches play to the end on both islands', sim.every((m) => m.end !== 'playing' && !m.bad), sim);

  // ---- the replay, through the real loop ----
  await ev(() => { const g = OCTAFALL.game; OCTAFALL.goMenu(); OCTAFALL.settings.set('mode', 'fall'); OCTAFALL.settings.set('map', 'desert'); OCTAFALL.startMatch(); g.startMatch({ ground: true, drop: { x: 75, z: 20 }, map: 'desert' }); g.setAtmosphere('day'); g.freezeBots = true; const b = g.bots[0]; b.pos.x = 77; b.pos.z = 8; b.yaw = Math.PI; b.foe = g.player; step(2.5); for (const o of g.bots.slice(1)) { o.health.damage(999); g._onBotDeath(o, 'zone'); } g.aimAt(b.chest); step(0.1); g.aimAt(b.chest); b.health.value = 5; const w = g.player.inventory.weapon; w.cooldown = 0; w.mag = 30; g._fireHeld = false; step(1 / 30, { fire: true }); globalThis.won = g.state; globalThis.wasAt = JSON.stringify([g.player.pos, b.pos]); g.update = live; });
  const began = await page.waitForFunction(() => OCTAFALL.game.replay, null, { timeout: 20000 }).then(() => true, () => false); await page.waitForTimeout(900); await shot('replay');
  const mid = await ev(() => ({ won: globalThis.won, tag: !document.getElementById('replay-tag').classList.contains('hidden'), early: document.getElementById('victory').classList.contains('hidden') }));
  ok('the winning shot plays again, with the results held back', began && mid.won === 'won' && mid.tag && mid.early, mid);
  await page.locator('#replay-skip').tap();
  const after = await page.waitForFunction(() => !document.getElementById('victory').classList.contains('hidden'), null, { timeout: 20000 }).then(() => true, () => false);
  ok('skip goes on to the results, everyone where they were', after && await ev(() => JSON.stringify([OCTAFALL.game.player.pos, OCTAFALL.game.bots[0].pos]) === wasAt && !OCTAFALL.game.replay && document.getElementById('replay-tag').classList.contains('hidden')));
  ok('no script errors', errors.length === 0, errors.slice(0, 2).join(' | '));
} catch (e) { ok('run completed', false, e.message.split('\n')[0]); }
const pass = results.filter(Boolean).length; console.log(`\n=== SQUAD: ${pass}/${results.length} PASS ===`);
await browser.close(); await server.close(); process.exit(pass === results.length ? 0 : 1);
