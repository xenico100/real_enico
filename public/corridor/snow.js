// Seasonal snow in the corridor: one draw call, moved entirely on the GPU, never picked by clicks.
import * as THREE from './vendor/three.module.js';

// Snow falls until the end of 27 February 2027, Korean time.
export const SNOW_UNTIL = Date.parse('2027-02-28T00:00:00+09:00');
const FADE_IN_SECONDS = 2.5;
// The box of falling snow that travels with the visitor, in metres: across, height, along the corridor.
const BOX = new THREE.Vector3(13, 9, 46);
const AHEAD = 17;          // how far in front of the camera the box is centred
const FALL_SPEED = 0.55;   // metres per second, before each flake's own variation

const vertexShader = /* glsl */`
uniform float uTime;
uniform float uScale;
uniform float uPixelRatio;
uniform vec3 uCenter;
uniform vec3 uBox;
attribute vec4 seed;   // xyz: start position in the box, w: 0..1 per flake
varying float vCrystal;
varying float vDetail;
varying float vSize;
varying float vAlpha;
varying vec2 vTurn;
varying float vTilt;
#include <fog_pars_vertex>
float pick(float n) { return fract(sin(seed.w * 91.7 + n * 47.3) * 4375.85); }
void main() {
  float weight = pick(1.0), pace = pick(2.0), phase = pick(3.0) * 6.2832;
  vCrystal = step(0.86, pick(4.0));
  vec3 p = seed.xyz * uBox;
  // Bigger flakes fall faster; crystals drift down slowly. Two swings of different length keep paths from repeating.
  p.y -= uTime * ${FALL_SPEED.toFixed(2)} * mix(0.6 + 0.8 * weight, 0.55 + 0.25 * weight, vCrystal);
  p.x += sin(uTime * (0.35 + 0.4 * pace) + phase) * 0.4 + sin(uTime * 0.9 + phase * 2.0) * 0.09;
  p.z += cos(uTime * (0.25 + 0.3 * pace) + phase) * 0.3;
  // Wrap around the box that follows the camera, so the snow never runs out. Flakes fade at its sides instead of popping.
  vec3 inBox = mod(p - uCenter + 0.5 * uBox, uBox) / uBox - 0.5;
  vec3 side = 1.0 - smoothstep(0.44, 0.5, abs(inBox));
  vec4 mvPosition = modelViewMatrix * vec4(inBox * uBox + uCenter, 1.0);
  float metres = mix(mix(0.03, 0.095, weight * weight * weight), mix(0.13, 0.23, weight), vCrystal);
  float real = metres * uScale / max(0.05, -mvPosition.z);
  // Far flakes keep a drawable size and turn fainter instead, so they do not flicker from pixel to pixel.
  float smallest = 2.2 * uPixelRatio, largest = mix(13.0, 34.0, vCrystal) * uPixelRatio;
  vSize = clamp(real, smallest, largest);
  float lens = smoothstep(0.5, 1.6, real / largest);
  vAlpha = side.x * side.y * side.z * clamp(real / smallest, 0.3, 1.0) * (1.0 - 0.6 * lens);
  // A crystal is only drawn as one where there are enough pixels for its arms.
  vDetail = vCrystal * smoothstep(10.0, 13.0, vSize);
  float turn = phase + uTime * (pace - 0.5) * 0.9;
  vTurn = vec2(cos(turn), sin(turn));
  vTilt = mix(0.55, 1.0, abs(cos(uTime * (0.2 + 0.3 * pace) + phase)));
  gl_PointSize = vSize;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const fragmentShader = /* glsl */`
uniform float uOpacity;
uniform vec3 uLight;
uniform vec3 uShade;
uniform vec3 uLine;
varying float vCrystal;
varying float vDetail;
varying float vSize;
varying float vAlpha;
varying vec2 vTurn;
varying float vTilt;
#include <fog_pars_fragment>
float toSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
// Coverage of a six-armed crystal. Its lines never get thinner than a pixel, so they stay whole.
float crystal(vec2 q) {
  q = vec2(q.x * vTurn.x - q.y * vTurn.y, q.x * vTurn.y + q.y * vTurn.x);
  float a = abs(mod(atan(q.y, q.x) + 0.5236, 1.0472) - 0.5236);
  vec2 p = length(q) * vec2(cos(a), sin(a));
  float d = toSegment(p, vec2(0.0), vec2(0.88, 0.0));
  // The side twigs grow out only once the gaps between them can be seen.
  float twig = smoothstep(11.0, 17.0, vSize);
  d = min(d, toSegment(p, vec2(0.36, 0.0), vec2(0.36, 0.0) + twig * vec2(0.14, 0.24)));
  d = min(d, toSegment(p, vec2(0.60, 0.0), vec2(0.60, 0.0) + twig * vec2(0.11, 0.19)));
  float pixel = 2.0 / vSize, thick = max(0.032, 0.55 * pixel);
  return 1.0 - smoothstep(thick - 0.5 * pixel, thick + pixel, d);
}
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  // A distant crystal shrinks to a soft flake inside its larger square.
  float r = length(q) / mix(1.0, 0.5, vCrystal);
  float soft = r < 1.0 ? (1.0 - r * r) * (1.0 - r * r) : 0.0;
  // Lit from the upper left: the shaded side is what shows a white flake against white walls.
  vec3 color = mix(uLight, uShade, smoothstep(-1.1, 0.7, dot(q, vec2(0.5, 0.75))));
  float alpha = min(1.0, soft * 1.4);
  if (vDetail > 0.0) {
    float drawn = crystal(vec2(q.x / vTilt, q.y));
    alpha = mix(alpha, drawn, vDetail);
    color = mix(color, uLine, vDetail);
  }
  alpha *= vAlpha * uOpacity;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(color, alpha);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export function snowIsInSeason(now = Date.now()) {
  return now < SNOW_UNTIL;
}

/** Builds the snow; call update() every frame and dispose() to take it away. */
export async function createSnow({ scene, camera, renderer, small }) {
  const count = small ? 1100 : 2200;
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    seeds.set([Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5, Math.random()], i * 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 4));
  // Positions come from the shader; a fixed bound keeps three.js from culling or measuring the cloud.
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);

  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 },
      uScale: { value: 1 },
      uPixelRatio: { value: 1 },
      uOpacity: { value: 0 },
      uCenter: { value: new THREE.Vector3() },
      uBox: { value: BOX.clone() },
      uLight: { value: new THREE.Color(0xd5dce7) },
      uShade: { value: new THREE.Color(0x98a3b5) },
      uLine: { value: new THREE.Color(0x7f8a9c) },
    }]),
    vertexShader, fragmentShader,
    transparent: true, depthWrite: false, fog: true,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 10;
  points.raycast = () => {};   // flakes never catch a click meant for a garment

  // Compile off the critical path so adding the snow does not stall a frame.
  await renderer.compileAsync(points, camera, scene);
  scene.add(points);

  const forward = new THREE.Vector3();
  let age = 0;
  return {
    update(dt) {
      age += dt;
      const u = material.uniforms;
      u.uTime.value = age;
      u.uOpacity.value = Math.min(1, age / FADE_IN_SECONDS);
      // Point sizes are in metres: scale them by the drawing height in pixels and the lens.
      const height = renderer.domElement.height;
      u.uScale.value = height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
      u.uPixelRatio.value = renderer.getPixelRatio();
      camera.getWorldDirection(forward);
      u.uCenter.value.copy(camera.position).addScaledVector(forward, AHEAD);
    },
    dispose() {
      scene.remove(points);
      geometry.dispose();
      material.dispose();
    },
  };
}
