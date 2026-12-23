/**
 * Physically-flavoured desert sky.
 *
 * Two jobs: it is what you see above the horizon, and it is what LIGHTS the
 * scene. The same dome is rendered into an environment map (PMREM), so every
 * PBR surface picks up warm bounce from the sand and cool light from the zenith
 * instead of a flat ambient term. That single step is most of the difference
 * between "toy" and "outdoors".
 */
import * as THREE from 'three';

const VERT = /* glsl */`
  varying vec3 vWorld;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FRAG = /* glsl */`
  varying vec3 vWorld;
  uniform vec3 uSun;
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uMid;
  uniform vec3 uGround;
  uniform float uHaze;
  uniform float uIntensity;
  uniform float uStars;
  uniform float uAurora;
  uniform float uTime;
  uniform vec3 uGlow;

  float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }

  void main() {
    vec3 dir = normalize(vWorld-cameraPosition);
    float h = dir.y;

    // Three-stop gradient. Going straight from a warm horizon to a blue zenith
    // passes through magenta, which is why a two-stop desert sky always looks
    // like a bad sunset; the pale mid stop is what keeps it midday.
    float t = clamp(h * 1.35 + 0.06, 0.0, 1.0);
    vec3 sky = t < 0.45
      ? mix(uHorizon, uMid, smoothstep(0.0, 0.45, t))
      : mix(uMid, uZenith, smoothstep(0.45, 1.0, t));

    // Warm scatter piled up around the sun. Kept tight and pale — a broad warm
    // term over blue reads as magenta, which is the classic "wrong sunset" look.
    float sunDot = max(dot(dir, normalize(uSun)), 0.0);
    sky += uGlow * pow(sunDot, 22.0) * 0.30 * uHaze;
    sky += uGlow * pow(sunDot, 180.0) * 1.4;

    // the sun itself
    float disc = smoothstep(0.9993, 0.9997, sunDot);
    sky = mix(sky, uGlow * 1.9, disc);

    // stars: one per cell of a grid on the dome, twinkling, thinning to the horizon
    if (uStars > 0.0 && h > 0.02) {
      vec3 cell = floor(dir * 90.0);
      float r = hash(cell);
      vec3 c = (cell + 0.5) / 90.0;
      float d = length(dir - normalize(c)) * 90.0;
      float s = step(0.972, r) * (1.0 - smoothstep(0.0, 0.42, d));
      sky += vec3(0.9, 0.95, 1.0) * s * uStars * smoothstep(0.02, 0.35, h) * (0.65 + 0.35 * sin(uTime * 2.0 + r * 900.0)) * 1.6;
    }
    // aurora: two soft curtains, teal into violet
    if (uAurora > 0.0) {
      float a = atan(dir.z, dir.x);
      float w = 0.30 + 0.07 * sin(a * 3.0 + uTime * 0.05) + 0.03 * sin(a * 9.0 - uTime * 0.11);
      float band = smoothstep(w - 0.02, w + 0.03, h) * (1.0 - smoothstep(w, w + 0.34, h));
      float ray = 0.6 + 0.4 * sin(a * 46.0 + sin(a * 11.0 + uTime * 0.2) * 3.0);
      sky += mix(vec3(0.10, 0.85, 0.70), vec3(0.45, 0.20, 0.95), clamp((h - w) * 3.2, 0.0, 1.0)) * band * ray * 0.34 * uAurora * (0.55 + 0.45 * sin(a + 1.2));
    }

    // dusty ground bounce below the horizon so the env map is not black
    float below = 1.0-smoothstep(-0.18, 0.02, h);
    sky = mix(sky, uGround, below);

    // The sky is a light source, not a painted backdrop: it has to be well
    // above mid grey or ACES tone mapping crushes it to dusk.
    gl_FragColor = vec4(sky * uIntensity, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createSky({ sunDirection = new THREE.Vector3(0.45, 0.62, 0.3) } = {}) {
  const uniforms = {
    uSun: { value: sunDirection.clone().normalize() },
    uZenith: { value: new THREE.Color(0x3179cb) },
    uHorizon: { value: new THREE.Color(0xffd597) },
    uMid: { value: new THREE.Color(0x7ac9ee) },
    uGround: { value: new THREE.Color(0xb5936a) },
    uHaze: { value: 1.0 },
    uIntensity: { value: 1.45 },
    uStars: { value: 0 }, uAurora: { value: 0 }, uTime: { value: 0 },
    uGlow: { value: new THREE.Color(0xffeccb) },
  };
  const geometry = new THREE.SphereGeometry(1, 32, 16);
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG,
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: true,
  });
  const mesh = new THREE.Mesh(geometry, material);
  // Must sit INSIDE the camera's far plane or it gets clipped away, which
  // leaves a black band across the horizon.
  mesh.scale.setScalar(340);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;

  return {
    mesh,
    uniforms,
    /** Switch time of day (see atmosphere.js). */
    apply(a) {
      uniforms.uSun.value.set(...a.sun).normalize();
      uniforms.uZenith.value.set(a.zenith); uniforms.uMid.value.set(a.mid);
      uniforms.uHorizon.value.set(a.horizon); uniforms.uGround.value.set(a.ground);
      uniforms.uGlow.value.set(a.sunColor);
      uniforms.uHaze.value = a.haze; uniforms.uIntensity.value = a.sky;
      uniforms.uStars.value = a.stars; uniforms.uAurora.value = a.aurora;
    },
    /** Colour the fog so distant geometry dissolves into the actual horizon. */
    horizonColor() {
      return new THREE.Color().copy(uniforms.uHorizon.value);
    },
    /** Render the dome into an environment map for image-based lighting. */
    buildEnvironment(renderer) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      const scene = new THREE.Scene();
      const clone = new THREE.Mesh(geometry, material);
      clone.scale.setScalar(1);
      scene.add(clone);
      const target = pmrem.fromScene(scene, 0.04);
      pmrem.dispose();
      return target.texture;
    },
    dispose() { geometry.dispose(); material.dispose(); },
  };
}
