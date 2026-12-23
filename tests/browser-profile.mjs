import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
// Resource-limited SwiftShader runners can opt in without changing the build,
// CSS viewport, inputs, simulation clock, game state or test assertions.
export async function configureGraphics(page) {
  if (process.env.SAEED_SOFTWARE !== '1') return;
  await page.addInitScript(() => {
    const key = 'octafall_prefs';
    localStorage.setItem(key,JSON.stringify({...JSON.parse(localStorage.getItem(key) || '{}'), quality:'low'}));
    window.addEventListener('load', () => {
      const game = globalThis.OCTAFALL?.game;
      if (game) {
        game.dynamicResolution = false;
        game.renderer.setPixelRatio(.45);
      }
    }, {once:true});
  });
}

// Opens the shipped single file with the network off. It is answered from disk
// at a fixed address, not opened as file://: Chromium now and then hands a
// file:// page an empty localStorage after a reload (a blank page with no game
// code does it too), which failed the "progress survives reload" checks at random.
export async function openSingleFile(page) {
  const body = readFileSync(resolve('dist-single/octafall.html'), 'utf8');
  const url = 'http://octafall.test/';
  await page.route(url + '**', (route) => (route.request().url() === url
    ? route.fulfill({ contentType: 'text/html; charset=utf-8', body })
    : route.abort()));
  await page.goto(url);
}
