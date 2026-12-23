/**
 * Time of day. Each preset drives the sky shader, the sun, the ambient fill,
 * the fog and how strongly windows and lanterns glow. Night here is a bright
 * blue hour on purpose: a rival must stay readable at 60 m on a phone.
 */
export const ATMOSPHERES = {
  dusk: {
    sun: [0.62, 0.26, 0.4], sunColor: 0xffd8b8, sunIntensity: 2.6,
    zenith: 0x2b2f86, mid: 0x9a6bb0, horizon: 0xffb08a, ground: 0x8f7a80,
    sky: 1.15, haze: 1.5, stars: 0.55, aurora: 0,
    hemiSky: 0xb0b4ff, hemiGround: 0xa9a0b4, hemi: 1.7, env: 1.0,
    cloud: 0xffb9a0, mountain: 0xd79bb0, glow: 0.85,
  },
  night: {
    sun: [-0.42, 0.62, 0.35], sunColor: 0xa9c2ff, sunIntensity: 1.9,
    zenith: 0x070b2e, mid: 0x1d2c6e, horizon: 0x3f63a4, ground: 0x2a3560,
    sky: 1.0, haze: 0.25, stars: 1, aurora: 1,
    hemiSky: 0x9db4ff, hemiGround: 0x8c8cc4, hemi: 3.0, env: 1.8,
    cloud: 0x5a6ca8, mountain: 0x5c6fae, glow: 1.25,
  },
  day: {
    sun: [0.52, 0.46, 0.34], sunColor: 0xffe6c2, sunIntensity: 3.2,
    zenith: 0x3179cb, mid: 0x7ac9ee, horizon: 0xffd597, ground: 0xb5936a,
    sky: 1.45, haze: 1, stars: 0, aurora: 0,
    hemiSky: 0xbfd8ff, hemiGround: 0xc9a97c, hemi: 0.9, env: 1.15,
    cloud: 0xffffff, mountain: 0xffffff, glow: 0,
  },
};
export const ATMOSPHERE_IDS = Object.keys(ATMOSPHERES);

/** 'auto' rotates so two matches in a row never look the same. */
export function nextAtmosphere(choice, previous, rng = Math.random) {
  if (ATMOSPHERES[choice]) return choice;
  if (!previous) return 'dusk';                       // first impression
  const rest = ATMOSPHERE_IDS.filter((id) => id !== previous);
  return rest[Math.floor(rng() * rest.length)];
}
