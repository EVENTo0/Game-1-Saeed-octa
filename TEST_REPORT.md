# SAEED ROYALE Web 3.4.0 | Review record

20 December 2026 · Al Dhafra Rally, Tower Call and the Oasis mission

The web base is `EVENTo0/Game-1-Saeed-octa` at `7e996505e420ded8644439755f811ff88ebecb9d`. The saved 3.3.0 source bundle passed all 224 entries in its checksum manifest. This review brings those web changes forward, reconciles the earlier Oasis work, and adds the local replay and timing features. The separate Unity project is outside this review.

## Reproduce

Run `npm ci` with Node 24, then `npx playwright install chromium` and `npm run verify:game`. The production smoke suite serves the built site on loopback port 4173. The standalone suites open the single HTML in a fresh offline Chromium context. Each assertion must pass. Use the current PR checks and run log for the outcome on a given revision.

| Command | Coverage |
| --- | --- |
| `npm test` | Simulation, movement, bots, geometry, storage compatibility, replay timing and performance aggregation |
| `npm run smoke` | Production WebGL, first launch, touch and keyboard controls, matches, combat, first person, survival results, recovery |
| `npm run smoke:tower` | Short landscape, trailer, crystal route, story choice, night finish, seasonal progress and persistent companion colour |
| `npm run smoke:oasis` | Story framing, reduced motion, unassisted flight and landing, isolated automatic pickup and handoff reward, RTL/LTR, local timing |
| `npm run smoke:rally` | Qualification, pause, steering, stage switching, record persistence, ghost toggle, split delta, report download and reset |
| `npm run smoke:touch` | Two real browser touch contacts for simultaneous steering and turbo on Mirfa |

## Local evidence before review

- 195 of 195 unit tests passed in 16 files. On the shared runner, two workers and a 30-second test timeout avoided CPU contention during browser rendering.
- The Vite web and standalone builds completed with a chunk-size advisory. The tested standalone SHA-256 is `59a1f2e9f416255a1fdb5ec3a99d6770ba5c48d4ea0494534354ce2f6cb85593`.
- The driver followed the visible guide. It cleared 8/8 at Liwa in 26.96 s, 12/12 at Mirfa in 29.88 s and 14/14 at Midnight Fort in 38.50 s. These times are simulation results. The tests run under SwiftShader with `SAEED_SOFTWARE=1`, reduced WebGL resolution and mobile CSS viewports.
- The guided landing uses normal flight. The reward fixture then isolates the inventory by stopping bot movement and placing the player near the pot and on the north side of the well. The extra medkit southeast of Mansour is ordinary loot. The fixture avoids picking it up so the reward can be checked exactly.
- Both npm web audits and the legacy packaging verifier passed during this review. The software-rendered runs do not establish sustained frame rate, touch latency, thermal behaviour, or app-store readiness.

## Hardware follow-up

Test 15 minutes each on Honor X9d and iPhone. Verify multi-touch steering while boosting, the pause/resume path after switching apps, the map limits, audio return and a saved ghost after relaunch. Capture separate performance reports for rally and battle from Settings. Verify downloaded JSON and permissions in the actual mobile browser. Test native wrappers separately before signing.

The historical production report is preserved at [TEST_REPORT_LEGACY.md](docs/TEST_REPORT_LEGACY.md).
