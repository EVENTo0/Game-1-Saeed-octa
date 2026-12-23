# Changelog

## 1.0.0 · When Stars Fall

First release of **OCTAFALL — هبوط أوكتا** as its own game. It starts from
SAEED ROYALE 3.4.0 (`d5afcbc`), whose history is in
[docs/CHANGELOG_SAEED_ROYALE.md](docs/CHANGELOG_SAEED_ROYALE.md). It has its own
name, crest, look, version line and saves: progress in one game does not touch
the other.

- **OCTA's powers.** Bring one into a match from the lobby. It charges over
  time and by fighting.
  - Pulse reveals rivals through walls, on screen and on the minimap.
  - Shield is a bubble that soaks damage before armour. The storm ignores it.
  - Leap flings Saeed along his stick, high enough for low roofs.
- **Starfall.** Stars drop inside the zone with a marked landing point and a
  shockwave. The first to touch one, player or rival, takes it. For Saeed it
  heals, fully charges OCTA and raises the power a level, up to three.
- **Clash.** Three minutes in the Old Town with respawns. First to 15, or the
  top score at time. Rivals path round the buildings to find a fight.
- **Time of day.** Dusk, a blue-hour night with stars and an aurora, and day.
  Windows and door lanterns light up after sunset. Rotates, or fix it in
  Settings.
- **Music.** A generative score in Hijaz that brings in percussion when a
  fight starts, with its own volume.
- **Look.** Indigo and starlight palette, new splash art, and a rebuilt lobby
  with mode and power pickers.
- **Story.** Panels 2 and 3 now tell how the stars fell and OCTA woke.
- **Fixes carried over from the base**
  - Rivals that ran out of ammunition followed you round with an empty gun for
    the rest of the match. They now find more after a few seconds.
  - Tents, awnings and sandbags rendered almost black.
- **Tests.** 23 new unit tests and a 21-check browser suite
  (`npm run smoke:octafall`).
