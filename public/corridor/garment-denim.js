// Raw denim with metal buttons, a twill lining and small sewn trims.
import * as THREE from './vendor/three.module.js';
import { loadTexture, swaying } from './garment-assets.js?v=20261223-r19';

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

function withCloth(material, hang, { rawDenim = false, metal = false } = {}) {
  return swaying(material, hang, {
    key: `denim-${rawDenim ? 1 : 0}${metal ? 1 : 0}`,
    fragmentHead: TONE,
    fragment: source => source
      // Unwashed denim photographs lighter than it looks; only plain dark cloth is deepened.
      .replace('#include <map_fragment>', `#include <map_fragment>${rawDenim ? `
  diffuseColor.rgb *= mix(vec3(0.813, 0.689, 0.464), vec3(1.0), smoothstep(0.08, 0.3, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))));` : ''}${metal ? FINISHES : ''}`)
      .replace('#include <opaque_fragment>', `
  ${rawDenim ? 'float lit = dot(outgoingLight, vec3(1.0)) / max(dot(diffuseColor.rgb, vec3(1.0)), 0.003);' : ''}
  float shade = vAo * mix(0.55, 1.0, vAo);
  outgoingLight = garmentTone(outgoingLight * shade)${rawDenim ? ' + DENIM_BLOOM * lit * shade' : ''};
#include <opaque_fragment>`),
  });
}

export async function loadOutfit({ src, size, anisotropy, ball }) {
  const [color, normal, trim, trimNormal, lining] = await Promise.all([
    loadTexture(`${src}/color${size}.webp`, { srgb: true, anisotropy }),
    loadTexture(`${src}/normal${size}.webp`, { anisotropy }),
    loadTexture(`${src}/trim${size}.webp`, { srgb: true, anisotropy }),
    loadTexture(`${src}/trim-normal.webp`),
    loadTexture(`${src}/lining.webp`, { srgb: true, repeat: true }),
  ]);
  const up = new THREE.Vector2(1, -1);
  return {
    textures: [color, normal, trim, trimNormal, lining],
    dress: hang => ({
      cloth: withCloth(new THREE.MeshLambertMaterial({ map: color, normalMap: normal, normalScale: up }), hang, { rawDenim: true }),
      lining: withCloth(new THREE.MeshLambertMaterial({ map: lining, color: new THREE.Color(0.86, 0.9, 0.87) }), hang),
      metal: withCloth(new THREE.MeshMatcapMaterial({ map: trim, normalMap: trimNormal, normalScale: up, matcap: ball }), hang, { metal: true }),
      trim: withCloth(new THREE.MeshLambertMaterial({ map: trim, side: THREE.DoubleSide }), hang),
    }),
  };
}
