// What every 3D garment is made of: its packed geometry, its textures and the way it sways.
import * as THREE from './vendor/three.module.js';

export const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
const UNPACK_MS_PER_FRAME = 4;

// Optional per-vertex data: [shader attribute, values per vertex, their type].
const EXTRA = {
  tangent: ['tangent', 4, Int8Array], // along the pattern grain, so ribs follow the cut of each panel
  atlas: ['aAtlas', 2, Uint16Array],  // place in the map of folds
  tint: ['aTint', 4, Uint8Array],     // colour, and gloss in the last value
};

/* ---------- geometry: gzip of [u32 header size][JSON header][delta-coded byte planes] ---------- */
export async function loadGeometry(url) {
  const response = await fetch(url, { priority: 'low' });
  if (!response.ok || !response.body) throw new Error(`Garment geometry ${response.status}`);
  const bytes = new Uint8Array(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const headSize = new DataView(bytes.buffer).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + headSize)));
  let at = 4 + headSize;
  const words = count => {
    const out = new Uint16Array(count);
    for (let i = 0, value = 0; i < count; i++) {
      const z = bytes[at + i] | (bytes[at + count + i] << 8);
      value = (value + ((z >>> 1) ^ -(z & 1))) & 0xffff;
      out[i] = value;
    }
    at += count * 2;
    return out;
  };
  const small = count => {
    const out = new Uint8Array(count);
    for (let i = 0, value = 0; i < count; i++) out[i] = value = (value + bytes[at + i]) & 255;
    at += count;
    return out;
  };
  let since = performance.now();
  /** Spreads one unpacked plane over an interleaved array, pausing for the next frame when this one has had its share. */
  const weave = async (plane, target, width, c, start = 0, scale = 1) => {
    for (let i = 0; i < plane.length; i++) target[i * width + c] = start + plane[i] * scale;
    if (performance.now() - since < UNPACK_MS_PER_FRAME) return;
    await nextFrame();
    since = performance.now();
  };
  // One generous sphere for all parts, with room for the sway added in the vertex shader.
  const reach = new THREE.Vector3(...head.hi).sub(new THREE.Vector3(...head.lo)).multiplyScalar(0.5);
  const sphere = new THREE.Sphere(new THREE.Vector3(...head.lo).add(reach), reach.length() * 1.15);
  const parts = [];
  for (const { name, verts, indices, uv: [uvStart, uvSpan] = head.uv, extra = [] } of head.parts) {
    const position = new Float32Array(verts * 3), uv = new Float32Array(verts * 2), normal = new Int8Array(verts * 4);
    for (let c = 0; c < 3; c++) await weave(words(verts), position, 3, c, head.lo[c], head.span / 65535);
    // Textures are uploaded unflipped, so V runs from the top.
    await weave(words(verts), uv, 2, 0, uvStart, uvSpan / 65535);
    await weave(words(verts), uv, 2, 1, 1 - uvStart, -uvSpan / 65535);
    for (let c = 0; c < 3; c++) await weave(small(verts), normal, 4, c);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setAttribute('aAo', new THREE.BufferAttribute(small(verts), 1, true));
    for (const kind of extra) {
      const [attribute, width, Values] = EXTRA[kind];
      const data = new Values(verts * width);
      for (let c = 0; c < width; c++) await weave(Values === Uint16Array ? words(verts) : small(verts), data, width, c);
      geometry.setAttribute(attribute, new THREE.BufferAttribute(data, width, true));
    }
    geometry.setIndex(new THREE.BufferAttribute(words(indices), 1));
    geometry.boundingSphere = sphere;
    parts.push({ name, geometry });
  }
  return { head, parts };
}

async function fetchImage(url) {
  const response = await fetch(url, { priority: 'low' });
  if (!response.ok) throw new Error(`Garment texture ${response.status}`);
  return response.blob();
}

async function toTexture(image, area, { srgb = false, repeat = false, anisotropy = 4 } = {}) {
  // Decoded off the main thread, in the exact layout the GPU takes, so the upload converts nothing.
  const bitmap = await createImageBitmap(image, ...area, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const texture = new THREE.Texture(bitmap);
  texture.flipY = false;
  texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.anisotropy = anisotropy;
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

export const loadTexture = async (url, options) => toTexture(await fetchImage(url), [], options);

/** One download holding several textures; each area is [x, y, width, height] in px. */
export async function loadTextures(url, areas, options) {
  const image = await fetchImage(url);
  return Promise.all(areas.map(area => toTexture(image, area, options)));
}

/** A painted metal ball: reflections for metal and leather without a reflection pass. */
export function metalBall() {
  const ball = document.createElement('canvas');
  ball.width = ball.height = 128;
  // Drawn by the CPU: a GPU canvas here stalls the corridor for about 150 ms while it starts up.
  const context = ball.getContext('2d', { willReadFrequently: true });
  const base = context.createLinearGradient(0, 0, 0, 128);
  [[0, '#e9ebee'], [0.36, '#a9adb4'], [0.52, '#5c6068'], [0.72, '#84888f'], [1, '#33363b']].forEach(stop => base.addColorStop(...stop));
  context.fillStyle = base;
  context.fillRect(0, 0, 128, 128);
  [[40, 34, 30, 0.95], [100, 58, 18, 0.55]].forEach(([x, y, radius, alpha]) => {
    const glow = context.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(0, `rgba(255,255,255,${alpha})`);
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = glow;
    context.fillRect(0, 0, 128, 128);
  });
  const texture = new THREE.CanvasTexture(ball);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Lets a material sway with its garment and passes the baked occlusion on as `vAo`.
 * `hang` is { flex, rigid, drop }: the moving uniforms, the height above which cloth stays still, and the cloth's length below it.
 */
export function swaying(material, { flex, rigid, drop }, { key, uniforms = {}, vertexHead = '', vertexBody = '', fragmentHead = '', fragment }) {
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, flex, uniforms, { uHang: { value: new THREE.Vector2(rigid, drop) } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aAo; varying float vAo;
uniform vec2 uLag; uniform vec2 uArm; uniform float uTwist; uniform vec2 uHang;${vertexHead}
vec3 swayed(vec3 p){
  float w = clamp((uHang.x - p.y) / uHang.y, 0.0, 1.15);
  float a = uTwist * w, c = cos(a), s = sin(a);
  float arm = smoothstep(0.17, 0.29, abs(p.x)) * w * w;
  p.xz = mat2(c, -s, s, c) * p.xz + uLag * w * w + uArm * arm;
  return p;
}`)
      .replace('#include <begin_vertex>', `vec3 transformed = swayed(position); vAo = aAo;${vertexBody}`);
    shader.fragmentShader = fragment(shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vAo;${fragmentHead}`));
  };
  material.customProgramCacheKey = () => `garment-${key}`;
  return material;
}
