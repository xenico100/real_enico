// A dark corduroy parka: ribbed cotton, quilted lining, embossed leather, webbing, zips, metal snaps and a fur trim.
import * as THREE from './vendor/three.module.js';
import { loadTexture, loadTextures, swaying } from './garment-assets.js?v=20261224-r20';

// Where each material sits on the trim sheet, in px. Each is cut out as its own texture so that it can repeat.
const SHEET = {
  quilt: [0, 0, 256, 320], snake: [0, 320, 256, 256], emblem: [256, 0, 384, 384], label: [256, 384, 192, 128],
  zip: [448, 384, 128, 128], zipP: [576, 384, 128, 128], web: [640, 0, 128, 64],
};
const TINT_HEAD = '\nattribute vec4 aTint; varying vec4 vTint;';
const TINT_BODY = ' vTint = vec4(pow(aTint.rgb, vec3(2.2)), aTint.a);';
const CAVITY = 'float cavity = vAo * mix(0.45, 1.0, vAo);';

// The folds map holds creases (rg) and the brushed light and dark of the pile (b), both taken from the product photos.
// Cotton pile has no gloss, but it scatters light at the turning edge of a fold.
const corduroy = (maps, hang) => swaying(
  new THREE.MeshLambertMaterial({ map: maps.cord, normalMap: maps.cordNormal, color: new THREE.Color(0.0172, 0.0262, 0.0430) }), hang, {
    key: 'corduroy',
    uniforms: { uFolds: { value: maps.folds } },
    vertexHead: '\nattribute vec2 aAtlas; varying vec2 vAtlas;',
    vertexBody: ' vAtlas = aAtlas;',
    fragmentHead: '\nvarying vec2 vAtlas; uniform sampler2D uFolds;',
    fragment: source => source
      .replace('#include <normal_fragment_maps>', `vec4 folds = texture2D(uFolds, vAtlas);
#include <normal_fragment_maps>
  vec2 slope = (folds.xy * 2.0 - 1.0) * 1.75;
  vec3 tilt = tbn[0] * slope.x + tbn[1] * slope.y, foldNormal = normalize(tbn[2] + tilt);
  normal = normalize(normal + tilt);`)
      .replace('#include <opaque_fragment>', `${CAVITY}
  outgoingLight += diffuseColor.rgb * 2.0 * pow(1.0 - saturate(dot(foldNormal, normalize(vViewPosition))), 2.5) * (0.55 + 0.45 * foldNormal.y);
  outgoingLight *= cavity * folds.b * 2.2;
  float lit = outgoingLight.g;
  outgoingLight = mix(outgoingLight, lit * vec3(0.93, 1.0, 1.12), lit / (lit + 0.025));
#include <opaque_fragment>`),
  });

const trim = (maps, name, ball, hang, options = {}) => swaying(
  new THREE.MeshLambertMaterial({ map: maps[name], normalMap: maps[`${name}Normal`], ...options }), hang, {
    key: options.transparent ? 'trim-cutout' : 'trim',
    uniforms: { uBall: { value: ball } },
    vertexHead: TINT_HEAD,
    vertexBody: TINT_BODY,
    fragmentHead: '\nvarying vec4 vTint; uniform sampler2D uBall;',
    fragment: source => source
      .replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb *= vTint.rgb;')
      .replace('#include <opaque_fragment>', `${CAVITY}
  vec3 toEye = normalize(vViewPosition), side = normalize(vec3(toEye.z, 0.0, -toEye.x));
  vec3 gleam = texture2D(uBall, vec2(dot(side, normal), dot(cross(toEye, side), normal)) * 0.495 + 0.5).rgb;
  outgoingLight = (outgoingLight + gleam * gleam * gleam * vTint.a * 0.16) * cavity;
#include <opaque_fragment>`),
  });

const metal = (ball, hang) => swaying(new THREE.MeshMatcapMaterial({ matcap: ball }), hang, {
  key: 'tinted-metal',
  vertexHead: TINT_HEAD,
  vertexBody: TINT_BODY,
  fragmentHead: '\nvarying vec4 vTint;',
  fragment: source => source.replace('#include <map_fragment>', 'diffuseColor.rgb *= vTint.rgb * 1.8;')
    .replace('#include <opaque_fragment>', `${CAVITY} outgoingLight *= cavity;\n#include <opaque_fragment>`),
});

// Tufts are lit as one soft volume rather than card by card. The occlusion channel carries their root-to-tip tone.
// Solid hair is drawn first, then its tips once more, blended, so that single hairs fade out.
const SOLID_FUR = {
  alphaTest: 0.42, alphaToCoverage: true,
  // Coverage uses the alpha; the canvas itself must stay opaque.
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
};
const FUR_TIPS = { alphaTest: 0.02, transparent: true, depthWrite: false };
const fur = (maps, hang, look) => swaying(new THREE.MeshLambertMaterial({
  map: maps.fur, color: new THREE.Color().setRGB(126 / 255, 126 / 255, 130 / 255, THREE.SRGBColorSpace), side: THREE.DoubleSide, forceSinglePass: true, ...look,
}), hang, {
  key: look.transparent ? 'fur-tips' : 'fur',
  fragment: source => source
    .replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb *= vAo * 1.41;')
    .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(vNormal * 0.42 + vec3(0.0, 0.24, 0.76));'),
});

export async function loadOutfit({ src, size, anisotropy, ball }) {
  const names = Object.keys(SHEET), areas = Object.values(SHEET);
  const [cord, cordNormal, folds, tufts, trims, trimNormals] = await Promise.all([
    loadTexture(`${src}/cord${size}.webp`, { srgb: true, repeat: true, anisotropy }),
    loadTexture(`${src}/cord-normal${size}.webp`, { repeat: true, anisotropy }),
    loadTexture(`${src}/folds${size}.webp`, { anisotropy }),
    loadTexture(`${src}/fur.webp`, { srgb: true }),
    loadTextures(`${src}/trim.webp`, areas, { srgb: true, repeat: true }),
    loadTextures(`${src}/trim-normal.webp`, areas, { repeat: true }),
  ]);
  const maps = { cord, cordNormal, folds, fur: tufts };
  names.forEach((name, i) => { maps[name] = trims[i]; maps[`${name}Normal`] = trimNormals[i]; });
  return {
    textures: Object.values(maps),
    dress: hang => ({
      cloth: corduroy(maps, hang),
      ...Object.fromEntries(['quilt', 'snake', 'web', 'zip', 'zipP', 'label'].map(name => [name, trim(maps, name, ball, hang)])),
      emblem: trim(maps, 'emblem', ball, hang, { transparent: true, polygonOffset: true, polygonOffsetFactor: -1 }),
      metal: metal(ball, hang),
      fur: [fur(maps, hang, SOLID_FUR), fur(maps, hang, FUR_TIPS)],
    }),
  };
}
