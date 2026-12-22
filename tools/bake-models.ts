/**
 * Sculpts the characters as signed distance fields, meshes them with surface nets, binds them to a skeleton
 * by proximity and writes skinned GLB files. Every model is original to this project.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mix, sat, smooth } from './noise';

type V3 = [number, number, number];
interface Prim { bone: string; c: number; k: number; tint?: number; d: (x: number, y: number, z: number) => number; box: [V3, V3] }
interface Bone { name: string; parent: string | null; at: V3 }
interface Sculpt { name: string; bones: Bone[]; prims: Prim[]; cuts: Prim[]; voxel: number; detail: (x: number, y: number, z: number, c: number) => number; paint?: (x: number, y: number, z: number, c: THREE.Color) => void; rough: number; /** Legs join after the cuts, so a cut can hem a coat without touching them. */ lateLegs?: boolean; /** How far crevices darken, relative to a whole body. */ reach?: number }

const len = Math.hypot;
function hash3(x: number, y: number, z: number) { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function noise3(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), s = (t: number) => t * t * (3 - 2 * t), u = s(x - xi), v = s(y - yi), w = s(z - zi);
  const g = (i: number, j: number, k: number) => hash3(xi + i, yi + j, zi + k);
  return mix(mix(mix(g(0, 0, 0), g(1, 0, 0), u), mix(g(0, 1, 0), g(1, 1, 0), u), v), mix(mix(g(0, 0, 1), g(1, 0, 1), u), mix(g(0, 1, 1), g(1, 1, 1), u), v), w) * 2 - 1;
}
const cap = (bone: string, a: V3, b: V3, ra: number, rb: number, c: number, k = 0.03, tint = 0): Prim => {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l2 = dx * dx + dy * dy + dz * dz || 1e-6, r = Math.max(ra, rb);
  return { bone, c, k, tint, box: [[Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.min(a[2], b[2]) - r], [Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r, Math.max(a[2], b[2]) + r]],
    d: (x, y, z) => { const t = sat(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / l2); return len(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - mix(ra, rb, t); } };
};
const ell = (bone: string, o: V3, r: V3, c: number, k = 0.03, tint = 0): Prim => ({ bone, c, k, tint, box: [[o[0] - r[0], o[1] - r[1], o[2] - r[2]], [o[0] + r[0], o[1] + r[1], o[2] + r[2]]],
  d: (x, y, z) => { const px = (x - o[0]) / r[0], py = (y - o[1]) / r[1], pz = (z - o[2]) / r[2], k0 = len(px, py, pz), k1 = len(px / r[0], py / r[1], pz / r[2]); return k1 < 1e-6 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1; } });
const box = (bone: string, o: V3, h: V3, round: number, c: number, k = 0.012, tint = 0): Prim => ({ bone, c, k, tint, box: [[o[0] - h[0], o[1] - h[1], o[2] - h[2]], [o[0] + h[0], o[1] + h[1], o[2] + h[2]]],
  d: (x, y, z) => { const qx = Math.abs(x - o[0]) - h[0] + round, qy = Math.abs(y - o[1]) - h[1] + round, qz = Math.abs(z - o[2]) - h[2] + round; return len(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - round; } });
/** Vertical disc or tube with rounded rim. */
const disc = (bone: string, o: V3, r: number, h: number, c: number, k = 0.006): Prim => ({ bone, c, k, box: [[o[0] - r, o[1] - h, o[2] - r], [o[0] + r, o[1] + h, o[2] + r]],
  d: (x, y, z) => { const a = len(x - o[0], z - o[2]) - r, b = Math.abs(y - o[1]) - h; return len(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - 0.004; } });
const both = (f: (s: 1 | -1, n: 'L' | 'R') => Prim[]) => [...f(1, 'L'), ...f(-1, 'R')];

function field(s: Sculpt, x: number, y: number, z: number, want = false) {
  let d = 9; const near: { p: Prim; d: number }[] = [];
  const add = (late: boolean) => { for (const p of s.prims) {
    if (!!(s.lateLegs && /^(thigh|shin|foot)/.test(p.bone)) !== late) continue;
    const pad = 0.16; if (x < p.box[0][0] - pad || y < p.box[0][1] - pad || z < p.box[0][2] - pad || x > p.box[1][0] + pad || y > p.box[1][1] + pad || z > p.box[1][2] + pad) continue;
    const q = p.d(x, y, z); if (want) near.push({ p, d: q });
    const h = sat(0.5 + (0.5 * (d - q)) / p.k); d = mix(d, q, h) - p.k * h * (1 - h);
  } };
  add(false);
  let cut: Prim | null = null, cd = -9;
  for (const p of s.cuts) { const q = -p.d(x, y, z); if (q > cd) { cd = q; cut = p; } const h = sat(0.5 - (0.5 * (d - q)) / p.k); d = mix(d, q, h) + p.k * h * (1 - h); }
  if (s.lateLegs) {
    const skirt = d, coat = near.length; add(true);
    if (d < skirt - 0.002) { cut = null; if (want) near.splice(0, coat); } // below the hem only the leg owns the surface
  }
  return { d, near, cut: cd > -0.012 ? cut : null };
}

function mesh(s: Sculpt) {
  const lo: V3 = [9, 9, 9], hi: V3 = [-9, -9, -9]; for (const p of s.prims) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p.box[0][i]); hi[i] = Math.max(hi[i], p.box[1][i]); }
  const h = s.voxel, n = lo.map((v, i) => Math.ceil((hi[i] - v) / h) + 6), o = lo.map((v) => v - 3 * h), at = (i: number, j: number, k: number) => (k * n[1] + j) * n[0] + i;
  const f = new Float32Array(n[0] * n[1] * n[2]);
  const full = (x: number, y: number, z: number) => { const q = field(s, x, y, z); if (Math.abs(q.d) > 0.06) return q.d; const r = field(s, x, y, z, true), c = r.near.sort((a, b) => a.d - b.d)[0]?.p.c ?? 0; return q.d + s.detail(x, y, z, c); };
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) f[at(i, j, k)] = full(o[0] + i * h, o[1] + j * h, o[2] + k * h);
  const idx = new Int32Array(f.length).fill(-1), pos: number[] = [], tri: number[] = [];
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    let c = 0, x = 0, y = 0, z = 0; const v = (a: number, b: number, e: number) => f[at(i + a, j + b, k + e)];
    const edge = (a: V3, b: V3) => { const p = v(...a), q = v(...b); if (p < 0 === q < 0) return; const t = p / (p - q); x += mix(a[0], b[0], t); y += mix(a[1], b[1], t); z += mix(a[2], b[2], t); c++; };
    for (const a of [0, 1]) for (const b of [0, 1]) { edge([0, a, b], [1, a, b]); edge([a, 0, b], [a, 1, b]); edge([a, b, 0], [a, b, 1]); }
    if (c) { idx[at(i, j, k)] = pos.length / 3; pos.push(o[0] + (i + x / c) * h, o[1] + (j + y / c) * h, o[2] + (k + z / c) * h); }
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (Math.min(a, b, c, d) < 0) return; if (flip) tri.push(a, c, b, a, d, c); else tri.push(a, b, c, a, c, d); };
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const a = f[at(i, j, k)] < 0;
    if (a !== f[at(i + 1, j, k)] < 0) quad(idx[at(i, j - 1, k - 1)], idx[at(i, j, k - 1)], idx[at(i, j, k)], idx[at(i, j - 1, k)], !a);
    if (a !== f[at(i, j + 1, k)] < 0) quad(idx[at(i - 1, j, k - 1)], idx[at(i - 1, j, k)], idx[at(i, j, k)], idx[at(i, j, k - 1)], !a);
    if (a !== f[at(i, j, k + 1)] < 0) quad(idx[at(i - 1, j - 1, k)], idx[at(i, j - 1, k)], idx[at(i, j, k)], idx[at(i - 1, j, k)], !a);
  }
  const N = pos.length / 3, nor = new Float32Array(N * 3), col = new Float32Array(N * 4), si = new Uint16Array(N * 4), sw = new Float32Array(N * 4), tint = new Float32Array(N), boneIx = new Map(s.bones.map((b, i) => [b.name, i])), C = new THREE.Color(), T = new THREE.Color();
  for (let q = 0; q < N; q++) {
    const x = pos[q * 3], y = pos[q * 3 + 1], z = pos[q * 3 + 2], e = 0.004, gx = full(x + e, y, z) - full(x - e, y, z), gy = full(x, y + e, z) - full(x, y - e, z), gz = full(x, y, z + e) - full(x, y, z - e), l = len(gx, gy, gz) || 1, nx = gx / l, ny = gy / l, nz = gz / l;
    nor.set([nx, ny, nz], q * 3);
    const r = field(s, x, y, z, true); r.near.sort((a, b) => a.d - b.d);
    const wt = new Map<number, number>(); let cw = 0, tn = 0; C.setRGB(0, 0, 0);
    for (const m of r.near.slice(0, 8)) { const g = m.d - r.near[0].d, w = Math.exp(-g / 0.022), b = boneIx.get(m.p.bone)!; wt.set(b, (wt.get(b) ?? 0) + w); const v = Math.exp(-g / 0.004); T.set(m.p.c); C.r += T.r * v; C.g += T.g * v; C.b += T.b * v; tn += (m.p.tint ?? 0) * v; cw += v; }
    C.multiplyScalar(1 / cw); if (r.cut) { T.set(r.cut.c); C.copy(T); tn = 0; }
    const top = [...wt].sort((a, b) => b[1] - a[1]).slice(0, 4), tw = top.reduce((a, b) => a + b[1], 0); top.forEach(([b, w], i) => { si[q * 4 + i] = b; sw[q * 4 + i] = w / tw; });
    let ao = 1; for (const [q0, w] of [[0.03, 0.5], [0.08, 0.35], [0.16, 0.25]]) { const d = q0 * (s.reach ?? 1); ao -= w * sat(1 - field(s, x + nx * d, y + ny * d, z + nz * d).d / d); }
    s.paint?.(x, y, z, C); C.multiplyScalar(0.25 + 0.75 * sat(ao)); col.set([C.r, C.g, C.b, 1], q * 4); tint[q] = tn / cw;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 4)); g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); g.setAttribute('_tint', new THREE.BufferAttribute(tint, 1)); g.setIndex(tri);
  return g;
}

// ---- the cast ----------------------------------------------------------------------------------
const human = (hipY: number, chestY: number, neckY: number, headY: number, sh: number, arm: V3[], hip: number, leg: V3[]): Bone[] => [
  { name: 'hips', parent: null, at: [0, hipY, 0] }, { name: 'spine', parent: 'hips', at: [0, mix(hipY, chestY, 0.45), 0] }, { name: 'chest', parent: 'spine', at: [0, chestY, 0] }, { name: 'neck', parent: 'chest', at: [0, neckY, 0] }, { name: 'head', parent: 'neck', at: [0, headY, 0.01] },
  ...(['L', 'R'] as const).flatMap((n): Bone[] => { const s = n === 'L' ? 1 : -1, m = (v: V3): V3 => [v[0] * s, v[1], v[2]]; return [
    { name: `arm${n}`, parent: 'chest', at: [sh * s, arm[0][1], 0] }, { name: `fore${n}`, parent: `arm${n}`, at: m(arm[1]) }, { name: `hand${n}`, parent: `fore${n}`, at: m(arm[2]) },
    { name: `thigh${n}`, parent: 'hips', at: [hip * s, leg[0][1], 0] }, { name: `shin${n}`, parent: `thigh${n}`, at: m(leg[1]) }, { name: `foot${n}`, parent: `shin${n}`, at: m(leg[2]) }]; }),
];

function survivor(name: string, wrong: boolean): Sculpt {
  const coat = 0xb9b4aa, lining = 0x4a4038, trou = 0x2c2b2c, boot = 0x2a1f18, skin = wrong ? 0x9a9488 : 0x8d6a54, glove = 0x33291f, leather = 0x4b3220;
  const A: V3 = [0.19, 1.4, 0], E: V3 = [0.33, 1.15, -0.01], W: V3 = [0.43, 0.92, 0.03], H: V3 = [0.1, 0.92, 0], K: V3 = [0.115, 0.5, 0.01], F: V3 = [0.12, 0.09, -0.02];
  return {
    name, voxel: 0.02, rough: 0.9, lateLegs: true, bones: human(0.95, 1.25, 1.47, 1.56, 0.19, [A, E, W], 0.1, [H, K, F]),
    prims: [
      ell('hips', [0, 0.95, 0], [0.172, 0.15, 0.135], coat, 0.05, 1), ell('spine', [0, 1.1, 0], [0.155, 0.17, 0.118], coat, 0.05, 1), ell('chest', [0, 1.3, -0.005], [0.205, 0.17, 0.145], coat, 0.05, 1), cap('chest', [-0.15, 1.42, 0], [0.15, 1.42, 0], 0.085, 0.085, coat, 0.05, 1),
      cap('hips', [0.02, 0.92, 0], [0.045, 0.55, 0], 0.145, 0.19, coat, 0.05, 1), cap('hips', [-0.02, 0.92, 0], [-0.045, 0.55, 0], 0.145, 0.19, coat, 0.05, 1), // coat skirt, hemmed by a cut below
      box('chest', [0.02, 1.27, 0.127], [0.03, 0.17, 0.014], 0.01, coat, 0.01, 1), ...[1.38, 1.28, 1.18].map((y) => ell('chest', [0.03, y, 0.144], [0.013, 0.013, 0.008], 0x1b1512, 0.003)), ...both((s, n) => [box('spine', [0.085 * s, 0.9, 0.135], [0.05, 0.055, 0.02], 0.012, coat, 0.008, 1), box('spine', [0.085 * s, 0.945, 0.142], [0.054, 0.018, 0.02], 0.01, coat, 0.006, 1), ...(n ? [] : [])]),
      ell('spine', [0, 1.035, 0], [0.172, 0.026, 0.14], leather, 0.006), box('spine', [0, 1.035, 0.138], [0.026, 0.026, 0.01], 0.006, 0x8a7446, 0.004), ell('neck', [0, 1.475, 0.012], [0.128, 0.05, 0.122], 0x6b2f25, 0.012), ell('neck', [0.01, 1.51, 0.02], [0.112, 0.036, 0.112], 0x5d281f, 0.01), box('neck', [0.05, 1.36, 0.14], [0.028, 0.1, 0.014], 0.012, 0x6b2f25, 0.012),
      ell('head', [0, 1.64, 0.015], [0.092, 0.125, 0.108], skin, 0.02), ell('head', [0, 1.66, -0.032], [0.127, 0.155, 0.128], coat, 0.016, 1), cap('head', [0, 1.74, -0.09], [0, 1.68, -0.15], 0.07, 0.03, coat, 0.05, 1),
      ell('head', [0, 1.625, 0.125], [0.016, 0.028, 0.02], skin, 0.015), cap('head', [-0.035, 1.668, 0.108], [0.035, 1.668, 0.108], 0.013, 0.013, skin, 0.015),
      box('spine', [0, 1.2, -0.185], [0.13, 0.17, 0.065], 0.04, 0x4d4a35, 0.012), box('spine', [0, 1.09, -0.245], [0.09, 0.07, 0.03], 0.02, 0x3d3a2a, 0.012), ...both((s) => [cap('chest', [0.115 * s, 1.5, -0.04], [0.118 * s, 1.44, 0.085], 0.019, 0.019, leather, 0.006), cap('chest', [0.118 * s, 1.44, 0.085], [0.13 * s, 1.18, 0.112], 0.018, 0.016, leather, 0.006)]),
      ...both((s, n) => { const m = (v: V3): V3 => [v[0] * s, v[1], v[2]]; return [
        cap(`arm${n}`, m(A), m(E), 0.074, 0.06, coat, 0.035, 1), cap(`fore${n}`, m(E), m(W), 0.06, 0.048, coat, 0.03, 1), cap(`fore${n}`, m([0.415, 0.955, 0.025]), m(W), 0.054, 0.056, lining, 0.01),
        ell(`hand${n}`, m([0.45, 0.865, 0.04]), [0.036, 0.06, 0.044], glove, 0.02), cap(`hand${n}`, m([0.455, 0.83, 0.045]), m([0.462, 0.775, 0.055]), 0.032, 0.022, glove, 0.02), cap(`hand${n}`, m([0.44, 0.87, 0.075]), m([0.44, 0.825, 0.095]), 0.016, 0.013, glove, 0.015),
        cap(`thigh${n}`, m([0.1, 0.84, 0]), m(K), 0.076, 0.062, trou, 0.03), cap(`shin${n}`, m(K), m([0.12, 0.2, -0.01]), 0.066, 0.05, trou, 0.03), cap(`shin${n}`, m([0.118, 0.32, -0.005]), m(F), 0.06, 0.055, boot, 0.01), ell(`foot${n}`, m([0.122, 0.055, 0.05]), [0.055, 0.055, 0.125], boot, 0.03), box(`foot${n}`, m([0.122, 0.014, 0.045]), [0.054, 0.014, 0.125], 0.01, 0x120e0c, 0.008)]; }),
    ],
    cuts: [box('hips', [0, 0.42, 0], [0.09 + 0.3, 0.26, 0.3], 0.004, trou, 0.004), ...(wrong ? [ell('head', [0, 1.63, 0.125], [0.07, 0.108, 0.13], 0x010101, 0.01)] : [ell('head', [0.034, 1.645, 0.128], [0.02, 0.014, 0.016], 0x120d0b, 0.012), ell('head', [-0.034, 1.645, 0.128], [0.02, 0.014, 0.016], 0x120d0b, 0.012)])],
    detail: (x, y, z, c) => (c === coat ? 0.0045 * noise3(x * 20, y * 4, z * 20) * smooth(1.1, 0.7, y) + 0.003 * noise3(x * 11, y * 22, z * 11) + 0.0014 * noise3(x * 34, y * 40, z * 34) : c === trou ? 0.005 * noise3(x * 12, y * 22, z * 12) : 0.0015 * noise3(x * 40, y * 40, z * 40)),
    paint: (x, y, z, c) => { c.multiplyScalar(0.86 + 0.24 * noise3(x * 14, y * 14, z * 14) * 0.6 + 0.08 * noise3(x * 70, y * 70, z * 70)); if (y < 0.35) c.lerp(new THREE.Color(0x3a3025), 0.4 * smooth(0.35, 0.05, y) * (0.6 + 0.4 * noise3(x * 20, y * 20, z * 20))); },
  };
}

function guest(): Sculpt {
  const cloth = 0x17161a, vest = 0x3a1816, shirt = 0xa39c8c, skin = 0xa79c8b, hat = 0x121114, inside = 0x020202;
  const A: V3 = [0.2, 2.0, 0], E: V3 = [0.31, 1.5, -0.03], W: V3 = [0.37, 1.02, 0.03], H: V3 = [0.095, 1.24, 0], K: V3 = [0.105, 0.66, 0.02], F: V3 = [0.105, 0.09, -0.02];
  const fingers = (s: number, n: string) => [-1, 0, 1, 2].flatMap((i) => { const z = 0.05 + i * 0.034 - 0.015, x = 0.385 * s; return [cap(`hand${n}`, [x, 0.9, z], [x + 0.012 * s, 0.77, z + 0.016], 0.0145, 0.0135, skin, 0.01), cap(`hand${n}`, [x + 0.012 * s, 0.77, z + 0.016], [x - 0.004 * s, 0.63 + Math.abs(i - 0.5) * 0.016, z + 0.03], 0.0135, 0.0105, skin, 0.006)]; });
  return {
    name: 'guest', voxel: 0.0155, rough: 0.82, bones: human(1.27, 1.72, 2.08, 2.24, 0.2, [A, E, W], 0.095, [H, K, F]),
    prims: [
      ell('hips', [0, 1.29, 0], [0.15, 0.17, 0.115], cloth, 0.05), ell('spine', [0, 1.5, 0], [0.138, 0.24, 0.1], cloth, 0.05), ell('chest', [0, 1.83, -0.01], [0.185, 0.25, 0.125], cloth, 0.05), cap('chest', [-0.17, 2.01, -0.01], [0.17, 2.01, -0.01], 0.068, 0.068, cloth, 0.05),
      box('chest', [0, 1.74, 0.092], [0.06, 0.24, 0.022], 0.02, vest, 0.016), box('chest', [0, 1.95, 0.088], [0.048, 0.09, 0.024], 0.02, shirt, 0.012), ...[1.84, 1.75, 1.66, 1.57].map((y) => ell('chest', [0, y, 0.118], [0.011, 0.011, 0.008], 0x8a6f3a, 0.003)),
      cap('chest', [0.085, 2.03, 0.075], [0.055, 1.62, 0.105], 0.024, 0.014, cloth, 0.012), cap('chest', [-0.085, 2.03, 0.075], [-0.055, 1.62, 0.105], 0.024, 0.014, cloth, 0.012), ell('neck', [0.03, 2.035, 0.088], [0.032, 0.02, 0.014], vest, 0.008), ell('neck', [-0.03, 2.035, 0.088], [0.032, 0.02, 0.014], vest, 0.008),
      cap('hips', [0.06, 1.25, -0.07], [0.085, 0.72, -0.12], 0.075, 0.045, cloth, 0.05), cap('hips', [-0.06, 1.25, -0.07], [-0.085, 0.72, -0.12], 0.075, 0.045, cloth, 0.05),
      cap('neck', [0, 2.02, 0.0], [0, 2.1, 0.012], 0.06, 0.055, shirt, 0.012), cap('neck', [0, 2.08, 0.01], [0, 2.26, 0.035], 0.042, 0.04, skin, 0.02),
      ell('head', [0, 2.38, 0.04], [0.098, 0.155, 0.112], skin, 0.02), ell('head', [0, 2.27, 0.075], [0.058, 0.062, 0.062], skin, 0.03), ell('head', [0.09, 2.36, 0.02], [0.014, 0.034, 0.022], skin, 0.012), ell('head', [-0.09, 2.36, 0.02], [0.014, 0.034, 0.022], skin, 0.012),
      disc('head', [0, 2.475, 0.03], 0.205, 0.008, hat), cap('head', [0, 2.49, 0.03], [0, 2.565, 0.025], 0.112, 0.106, hat, 0.012), disc('head', [0, 2.503, 0.03], 0.117, 0.016, vest),
      ...both((s, n) => { const m = (v: V3): V3 => [v[0] * s, v[1], v[2]]; return [
        cap(`arm${n}`, m(A), m(E), 0.06, 0.043, cloth, 0.04), cap(`fore${n}`, m(E), m(W), 0.044, 0.033, cloth, 0.03), cap(`fore${n}`, m([0.366, 1.05, 0.026]), m([0.372, 1.0, 0.033]), 0.036, 0.037, shirt, 0.006), ell(`hand${n}`, m([0.382, 0.94, 0.055]), [0.024, 0.065, 0.046], skin, 0.02), cap(`hand${n}`, m([0.375, 0.96, 0.09]), m([0.365, 0.83, 0.125]), 0.015, 0.012, skin, 0.012), ...fingers(s, n),
        cap(`thigh${n}`, m(H), m(K), 0.074, 0.05, cloth, 0.035), cap(`shin${n}`, m(K), m(F), 0.05, 0.036, cloth, 0.03), ell(`foot${n}`, m([0.108, 0.04, 0.07]), [0.042, 0.042, 0.15], 0x0c0a09, 0.025)]; }),
    ],
    cuts: [ell('head', [0, 2.375, 0.15], [0.062, 0.115, 0.115], inside, 0.014)],
    detail: (x, y, z, c) => (c === cloth ? 0.0045 * noise3(x * 11, y * 9, z * 11) + 0.0025 * noise3(x * 34, y * 22, z * 34) : c === skin ? 0.0022 * noise3(x * 46, y * 30, z * 46) : 0.001 * noise3(x * 50, y * 50, z * 50)),
    paint: (x, y, z, c) => { c.multiplyScalar(0.85 + 0.2 * noise3(x * 10, y * 10, z * 10)); if (y < 1) c.lerp(new THREE.Color(0x2b2620), 0.35 * smooth(1, 0.1, y)); if (y > 2.2 && z > 0.05) c.multiplyScalar(0.8 + 0.2 * sat(noise3(x * 60, y * 8, z * 60) + 0.8)); },
  };
}

function crawler(): Sculpt {
  const skin = 0x857a70, dark = 0x3d3531, nail = 0x1c1512, gum = 0x2a0c0b;
  const B: Bone[] = [{ name: 'hips', parent: null, at: [0, 0.5, -0.32] }, { name: 'spine', parent: 'hips', at: [0, 0.54, -0.12] }, { name: 'chest', parent: 'spine', at: [0, 0.52, 0.12] }, { name: 'neck', parent: 'chest', at: [0, 0.5, 0.33] }, { name: 'head', parent: 'neck', at: [0, 0.45, 0.47] }, { name: 'jaw', parent: 'head', at: [0, 0.41, 0.5] }];
  for (const [n, s] of [['L', 1], ['R', -1]] as const) B.push(
    { name: `arm${n}`, parent: 'chest', at: [0.14 * s, 0.54, 0.22] }, { name: `fore${n}`, parent: `arm${n}`, at: [0.42 * s, 0.78, 0.3] }, { name: `hand${n}`, parent: `fore${n}`, at: [0.5 * s, 0.08, 0.5] },
    { name: `thigh${n}`, parent: 'hips', at: [0.1 * s, 0.5, -0.34] }, { name: `shin${n}`, parent: `thigh${n}`, at: [0.36 * s, 0.8, -0.42] }, { name: `foot${n}`, parent: `shin${n}`, at: [0.46 * s, 0.07, -0.66] });
  const digits = (bone: string, s: number, x: number, z: number, dir: number) => [-1.5, -0.5, 0.5, 1.5].flatMap((i) => { const a: V3 = [(x + i * 0.022) * s, 0.055, z], b: V3 = [(x + i * 0.05) * s, 0.05, z + 0.1 * dir], c: V3 = [(x + i * 0.066) * s, 0.012, z + 0.185 * dir]; return [cap(bone, a, b, 0.013, 0.011, skin, 0.012), cap(bone, b, c, 0.0115, 0.005, i % 1 ? nail : skin, 0.006)]; });
  return {
    name: 'crawler', voxel: 0.0135, rough: 0.55, bones: B,
    prims: [
      ell('hips', [0, 0.5, -0.33], [0.115, 0.08, 0.12], skin, 0.05), cap('spine', [0, 0.52, -0.26], [0, 0.54, 0.02], 0.07, 0.085, skin, 0.05), ell('chest', [0, 0.51, 0.13], [0.145, 0.115, 0.2], skin, 0.05), cap('chest', [-0.13, 0.55, 0.22], [0.13, 0.55, 0.22], 0.05, 0.05, skin, 0.05),
      ...Array.from({ length: 11 }, (_, i) => ell(i < 4 ? 'spine' : 'chest', [0, 0.605 + 0.022 * Math.sin(i * 0.35), -0.28 + i * 0.056], [0.013, 0.022, 0.016], skin, 0.018)),
      ...Array.from({ length: 5 }, (_, i) => both((s) => [cap('chest', [0.03 * s, 0.6, 0.02 + i * 0.05], [0.142 * s, 0.5, 0.05 + i * 0.05], 0.011, 0.011, skin, 0.016)])).flat(),
      cap('neck', [0, 0.54, 0.29], [0, 0.48, 0.45], 0.052, 0.045, skin, 0.03), ell('head', [0, 0.47, 0.54], [0.082, 0.078, 0.125], skin, 0.03), ell('head', [0, 0.445, 0.65], [0.05, 0.045, 0.05], skin, 0.03), ell('jaw', [0, 0.395, 0.585], [0.055, 0.028, 0.095], skin, 0.018),
      ...Array.from({ length: 9 }, (_, i) => { const a = (i - 4) * 0.32; return cap('head', [Math.sin(a) * 0.05, 0.432, 0.6 + Math.cos(a) * 0.075], [Math.sin(a) * 0.048, 0.405, 0.6 + Math.cos(a) * 0.082], 0.0075, 0.0035, 0xa89a78, 0.003); }),
      ...both((s, n) => { const m = (x: number, y: number, z: number): V3 => [x * s, y, z]; return [
        cap(`arm${n}`, m(0.14, 0.54, 0.22), m(0.42, 0.78, 0.3), 0.05, 0.034, skin, 0.035), ell(`fore${n}`, m(0.42, 0.785, 0.3), [0.038, 0.038, 0.038], skin, 0.02), cap(`fore${n}`, m(0.42, 0.78, 0.3), m(0.48, 0.4, 0.42), 0.034, 0.033, skin, 0.03), cap(`fore${n}`, m(0.48, 0.4, 0.42), m(0.5, 0.08, 0.5), 0.032, 0.02, skin, 0.03), ell(`hand${n}`, m(0.5, 0.055, 0.525), [0.045, 0.024, 0.05], skin, 0.02), ...digits(`hand${n}`, s, 0.5, 0.55, 1),
        cap(`thigh${n}`, m(0.1, 0.5, -0.34), m(0.36, 0.8, -0.42), 0.058, 0.038, skin, 0.035), cap(`shin${n}`, m(0.36, 0.8, -0.42), m(0.42, 0.42, -0.55), 0.038, 0.036, skin, 0.03), cap(`shin${n}`, m(0.42, 0.42, -0.55), m(0.46, 0.07, -0.66), 0.034, 0.021, skin, 0.03), ell(`foot${n}`, m(0.46, 0.045, -0.62), [0.04, 0.024, 0.06], skin, 0.02), ...digits(`foot${n}`, s, 0.46, -0.6, 1)]; }),
    ],
    cuts: [ell('jaw', [0, 0.418, 0.62], [0.046, 0.017, 0.085], gum, 0.008), ell('head', [0.036, 0.488, 0.632], [0.021, 0.017, 0.022], 0x0a0605, 0.014), ell('head', [-0.036, 0.488, 0.632], [0.021, 0.017, 0.022], 0x0a0605, 0.014)],
    detail: (x, y, z) => 0.0028 * noise3(x * 26, y * 26, z * 26) + 0.0016 * noise3(x * 70, y * 40, z * 70),
    paint: (x, y, z, c) => { const n = noise3(x * 13, y * 13, z * 13), v = Math.abs(noise3(x * 24, y * 24, z * 24)); c.multiplyScalar(0.82 + 0.25 * n); if (v < 0.06) c.lerp(new THREE.Color(0x4a3038), 0.5); c.lerp(new THREE.Color(dark), sat(0.25 + 0.6 * smooth(0.25, 0.0, y))); },
  };
}

/** A shop window figure: turned joints, seams where the parts meet, and a head nobody painted. */
function mannequin(): Sculpt {
  const body = 0xb8a48a, joint = 0x4a3a2c, seam = 0x5b4a3a;
  const A: V3 = [0.185, 1.43, 0], E: V3 = [0.25, 1.14, -0.01], W: V3 = [0.28, 0.87, 0.04], H: V3 = [0.09, 0.93, 0], K: V3 = [0.1, 0.5, 0.012], F: V3 = [0.1, 0.085, -0.015];
  return {
    name: 'mannequin', voxel: 0.0135, rough: 0.42, lateLegs: true, bones: human(0.96, 1.25, 1.5, 1.6, 0.185, [A, E, W], 0.09, [H, K, F]),
    prims: [
      ell('hips', [0, 0.95, 0], [0.145, 0.115, 0.105], body, 0.04), ell('spine', [0, 1.1, 0.005], [0.105, 0.13, 0.085], body, 0.05), ell('chest', [0, 1.3, 0], [0.155, 0.17, 0.112], body, 0.05), cap('chest', [-0.13, 1.42, 0], [0.13, 1.42, 0], 0.06, 0.06, body, 0.05),
      disc('spine', [0, 1.035, 0], 0.118, 0.006, seam, 0.004), cap('neck', [0, 1.46, 0], [0, 1.56, 0.008], 0.05, 0.043, body, 0.02), disc('neck', [0, 1.525, 0.006], 0.05, 0.005, seam, 0.003),
      ell('head', [0, 1.68, 0.012], [0.08, 0.122, 0.098], body, 0.02), ell('head', [0, 1.615, 0.045], [0.052, 0.055, 0.055], body, 0.035), ell('head', [0, 1.675, 0.108], [0.013, 0.03, 0.012], body, 0.018), ...both((s) => [ell('head', [0.03 * s, 1.705, 0.092], [0.022, 0.012, 0.012], body, 0.016)]),
      ...both((s, n) => { const m = (v: V3): V3 => [v[0] * s, v[1], v[2]]; return [
        ell(`arm${n}`, m(A), [0.062, 0.062, 0.062], joint, 0.004), cap(`arm${n}`, m([0.2, 1.385, 0]), m([0.243, 1.18, -0.008]), 0.05, 0.04, body, 0.006), ell(`fore${n}`, m(E), [0.041, 0.041, 0.041], joint, 0.004), cap(`fore${n}`, m([0.253, 1.1, -0.004]), m([0.277, 0.905, 0.034]), 0.038, 0.027, body, 0.006), ell(`hand${n}`, m(W), [0.027, 0.027, 0.027], joint, 0.004),
        ell(`hand${n}`, m([0.287, 0.81, 0.055]), [0.02, 0.05, 0.034], body, 0.012), ...[-1, 0, 1].map((i) => cap(`hand${n}`, m([0.289, 0.775, 0.055 + i * 0.019]), m([0.283, 0.69 + Math.abs(i) * 0.012, 0.07 + i * 0.022]), 0.0115, 0.0085, body, 0.006)), cap(`hand${n}`, m([0.28, 0.82, 0.085]), m([0.268, 0.755, 0.105]), 0.0115, 0.009, body, 0.008),
        ell(`thigh${n}`, m([0.088, 0.895, 0]), [0.075, 0.07, 0.075], joint, 0.004), cap(`thigh${n}`, m([0.09, 0.84, 0.002]), m([0.099, 0.56, 0.01]), 0.069, 0.05, body, 0.006), ell(`shin${n}`, m(K), [0.05, 0.05, 0.05], joint, 0.004), cap(`shin${n}`, m([0.1, 0.45, 0.006]), m([0.1, 0.14, -0.012]), 0.049, 0.032, body, 0.006), ell(`foot${n}`, m([0.1, 0.095, -0.012]), [0.033, 0.033, 0.033], joint, 0.004),
        ell(`foot${n}`, m([0.103, 0.045, 0.05]), [0.036, 0.034, 0.105], body, 0.014)]; }),
    ],
    cuts: [], detail: (x, y, z, c) => (c === body ? 0.0007 * noise3(x * 60, y * 60, z * 60) : 0.0004 * noise3(x * 90, y * 90, z * 90)),
    // Old varnish: yellowed, crazed, and rubbed through where hands have moved it.
    paint: (x, y, z, c) => { const n = noise3(x * 9, y * 9, z * 9), v = Math.abs(noise3(x * 38, y * 26, z * 38)); c.multiplyScalar(0.6 + 0.15 * n); if (v < 0.035) c.multiplyScalar(0.55); if (noise3(x * 17 + 4, y * 13, z * 17) > 0.52) c.lerp(new THREE.Color(0x6a543c), 0.5); if (y < 0.3) c.multiplyScalar(0.75 + y * 0.8); },
  };
}

/** Your own left hand, holding a fan of cards. The cards stand in the plane z = 0 and are pinched at the origin; you look from +z. */
function hand(): Sculpt {
  const skin = 0x9a7257, nail = 0xb89478, wool = 0x4a4438, coat = 0x5d594f, lining = 0x3a3029;
  const digit = (a: V3, b: V3, c: V3, d: V3, r: number, gloved = 0.5): Prim[] => { const m: V3 = [mix(a[0], b[0], gloved), mix(a[1], b[1], gloved), mix(a[2], b[2], gloved)]; return [cap('hand', a, b, r * 1.08, r, skin, 0.01), cap('hand', b, c, r, r * 0.9, skin, 0.005), cap('hand', c, d, r * 0.9, r * 0.74, skin, 0.005), cap('hand', a, m, r * 1.3, r * 1.24, wool, 0.008)]; };
  return {
    name: 'hand', voxel: 0.0034, rough: 0.78, reach: 0.16, bones: [{ name: 'hand', parent: null, at: [0, 0, 0] }],
    prims: [
      // palm, heel and the ball of the thumb
      box('hand', [0.003, -0.05, -0.021], [0.037, 0.043, 0.0125], 0.0115, wool, 0.018), ell('hand', [-0.026, -0.052, -0.002], [0.021, 0.036, 0.02], wool, 0.018), ell('hand', [0.023, -0.066, -0.011], [0.016, 0.03, 0.015], wool, 0.018),
      cap('hand', [-0.012, -0.1, -0.014], [-0.03, -0.15, 0.0], 0.03, 0.029, wool, 0.024),
      // thumb over the front of the cards
      cap('hand', [-0.034, -0.05, 0.004], [-0.031, -0.018, 0.0185], 0.0165, 0.0142, wool, 0.014), cap('hand', [-0.031, -0.018, 0.0185], [-0.013, 0.012, 0.0185], 0.0128, 0.0118, skin, 0.004), cap('hand', [-0.013, 0.012, 0.0185], [0.008, 0.031, 0.0125], 0.0118, 0.0088, skin, 0.006), ell('hand', [-0.013, 0.012, 0.0195], [0.0125, 0.0125, 0.0122], skin, 0.006),
      ell('hand', [0.0075, 0.0335, 0.0185], [0.0066, 0.0078, 0.0032], nail, 0.0015),
      // four fingers behind, tips resting against the backs and just showing at the right
      ...digit([-0.018, -0.012, -0.026], [-0.01, 0.03, -0.034], [0.006, 0.058, -0.027], [0.022, 0.072, -0.0135], 0.0104), ...digit([0.006, -0.01, -0.027], [0.02, 0.03, -0.036], [0.038, 0.05, -0.027], [0.054, 0.058, -0.0135], 0.0108),
      ...digit([0.026, -0.018, -0.025], [0.047, 0.013, -0.034], [0.066, 0.026, -0.025], [0.08, 0.03, -0.0125], 0.0102), ...digit([0.042, -0.034, -0.02], [0.064, -0.012, -0.027], [0.078, -0.004, -0.017], [0.086, 0.001, -0.004], 0.0088),
      // cuff and sleeve
      cap('hand', [-0.026, -0.138, -0.003], [-0.034, -0.158, 0.003], 0.0335, 0.0345, wool, 0.004), cap('hand', [-0.036, -0.166, 0.005], [-0.045, -0.19, 0.012], 0.043, 0.047, lining, 0.004), cap('hand', [-0.04, -0.176, 0.009], [-0.13, -0.42, 0.085], 0.05, 0.068, coat, 0.012, 1), cap('hand', [-0.041, -0.179, 0.01], [-0.047, -0.195, 0.015], 0.0525, 0.0535, coat, 0.004, 1),
    ],
    cuts: [], detail: (x, y, z, c) => (c === wool ? 0.0007 * Math.sin(x * 900) * Math.sin(y * 760 + z * 300) + 0.0008 * noise3(x * 90, y * 90, z * 90) : c === coat ? 0.0022 * noise3(x * 22, y * 34, z * 22) + 0.0007 * noise3(x * 160, y * 160, z * 160) : c === skin ? 0.0005 * noise3(x * 150, y * 150, z * 150) + 0.0004 * noise3(x * 420, y * 420, z * 420) : 0.0003 * noise3(x * 200, y * 200, z * 200)),
    paint: (x, y, z, c) => { c.multiplyScalar(0.9 + 0.16 * noise3(x * 60, y * 60, z * 60) + 0.07 * noise3(x * 260, y * 260, z * 260)); },
  };
}

// ---- export ------------------------------------------------------------------------------------
class NodeFileReader { result: unknown = null; onloadend: (() => void) | null = null; private go(b: Blob, url: boolean) { b.arrayBuffer().then((a) => { this.result = url ? `data:${b.type};base64,${Buffer.from(a).toString('base64')}` : a; this.onloadend?.(); }, (e) => { throw e; }); } readAsArrayBuffer(b: Blob) { this.go(b, false); } readAsDataURL(b: Blob) { this.go(b, true); } }
(globalThis as { FileReader?: unknown }).FileReader ??= NodeFileReader;

async function write(s: Sculpt) {
  const g = mesh(s), bones = s.bones.map((b) => { const o = new THREE.Bone(); o.name = b.name; return o; }), ix = new Map(s.bones.map((b, i) => [b.name, i]));
  s.bones.forEach((b, i) => { const p = b.parent ? s.bones[ix.get(b.parent)!].at : [0, 0, 0]; bones[i].position.set(b.at[0] - p[0], b.at[1] - p[1], b.at[2] - p[2]); if (b.parent) bones[ix.get(b.parent)!].add(bones[i]); });
  const m = new THREE.SkinnedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: s.rough, metalness: 0 })); m.name = s.name; m.add(bones[0]); m.updateMatrixWorld(true); m.bind(new THREE.Skeleton(bones));
  const scene = new THREE.Scene(); scene.name = s.name; scene.add(m);
  const glb = (await new GLTFExporter().parseAsync(scene, { binary: true })) as ArrayBuffer; writeFileSync(`client/public/models/${s.name}.glb`, Buffer.from(glb));
  console.log(s.name, g.attributes.position.count, 'verts', g.index!.count / 3, 'tris', Math.round(glb.byteLength / 1024), 'KB');
}
mkdirSync('client/public/models', { recursive: true });
const only = process.argv.slice(2);
for (const s of [survivor('survivor', false), survivor('imitator', true), guest(), crawler(), mannequin(), hand()]) if (!only.length || only.includes(s.name)) await write(s);
