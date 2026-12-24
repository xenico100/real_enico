// A garment modelled from its product photos, hung in the corridor in place of the flat cutout.
// Loaded on demand by scene.js; any failure here leaves the photo cutout in place.
import * as THREE from './vendor/three.module.js';
import { loadGeometry, metalBall, nextFrame } from './garment-assets.js?v=20261223-r19';

const RAIL_Y = 1.632;   // metres in the source model: the point the hanger swings from
const RIGID_Y = 1.5;    // cloth above this line follows the hanger rigidly
// Each cloth brings its own textures and shading, downloaded only with a garment made of it.
const OUTFITS = {
  denim: () => import('./garment-denim.js?v=20261223-r19'),
  corduroy: () => import('./garment-corduroy.js?v=20261223-r19'),
};
const IDLE_BEFORE_FRONT = 3.5;
const PHYSICS_STEP = 1 / 90;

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
    else if (s.held) s.vyaw *= Math.exp(-9 * dt); // a hand that stops moving lets the cloth hang straight again
    else { s.vyaw *= Math.exp(-2.1 * dt); s.yaw += s.vyaw * dt; }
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

/* ---------- one set of lights for every garment: another lamp would make each material compile again ---------- */
let stage = null;
function lightStage(scene) {
  if (stage) return stage;
  const lights = buildLights(), sky = new THREE.HemisphereLight(0xf4f6ff, 0x8a8c94, 1.5);
  scene.add(lights, sky);
  stage = { lights, ball: metalBall() };
  return stage;
}

/**
 * Resolves once everything is on the GPU, so revealing a garment does not drop a frame.
 * `hang(height)` makes one garment; all of them share the downloaded geometry and textures.
 * `lights` is one rig for all garments: turn it the way the garment nearest the visitor faces.
 */
export async function loadGarment({ src, cloth, scene, camera, renderer, small, reduceMotion }) {
  const { lights, ball } = lightStage(scene);
  const anisotropy = Math.min(small ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
  const [{ head, parts }, { textures, dress }] = await Promise.all([
    loadGeometry(`${src}/geometry.bin`),
    OUTFITS[cloth]().then(outfit => outfit.loadOutfit({ src, size: small ? '-small' : '', anisotropy, ball })),
  ]);
  const rail = head.rail ?? RAIL_Y, rigid = head.rigid ?? RIGID_Y;

  function hang(height) {
    const flex = { uLag: { value: new THREE.Vector2() }, uArm: { value: new THREE.Vector2() }, uTwist: { value: 0 } };
    const materials = dress({ flex, rigid, drop: rigid - head.lo[1] });
    const group = new THREE.Group(), swing = new THREE.Group(), turn = new THREE.Group(), body = new THREE.Group();
    body.position.y = -rail;
    // A part drawn in two passes has two materials, in drawing order.
    const meshes = parts.flatMap(({ name, geometry }) => [materials[name]].flat().map(material => new THREE.Mesh(geometry, material)));
    body.add(...meshes);
    turn.add(body);
    if (head.shoulder) turn.add(...buildHanger(head.shoulder, new THREE.MeshMatcapMaterial({ color: 0xc9ced6, matcap: ball })));
    swing.add(turn);
    group.add(swing);
    const scale = height / (head.hi[1] - head.lo[1]);
    group.scale.setScalar(scale);
    const waiting = [...meshes];
    waiting.forEach(mesh => { mesh.visible = false; });
    return {
      group,
      meshes,
      /** Shows one more part; true once the garment is whole. The first drawing of a part is slow, so each gets its own frame. */
      reveal() {
        const next = waiting.shift();
        if (next) next.visible = true;
        return waiting.length === 0;
      },
      width: (head.hi[0] - head.lo[0]) * scale,
      height,
      depth: (head.hi[2] - head.lo[2]) * scale,
      hook: (rail - head.hi[1]) * scale, // swing point above the top of the cloth
      ...createMotion(swing, turn, flex, reduceMotion),
    };
  }

  for (const texture of [...textures, ball]) {
    await nextFrame();
    renderer.initTexture(texture);
  }
  // Every later garment of this cloth reuses these programs.
  const compiled = [];
  for (const mesh of hang(1).meshes) {
    await nextFrame();
    mesh.visible = true;
    compiled.push(renderer.compileAsync(mesh, camera, scene));
  }
  await Promise.all(compiled);
  return { lights, hang };
}
