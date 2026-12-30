# CONTROLS — التحكم

## Al Dhafra Rally / رالي الظفرة

Use the left and right touch buttons or A/D and the arrow keys. Hold Space or ↑ for turbo and S or ↓ to brake. Escape pauses or resumes. The track bends automatically. Steer into gates and release on the straight arrow.

After qualifying, retry the same course with Ghost race enabled. Toggle the ghost on the route card or while paused. The car follows actual driving time. Your split at each gate includes the two-second cost for every miss. Saving a faster qualified score replaces the recording for this course only.

وجّه العربة بالأسهم واضغط التيربو بإصبع ثانٍ. بعد التأهّل أعد السباق لمنافسة أفضل مسار لك. من شاشة التوقّف يمكنك إخفاء الظل أو إظهاره. يقارن فرق الزمن نتائج البوابات مع الجزاءات.

## Survival match / البقاء

OCTAFALL is built touch-first. Both input paths write into the *same*
input state, so gameplay code never branches on device type.

---

## 📱 Touch (phone / tablet) — landscape

Buttons are small, translucent and appear only while they can do something.
Every one can be moved, resized and faded in Settings → HUD → Customise layout.

| Control | Action |
|---|---|
| **Stick** (lower left, floats to your thumb) | Move. Push it fully to sprint. |
| **Drag** on open screen at the right | Look |
| **Fire** (right, plus an optional one at the left) | Fire. Drag off it to keep aiming. |
| **Aim** | Toggle aim or scope |
| **OCTA's power** (teal ring, left of the fire button) | The ring fills with charge. Tap when it glows. Stars above it show its level. |
| **Pin** (Duo, Squad) | Orders. On a rival: attack him. On a place: hold it. At your feet: come back |
| **Grenade** | Hold to see the arc, release to throw |
| **Jump** | Jump. At a wall, crate or ledge up to 2.25 m: climb it |
| **Crouch** | Crouch. While sprinting: slide |
| **Reload, med kit** | As shown |
| *(Duo)* **Stand beside Meera** when she is down | Revive her in 3 seconds |
| **Item pill** | Pick up, drive or get out |
| **Second weapon slot** | Swap weapons |

### Reading the HUD in a fight

- **Shots land exactly on the crosshair**, at any range, hip or aimed.
- **Head shots do double damage** with a rifle, more with a scoped gun.
- **Red ticks on the compass are gunfire, white ticks are footsteps.**
- **The crosshair opens and closes with your real shot cone** — it widens while
  you move and while hip firing, and tightens the moment you aim. If it is wide,
  your bullets are going wide.
- **Red arcs around the crosshair point at whoever just shot you.** An arc at
  the bottom means the shot came from behind you.

Design notes:
- Multi-touch is tracked per pointer id — move, look and fire work simultaneously.
- AIM, CROUCH and sprint are **toggles**, not holds, because holding a button
  while also moving and looking needs a third thumb.
- Buttons and the stick use **physical** left/right positions and do **not**
  mirror when the UI switches to Arabic RTL.

---

## 🖥 Desktop (development)

| Key | Action |
|---|---|
| `W` `A` `S` `D` | Move |
| `V` | OCTA's power |
| `X` | Orders (Duo, Squad) |
| `G` (hold) | Aim a grenade, release to throw |
| Mouse | Look (click the canvas once to capture the pointer) |
| `Shift` | Sprint |
| Left Click | Fire |
| Right Click | Aim (hold) |
| `Space` | Jump |
| `C` | Crouch (toggle) |
| `R` | Reload |
| `E` | Interact / pick up |
| `1` / `2` | Weapon slot 1 / 2 |
| `Q` | Cycle weapon |
| `F` or `H` | Use med kit |
| `Esc` | Pause / resume (also releases the mouse) |
| `P` | Toggle the FPS counter |

Losing pointer lock (Esc, alt-tab, switching tabs) pauses the match automatically.

---

## Settings

Main menu → **الإعدادات / SETTINGS**

- **Look sensitivity** — applies to both mouse and touch drag
- **Graphics quality** — LOW (no shadows, 1.0× pixel ratio), MED (default),
  HIGH (2.0× pixel ratio). Drop to LOW if your phone struggles.
- **Volume**
- **Aim assist / مساعدة التصويب** — on by default on touch devices, off on
  desktop (a mouse does not need it). It only pulls when the crosshair is
  already within ~9° of an enemy you can actually see, pulls harder the closer
  you already are, and never snaps. Much weaker when hip firing than when
  aiming down sights. Turn it off here if you would rather aim unaided.
- **Haptics / الاهتزاز** — short vibration when you are hit, land a hit, take
  zone damage, or win. Silently does nothing on devices without support
  (including iOS Safari).

Settings and the language choice persist in `localStorage`.
