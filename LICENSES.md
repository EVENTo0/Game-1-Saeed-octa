# LICENSES

## Project

**SAEED ROYALE — سعيد رويال** © EVENTO Project Development.
All game code, design, characters, weapon designs, names and UI in this
repository are original work created for this project.

---

## Third-party dependencies

| Package | Version | License | Used for | Ships in the build? |
|---|---|---|---|---|
| [three.js](https://github.com/mrdoob/three.js) | 0.180.0 | MIT | 3D rendering, math, WebGL abstraction | **Yes** (runtime) |
| [Vite](https://github.com/vitejs/vite) | 7.3.8 | MIT | Dev server, production bundler | No (dev only) |
| [Vitest](https://github.com/vitest-dev/vitest) | 5.1.2 | MIT | Unit tests | No (dev only) |
| [Playwright](https://github.com/microsoft/playwright) | 1.63.0 | Apache-2.0 | End-to-end browser smoke test | No (dev only) |

The standalone web game ships three.js. Vite embeds the MIT notice from
`node_modules/three/LICENSE` in the HTML head. The separate source archive
also includes native wrappers using Capacitor 8.7.1 (MIT) and its notice in
`docs/Capacitor-LICENSE.txt`. Review native dependencies before store builds.

> Copyright © 2010-2025 three.js authors — MIT License

`mergeGeometries` is imported from `three/examples/jsm/utils/BufferGeometryUtils.js`,
which ships inside the three.js package under the same MIT license.

---

## Assets

**There are no external asset files in this project.** No downloaded models,
textures, sprites, fonts, sound files or music. This was a deliberate choice: it
keeps the build tiny, keeps loading fast, and leaves nothing to license.

This still holds after the graphics pass. The game now uses physically based
rendering with albedo and normal maps on every surface, but **those maps are
generated in code at load time** (`src/world/textures.js`) rather than shipped
as files. Same for the sky and its environment map (`src/world/sky.js`).

| Asset type | How it is produced | Provenance |
|---|---|---|
| Characters (Saeed, the five bots, OCTA, Uncle Mansour) | Built at runtime from three.js primitives in `src/player/characters.js` | Original |
| Weapons (OCTA-AR, DESERT CLAW, SAEED-50, OCTA BLADE) | Built at runtime from primitives in `src/weapons/weaponModels.js` | Original designs and names |
| Map (village, oasis, hill, outpost, props) | Generated from data in `src/world/mapData.js` | Original |
| VFX (muzzle flash, tracers, impacts) | Pooled primitive meshes in `src/combat/effects.js` | Original |
| All audio (shots, hits, reload, pickup, heal, zone warning, victory, defeat) | Synthesised live with WebAudio oscillators and noise buffers in `src/audio/audio.js` | Original — no sample files |
| Surface textures (sand, mud brick, concrete, rock, wood, cloth, armour) | Value-noise/fbm height fields generated at load in `src/world/textures.js`; normal maps derived from the same height fields | Original — no texture files |
| Sky and environment lighting | Gradient + sun-disc shader in `src/world/sky.js`, baked to an environment map at startup | Original — no HDRI files |
| Fonts | System font stack (`Noto Kufi Arabic`, `Segoe UI`, `Tahoma`, system-ui). Nothing is downloaded; whichever the device already has is used. | N/A |
| Icons | Unicode characters and one emoji (🐙) rendered by the device font | N/A |

### If art is added later

Anything dropped into a future `public/assets/` folder must be added to this file
with its source and license before it is committed. Prefer CC0 / CC-BY sources
(Kenney, Poly Pizza, OpenGameArt, Freesound, Poly Haven) and record the
attribution here.

Note for whoever does this: three.js ships example textures in its GitHub
repository, and they are easy to reach. They carry **mixed and often unstated
licensing** and were deliberately not used. For a commercial product, use a
source whose licence is explicit per file.

---

## Genre reference statement

SAEED ROYALE is a third-person mobile battle-royale-genre game. No code, art,
audio, maps, characters, names, branding, UI or proprietary mechanics were taken
from PUBG, PUBG Mobile, or any other commercial title. The genre is a reference;
every asset and system here was written from scratch for EVENTO.
