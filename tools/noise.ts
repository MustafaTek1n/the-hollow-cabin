/** Tileable noise and helpers for the texture and model bakers. */
export const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export function rand(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const P = new Uint8Array(512), GX = new Float32Array(256), GY = new Float32Array(256), V = new Float32Array(256);
{ const r = rand(1234), p = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) P[i] = p[i & 255]; for (let i = 0; i < 256; i++) { const a = r() * Math.PI * 2; GX[i] = Math.cos(a); GY[i] = Math.sin(a); V[i] = r(); } }
const h2 = (x: number, y: number, s: number) => P[(P[(P[x & 255] + y) & 255] + s) & 255];
export const cell = (x: number, y: number, s = 0) => V[h2(x, y, s)];
/** Gradient noise with integer periods px, py; about -1..1. */
export function perlin(x: number, y: number, px: number, py: number, s = 0): number {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px, y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
  const g = (h: number, a: number, b: number) => GX[h] * a + GY[h] * b;
  const a = g(h2(x0, y0, s), fx, fy), b = g(h2(x1, y0, s), fx - 1, fy), c = g(h2(x0, y1, s), fx, fy - 1), d = g(h2(x1, y1, s), fx - 1, fy - 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 1.5;
}
export function fbm(u: number, v: number, fx: number, fy: number, oct: number, s = 0, gain = 0.5): number {
  let a = 1, n = 0, sum = 0;
  for (let i = 0; i < oct; i++) { sum += a * perlin(u * fx, v * fy, fx, fy, s + i * 17); n += a; a *= gain; fx *= 2; fy *= 2; }
  return sum / n;
}
/** Tileable Voronoi: distance to nearest edge, nearest cell hash. */
export function voronoi(u: number, v: number, fx: number, fy: number, s = 0, jitter = 0.85): { edge: number; id: number; d: number } {
  const x = u * fx, y = v * fy, xi = Math.floor(x), yi = Math.floor(y); let d1 = 9, bx = 0, by = 0, id = 0;
  const at = (i: number, j: number) => { const cx = ((xi + i) % fx + fx) % fx, cy = ((yi + j) % fy + fy) % fy; return [i + 0.5 + (cell(cx, cy, s) - 0.5) * jitter - (x - xi), j + 0.5 + (cell(cx, cy, s + 7) - 0.5) * jitter - (y - yi), cell(cx, cy, s + 13)]; };
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const [px, py, k] = at(i, j), d = px * px + py * py; if (d < d1) { d1 = d; bx = px; by = py; id = k; } }
  let e = 9;
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const [px, py] = at(i, j), dx = px - bx, dy = py - by, l = Math.hypot(dx, dy); if (l > 1e-4) e = Math.min(e, ((bx + px) * dx + (by + py) * dy) / (2 * l)); }
  return { edge: e, id, d: Math.sqrt(d1) };
}
