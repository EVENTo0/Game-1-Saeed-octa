// 1.3 in a real browser: training range, sandstorm, ranks.
import { chromium, devices } from 'playwright';
import { createServer } from 'vite';
const OUT = process.env.OCTAFALL_SHOTS ?? 'tests/screenshots';
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' }); await server.listen();
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=swiftshader'] });
const page = await (await browser.newContext({ ...devices['Pixel 5 landscape'], deviceScaleFactor: 1 })).newPage();
const errors = [], results = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const ok = (n, p, i = '') => { results.push(!!p); console.log(`${p ? 'PASS' : 'FAIL'}  ${n}${i ? ` — ${typeof i === 'string' ? i : JSON.stringify(i)}` : ''}`); };
const ev = (f, a) => page.evaluate(f, a); const shot = async (n) => { await page.waitForTimeout(400); await page.screenshot({ path: `${OUT}/s13-${n}.png` }); };
try {
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`); await page.waitForFunction(() => globalThis.OCTAFALL);
  await ev(() => { const S = OCTAFALL; S.profile.data.storySeen = S.profile.data.tutorialDone = true; S.goMenu(); }); await page.waitForTimeout(400);
  await page.locator('[data-mode=range]').tap();
  ok('four modes fit, and the range explains itself', await page.isVisible('#range-card') && !(await page.isVisible('#drop-card')) && await ev(() => { const b = document.getElementById('mode-pick').getBoundingClientRect(); return [...document.querySelectorAll('#mode-pick button')].every((x) => x.scrollWidth <= x.clientWidth + 1 && x.getBoundingClientRect().right <= b.right + 1 && x.getBoundingClientRect().left >= b.left - 1) && b.height < 50; }));
  ok('the lobby shows a rank', (await page.textContent('#lv-rank')).includes('رمل'), await page.textContent('#lv-rank'));
  await shot('lobby'); await page.waitForTimeout(350); await page.locator('#btn-play').tap(); await page.waitForTimeout(500);
  const r = await ev(() => { const g = OCTAFALL.game, real = g.update.bind(g); g.update = () => {}; globalThis.step = (s, o = {}, each) => { for (let t = 0; t < s; t += 1 / 30) { real(1 / 30, { moveX: 0, moveZ: 0, lookDX: 0, lookDY: 0, ...o }); each?.(); } };
    step(1); const P = g.player, up = g.bots.filter((b) => b.alive);
    const d = up.map((b) => Math.round(Math.hypot(b.pos.x - P.pos.x, b.pos.z - P.pos.z)));
    const seen = up.map((b) => { g.aimAt(b.chest); return Math.abs(g.aimDistance() - Math.hypot(b.pos.x - P.pos.x, b.pos.z - P.pos.z)) < 2; });
    const hp = P.health.value; step(5); return { d, seen, hurt: hp - P.health.value, guns: g.loot.remaining, plane: P.inPlane, state: g.state }; });
  ok('five targets at known distances, all in plain view, none shooting', r.d.every((d, i) => Math.abs(d - [9, 18, 30, 45, 62][i]) <= 1) && r.seen.every(Boolean) && r.hurt === 0 && r.guns === 5 && !r.plane, r);
  await ev(() => { const g = OCTAFALL.game; g.player.pitch = 0; g.player.yaw = 0; step(0.3); }); await shot('range');
  const back = await ev(() => { const g = OCTAFALL.game, b = g.bots[1], n = g.loot.remaining; g._damageBot(b, 999, b.chest, 'OCTA_AR', 'head'); const fell = !b.alive; step(2); g.player.inventory.weapon.reserve = 0; step(0.1); const again = b.alive; g.bots.slice(0, 5).forEach((x) => g._damageBot(x, 999)); step(1 / 30);
    return { fell, again, state: g.state, noDrops: g.loot.remaining === n, ammo: g.player.inventory.weapon.reserve, chip: document.getElementById('enemy-count').textContent }; });
  ok('targets stand back up, ammunition never runs out, and it cannot be won', back.fell && back.again && back.state === 'playing' && back.noDrops && back.ammo > 0, back);
  ok('practice leaves the record alone', await ev(() => { const m = OCTAFALL.profile.data.matches; OCTAFALL.goMenu(); return OCTAFALL.profile.data.matches === m && m === 0; }));

  const storm = await ev(() => { const g = OCTAFALL.game; OCTAFALL.startMatch(); g.startMatch({ ground: true, drop: { x: -40, z: 40 } }); g.setAtmosphere('day'); g.freezeBots = true; const all = g.aliveBots; g.storm.at = 9; step(2); const clear = g.scene.fog.far, hue = g.scene.fog.color.getHex(); step(16);
    return { all, clear, far: Math.round(g.scene.fog.far), sight: g.bots[0].sight, dome: g.stormView.color && g.storm.k, hue }; });
  ok('the storm closes in for everyone', storm.all === 9 && storm.far < 60 && storm.clear > 150 && storm.sight < 0.6, storm);
  await shot('storm');
  const after = await ev(() => { const g = OCTAFALL.game; step(40); return { far: g.scene.fog.far, hue: g.scene.fog.color.getHex(), sight: g.bots[0].sight }; });
  ok('and leaves the sky as it found it', after.far === storm.clear && after.hue === storm.hue && after.sight === 1, after);
  const win = await ev(() => { const g = OCTAFALL.game; g.bots.forEach((b) => g._damageBot(b, 999)); step(3); return { rank: OCTAFALL.profile.data.rank, row: document.querySelector('#win-xp .rank-row')?.textContent }; });
  ok('a win climbs the ladder, on the results screen too', win.rank === 74 && win.row?.includes('+74'), win);
  ok('no script errors', errors.length === 0, errors.slice(0, 2).join(' | '));
} catch (e) { ok('run completed', false, e.message.split('\n')[0]); }
const pass = results.filter(Boolean).length; console.log(`\n=== 1.3: ${pass}/${results.length} PASS ===`);
await browser.close(); await server.close(); process.exit(pass === results.length ? 0 : 1);
