# Changelog

## 1.7.0 · Four Against Nine

- **Squad.** A sixth mode. Meera, Hamad and Shamma drop with Saeed, each with
  their own gun, colours and place. The nearest one revives whoever is down,
  and the match is lost only when all four are. The nine rivals land, move and
  fight as three squads of three.
- **One-button orders,** in Duo too. The pin reads where Saeed is looking: a
  rival is everyone's target, a place is somewhere to go and hold, and his own
  feet call them back. X on a keyboard.
- **The winning shot, again.** When Saeed's own shot ends the match it plays
  once more, slowed and from the rival's side, before the results. One tap
  skips it, and Settings turns it off. It keeps a couple of seconds of
  positions, not pictures.
- **The last circle always ends.** With somebody behind a wall and nobody
  moving, a match could wait for ever. Once the zone is small, rivals now find
  a way round to the nearest enemy, in every mode. They also follow a wall
  steadily instead of dithering in front of it.
- **Tests.** 9 new unit tests (301 in all) and a 12-check browser suite
  (`npm run smoke:squad`).

## 1.6.0 · Beacon Isle

- **A second island.** Beacon Isle: 320 m across with the sea on every side.
  A lighthouse whose beam sweeps the whole island at night, a harbour with
  dhows, pearl beds crossed by piers, a sea fort, a wreck, a divers' village
  and Tide Market. Its storm is smaller and quicker, so a match is shorter.
  It opens at night. Pick it above the drop map; every mode but the range
  plays on it, and Uncle Mansour came along.
- **Control.** A fifth mode, on either island. A lit circle moves every 42
  seconds. Alone inside it you earn a point a second; share it and nobody
  does. First to 60 in four minutes, with respawns. Rivals go for the circle.
- **One island in memory at a time.** Changing islands frees the old one
  first. Going back and forth leaves nothing behind on the graphics card.
- **Tests.** 11 new unit tests (292 in all) and a 9-check browser suite
  (`npm run smoke:isle`).

## 1.5.0 · Path of Stars

- **Path of Stars.** Thirty tiers, moved along by the XP of every match. They
  pay out by themselves: outfits, weapon wraps, tracer colours, headwear for
  OCTA, victory poses and pearls. There is no end date.
- **Wardrobe.** Eight new outfits, five wraps, four tracer colours, four hats
  for OCTA (ghutra, captain, oryx horns, star halo) and three victory poses,
  the ayyala among them. One tap tries a thing on, the second wears it or buys
  it with pearls. Something won after it was bought comes back as pearls.
- **Earned, never sold.** No purchase exists anywhere in the game, and nothing
  in the wardrobe changes a match. A test holds that line.
- **Old saves carry over** with their level, outfit, rank and records.
- **Results** keep both buttons on screen on short phones.
- **Tests.** 9 new unit tests (281 in all) and a 12-check browser suite
  (`npm run smoke:wardrobe`).

## 1.4.0 · The Sand Guardian

- **A giant in the desert.** About a minute into The Fall and Duo a stone giant
  appears inside the zone, asleep on a hoard under a beam of light. Wake it by
  coming close or by shooting. It slams the ground and throws boulders, and a
  red ring shows where and when each blow lands. Jump to clear the slam. Its
  glowing heart takes four times what the stone does, and more while it
  recovers from a blow. It goes for rivals too.
- **Worth the risk.** It leaves two level III guns, a level II marksman rifle,
  armour, a med kit and a grenade, and raises OCTA's power for the one who
  fought it. XP and a daily challenge as well.
- **Sharper on phones.** The render scale starts higher (1.4, was 1.25; 1.75 on
  High, now with smoothed edges) and steps down by itself when that costs
  frames.
- **Tests.** 7 new unit tests (272 in all) and a 9-check browser suite
  (`npm run smoke:guardian`).

## 1.3.0 · Through the Storm

- **Training range.** A fourth mode: five targets at 9, 18, 30, 45 and 62 m, two
  of them walking, every gun on the ground, endless ammunition and nobody
  shooting back. The HUD shows the distance under the crosshair and head shots
  over hits. It does not touch the record.
- **Ranks.** Sand, copper, silver, gold, pearl and Octa. Points follow placement
  and eliminations, gains follow the difficulty, and a rank once reached is
  never lost. Shown in the lobby and on the results.
- **Sandstorm.** About six matches in ten in The Fall and Duo. A warning, then
  38 seconds in which nobody, rivals included, sees much past 35 m.
- **Rivals bandage themselves.** Hurt and out of sight for a moment, a rival
  stops and heals, once a match. Finish the fight or lose the advantage.
- **Quieter HUD.** The errand chip shrinks to an icon and a distance after the
  first moments.
- **Tests.** 10 new unit tests (265 in all) and a 9-check browser suite
  (`npm run smoke:season13`).

## 1.2.0 · Every Shot Counts

- **Head shots.** A rival used to be one 1.2 m wide ball around the chest, so
  the head was worth nothing and shots beside the body counted. Rivals now have
  a head, a torso and legs that sit on the drawn model. A rifle head shot does
  double damage, a marksman one is always enough, legs take 80%. Its own sound,
  gold number, kill-feed mark, XP and daily challenge.
- **Guns with character.** Each burst follows a learnable recoil pattern and
  the barrel settles when you let go. Long bursts, running and jumping open the
  shot cone, crouching tightens it, and the crosshair now draws that exact cone.
- **Rivals drop their gear.** Everyone eliminated in The Fall and Duo leaves
  their gun and a supply.
- **Weapon levels.** Find a gun you already carry and it levels up, to III:
  more damage and magazine, faster reload, less recoil. Picked up by itself.
- **Hear the fight.** Shots and footsteps come from their own side, duller from
  behind. The compass shows them too: red for gunfire, white for steps.
- **Automatic smoothness.** If the phone stays under 34 FPS at the lowest render
  scale, the game eases shadows, then drops them, and draws less distance.
  Settings, Graphics. Shadows are also redrawn every other frame for everyone,
  and distant rivals animate at a third of the rate.
- **Effects.** Star-shaped muzzle flash, thin glowing tracers, dust where shots
  land, and the last elimination in slow motion.
- **Tests.** 13 new unit tests (255 in all) and a 10-check browser suite
  (`npm run smoke:gunplay`).

## 1.1.0 · Two Against Nine

- **Shots land on the crosshair.** The chase camera was tilted above the aim,
  so on foot a bullet fired at 30 m landed 2.3 m under the crosshair, and
  3.6 m under it while aiming down sights. This came with the oldest builds
  the game is based on. The middle of the screen and the bullet now share one
  ray (`src/combat/aimRay.js`): 0 px apart from 6 to 60 m, hip and aimed. Aim
  assist and scopes use the same ray. The gun is also held higher, so it
  clears the 1.2 m cover Saeed can see over.
- **Duo.** A third mode: Meera drops with Saeed, follows him, calls out rivals
  he cannot see and fights beside him. At zero health he is knocked down
  instead of out, and she comes to pick him up. Standing by her for three
  seconds revives her too. The match is lost when both are down.
- **Slide and climb**, on the buttons that were already there. Crouch at a
  sprint slides. Jump at a wall, crate or ledge up to 2.25 m climbs it.
- **New bodies.** Knees, elbows and hands; every weapon is held in both hands
  and visible from behind; strides follow ground speed, so feet do not skate.
  Rivals come in helmets, shemaghs and caps. New poses for sliding, climbing,
  skydiving, the canopy, driving and being knocked down. A whole character is
  three draw calls, down from about fifteen.
- **Camera and HUD.** Over the shoulder, with Saeed off the crosshair and OCTA
  out of the lens. The weapon panel is smaller and see-through.
- **The island.** Shutters, sills, carved mashrabiya screens, roof beams, stone
  footings and air conditioners; walls that darken and gather sand near the
  ground; soft contact shadows; real shrubs in place of green boulders.
- **Difficulty.** Easy, normal and hard, in Settings, Controls. It changes how
  rivals aim, react and hurt, never the player's gun.
- **Fixes.** A very fast leap could pass through a wall when the frame rate
  dropped. The performance report button did nothing inside the shared link;
  it now copies the report.
- **Tests.** 22 new unit tests (242 in all) and a 15-check browser suite
  (`npm run smoke:duo`).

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
- **Story.** Panels 2 and 3 now tell how the stars fell and OCTA woke; the
  second plays at night with stars coming down over the island.
- **Fixes carried over from the base**
  - Rivals that ran out of ammunition followed you round with an empty gun for
    the rest of the match. They now find more after a few seconds.
  - Four Fall matches in ten could stall for ever: a rival near the edge of the
    ring stayed in "flee" there and never fired. None of the 200 matches
    simulated on the final values stalled (`npm run balance`).
  - Rivals circled at 26 m without closing in. They now press the attack, and
    aim, damage and reaction were raised to match. The scripted player wins
    54% of matches at low skill (0.35) and 74% at average skill (0.55),
    without using powers, stars or grenades. The harness player now switches
    to the gun that reaches, as people do.
  - Tents, awnings and sandbags rendered almost black.
- **Tests.** 25 new unit tests (220 in all) and a 21-check browser suite
  (`npm run smoke:octafall`).
