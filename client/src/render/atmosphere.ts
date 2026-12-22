/** Dust in the air, moonlight falling through glass, and the soft shapes used to mark things. */
import * as THREE from 'three';
import { dirVec } from '../../../shared/geom';
import { prng } from './build';
import { materials } from './materials';

export class Dust {
  readonly points: THREE.Points; private mat: THREE.ShaderMaterial;
  constructor(count = 420) {
    const pos = new Float32Array(count * 3), r = prng(9); for (let i = 0; i < pos.length; i++) pos[i] = r(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: materials.time, c: { value: new THREE.Vector3() }, f: { value: new THREE.Vector3(0, 0, -1) }, on: { value: 0 }, amb: { value: 0.05 } },
      vertexShader: `uniform float t, on, amb; uniform vec3 c, f; varying float a; void main(){ vec3 b = vec3(9., 3.4, 9.); vec3 p = position + vec3(sin(t * .11 + position.y * 30.) * .02, -t * .0035 + sin(t * .17 + position.x * 40.) * .012, cos(t * .09 + position.x * 25.) * .02); vec3 w = (fract(p - c / b) - .5) * b + c; vec4 mv = viewMatrix * vec4(w, 1.); vec3 d = w - c; float l = length(d), k = smoothstep(.86, .97, dot(d / l, f)) * on; a = (amb + k * .75 / (1. + l * .4)) * smoothstep(.25, .8, l) * smoothstep(4.5, 3., l); gl_Position = projectionMatrix * mv; gl_PointSize = (3. + 5. * fract(position.x * 91.)) / -mv.z; }`,
      fragmentShader: 'varying float a; void main(){ float d = smoothstep(.5, 0., length(gl_PointCoord - .5)); gl_FragColor = vec4(vec3(1., .9, .75) * a * d, 1.); }' });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 6; this.points.layers.set(1);
  }
  update(eye: THREE.Vector3, dir: THREE.Vector3, torch: boolean, density: number) { const u = this.mat.uniforms; u.c.value.copy(eye); u.f.value.copy(dir); u.on.value = torch ? 1 : 0; u.amb.value = density; }
}

const MOON = new THREE.Vector3(0.5, -0.62, -0.46).normalize();
const shaftMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { t: materials.time, k: { value: 1 } }, vertexShader: 'attribute float fade; varying float f; varying vec3 w; void main(){ f = fade; vec4 q = modelMatrix * vec4(position, 1.); w = q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }', fragmentShader: 'varying float f; varying vec3 w; uniform float t, k; void main(){ float s = .75 + .25 * sin(w.x * 7. + w.z * 9. + t * .25) * sin(w.y * 5. - t * .2); gl_FragColor = vec4(vec3(.42, .56, .8) * f * s * k * .036 * smoothstep(.4, 2.2, distance(w, cameraPosition)), 1.); }' });
const patchMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, uniforms: { k: shaftMat.uniforms.k }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; uniform float k; void main(){ vec2 e = smoothstep(0., .1, u) * smoothstep(1., .9, u); vec2 m = abs(u - vec2(.5, .6)); float bar = smoothstep(.012, .03, m.x) * smoothstep(.012, .03, m.y); float b2 = smoothstep(.008, .022, abs(abs(u.x - .5) - .25)); gl_FragColor = vec4(vec3(.2, .28, .42) * e.x * e.y * bar * b2 * k * .4, 1.); }' });
export const moonStrength = shaftMat.uniforms.k;
/** Volumetric-looking moonbeam for a window, or null when the moon is on the other side of the house. */
export function moonbeam(w: { x: number; z: number; dir: number; w: number }, y: number): THREE.Group | null {
  const v = dirVec(w.dir), into = -(MOON.x * v.x + MOON.z * v.z); if (into < 0.2) return null;
  const g = new THREE.Group(), t = { x: v.z, z: -v.x }, P = (a: number, h: number) => new THREE.Vector3(w.x + t.x * a - v.x * 0.1, y + h, w.z + t.z * a - v.z * 0.1), hit = (p: THREE.Vector3) => p.clone().addScaledVector(MOON, (y + 0.012 - p.y) / MOON.y), hw = w.w / 2 - 0.05;
  const pos: number[] = [], fade: number[] = []; const quad = (a: THREE.Vector3, b: THREE.Vector3) => { const c = hit(b), d = hit(a); for (const [q, f] of [[a, 1], [b, 1], [c, 0], [a, 1], [c, 0], [d, 0]] as [THREE.Vector3, number][]) { pos.push(q.x, q.y, q.z); fade.push(f); } };
  for (let i = 0; i <= 4; i++) quad(P(-hw + (i / 4) * hw * 2, 0.96), P(-hw + (i / 4) * hw * 2, 2.03)); for (const h of [0.96, 1.5, 2.03]) quad(P(-hw, h), P(hw, h));
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sg.setAttribute('fade', new THREE.Float32BufferAttribute(fade, 1)); const shaft = new THREE.Mesh(sg, shaftMat); shaft.renderOrder = 4; shaft.layers.set(1);
  const c = [hit(P(-hw, 0.96)), hit(P(hw, 0.96)), hit(P(hw, 2.03)), hit(P(-hw, 2.03))], fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap((i) => [c[i].x, c[i].y, c[i].z]), 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2)); const patch = new THREE.Mesh(fg, patchMat); patchMat.side = THREE.DoubleSide; patch.renderOrder = 1; patch.layers.set(1); g.add(shaft, patch); return g;
}
export const MOON_DIR = MOON;

const glowMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: materials.time }, vertexShader: 'varying vec3 n, v; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); n = normalize(normalMatrix * normal); v = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }', fragmentShader: 'varying vec3 n, v; uniform float t; void main(){ float f = pow(1. - abs(dot(n, v)), 1.6); gl_FragColor = vec4(vec3(1., .68, .3) * (f * .55 + .035) * (.7 + .3 * sin(t * 2.6)), 1.); }' });
/** A warm rim around something worth opening. */
export function glow(w: number, h: number, d: number): THREE.Mesh { const m = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, h + 0.05, d + 0.05, 1, 1, 1), glowMat); m.renderOrder = 4; m.layers.set(1); return m; }

const blobTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(0,0,0,.85)'); q.addColorStop(0.55, 'rgba(0,0,0,.42)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, opacity: 0.62, fog: false });
const blobGeo = new THREE.PlaneGeometry(1, 1); blobGeo.rotateX(-Math.PI / 2);
/** Cheap contact shadow under a prop or a pair of feet. */
export function blob(w: number, d: number): THREE.Mesh { const m = new THREE.Mesh(blobGeo, blobMat); m.scale.set(w, 1, d); m.position.y = 0.009; m.renderOrder = 1; m.layers.set(1); return m; }
/** All of a room's contact shadows in one draw. */
export function blobs(items: { x: number; z: number; w: number; d: number; rot: number }[]): THREE.InstancedMesh | null { if (!items.length) return null; const m = new THREE.InstancedMesh(blobGeo, blobMat, items.length), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), k = new THREE.Matrix4(); items.forEach((o, i) => m.setMatrixAt(i, k.compose(new THREE.Vector3(o.x, 0.009, o.z), q.setFromAxisAngle(up, o.rot), new THREE.Vector3(o.w, 1, o.d)))); m.renderOrder = 1; m.layers.set(1); return m; }
