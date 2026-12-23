// A garment modelled from its product photos, hung in the corridor in place of the flat cutout.
// Loaded on demand by scene.js; any failure here leaves the photo cutout in place.
import * as THREE from './vendor/three.module.js';

const RAIL_Y = 1.632;   // metres in the source model: the point the hanger swings from
const RIGID_Y = 1.5;    // cloth above this line follows the hanger rigidly
const IDLE_BEFORE_FRONT = 3.5;
const PHYSICS_STEP = 1 / 90;

const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));

/* ---------- geometry: gzip of [u32 header size][JSON header][delta-coded byte planes] ---------- */
async function loadGeometry(url) {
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
  const parts = head.parts.map(({ name, verts, indices }) => {
    const position = new Float32Array(verts * 3), uv = new Float32Array(verts * 2), normal = new Int8Array(verts * 4);
    for (let c = 0; c < 3; c++) words(verts).forEach((v, i) => { position[i * 3 + c] = head.lo[c] + v / 65535 * head.span; });
    // Textures are uploaded unflipped, so V runs from the top.
    for (let c = 0; c < 2; c++) words(verts).forEach((v, i) => { const t = head.uv[0] + v / 65535 * head.uv[1]; uv[i * 2 + c] = c ? 1 - t : t; });
    for (let c = 0; c < 3; c++) small(verts).forEach((v, i) => { normal[i * 4 + c] = v; });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setAttribute('aAo', new THREE.BufferAttribute(small(verts), 1, true));
    geometry.setIndex(new THREE.BufferAttribute(words(indices), 1));
    geometry.computeBoundingSphere();
    geometry.boundingSphere.radius *= 1.15; // room for the sway added in the vertex shader
    return { name, geometry };
  });
  return { head, parts };
}

async function loadTexture(url, { srgb = false, repeat = false, anisotropy = 4 } = {}) {
  const response = await fetch(url, { priority: 'low' });
  if (!response.ok) throw new Error(`Garment texture ${response.status}`);
  // Decoded off the main thread, in the exact layout the GPU takes, so the upload converts nothing.
  const bitmap = await createImageBitmap(await response.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const texture = new THREE.Texture(bitmap);
  texture.flipY = false;
  texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.anisotropy = anisotropy;
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

/* ---------- materials: two lights and a painted metal ball, no shadow or reflection passes ---------- */
function metalBall() {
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

// The corridor renders photos without tone mapping, so the garment applies its own.
const TONE = `
const vec3 DENIM_BLOOM = vec3(0.0034, 0.0034, 0.0035); // the faint grey fuzz of heavy cotton
vec3 garmentTone(vec3 c){
  float low = min(c.r, min(c.g, c.b));
  c -= low < 0.08 ? low - 6.25 * low * low : 0.04;
  float peak = max(c.r, max(c.g, c.b));
  if (peak < 0.76) return c;
  float next = 1.0 - 0.0576 / (peak - 0.52);
  return mix(c * next / peak, vec3(next), 1.0 - 1.0 / (0.15 * (peak - next) + 1.0));
}
`;

// The trim sheet keeps one metal per quarter of its top row: antique buttons, silver caps, aged brass snaps, silver snaps.
// Everything below that row is the silver buckle.
const FINISHES = `
  diffuseColor.rgb *= vMapUv.y > 0.25 || (vMapUv.x > 0.25 && vMapUv.x < 0.5) || vMapUv.x > 0.75 ? vec3(3.6)
    : vMapUv.x < 0.25 ? vec3(1.0) : vec3(1.9, 1.6, 1.2);`;

function withCloth(material, flex, drop, { rawDenim = false, metal = false } = {}) {
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, flex);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aAo; varying float vAo;
uniform vec2 uLag; uniform vec2 uArm; uniform float uTwist;
vec3 swayed(vec3 p){
  float w = clamp((${RIGID_Y.toFixed(3)} - p.y) / ${drop.toFixed(4)}, 0.0, 1.15);
  float a = uTwist * w, c = cos(a), s = sin(a);
  float arm = smoothstep(0.17, 0.29, abs(p.x)) * w * w;
  p.xz = mat2(c, -s, s, c) * p.xz + uLag * w * w + uArm * arm;
  return p;
}`)
      .replace('#include <begin_vertex>', 'vec3 transformed = swayed(position); vAo = aAo;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vAo;${TONE}`)
      // Unwashed denim photographs lighter than it looks; only plain dark cloth is deepened.
      .replace('#include <map_fragment>', `#include <map_fragment>${rawDenim ? `
  diffuseColor.rgb *= mix(vec3(0.813, 0.689, 0.464), vec3(1.0), smoothstep(0.08, 0.3, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))));` : ''}${metal ? FINISHES : ''}`)
      .replace('#include <opaque_fragment>', `
  ${rawDenim ? 'float lit = dot(outgoingLight, vec3(1.0)) / max(dot(diffuseColor.rgb, vec3(1.0)), 0.003);' : ''}
  float shade = vAo * mix(0.55, 1.0, vAo);
  outgoingLight = garmentTone(outgoingLight * shade)${rawDenim ? ' + DENIM_BLOOM * lit * shade' : ''};
#include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `garment-${rawDenim ? 1 : 0}${metal ? 1 : 0}`;
  return material;
}

/* ---------- hanger ---------- */
function buildHanger(shoulder, material) {
  const tube = (points, segments, radius) => new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), segments, radius, 6), material);
  const hook = [[0, 1.528], [0, 1.56], [0.003, 1.588], [0.0115, 1.606]].map(([z, y]) => new THREE.Vector3(0, y - RAIL_Y, z));
  for (let a = -35; a <= 215; a += 25) {
    const r = THREE.MathUtils.degToRad(a);
    hook.push(new THREE.Vector3(0, 0.0149 * Math.sin(r), 0.0149 * Math.cos(r)));
  }
  const arm = shoulder.map(([x, y, z]) => new THREE.Vector3(x, z - 0.0125 - RAIL_Y, -y));
  arm.push(new THREE.Vector3(-0.05, 1.5195 - RAIL_Y, -0.024), new THREE.Vector3(0, 1.529 - RAIL_Y, 0));
  const across = arm.concat(arm.slice(0, -1).reverse().map(v => new THREE.Vector3(-v.x, v.y, v.z)));
  return [tube(hook, 36, 0.0024), tube(across, 44, 0.0045)];
}

/* ---------- motion ---------- */
const spring = (x, v, goal, stiffness, damping, dt) => {
  const next = v + (stiffness * (goal - x) - damping * v) * dt;
  return [x + next * dt, next];
};

function createMotion(swing, turn, flex, reduceMotion) {
  const s = { t: 0, facing: 0, yaw: 0, vyaw: 0, goal: 0, held: false, idle: 0, roll: 0, vroll: 0, twist: 0, vtwist: 0, lag: [0, 0], vlag: [0, 0], arm: [0, 0], varm: [0, 0] };
  const air = reduceMotion ? 0 : 1;
  const front = () => { s.goal = Math.round((s.yaw - s.facing) / (Math.PI * 2)) * Math.PI * 2 + s.facing; };

  function step(dt) {
    s.t += dt;
    const before = s.vyaw;
    if (s.goal !== null) [s.yaw, s.vyaw] = spring(s.yaw, s.vyaw, s.goal, 16, 6.4, dt);
    else if (!s.held) { s.vyaw *= Math.exp(-2.1 * dt); s.yaw += s.vyaw * dt; }
    const push = THREE.MathUtils.clamp((s.vyaw - before) / dt, -60, 60);
    const gust = air * (Math.sin(s.t * 0.83) * 0.6 + Math.sin(s.t * 1.37 + 1.1) * 0.4);
    [s.roll, s.vroll] = spring(s.roll, s.vroll, gust * 0.009 - air * s.vyaw * 0.012, 26, 1.7, dt);
    s.vtwist -= air * push * 0.055 * dt;
    [s.twist, s.vtwist] = spring(s.twist, s.vtwist, -air * s.vyaw * 0.045, 42, 4.2, dt);
    s.twist = THREE.MathUtils.clamp(s.twist, -0.5, 0.5);
    const wx = -s.vroll * 0.05 + gust * 0.005, wz = air * Math.sin(s.t * 0.9 + 2) * 0.005;
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw);
    [wx * c - wz * n, wx * n + wz * c].forEach((goal, i) => {
      [s.lag[i], s.vlag[i]] = spring(s.lag[i], s.vlag[i], goal, 34, 3.4, dt);
      [s.arm[i], s.varm[i]] = spring(s.arm[i], s.varm[i], goal * 1.6, 22, 2.4, dt);
    });
  }

  return {
    /** `facing` is the angle that counts as its front; `keepAngle` stops a turned garment from drifting back there. */
    update(dt, facing, keepAngle) {
      if (dt <= 0) return;
      if (facing !== s.facing) { s.facing = facing; if (s.goal !== null) front(); }
      s.idle = s.held || keepAngle ? 0 : s.idle + dt;
      if (s.goal === null && s.idle > IDLE_BEFORE_FRONT) front();
      const steps = Math.ceil(dt / PHYSICS_STEP);
      for (let i = 0; i < steps; i++) step(dt / steps);
      swing.rotation.z = s.roll;
      turn.rotation.y = s.yaw;
      flex.uLag.value.set(...s.lag);
      flex.uArm.value.set(...s.arm);
      flex.uTwist.value = s.twist;
    },
    grab() { s.held = true; s.goal = null; s.vyaw = 0; },
    drag(angle, dt) {
      s.yaw += angle;
      s.vyaw += (THREE.MathUtils.clamp(angle / Math.max(0.008, dt), -9, 9) - s.vyaw) * 0.45;
    },
    release(still) { s.held = false; s.idle = 0; if (still || reduceMotion) s.vyaw = 0; },
    front,
    /** A gentle half-turn that settles back to the front, so the garment's depth reads at first sight. */
    greet() { if (!reduceMotion && !s.held) { front(); s.vyaw = 6; s.vroll = 0.2; } },
  };
}

/* ---------- lights, fixed to the garment's place in the corridor ---------- */
function buildLights() {
  const rig = new THREE.Group();
  const lamp = (color, intensity, x, y, z) => {
    const light = new THREE.DirectionalLight(color, intensity);
    light.position.set(x, y, z);
    rig.add(light, light.target);
  };
  lamp(0xfffaf2, 3.7, -1.5, 1.55, 2.2);
  lamp(0xeef3ff, 1.5, 2.6, 0.7, 0.7);
  return rig;
}

export function canShowGarment3D() {
  const network = navigator.connection;
  return typeof DecompressionStream === 'function' && typeof createImageBitmap === 'function'
    && !network?.saveData && !/2g/.test(network?.effectiveType || '') && !(navigator.deviceMemory < 2);
}

/**
 * Resolves once everything is on the GPU, so revealing a garment does not drop a frame.
 * `hang(height)` makes one garment; all of them share the downloaded geometry and textures.
 * `lights` is one rig for all: turn it the way the garment nearest the visitor faces.
 */
export async function loadGarment({ src, scene, camera, renderer, small, reduceMotion }) {
  const size = small ? '-small' : '';
  const anisotropy = Math.min(small ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
  const [{ head, parts }, color, normal, trim, trimNormal, lining] = await Promise.all([
    loadGeometry(`${src}/geometry.bin`),
    loadTexture(`${src}/color${size}.webp`, { srgb: true, anisotropy }),
    loadTexture(`${src}/normal${size}.webp`, { anisotropy }),
    loadTexture(`${src}/trim${size}.webp`, { srgb: true, anisotropy }),
    loadTexture(`${src}/trim-normal.webp`),
    loadTexture(`${src}/lining.webp`, { srgb: true, repeat: true }),
  ]);
  const matcap = metalBall();
  const up = new THREE.Vector2(1, -1);
  const drop = RIGID_Y - head.lo[1];

  function hang(height) {
    const flex = { uLag: { value: new THREE.Vector2() }, uArm: { value: new THREE.Vector2() }, uTwist: { value: 0 } };
    const materials = {
      cloth: withCloth(new THREE.MeshLambertMaterial({ map: color, normalMap: normal, normalScale: up }), flex, drop, { rawDenim: true }),
      lining: withCloth(new THREE.MeshLambertMaterial({ map: lining, color: new THREE.Color(0.86, 0.9, 0.87) }), flex, drop),
      metal: withCloth(new THREE.MeshMatcapMaterial({ map: trim, normalMap: trimNormal, normalScale: up, matcap }), flex, drop, { metal: true }),
      trim: withCloth(new THREE.MeshLambertMaterial({ map: trim, side: THREE.DoubleSide }), flex, drop),
    };
    const group = new THREE.Group(), swing = new THREE.Group(), turn = new THREE.Group(), body = new THREE.Group();
    body.position.y = -RAIL_Y;
    parts.forEach(({ name, geometry }) => body.add(new THREE.Mesh(geometry, materials[name])));
    turn.add(body, ...buildHanger(head.shoulder, new THREE.MeshMatcapMaterial({ color: 0xc9ced6, matcap })));
    swing.add(turn);
    group.add(swing);
    const scale = height / (head.hi[1] - head.lo[1]);
    group.scale.setScalar(scale);
    return {
      group,
      width: (head.hi[0] - head.lo[0]) * scale,
      height,
      depth: (head.hi[2] - head.lo[2]) * scale,
      hook: (RAIL_Y - head.hi[1]) * scale, // swing point above the top of the cloth
      ...createMotion(swing, turn, flex, reduceMotion),
    };
  }

  const lights = buildLights();
  const sky = new THREE.HemisphereLight(0xf4f6ff, 0x8a8c94, 1.5);
  scene.add(lights, sky);
  try {
    for (const texture of [color, normal, trim, trimNormal, lining, matcap]) {
      await nextFrame();
      renderer.initTexture(texture);
    }
    await renderer.compileAsync(hang(1).group, camera, scene); // every later garment reuses these programs
  } catch (error) {
    scene.remove(lights, sky);
    throw error;
  }

  return { lights, hang };
}
