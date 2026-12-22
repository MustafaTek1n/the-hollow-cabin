/** Bakes every surface in the cabin from noise: colour, normal, and occlusion/roughness/metalness. No external sources. */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { cell, fbm, mix, perlin, rand, sat, smooth, voronoi } from './noise';

type RGB = [number, number, number];
interface Texel { h: number; c: RGB; r: number; m?: number; ao?: number }
interface Def { size: number; h?: number; bump: number; f: (u: number, v: number) => Texel }
const OUT = 'client/public/textures';
const rgb = (hex: number): RGB => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
const lerp3 = (a: RGB, b: RGB, t: number): RGB => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const mul = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
const wrap = (x: number) => x - Math.floor(x);

/** Long wood fibres running along v, with rings and the odd knot. */
function wood(u: number, v: number, seed: number, fu: number, fv: number) {
  const warp = fbm(u, v, fu, fv, 3, seed) * 0.35, knot = voronoi(u, v, Math.max(2, fu), Math.max(1, fv), seed + 50, 1);
  const k = cell(Math.floor(knot.id * 255), seed) > 0.62 ? smooth(0.22, 0.02, knot.d) : 0;
  const x = u * fu * 5 + warp * 3 + k * 2.4, ring = Math.abs(wrap(x) - 0.5) * 2, fibre = fbm(u, v, fu * 26, fv * 2, 3, seed + 9), pore = smooth(0.35, 0.75, perlin(u * fu * 60, v * fv * 5, fu * 60, fv * 5, seed + 3));
  return { tone: sat(0.5 + (ring - 0.5) * 0.35 + fibre * 0.4 - k * 0.55 - pore * 0.18), h: 0.5 + ring * 0.12 + fibre * 0.2 - pore * 0.25 - k * 0.2, k };
}
function planks(u: number, v: number, n: number, seed: number, ends: number, gap: number) {
  const x = u * n, i = Math.floor(x), fx = x - i, off = cell(i, 3, seed), y = (v + off) * ends, j = Math.floor(y), fy = y - j, id = cell(i, ((j % ends) + ends) % ends, seed + 1);
  const side = Math.min(fx, 1 - fx), end = ends > 0 ? Math.min(fy, 1 - fy) * (n / ends) : 1, e = Math.min(side, end);
  const nailY = Math.min(Math.abs(fy - 0.04), Math.abs(fy - 0.96)) * (n / ends), nailX = Math.min(Math.abs(fx - 0.2), Math.abs(fx - 0.8)), nail = smooth(0.045, 0.02, Math.hypot(nailX, nailY));
  return { id, groove: smooth(0, gap, e), round: smooth(0, gap * 4, e), nail, i };
}
/** Soft vertical run-off and blotches: a century of damp. */
const damp = (u: number, v: number, s: number) => smooth(0.05, 0.55, fbm(u, v, 3, 2, 4, s) + 0.35 * fbm(u, v, 14, 1, 2, s + 5));

const DEFS: Record<string, Def> = {
  floor: { size: 1024, bump: 3.2, f(u, v) {
    const p = planks(u, v, 9, 11, 2, 0.028), w = wood(wrap(u + p.id * 0.37), wrap(v + p.id * 0.71), 20, 3, 1), wear = smooth(-0.1, 0.5, fbm(u, v, 4, 4, 4, 31)), scratch = smooth(0.62, 0.8, perlin(u * 90 + v * 12, v * 9, 90, 9, 4));
    let c = lerp3(rgb(0x2c1d13), rgb(0x7a5537), w.tone); c = mul(c, 0.72 + p.id * 0.5); c = lerp3(c, rgb(0x6d5b49), wear * 0.3 + scratch * 0.12); c = mul(c, 0.22 + 0.78 * p.groove); c = lerp3(c, rgb(0x1c1614), p.nail * 0.85);
    return { h: p.groove * 0.55 + p.round * 0.18 + w.h * 0.22 + p.id * 0.08 - p.nail * 0.2 - scratch * 0.04, c, r: 0.5 + wear * 0.26 + (1 - p.groove) * 0.25 + w.tone * 0.08 - p.nail * 0.2, ao: 0.45 + 0.55 * p.round };
  } },
  boards: { size: 1024, bump: 4, f(u, v) {
    const p = planks(v, u, 7, 23, 1, 0.035), w = wood(wrap(v + p.id * 0.31), wrap(u + p.id * 0.53), 41, 3, 1), d = damp(u, v, 60);
    let c = lerp3(rgb(0x241910), rgb(0x6a4c33), w.tone); c = mul(c, 0.7 + p.id * 0.55); c = lerp3(c, rgb(0x4f4a41), 0.22 + 0.2 * cell(p.i, 9)); c = mul(c, 1 - d * 0.32); c = mul(c, 0.16 + 0.84 * p.groove);
    return { h: p.groove * 0.6 + p.round * 0.25 + w.h * 0.3, c, r: 0.74 + 0.16 * (1 - w.tone) - d * 0.12, ao: 0.35 + 0.65 * p.round };
  } },
  paper: { size: 1024, bump: 1.5, f(u, v) {
    // Faded damask: mirrored petals on a half-drop repeat.
    const n = 4, col = Math.floor(u * n), x = Math.abs(wrap(u * n) - 0.5) * 2, y = wrap(v * n * 0.75 + (col % 2) * 0.5) * 2 - 1, r = Math.hypot(x * 0.9, y), a = Math.atan2(x * 0.9, y);
    const leaf = r - (0.5 + 0.2 * Math.cos(a * 3) + 0.09 * Math.cos(a * 9)), vein = Math.abs(Math.sin(a * 4.5)) * 0.1, core = Math.hypot(x, y * 0.8) - 0.17, stem = Math.max(Math.abs(x - 0.06 * Math.sin(y * 9)) - 0.028, 0.4 - Math.abs(y));
    const ink = Math.max(smooth(0.035, -0.02, leaf + vein) * smooth(0.02, 0.08, core), smooth(0.02, -0.01, core + 0.06), smooth(0.02, -0.01, stem));
    const d = damp(u, v, 80), grain = fbm(u, v, 160, 160, 2, 7), fade = fbm(u, v, 2, 2, 3, 71), seam = smooth(0.004, 0.0015, Math.min(wrap(u * 2), 1 - wrap(u * 2)) / 2);
    const tear = smooth(0.52, 0.56, fbm(u, v, 5, 5, 5, 90) + 0.12 * fbm(u, v, 40, 40, 2, 91));
    let c = lerp3(rgb(0x9b9a86), rgb(0x6d7565), ink * (0.75 + fade * 0.4)); c = mul(c, 0.92 + grain * 0.12 + fade * 0.14); c = lerp3(c, rgb(0x5c4629), d * 0.5); c = lerp3(c, mul(rgb(0x8d8270), 0.8 + grain * 0.3), tear); c = mul(c, 1 - seam * 0.45);
    return { h: 0.6 + ink * 0.05 + grain * 0.03 - tear * 0.3 - seam * 0.15, c, r: 0.86 - ink * 0.16 - d * 0.1, ao: 1 - tear * 0.2 };
  } },
  plaster: { size: 1024, bump: 2.4, f(u, v) {
    const n = fbm(u, v, 5, 5, 6, 101), q = voronoi(wrap(u + fbm(u, v, 6, 6, 3, 105) * 0.035), wrap(v + fbm(u, v, 6, 6, 3, 109) * 0.035), 5, 5, 111, 1), crack = smooth(0.022, 0.004, q.edge) * smooth(-0.1, 0.25, fbm(u, v, 4, 4, 2, 120)), d = damp(v, u, 130), trowel = fbm(u, v, 9, 26, 3, 140);
    let c = lerp3(rgb(0x8d8474), rgb(0xb5ab97), sat(0.5 + n * 0.7)); c = lerp3(c, rgb(0x6b5436), d * 0.55); c = mul(c, 1 - crack * 0.6);
    return { h: 0.55 + n * 0.16 + trowel * 0.1 - crack * 0.4, c, r: 0.9 - d * 0.1, ao: 1 - crack * 0.5 };
  } },
  stone: { size: 1024, bump: 5.5, f(u, v) {
    const wu = wrap(u + fbm(u, v, 6, 6, 3, 150) * 0.03), wv = wrap(v + fbm(u, v, 6, 6, 3, 154) * 0.03), q = voronoi(wu, wv, 5, 7, 160, 0.8), m = smooth(0.03, 0.1, q.edge), n = fbm(u, v, 12, 12, 5, 170), g = fbm(u, v, 60, 60, 2, 175);
    let c = lerp3(rgb(0x4a4742), rgb(0x7d776c), sat(q.id * 0.8 + n * 0.5 + 0.1)); c = lerp3(c, rgb(0x5d503f), cell(Math.floor(q.id * 99), 5) * 0.5); c = mul(c, 0.85 + g * 0.25); c = lerp3(mul(rgb(0x3b352d), 0.75 + g * 0.3), c, m);
    const moss = smooth(0.2, 0.5, fbm(u, v, 4, 4, 4, 180)) * (1 - m * 0.6); c = lerp3(c, rgb(0x2f3423), moss * 0.6);
    return { h: m * (0.55 + 0.3 * smooth(0.05, 0.35, q.edge)) + n * 0.18 + g * 0.05, c, r: 0.86 - q.id * 0.12, ao: 0.35 + 0.65 * smooth(0, 0.16, q.edge) };
  } },
  tile: { size: 1024, bump: 2.6, f(u, v) {
    const n = 10, x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, e = Math.min(fx, 1 - fx, fy, 1 - fy), id = cell(i, j, 7), t = smooth(0.025, 0.05, e), dark = (i + j) % 2;
    const chip = smooth(0.42, 0.5, fbm(u, v, 14, 14, 4, 190)) * smooth(0.18, 0.05, e), cr = id > 0.86 ? smooth(0.014, 0.004, voronoi(u, v, 26, 26, 194, 1).edge) : 0, d = damp(u, v, 200), g = fbm(u, v, 50, 50, 3, 205);
    let c = lerp3(rgb(0xa9a595), rgb(0x3f4a46), dark); c = mul(c, 0.86 + id * 0.2 + g * 0.08); c = lerp3(c, rgb(0x5b4a30), d * 0.45); c = lerp3(rgb(0x2b2620), c, t); c = mul(c, 1 - cr * 0.5); c = lerp3(c, rgb(0x776a55), chip);
    return { h: t * (0.7 + (id - 0.5) * 0.08) - chip * 0.3 - cr * 0.12, c, r: mix(0.9, 0.22 + d * 0.3 + g * 0.08 + id * 0.1, t * (1 - chip)), ao: 0.5 + 0.5 * smooth(0, 0.07, e) };
  } },
  wood: { size: 1024, bump: 1.6, f(u, v) {
    const w = wood(u, v, 220, 4, 1), s = fbm(u, v, 3, 3, 4, 230), sc = smooth(0.66, 0.82, perlin(u * 40, v * 70, 40, 70, 8)), polish = smooth(-0.2, 0.4, s);
    const c = mul(lerp3(rgb(0x6b4a30), rgb(0xc09468), w.tone), 0.9 + s * 0.22);
    return { h: w.h * 0.5 + 0.3 - sc * 0.12, c: lerp3(c, mul(c, 0.6), sc * 0.5), r: 0.42 + polish * 0.22 + (1 - w.tone) * 0.12 + sc * 0.15 };
  } },
  fabric: { size: 512, bump: 2, f(u, v) {
    const n = 64, x = u * n, y = v * n, over = (Math.floor(x) + Math.floor(y)) % 2, tx = Math.sin(wrap(x) * Math.PI), ty = Math.sin(wrap(y) * Math.PI), th = over ? tx * 0.75 + 0.25 * ty : ty * 0.75 + 0.25 * tx, w = fbm(u, v, 4, 4, 4, 240), fz = fbm(u, v, 90, 90, 2, 244), worn = smooth(0.1, 0.5, fbm(u, v, 3, 3, 3, 248));
    return { h: th * 0.6 + fz * 0.2, c: mul(lerp3(rgb(0xb9b2a4), rgb(0x8f8676), worn), 0.62 + th * 0.3 + w * 0.16 + fz * 0.1), r: 0.93 - th * 0.05, ao: 0.6 + 0.4 * th };
  } },
  metal: { size: 512, bump: 2, f(u, v) {
    const r = smooth(-0.05, 0.3, fbm(u, v, 5, 5, 6, 260)), pit = fbm(u, v, 60, 60, 3, 270), br = fbm(u, v, 3, 80, 2, 275), rust = lerp3(rgb(0x3e2115), rgb(0x8a4a26), sat(0.5 + pit));
    return { h: 0.6 + r * 0.12 * (1 + pit) + br * 0.03 - r * 0.05, c: lerp3(mul(rgb(0x8f8c86), 0.9 + br * 0.2), rust, r), r: mix(0.38 + br * 0.12, 0.92, r), m: 1 - r * 0.9 };
  } },
  rug: { size: 1024, h: 704, bump: 1.6, f(u, v) {
    const X = (u - 0.5) * 2, Y = (v - 0.5) * 2, bx = 1 - Math.abs(X), by = (1 - Math.abs(Y)) * 0.7, e = Math.min(bx, by), weave = 0.5 + 0.5 * Math.sin(v * 704 * 0.9) * Math.sin(u * 1024 * 0.45), n = fbm(u, v, 8, 8, 4, 280);
    const A = rgb(0x5e1f1b), B = rgb(0x23262f), C = rgb(0xa88a5a), D = rgb(0x7a4a34);
    let c: RGB = A;
    if (e < 0.055) c = B; else if (e < 0.075) c = C; else if (e < 0.24) { const t = bx < by ? Y * 7 : X * 10, z = Math.abs(wrap(t) - 0.5) + Math.abs((e - 0.158) / 0.17); c = z < 0.28 ? C : z < 0.42 ? A : z < 0.52 ? D : B; } else if (e < 0.262) c = C;
    else { const ax = Math.abs(X), ay = Math.abs(Y) * 0.7, md = ax * 0.9 + ay * 1.5, st = Math.abs(wrap(md * 6) - 0.5); c = md < 0.55 ? (md < 0.16 ? C : st < 0.12 ? C : st < 0.27 ? B : A) : (Math.hypot(wrap(ax * 7) - 0.5, wrap(ay * 7) - 0.5) < 0.17 ? D : A); }
    const worn = smooth(0.0, 0.5, n + 0.3 * (1 - Math.hypot(X, Y))); c = lerp3(c, rgb(0x6e6250), worn * 0.45); c = mul(c, 0.72 + weave * 0.3 + n * 0.14);
    const fray = e < 0.012 + 0.012 * cell(Math.floor((bx < by ? v * 704 : u * 1024) / 5), 2); if (fray) c = mul(c, 0.5);
    return { h: 0.5 + weave * 0.3 + n * 0.12, c, r: 0.96, ao: 0.75 + weave * 0.25 };
  } },
  earth: { size: 1024, bump: 4, f(u, v) {
    const n = fbm(u, v, 5, 5, 6, 300), q = voronoi(u, v, 22, 22, 310, 1), peb = q.id > 0.9 ? smooth(0.1 + (q.id - 0.9) * 2.6, 0.06, q.d) * (0.5 + n) : 0, wet = smooth(0, 0.5, fbm(u, v, 3, 3, 3, 320));
    let c = lerp3(rgb(0x2a241d), rgb(0x5a4e40), sat(0.5 + n * 0.8)); c = lerp3(c, rgb(0x736b5e), peb * 0.7); c = mul(c, 1 - wet * 0.35); return { h: 0.45 + n * 0.35 + peb * 0.22, c, r: 0.95 - wet * 0.45, ao: 0.8 + n * 0.2 };
  } },
  bark: { size: 512, bump: 5, f(u, v) {
    const q = voronoi(wrap(u + fbm(u, v, 4, 4, 3, 330) * 0.06), v, 7, 3, 335, 1), r = smooth(0, 0.2, q.edge), n = fbm(u, v, 20, 8, 4, 340);
    return { h: r * 0.7 + n * 0.25, c: mul(lerp3(rgb(0x1a1613), rgb(0x4d443a), r), 0.85 + n * 0.4), r: 0.95, ao: 0.35 + 0.65 * r };
  } },
};

async function bake(name: string, d: Def) {
  const W = d.size, H = d.h ?? d.size, h = new Float32Array(W * H), col = Buffer.alloc(W * H * 3), nor = Buffer.alloc(W * H * 3), orm = Buffer.alloc(W * H * 3), dither = rand(9);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = d.f((x + 0.5) / W, (y + 0.5) / H), i = y * W + x; h[i] = t.h;
    for (let k = 0; k < 3; k++) col[i * 3 + k] = Math.round(sat(t.c[k]) * 255 + dither() - 0.5);
    orm[i * 3] = Math.round(sat(t.ao ?? 1) * 255); orm[i * 3 + 1] = Math.round(sat(t.r) * 255); orm[i * 3 + 2] = Math.round(sat(t.m ?? 0) * 255);
  }
  const k = d.bump * (W / 1024) * 6;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const l = h[y * W + ((x + W - 1) % W)], r = h[y * W + ((x + 1) % W)], u = h[((y + H - 1) % H) * W + x], b = h[((y + 1) % H) * W + x], nx = (l - r) * k, ny = (b - u) * k, n = Math.hypot(nx, ny, 1), i = (y * W + x) * 3; // +y is up in tangent space
    nor[i] = Math.round((nx / n * 0.5 + 0.5) * 255); nor[i + 1] = Math.round((ny / n * 0.5 + 0.5) * 255); nor[i + 2] = Math.round((1 / n * 0.5 + 0.5) * 255);
  }
  const raw = { raw: { width: W, height: H, channels: 3 as const } };
  await sharp(col, raw).webp({ quality: 84 }).toFile(`${OUT}/${name}_c.webp`);
  await sharp(nor, raw).webp({ quality: 88, smartSubsample: true }).toFile(`${OUT}/${name}_n.webp`);
  await sharp(orm, raw).resize(W / 2, H / 2).webp({ quality: 82 }).toFile(`${OUT}/${name}_r.webp`);
}
mkdirSync(OUT, { recursive: true });
const only = process.argv.slice(2);
for (const [n, d] of Object.entries(DEFS)) if (!only.length || only.includes(n)) { const t = Date.now(); await bake(n, d); console.log(n, `${Date.now() - t}ms`); }
