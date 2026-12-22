/** The forest seen through the glass: instanced pines in moonlit fog, falling snow, a moon, and lightning when it rains. */
import * as THREE from 'three';
import type { RoomState } from '../../../shared/types';
import { prng } from './build';
import { materials } from './materials';

const COUNT = 420, SNOW = 1400;
export class Exterior {
  readonly group = new THREE.Group(); private trunks: THREE.InstancedMesh; private boughs: THREE.InstancedMesh; private snow: THREE.Points; private snowMat: THREE.ShaderMaterial; private sky: THREE.Mesh; private spots: { x: number; z: number; s: number; r: number }[] = []; private flash = { value: 0 };
  constructor() {
    const trunk = new THREE.CylinderGeometry(0.1, 0.24, 9, 7, 1); trunk.translate(0, 4.5, 0); white(trunk);
    const cones: THREE.BufferGeometry[] = []; for (let i = 0; i < 6; i++) { const c = new THREE.ConeGeometry(1.75 - i * 0.24, 2.3, 9, 2, true), p = c.getAttribute('position'); for (let k = 0; k < p.count; k++) { const a = Math.atan2(p.getZ(k), p.getX(k)), j = 1 + 0.22 * Math.sin(a * 4 + i * 2) + 0.1 * Math.sin(a * 9); p.setX(k, p.getX(k) * j); p.setZ(k, p.getZ(k) * j); if (p.getY(k) < 0) p.setY(k, p.getY(k) - 0.35 * j); } c.translate(0, 2.7 + i * 1.18, 0); cones.push(c); }
    const bough = merge(cones); bough.computeVertexNormals();
    this.trunks = new THREE.InstancedMesh(trunk, materials.get('bark'), COUNT); this.boughs = new THREE.InstancedMesh(bough, new THREE.MeshStandardMaterial({ color: 0x1c2a26, roughness: 1, side: THREE.DoubleSide }), COUNT); this.trunks.frustumCulled = this.boughs.frustumCulled = false;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 160, 60, 60), new THREE.MeshStandardMaterial({ color: 0x6d7d92, roughness: 1 })), gp = ground.geometry.getAttribute('position'); for (let i = 0; i < gp.count; i++) gp.setZ(i, 0.25 * Math.sin(gp.getX(i) * 0.31) * Math.cos(gp.getY(i) * 0.27)); ground.geometry.computeVertexNormals(); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.55;
    const moon = new THREE.DirectionalLight(0x9db8e0, 0); moon.position.set(-20, 30, 18); void moon; // the room lights are masked; outside is lit by the materials' emissive instead, so no global light leaks indoors
    this.dig(ground.material as THREE.MeshStandardMaterial); (this.boughs.material as THREE.MeshStandardMaterial).emissive.set(0x0b1318); (ground.material as THREE.MeshStandardMaterial).emissive.set(0x1c2838);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(75, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { flash: this.flash }, vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec3 d; uniform float flash; void main(){ vec3 n = normalize(d); vec3 m = normalize(vec3(-.52, .42, .5)); float k = dot(n, m); vec3 c = mix(vec3(.030, .045, .075), vec3(.008, .013, .028), smoothstep(-.05, .55, n.y)); c += vec3(.55, .62, .72) * smoothstep(.9986, .9990, k) * 1.6; c += vec3(.10, .14, .20) * pow(max(k, 0.), 24.); c += vec3(.5, .55, .7) * flash; gl_FragColor = vec4(c, 1.); }` }));
    const pos = new Float32Array(SNOW * 3), r = prng(4); for (let i = 0; i < SNOW * 3; i++) pos[i] = r(); const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.snowMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: materials.time, c: { value: new THREE.Vector3() }, rain: { value: 0 }, rooms: { value: Array.from({ length: 8 }, () => new THREE.Vector4(1, 1, 0, 0)) } }, vertexShader: `uniform vec4 rooms[8]; uniform float t; uniform vec3 c; uniform float rain; varying float a; void main(){ vec3 b = vec3(34., 12., 34.); vec3 v = position; v.y = fract(v.y - t * mix(.07, 1.1, rain) * (.7 + position.x * .6)); v.x += mix(sin(t * .7 + position.z * 40.) * .02, 0., rain); v = (fract(v - c / b) - .5) * b + c; v.y = position.y; v.y = fract(position.y - t * mix(.07, 1.3, rain) * (.7 + position.x * .6)) * b.y - .5; vec4 mv = modelViewMatrix * vec4(v, 1.); a = smoothstep(20., 8., -mv.z); for (int i = 0; i < 8; i++) if (v.x > rooms[i].x && v.x < rooms[i].z && v.z > rooms[i].y && v.z < rooms[i].w) a = 0.; gl_Position = projectionMatrix * mv; gl_PointSize = mix(26., 34., rain) / -mv.z; }`, fragmentShader: `uniform float rain; varying float a; void main(){ vec2 p = gl_PointCoord - .5; p.x *= mix(1., 14., rain); float d = smoothstep(.5, .1, length(p)); gl_FragColor = vec4(vec3(.55, .65, .8), d * a * mix(.55, .22, rain)); }` });
    this.snow = new THREE.Points(sg, this.snowMat); this.snow.frustumCulled = false; this.group.add(this.trunks, this.boughs, ground, this.sky, this.snow);
    const q = prng(77); while (this.spots.length < COUNT * 3) { const a = q() * Math.PI * 2, d = 3 + q() ** 0.7 * 44; this.spots.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, s: 0.75 + q() * 0.75, r: q() * 6 }); }
  }
  private pits = { value: Array.from({ length: 24 }, () => new THREE.Vector4(1, 1, 0, 0)) };
  /** No snow under the floorboards: a cellar hatch must look down into the cellar. */
  private dig(m: THREE.MeshStandardMaterial) {
    m.onBeforeCompile = (s) => {
      s.uniforms.pits = this.pits; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 lies;').replace('#include <begin_vertex>', '#include <begin_vertex>\nlies = (modelMatrix * vec4(position, 1.)).xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 lies; uniform vec4 pits[24];').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nfor (int i = 0; i < 24; i++) { vec4 q = pits[i]; if (lies.x > q.x && lies.y > q.y && lies.x < q.z && lies.y < q.w) discard; }');
    }; m.customProgramCacheKey = () => 'snowfield';
  }
  /** Keep trees out of the cabin as it grows. */
  clear(rooms: RoomState[]) {
    const g = rooms.filter((r) => r.level === 0), walls = rooms.filter((r) => r.level >= 0); if (!g.length) return; this.pits.value.forEach((v, i) => { const r = g[i]; if (r) v.set(r.x, r.z, r.x + r.w, r.z + r.d); else v.set(1, 1, 0, 0); }); const cx = g.reduce((s, r) => s + r.x + r.w / 2, 0) / g.length, cz = g.reduce((s, r) => s + r.z + r.d / 2, 0) / g.length, m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0); let n = 0;
    for (const s of this.spots) { if (n >= COUNT) break; const x = s.x + cx, z = s.z + cz; const reach = 2.35 * s.s + 0.35; /* the widest bough, so nothing pokes through a wall or the attic roof */ if (walls.some((r) => x > r.x - reach && x < r.x + r.w + reach && z > r.z - reach && z < r.z + r.d + reach)) continue; m.compose(new THREE.Vector3(x, -0.6, z), q.setFromAxisAngle(up, s.r), new THREE.Vector3(s.s, s.s * 1.12, s.s)); this.trunks.setMatrixAt(n, m); this.boughs.setMatrixAt(n, m); n++; }
    this.trunks.count = this.boughs.count = n; this.trunks.instanceMatrix.needsUpdate = this.boughs.instanceMatrix.needsUpdate = true;
  }
  lightning() { this.flash.value = 1; }
  get bolt() { return this.flash.value; }
  /** Snow never falls inside a room we can see into. */
  shelter(rooms: RoomState[]) { const u = this.snowMat.uniforms.rooms.value as THREE.Vector4[]; u.forEach((v, i) => { const r = rooms[i]; if (r) v.set(r.x - 0.1, r.z - 0.1, r.x + r.w + 0.1, r.z + r.d + 0.1); else v.set(1, 1, 0, 0); }); }
  update(dt: number, eye: THREE.Vector3, rain: boolean) { this.sky.position.copy(eye); this.snowMat.uniforms.c.value.copy(eye); this.snowMat.uniforms.rain.value = rain ? 1 : 0; this.flash.value = Math.max(0, this.flash.value - dt * (this.flash.value > 0.6 ? 6 : 1.8)); }
}
function white(g: THREE.BufferGeometry) { g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(0.8), 3)); }
function merge(gs: THREE.BufferGeometry[]): THREE.BufferGeometry { const pos: number[] = [], idx: number[] = []; for (const g of gs) { const b = pos.length / 3; pos.push(...g.getAttribute('position').array); for (const i of g.index!.array) idx.push(b + i); g.dispose(); } const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setIndex(idx); return o; }
