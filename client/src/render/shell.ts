/** Walls, floors, ceilings, windows and boarded doorways for one room, in coordinates local to its corner. */
import * as THREE from 'three';
import { CEIL_H, DOOR_H, DOOR_W, LEVEL_H, WALL } from '../../../shared/constants';
import { dirVec } from '../../../shared/geom';
import type { DoorState, LinkState, RoomState } from '../../../shared/types';
import { Builder, prng } from './build';
import { SURFACES, type MatKey, type Surface } from './materials';
import { ROOM_STYLE } from './roomStyle';

interface Opening { a0: number; a1: number; y0: number; y1: number }
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const LOW = 0.95, STEP = 0.55;
const splits = (a: number, b: number, step = STEP) => { const n = Math.max(1, Math.ceil((b - a) / step)); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };

export interface ShellInfo { windows: { x: number; z: number; dir: number; w: number; open: boolean }[] }

export function buildShell(b: Builder, r: RoomState, doors: DoorState[], links: LinkState[], outside: (x: number, z: number) => boolean): ShellInfo {
  const st = ROOM_STYLE[r.type], rnd = prng(r.id * 31 + 5), attic = r.type === 'attic', W = r.w, D = r.d, I = WALL;
  const mine = doors.filter((d) => d.a === r.id || d.b === r.id), link = links.find((l) => l.lower === r.id || l.upper === r.id);
  const hole = link && link.upper === r.id ? 'floor' : link ? 'ceil' : null, hx = link ? link.x - r.x : 0, hz = link ? link.z - r.z : 0;
  const I4 = new THREE.Matrix4();
  const grid = (mat: MatKey, tint: number, us: number[], vs: number[], p: (u: number, v: number) => [number, number, number], n: [number, number, number], uv: (u: number, v: number) => [number, number], shade: (u: number, v: number) => number) => {
    const pos: number[] = [], nor: number[] = [], uvs: number[] = [], sh: number[] = [], idx: number[] = [], w = us.length, a = p(us[0], vs[0]), bb = p(us[1], vs[0]), c = p(us[0], vs[1]);
    const nx = (bb[1] - a[1]) * (c[2] - a[2]) - (bb[2] - a[2]) * (c[1] - a[1]), ny = (bb[2] - a[2]) * (c[0] - a[0]) - (bb[0] - a[0]) * (c[2] - a[2]), nz = (bb[0] - a[0]) * (c[1] - a[1]) - (bb[1] - a[1]) * (c[0] - a[0]), flip = nx * n[0] + ny * n[1] + nz * n[2] < 0, size = SURFACES[mat as Surface] || 1;
    for (const v of vs) for (const u of us) { pos.push(...p(u, v)); nor.push(...n); const q = uv(u, v); uvs.push(q[0] / size, q[1] / size); sh.push(shade(u, v)); }
    for (let j = 0; j < vs.length - 1; j++) for (let i = 0; i < w - 1; i++) { const q = j * w + i; if (flip) idx.push(q, q + w, q + 1, q + 1, q + w, q + w + 1); else idx.push(q, q + 1, q + w, q + 1, q + w + 1, q + w); }
    b.raw(mat, I4, pos, nor, uvs, idx, tint, sh);
  };

  // --- floor and ceiling, leaving a hole where a ladder passes
  const flat = (y: number, up: boolean, mat: MatKey, tint: number, holed: boolean) => {
    const shade = (x: number, z: number) => { const e = Math.min(x - I, W - I - x), f = Math.min(z - I, D - I - z); return (0.42 + 0.58 * sm(-0.05, 0.75, e)) * (0.42 + 0.58 * sm(-0.05, 0.75, f)); };
    const cells = (x0: number, x1: number, z0: number, z1: number) => { if (x1 - x0 < 0.01 || z1 - z0 < 0.01) return; grid(mat, tint, splits(x0, x1), splits(z0, z1), (x, z) => [x, y, z], [0, up ? 1 : -1, 0], (x, z) => (W >= D ? [z + r.z, x + r.x] : [x + r.x, z + r.z]), shade); };
    if (!holed) { cells(I, W - I, I, D - I); return; }
    const x0 = Math.max(I, hx - 0.44), x1 = Math.min(W - I, hx + 0.44), z0 = Math.max(I, hz - 0.44), z1 = Math.min(D - I, hz + 0.44);
    cells(I, x0, I, D - I); cells(x1, W - I, I, D - I); cells(x0, x1, I, z0); cells(x0, x1, z1, D - I);
  };
  flat(0, true, st.floor[0], st.floor[1], hole === 'floor');
  if (attic) {
    // A pitched roof along the longer axis.
    const long = W >= D, L = long ? W : D, S = long ? D : W, eave = 2.12, ridge = 3.2;
    for (const s of [0, 1]) { const y = (v: number) => eave + (ridge - eave) * v, z = (v: number) => (s ? S - I - v * (S / 2 - I) : I + v * (S / 2 - I)); grid('boards', st.ceil[1], splits(I, L - I), splits(0, 1, 0.25), (u, v) => (long ? [u, y(v), z(v)] : [z(v), y(v), u]), long ? [0, -0.94, s ? -0.34 : 0.34] : [s ? -0.34 : 0.34, -0.94, 0], (u, v) => [u, v * 3], (u, v) => (0.45 + 0.55 * sm(0, 0.7, Math.min(u - I, L - I - u))) * (0.55 + 0.45 * v)); }
    for (let u = 0.9; u < L - 0.5; u += 1.35) for (const s of [-1, 1]) { const len = Math.hypot(S / 2 - I, ridge - eave), at: [number, number, number] = long ? [u, (eave + ridge) / 2 - 0.05, S / 2 + s * (S / 4 - I / 2)] : [S / 2 + s * (S / 4 - I / 2), (eave + ridge) / 2 - 0.05, u], ang = Math.atan2(ridge - eave, S / 2 - I); b.box(long ? 0.09 : len, 0.13, long ? len : 0.09, { at, rot: long ? [s * ang, 0, 0] : [0, 0, -s * ang], color: 0x6b543f, grain: long ? 'z' : 'x' }); }
    b.box(long ? L - 0.3 : 0.12, 0.16, long ? 0.12 : L - 0.3, { at: long ? [L / 2, ridge - 0.08, S / 2] : [S / 2, ridge - 0.08, L / 2], color: 0x5e4a38 });
  } else {
    flat(CEIL_H, false, st.ceil[0], st.ceil[1], hole === 'ceil');
    if (st.beams) { const long = W >= D, L = long ? W : D, S = long ? D : W; for (let u = 1; u < L - 0.6; u += 1.55) if (!(hole === 'ceil' && Math.abs(u - (long ? hx : hz)) < 0.58)) b.box(long ? 0.16 : S - 0.3, 0.17, long ? S - 0.3 : 0.16, { at: long ? [u, CEIL_H - 0.075, S / 2] : [S / 2, CEIL_H - 0.075, u], color: 0x6b4c36, bevel: 0.012 }); }
  }

  // --- walls
  const windows: ShellInfo['windows'] = r.windows.map((w) => { const v = dirVec(w.dir); return { ...w, open: r.level >= 0 && outside(w.x + v.x * 0.7, w.z + v.z * 0.7) }; });
  for (const dir of [0, 1, 2, 3] as const) {
    const v = dirVec(dir), alongX = v.x === 0, len = alongX ? W : D, plane = alongX ? (v.z > 0 ? D - I : I) : v.x > 0 ? W - I : I, n: [number, number, number] = [-v.x, 0, -v.z];
    const P = (a: number, y: number, depth = 0): [number, number, number] => (alongX ? [a, y, plane + v.z * depth] : [plane + v.x * depth, y, a]);
    const holes: Opening[] = [];
    const on = (o: { x: number; z: number }) => (alongX ? Math.abs(o.z - (r.z + (v.z > 0 ? D : 0))) < 0.01 : Math.abs(o.x - (r.x + (v.x > 0 ? W : 0))) < 0.01), along = (o: { x: number; z: number }) => (alongX ? o.x - r.x : o.z - r.z);
    for (const d of mine) if ((d.axis === 'x') === alongX && on(d)) holes.push({ a0: along(d) - DOOR_W / 2, a1: along(d) + DOOR_W / 2, y0: 0, y1: DOOR_H });
    const sealed = r.sockets.filter((s) => !s.door && s.dir === dir); for (const s of sealed) holes.push({ a0: along(s) - DOOR_W / 2, a1: along(s) + DOOR_W / 2, y0: 0, y1: DOOR_H });
    const wins = windows.filter((w) => w.dir === dir); for (const w of wins) holes.push({ a0: along(w) - w.w / 2, a1: along(w) + w.w / 2, y0: 0.92, y1: 2.06 });
    const top = (a: number) => { if (!attic) return CEIL_H; const long = W >= D, S = long ? D : W; return alongX === long ? 2.12 : 2.12 + 1.08 * (1 - Math.abs(a - S / 2) / (S / 2 - I)); };
    const cuts = [I, len - I, ...holes.flatMap((h) => [h.a0, h.a1]), ...(attic ? [len / 2] : [])].filter((a) => a >= I - 1e-6 && a <= len - I + 1e-6).sort((p, q) => p - q);
    const shade = (a: number, y: number) => (0.4 + 0.6 * sm(-0.05, 0.7, Math.min(a - I, len - I - a))) * (0.5 + 0.5 * sm(-0.1, 0.55, y)) * (0.5 + 0.5 * sm(-0.1, 0.6, top(a) - y));
    const panel = (a0: number, a1: number, y0: number, y1: (a: number) => number, coat: [MatKey, number]) => { if (a1 - a0 < 0.005) return; grid(coat[0], coat[1], splits(a0, a1), splits(0, 1, 0.28), (a, t) => P(a, y0 + (y1(a) - y0) * t), n, (a, t) => [a + (dir * 1.7 + r.id), y0 + (y1(a) - y0) * t], (a, t) => shade(a, y0 + (y1(a) - y0) * t)); };
    for (let i = 0; i < cuts.length - 1; i++) {
      const a0 = cuts[i], a1 = cuts[i + 1]; if (a1 - a0 < 0.005) continue;
      const mid = (a0 + a1) / 2, h = holes.find((q) => mid > q.a0 && mid < q.a1), run = (y0: number, y1: (a: number) => number) => { if (st.low && y0 < LOW - 0.01) { const cap = Math.min(LOW, y1(mid)); panel(a0, a1, y0, () => cap, st.low); if (y1(mid) > LOW + 0.01) panel(a0, a1, LOW, y1, st.high); } else panel(a0, a1, y0, y1, st.high); };
      if (!h) run(0, top); else { if (h.y0 > 0) run(0, () => h.y0); run(h.y1, top); }
      const skirt = !h || h.y0 > 0, rail = skirt && st.low && (!h || h.y0 > LOW + 0.05);
      const strip = (y: number, hh: number, dd: number) => b.box(alongX ? a1 - a0 : dd, hh, alongX ? dd : a1 - a0, { at: P(mid, y, -dd / 2), color: st.trim, bevel: 0.006 });
      if (skirt && r.type !== 'basement' && r.type !== 'ritual') strip(0.06, 0.12, 0.022); if (rail) strip(LOW, 0.05, 0.034); if (!attic && !['basement', 'ritual', 'secret'].includes(r.type)) strip(CEIL_H - 0.035, 0.07, 0.05);
    }
    // boarded doorways: a frame, darkness, and planks somebody was in a hurry with
    for (const s of sealed) {
      const a = along(s); b.with(P(a, 0), Math.atan2(-v.x, -v.z), () => {
        b.box(DOOR_W, DOOR_H, 0.02, { at: [0, DOOR_H / 2, -0.12], mat: 'boards', color: 0x4a4038, bevel: 0 }); b.box(DOOR_W, 0.02, 0.16, { at: [0, -0.008, -0.06], mat: 'boards', color: 0x3a2e24, bevel: 0 }); b.box(DOOR_W, 0.02, 0.16, { at: [0, DOOR_H - 0.004, -0.06], color: 0x3a2a1e, bevel: 0 }); for (const x of [-1, 1]) b.box(0.02, DOOR_H, 0.14, { at: [x * (DOOR_W / 2 - 0.01), DOOR_H / 2, -0.07], color: 0x3a2a1e, bevel: 0 });
        casing(b, st.trim, 0.012); const k = 4 + Math.floor(rnd() * 2); for (let i = 0; i < k; i++) { const y = 0.3 + (i / (k - 1)) * 1.55 + (rnd() - 0.5) * 0.12, t = (rnd() - 0.5) * 0.26, w = 1.12 + rnd() * 0.14; b.box(w, 0.13 + rnd() * 0.05, 0.026, { at: [(rnd() - 0.5) * 0.06, y, 0.035 + i * 0.004], rot: [0, 0, t], color: [0x8a7156, 0x75604a, 0x9a8266][i % 3] }); for (const x of [-1, 1]) b.sphere(0.009, { at: [x * w * 0.44, y + x * w * 0.44 * Math.tan(t), 0.054 + i * 0.004], mat: 'metal', color: 0x4a443e, seg: 6 }); }
      });
    }
    for (const w of wins) b.with(P(along(w), 0), Math.atan2(-v.x, -v.z), () => windowFrame(b, w.w, w.open, st.trim, rnd));
    for (const d of mine) if ((d.axis === 'x') === alongX && on(d)) b.with(P(along(d), 0), Math.atan2(-v.x, -v.z), () => casing(b, st.trim, 0.012));
  }
  // --- hanging lamps
  for (const l of r.lights) if (l.kind === 'ceiling') b.with([l.x - r.x, 0, l.z - r.z], 0, () => { const top = attic ? 3 : CEIL_H; b.cyl(0.006, 0.006, top - l.y - 0.1, { at: [0, (top + l.y + 0.1) / 2, 0], mat: 'plain', color: 0x14110f, seg: 5 }); b.cyl(0.05, 0.05, 0.02, { at: [0, top - 0.01, 0], mat: 'metal', color: 0x5a544c, seg: 14 }); b.lathe([[0.2, 0.0], [0.19, 0.012], [0.06, 0.1], [0.03, 0.15], [0.025, 0.15], [0.055, 0.092], [0.185, 0.002]], { at: [0, l.y, 0], mat: 'metal', color: 0x55625c, seg: 24 }); });
  // --- hatch lining and ladder
  if (link) {
    const upper = hole === 'floor', y0 = upper ? -(LEVEL_H - CEIL_H) : CEIL_H, y1 = upper ? 0 : LEVEL_H, k = 0.44;
    for (const [x, z, ry] of [[0, k, 0], [k, 0, 1], [0, -k, 2], [-k, 0, 3]]) b.with([hx + x, (y0 + y1) / 2, hz + z], (ry * Math.PI) / 2, () => b.box(k * 2 + 0.06, y1 - y0, 0.03, { mat: 'boards', color: 0x8a7a68, bevel: 0 }));
    if (upper) for (const [x, z, w, d] of [[0, k + 0.03, 1.04, 0.09], [0, -k - 0.03, 1.04, 0.09], [k + 0.03, 0, 0.09, 0.9], [-k - 0.03, 0, 0.09, 0.9]]) b.box(w, 0.035, d, { at: [hx + x, 0.015, hz + z], color: st.trim });
    else { const o = dirVec(link.dirLower); b.with([hx - o.x * 0.3, 0, hz - o.z * 0.3], Math.atan2(o.x, o.z), () => { for (const x of [-1, 1]) b.box(0.05, LEVEL_H + 0.35, 0.035, { at: [x * 0.22, (LEVEL_H + 0.35) / 2, 0], color: 0x9a7a56, grain: 'y' }); for (let i = 0; i < 12; i++) b.cyl(0.016, 0.016, 0.44, { at: [0, 0.22 + i * 0.28, 0], rot: [0, 0, Math.PI / 2], color: 0x9a7a56, seg: 8 }); }); }
  }
  return { windows };
}
function casing(b: Builder, color: number, out: number) {
  for (const x of [-1, 1]) b.box(0.1, DOOR_H + 0.05, 0.036, { at: [x * (DOOR_W / 2 + 0.045), (DOOR_H + 0.05) / 2, out], color, bevel: 0.01 }); b.box(DOOR_W + 0.26, 0.12, 0.044, { at: [0, DOOR_H + 0.055, out], color, bevel: 0.012 });
}
function windowFrame(b: Builder, w: number, open: boolean, trim: number, rnd: () => number) {
  const y0 = 0.92, y1 = 2.06, cy = (y0 + y1) / 2, h = y1 - y0;
  for (const x of [-1, 1]) { b.box(0.02, h, 0.16, { at: [x * (w / 2 - 0.01), cy, -0.075], color: trim, bevel: 0 }); b.box(0.085, h + 0.1, 0.034, { at: [x * (w / 2 + 0.035), cy, 0.012], color: trim, bevel: 0.01 }); }
  b.box(w, 0.02, 0.16, { at: [0, y1 - 0.01, -0.075], color: trim, bevel: 0 }); b.box(w + 0.2, 0.1, 0.04, { at: [0, y1 + 0.045, 0.012], color: trim, bevel: 0.01 }); b.box(w + 0.22, 0.036, 0.24, { at: [0, y0 - 0.008, -0.03], color: trim, bevel: 0.01 });
  if (open) {
    b.box(w, h, 0.004, { at: [0, cy, -0.12], mat: 'glass', color: 0x9fb4c4, bevel: 0 }); b.box(0.032, h, 0.03, { at: [0, cy, -0.118], color: trim }); b.box(w, 0.032, 0.03, { at: [0, cy + 0.12, -0.118], color: trim }); for (const x of [-1, 1]) b.box(0.016, h, 0.02, { at: [x * w * 0.25, cy, -0.118], color: trim }); b.box(w, 0.016, 0.02, { at: [0, cy - 0.24, -0.118], color: trim });
  } else { b.box(w, h, 0.02, { at: [0, cy, -0.13], mat: 'boards', color: 0x51453a, bevel: 0 }); for (let i = 0; i < 4; i++) b.box(w + 0.06, 0.2, 0.024, { at: [0, y0 + 0.18 + i * 0.27, -0.07 + i * 0.004], rot: [0, 0, (rnd() - 0.5) * 0.12], color: 0x8a7156 }); }
  b.cyl(0.011, 0.011, w + 0.4, { at: [0, y1 + 0.12, 0.09], rot: [0, 0, Math.PI / 2], mat: 'brass', color: 0x8a7040, seg: 8 });
  for (const s of [-1, 1]) { const ph = rnd() * 6, wd = 0.24 + rnd() * 0.12; b.cloth(18, 14, (u, v) => { const x = s * (w / 2 + 0.13 - u * wd * (1 - 0.25 * Math.sin(v * Math.PI))), z = 0.09 + 0.032 * Math.sin(u * 22 + ph) * (0.5 + 0.5 * v); return [x, y1 + 0.11 - v * 1.42, z]; }, { color: 0x6e5a50 }); }
}
