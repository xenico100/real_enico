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
uniform vec3 uCenter;
uniform vec3 uBox;
uniform float uMaxSize;
attribute vec4 seed;   // xyz: start position in the box, w: 0..1 per flake
varying float vCrystal;
varying float vSpin;
#include <fog_pars_vertex>
void main() {
  float s = seed.w;
  vec3 p = seed.xyz * uBox;
  p.y -= uTime * ${FALL_SPEED.toFixed(2)} * (0.7 + 0.6 * s);
  p.x += sin(uTime * (0.3 + 0.4 * s) + s * 40.0) * 0.45;
  p.z += cos(uTime * (0.25 + 0.3 * s) + s * 25.0) * 0.3;
  // Wrap around the box that follows the camera, so the snow never runs out.
  p = mod(p - uCenter + 0.5 * uBox, uBox) - 0.5 * uBox + uCenter;
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  vCrystal = step(0.8, s);
  vSpin = s * 6.2832 + uTime * (s - 0.5) * 0.8;
  float size = mix(0.035, 0.07, fract(s * 13.7)) * (1.0 + vCrystal * 1.6);
  // Flakes right at the lens would grow huge: keep them to a few pixels.
  gl_PointSize = min(size * uScale / -mvPosition.z, uMaxSize * (1.0 + vCrystal * 1.5));
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const fragmentShader = /* glsl */`
uniform float uOpacity;
uniform vec3 uDot;
uniform vec3 uLine;
varying float vCrystal;
varying float vSpin;
#include <fog_pars_fragment>
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = length(q);
  if (r > 1.0) discard;
  vec3 color;
  float alpha;
  if (vCrystal > 0.5) {
    // A six-armed crystal drawn in the corridor's own line colour.
    float a = atan(q.y, q.x) + vSpin;
    float arm = abs(sin(3.0 * a)) * r;
    float line = 1.0 - smoothstep(0.05, 0.13, arm);
    float twig = (1.0 - smoothstep(0.04, 0.1, abs(r - 0.55))) * step(abs(sin(3.0 * a)), 0.45);
    alpha = max(line, twig) * (1.0 - smoothstep(0.85, 1.0, r));
    color = uLine;
  } else {
    // A soft, filled flake, a shade darker than the white walls so it can be seen.
    alpha = 1.0 - smoothstep(0.35, 1.0, r);
    color = uDot;
  }
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(color, alpha * uOpacity);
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
      uMaxSize: { value: 8 },
      uOpacity: { value: 0 },
      uCenter: { value: new THREE.Vector3() },
      uBox: { value: BOX.clone() },
      uDot: { value: new THREE.Color(0xb4bbc6) },
      uLine: { value: new THREE.Color(0x8a8e96) },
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
      u.uMaxSize.value = 7 * renderer.getPixelRatio();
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
