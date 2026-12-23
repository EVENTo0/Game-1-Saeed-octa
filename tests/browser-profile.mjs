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
