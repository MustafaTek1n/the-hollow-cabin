/** Baked PBR surfaces, and the shader patch that keeps light inside the room it belongs to. */
import * as THREE from 'three';

/** Metres covered by one repeat of each texture. */
export const SURFACES = { floor: 2.1, boards: 2, paper: 2, plaster: 3, stone: 1.7, tile: 1.3, wood: 1.1, fabric: 0.34, metal: 0.7, rug: 0, earth: 3, bark: 1 } as const;
export type Surface = keyof typeof SURFACES;
export type MatKey = Surface | 'plain' | 'gloss' | 'brass' | 'glass' | 'glow';

export const MAX_POINTS = 10, MAX_SPOTS = 8, PORTALS = 2;
/** Shared by every lit material. Boxes are the room each light lives in; portals are its open doorways. */
export const lightMask = {
  hcPMin: { value: Array.from({ length: MAX_POINTS }, () => new THREE.Vector3(-1e4, -1e4, -1e4)) }, hcPMax: { value: Array.from({ length: MAX_POINTS }, () => new THREE.Vector3(1e4, 1e4, 1e4)) },
  hcSMin: { value: Array.from({ length: MAX_SPOTS }, () => new THREE.Vector3(-1e4, -1e4, -1e4)) }, hcSMax: { value: Array.from({ length: MAX_SPOTS }, () => new THREE.Vector3(1e4, 1e4, 1e4)) },
  hcPDoor: { value: Array.from({ length: MAX_POINTS * PORTALS }, () => new THREE.Vector4()) }, hcSDoor: { value: Array.from({ length: MAX_SPOTS * PORTALS }, () => new THREE.Vector4()) },
  hcPPos: { value: Array.from({ length: MAX_POINTS }, () => new THREE.Vector3()) }, hcSPos: { value: Array.from({ length: MAX_SPOTS }, () => new THREE.Vector3()) },
};
const PARS = /* glsl */ `
varying vec3 vHcW;
uniform vec3 hcPMin[${MAX_POINTS}]; uniform vec3 hcPMax[${MAX_POINTS}]; uniform vec3 hcPPos[${MAX_POINTS}]; uniform vec4 hcPDoor[${MAX_POINTS * PORTALS}];
uniform vec3 hcSMin[${MAX_SPOTS}]; uniform vec3 hcSMax[${MAX_SPOTS}]; uniform vec3 hcSPos[${MAX_SPOTS}]; uniform vec4 hcSDoor[${MAX_SPOTS * PORTALS}];
// Light that leaves a room must pass through an open doorway: intersect the ray with the door's plane.
float hcPortal(vec4 d, vec3 l, float y0) {
  if (d.w < 0.01) return 0.0;
  bool zPlane = d.z < 1.5; float a = zPlane ? l.z : l.x, b = zPlane ? vHcW.z : vHcW.x, p = zPlane ? d.y : d.x;
  if ((a - p) * (b - p) >= 0.0) return 0.0;
  vec3 q = mix(l, vHcW, (p - a) / (b - a)); float off = abs(zPlane ? q.x - d.x : q.z - d.y), soft = 0.03 + 0.05 * abs(b - p);
  return d.w * (1.0 - smoothstep(0.5 - soft, 0.5 + soft, off)) * (1.0 - smoothstep(2.1 - soft, 2.1 + soft, q.y - y0));
}
float hcMask(vec3 lo, vec3 hi, vec3 l, vec4 d0, vec4 d1) {
  if (all(greaterThan(vHcW, lo)) && all(lessThan(vHcW, hi))) return 1.0;
  if (vHcW.y < lo.y || vHcW.y > hi.y) return 0.0;
  return max(hcPortal(d0, l, lo.y + 0.25), hcPortal(d1, l, lo.y + 0.25));
}`;
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin
  .replace('getPointLightInfo( pointLight, geometryPosition, directLight );', `getPointLightInfo( pointLight, geometryPosition, directLight );
		directLight.color *= hcMask( hcPMin[ i ], hcPMax[ i ], hcPPos[ i ], hcPDoor[ UNROLLED_LOOP_INDEX * 2 ], hcPDoor[ UNROLLED_LOOP_INDEX * 2 + 1 ] );`)
  .replace('getSpotLightInfo( spotLight, geometryPosition, directLight );', `getSpotLightInfo( spotLight, geometryPosition, directLight );
		directLight.color *= hcMask( hcSMin[ i ], hcSMax[ i ], hcSPos[ i ], hcSDoor[ UNROLLED_LOOP_INDEX * 2 ], hcSDoor[ UNROLLED_LOOP_INDEX * 2 + 1 ] );`);
if (!LIGHTS.includes('hcPMin') || !LIGHTS.includes('hcSMin')) throw new Error('three.js light chunk changed: room light masking needs an update');

/** Extra per-material behaviour layered on top of the mask. */
export interface PatchOptions { uniforms?: Record<string, THREE.IUniform>; vertexPars?: string; vertex?: string; fragmentPars?: string; color?: string; emissive?: string; key?: string }
export function lit<T extends THREE.MeshStandardMaterial>(m: T, o: PatchOptions = {}): T {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, lightMask, o.uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vHcW;\n${o.vertexPars ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.vertex ?? ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n{ vec4 hcW = vec4( transformed, 1.0 );\n#ifdef USE_INSTANCING\nhcW = instanceMatrix * hcW;\n#endif\nvHcW = ( modelMatrix * hcW ).xyz; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${PARS}\n${o.fragmentPars ?? ''}`).replace('#include <lights_fragment_begin>', LIGHTS)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${o.color ?? ''}`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${o.emissive ?? ''}`);
  };
  m.customProgramCacheKey = () => `hc${o.key ?? ''}`;
  return m;
}

export class Materials {
  readonly map = new Map<MatKey, THREE.MeshStandardMaterial>();
  private loader = new THREE.TextureLoader();
  readonly time = { value: 0 };

  async load(onProgress: (f: number) => void, anisotropy: number): Promise<void> {
    const names = Object.keys(SURFACES) as Surface[]; let done = 0;
    await Promise.all(names.map(async (n) => {
      const tex = async (suffix: string, srgb: boolean) => {
        const t = await this.loader.loadAsync(`/textures/${n}_${suffix}.webp`);
        t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = anisotropy; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        onProgress(++done / (names.length * 3)); return t;
      };
      const [map, normalMap, orm] = await Promise.all([tex('c', true), tex('n', false), tex('r', false)]);
      const m = new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap: orm, aoMap: orm, metalnessMap: orm, metalness: n === 'metal' ? 1 : 0, roughness: 1, vertexColors: true, aoMapIntensity: 1 });
      if (n === 'fabric' || n === 'rug') m.side = THREE.DoubleSide;
      this.map.set(n, lit(m));
    }));
    this.map.set('plain', lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })));
    this.map.set('gloss', lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22 })));
    this.map.set('brass', lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.95 })));
    this.map.set('glass', lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, transparent: true, opacity: 0.34, depthWrite: false })));
    this.map.set('glow', new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }) as unknown as THREE.MeshStandardMaterial);
  }
  get(k: MatKey): THREE.MeshStandardMaterial { const m = this.map.get(k); if (!m) throw new Error(`Material ${k} is not loaded`); return m; }
}
export const materials = new Materials();
