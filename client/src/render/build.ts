/** Geometry kit: bevelled boxes, turned legs and draped cloth, merged per material so a whole room is a dozen draw calls. */
import * as THREE from 'three';
import { SURFACES, materials, type MatKey, type Surface } from './materials';

type V3 = [number, number, number];
export interface PartOptions {
  at?: V3; rot?: V3; color?: number; mat?: MatKey; bevel?: number;
  /** Axis the wood grain follows; defaults to the longest side. */
  grain?: 'x' | 'y' | 'z';
}
interface Bucket { pos: number[]; nor: number[]; uv: number[]; col: number[]; idx: number[] }
const tmpC = new THREE.Color(), tmpV = new THREE.Vector3(), tmpN = new THREE.Vector3(), M3 = new THREE.Matrix3();

/** Deterministic wobble so identical chairs are not identical. */
export function prng(seed: number): () => number { let s = (seed * 7919 + 13) >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export class Builder {
  private buckets = new Map<MatKey, Bucket>();
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];
  private serial = 1;

  private get m() { return this.stack[this.stack.length - 1]; }
  /** Run `f` with a local transform applied. */
  with(at: V3, rotY: number, f: () => void, rotX = 0, rotZ = 0, scale: V3 = [1, 1, 1]): void {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ, 'YXZ')), new THREE.Vector3(...scale));
    this.stack.push(this.m.clone().multiply(m)); f(); this.stack.pop();
  }
  private bucket(k: MatKey): Bucket { let b = this.buckets.get(k); if (!b) this.buckets.set(k, (b = { pos: [], nor: [], uv: [], col: [], idx: [] })); return b; }
  private place(o: PartOptions) { return this.m.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...(o.at ?? [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.rot ?? [0, 0, 0]), 'YXZ')), tmpV.set(1, 1, 1))); }

  /** Append raw geometry. `shade` multiplies the tint per vertex (baked occlusion). */
  raw(k: MatKey, m: THREE.Matrix4, pos: ArrayLike<number>, nor: ArrayLike<number>, uv: ArrayLike<number>, idx: ArrayLike<number>, color: number, shade?: ArrayLike<number>): void {
    const b = this.bucket(k), base = b.pos.length / 3, n = pos.length / 3; M3.getNormalMatrix(m); tmpC.set(color);
    for (let i = 0; i < n; i++) {
      tmpV.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]).applyMatrix4(m); tmpN.set(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]).applyMatrix3(M3).normalize();
      b.pos.push(tmpV.x, tmpV.y, tmpV.z); b.nor.push(tmpN.x, tmpN.y, tmpN.z); b.uv.push(uv[i * 2], uv[i * 2 + 1]);
      const s = shade ? shade[i] : 1; b.col.push(tmpC.r * s, tmpC.g * s, tmpC.b * s);
    }
    for (let i = 0; i < idx.length; i++) b.idx.push(base + idx[i]);
  }

  box(w: number, h: number, d: number, o: PartOptions = {}): this {
    const k = o.mat ?? 'wood', hx = w / 2, hy = h / 2, hz = d / 2, bv = Math.min(o.bevel ?? 0.006, hx * 0.49, hy * 0.49, hz * 0.49), g = o.grain ?? (w >= h && w >= d ? 'x' : h >= d ? 'y' : 'z'), size = SURFACES[k as Surface] || 1, r = prng(this.serial++), ou = r(), ov = r();
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], id = new Map<string, number>();
    for (let axis = 0; axis < 3; axis++) for (const s of [1, -1]) for (const a of [1, -1]) for (const b of [1, -1]) {
      const p: V3 = [0, 0, 0], q = [0, 1, 2].filter((x) => x !== axis), H = [hx, hy, hz];
      p[axis] = s * H[axis]; p[q[0]] = a * (H[q[0]] - bv); p[q[1]] = b * (H[q[1]] - bv);
      const c = [0, 0, 0]; c[axis] = s; c[q[0]] = a; c[q[1]] = b; id.set(`${axis}:${c.join()}`, pos.length / 3);
      pos.push(...p); const n: V3 = [0, 0, 0]; n[axis] = s; nor.push(...n);
      const gi = 'xyz'.indexOf(g), vA = axis === gi ? q[1] : gi, uA = q[0] === vA ? q[1] : q[0]; uv.push(p[uA] / size + ou, p[vA] / size + ov);
    }
    const at = (axis: number, c: V3) => id.get(`${axis}:${c.join()}`)!;
    const tri = (a: number, b: number, c: number) => { const A = [0, 1, 2].map((i) => pos[a * 3 + i]), B = [0, 1, 2].map((i) => pos[b * 3 + i]), C = [0, 1, 2].map((i) => pos[c * 3 + i]), nx = (B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]), ny = (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]), nz = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]); if (nx * (A[0] + B[0] + C[0]) + ny * (A[1] + B[1] + C[1]) + nz * (A[2] + B[2] + C[2]) >= 0) idx.push(a, b, c); else idx.push(a, c, b); };
    for (let axis = 0; axis < 3; axis++) { const q = [0, 1, 2].filter((x) => x !== axis); for (const s of [1, -1]) { const c = (a: number, b: number): V3 => { const v: V3 = [0, 0, 0]; v[axis] = s; v[q[0]] = a; v[q[1]] = b; return v; }; const [A, B, C, D] = [at(axis, c(1, 1)), at(axis, c(1, -1)), at(axis, c(-1, -1)), at(axis, c(-1, 1))]; tri(A, B, C); tri(A, C, D); } }
    if (bv > 0.0005) {
      for (let run = 0; run < 3; run++) { const [p, q] = [0, 1, 2].filter((x) => x !== run); for (const sp of [1, -1]) for (const sq of [1, -1]) { const c = (e: number): V3 => { const v: V3 = [0, 0, 0]; v[run] = e; v[p] = sp; v[q] = sq; return v; }; const A = at(p, c(1)), B = at(p, c(-1)), C = at(q, c(-1)), D = at(q, c(1)); tri(A, B, C); tri(A, C, D); } }
      for (const x of [1, -1]) for (const y of [1, -1]) for (const z of [1, -1]) tri(at(0, [x, y, z]), at(1, [x, y, z]), at(2, [x, y, z]));
    }
    this.raw(k, this.place(o), pos, nor, uv, idx, o.color ?? 0xffffff); return this;
  }

  /** Any three.js geometry, with UVs scaled to the surface. */
  geo(g: THREE.BufferGeometry, o: PartOptions & { uv?: [number, number] } = {}): this {
    const k = o.mat ?? 'wood', size = SURFACES[k as Surface] || 1, u = g.getAttribute('uv'), [su, sv] = o.uv ?? [1, 1], uv = new Float32Array(g.getAttribute('position').count * 2);
    if (u) for (let i = 0; i < u.count; i++) { uv[i * 2] = (u.getX(i) * su) / size; uv[i * 2 + 1] = (u.getY(i) * sv) / size; }
    const idx = g.index ? g.index.array : Uint32Array.from({ length: g.getAttribute('position').count }, (_, i) => i);
    this.raw(k, this.place(o), g.getAttribute('position').array, g.getAttribute('normal').array, uv, idx, o.color ?? 0xffffff); g.dispose(); return this;
  }
  cyl(rt: number, rb: number, h: number, o: PartOptions & { seg?: number; open?: boolean } = {}): this { return this.geo(new THREE.CylinderGeometry(rt, rb, h, o.seg ?? 14, 1, o.open), { ...o, uv: [Math.PI * 2 * Math.max(rt, rb), h] }); }
  sphere(r: number, o: PartOptions & { seg?: number; scale?: V3 } = {}): this { const g = new THREE.SphereGeometry(r, o.seg ?? 14, Math.ceil((o.seg ?? 14) * 0.7)); if (o.scale) g.scale(...o.scale); return this.geo(g, { ...o, uv: [r * 6, r * 3] }); }
  torus(r: number, t: number, o: PartOptions & { arc?: number; seg?: number } = {}): this { return this.geo(new THREE.TorusGeometry(r, t, 8, o.seg ?? 20, o.arc), { ...o, uv: [r * 6, t * 6] }); }
  /** Turned profile, given as [radius, height] pairs from the bottom up. */
  lathe(profile: [number, number][], o: PartOptions & { seg?: number } = {}): this { const h = profile[profile.length - 1][1] - profile[0][1]; return this.geo(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0005), y)), o.seg ?? 14), { ...o, uv: [0.5, h] }); }
  tube(points: V3[], r: number, o: PartOptions & { seg?: number } = {}): this { const c = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))); return this.geo(new THREE.TubeGeometry(c, o.seg ?? points.length * 5, r, 7), { ...o, uv: [c.getLength(), r * 6] }); }
  /** Upholstery: a box puffed up like a cushion. */
  cushion(w: number, h: number, d: number, o: PartOptions & { puff?: number } = {}): this {
    const g = new THREE.BoxGeometry(w, h, d, 9, 5, 9), p = g.getAttribute('position'), puff = o.puff ?? 0.5, r = prng(this.serial++), a = r() * 6, b = r() * 6;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) / (w / 2), y = p.getY(i) / (h / 2), z = p.getZ(i) / (d / 2), e = Math.max(Math.abs(x), Math.abs(z)), k = 1 - puff * 0.55 * Math.abs(e) ** 5, s = 1 - 0.06 * puff * Math.abs(y) ** 3; p.setXYZ(i, (x * s * w) / 2, (y * k * h) / 2 + Math.sin(x * 3 + a) * Math.sin(z * 3 + b) * h * 0.05, (z * s * d) / 2); }
    g.computeVertexNormals(); return this.geo(g, { mat: 'fabric', ...o, uv: [w, Math.max(h, d)] });
  }
  /** Cloth hung or laid over something: a grid pushed around by `f(u, v) -> [x, y, z]`. */
  cloth(nu: number, nv: number, f: (u: number, v: number) => V3, o: PartOptions & { uv?: [number, number] } = {}): this {
    const g = new THREE.PlaneGeometry(1, 1, nu, nv), p = g.getAttribute('position'), uv = g.getAttribute('uv'); for (let i = 0; i < p.count; i++) p.setXYZ(i, ...f(uv.getX(i), uv.getY(i)));
    g.computeVertexNormals(); return this.geo(g, { mat: 'fabric', uv: [1.4, 1.4], ...o });
  }
  /** A flat quad with full 0..1 UVs, for rugs, decals and pictures. */
  quad(w: number, d: number, o: PartOptions = {}): this { const g = new THREE.PlaneGeometry(w, d); return this.geo(g, { ...o, uv: [SURFACES[(o.mat ?? 'plain') as Surface] || 1, SURFACES[(o.mat ?? 'plain') as Surface] || 1] }); }

  /** Emit one mesh per material. */
  meshes(opts: { cast?: boolean; receive?: boolean } = {}): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const [k, b] of this.buckets) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3)); g.setIndex(b.idx);
      const m = new THREE.Mesh(g, materials.get(k)); m.castShadow = (opts.cast ?? true) && k !== 'glass' && k !== 'glow'; m.receiveShadow = opts.receive ?? true; if (k === 'glass') m.renderOrder = 3; m.layers.set(1); out.push(m);
    }
    return out;
  }
  group(opts?: { cast?: boolean; receive?: boolean }): THREE.Group { const g = new THREE.Group(); g.add(...this.meshes(opts)); return g; }
  get empty() { return this.buckets.size === 0; }
}
export function dispose(o: THREE.Object3D): void { o.traverse((c) => { if ((c as THREE.Mesh).isMesh && !(c as THREE.SkinnedMesh).isSkinnedMesh) (c as THREE.Mesh).geometry.dispose(); }); }
