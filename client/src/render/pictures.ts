/** The Marrow family portraits, painted on canvas at load: flat shapes first, then thousands of brush strokes over them. */
import * as THREE from 'three';
import { EXTRA_PORTRAIT } from '../../../shared/unlocks';
import { prng } from './build';
import { lit } from './materials';

const W = 256, H = 344;
type Ctx2 = CanvasRenderingContext2D;
const ellipse = (g: Ctx2, x: number, y: number, rx: number, ry: number, c: string) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill(); };
const poly = (g: Ctx2, pts: number[], c: string) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.closePath(); g.fill(); };
function ground(g: Ctx2, a: string, b: string) { const q = g.createRadialGradient(W * 0.5, H * 0.38, 20, W * 0.5, H * 0.45, 230); q.addColorStop(0, a); q.addColorStop(1, b); g.fillStyle = q; g.fillRect(0, 0, W, H); }
function sitter(g: Ctx2, x: number, y: number, s: number, o: { coat: string; hair: string; skin?: string; long?: boolean; beard?: boolean; collar?: string; blank?: boolean }) {
  const skin = o.skin ?? '#a98a6c'; g.save(); g.translate(x, y); g.scale(s, s);
  if (o.long) ellipse(g, 0, 8, 47, 66, o.hair);
  poly(g, [-26, 58, -92, 100, -112, 260, 112, 260, 92, 100, 26, 58], o.coat); poly(g, [-26, 58, 0, 104, 26, 58], o.collar ?? '#b8ab8e'); poly(g, [-15, 30, -17, 70, 0, 84, 17, 70, 15, 30], '#7f654e');
  ellipse(g, 0, 0, 36, 47, skin); const sh = g.createLinearGradient(-36, 0, 40, 0); sh.addColorStop(0, 'rgba(230,200,160,.35)'); sh.addColorStop(0.55, 'rgba(40,20,10,0)'); sh.addColorStop(1, 'rgba(20,10,8,.75)'); g.fillStyle = sh; g.beginPath(); g.ellipse(0, 0, 36, 47, 0, 0, 7); g.fill();
  g.fillStyle = o.hair; g.beginPath(); g.ellipse(0, -14, 39, 40, 0, Math.PI, Math.PI * 2); g.ellipse(-3, -12, 34, 15, -0.12, 0, Math.PI, true); g.fill();
  if (o.blank) { g.globalAlpha = 0.95; for (let i = 0; i < 40; i++) { g.strokeStyle = i % 2 ? '#9d8e72' : '#c2b492'; g.lineWidth = 5; g.beginPath(); g.moveTo(-32 + i * 1.6, -36 + ((i * 13) % 9)); g.lineTo(-40 + i * 1.9, 38 - ((i * 7) % 11)); g.stroke(); } g.globalAlpha = 1; }
  else { for (const e of [-14, 14]) { ellipse(g, e, -3, 10, 7.5, 'rgba(50,28,18,.75)'); ellipse(g, e, -2, 6.5, 3.6, '#b9ab90'); ellipse(g, e, -2, 3.2, 3.4, '#120b07'); } g.strokeStyle = 'rgba(60,34,22,.8)'; g.lineWidth = 3; g.beginPath(); g.moveTo(2, 0); g.lineTo(6, 15); g.lineTo(-1, 17); g.stroke(); g.strokeStyle = 'rgba(90,40,32,.9)'; g.lineWidth = 3.4; g.beginPath(); g.moveTo(-11, 27); g.quadraticCurveTo(0, 25.5, 11, 27); g.stroke(); }
  if (o.beard) { g.fillStyle = o.hair; g.beginPath(); g.moveTo(-34, 6); g.quadraticCurveTo(-32, 62, 0, 70); g.quadraticCurveTo(32, 62, 34, 6); g.quadraticCurveTo(18, 22, 0, 21); g.quadraticCurveTo(-18, 22, -34, 6); g.fill(); } g.restore();
}
const SCENES: ((g: Ctx2) => void)[] = [
  (g) => { ground(g, '#4a3a28', '#150f0a'); sitter(g, 128, 124, 1, { coat: '#1c1a1c', hair: '#3a2c20', beard: true }); ellipse(g, 96, 300, 26, 14, '#a08060'); ellipse(g, 160, 304, 26, 14, '#a08060'); },
  (g) => { ground(g, '#3c4038', '#10120f'); sitter(g, 128, 124, 1, { coat: '#3d1f1d', hair: '#241812', long: true, collar: '#c4b594' }); },
  (g) => { ground(g, '#54503a', '#191610'); sitter(g, 128, 124, 0.94, { coat: '#6d6a52', hair: '#7a5a34', long: true, skin: '#bd9c7d' }); },
  (g) => { ground(g, '#3a4448', '#0f1314'); sitter(g, 128, 124, 0.94, { coat: '#2d3a42', hair: '#4a3420', skin: '#b8967a' }); ellipse(g, 196, 262, 40, 34, '#2a1d14'); ellipse(g, 206, 232, 23, 25, '#33241a'); ellipse(g, 214, 228, 3.5, 3.5, '#c9a860'); },
  (g) => { ground(g, '#433827', '#120e0a'); sitter(g, 76, 118, 0.56, { coat: '#1c1a1c', hair: '#3a2c20', beard: true }); sitter(g, 182, 122, 0.54, { coat: '#3d1f1d', hair: '#241812', long: true }); sitter(g, 128, 124, 0.62, { coat: '#26221f', hair: '#1d1510', blank: true }); sitter(g, 86, 226, 0.46, { coat: '#6d6a52', hair: '#7a5a34', long: true }); sitter(g, 172, 228, 0.46, { coat: '#2d3a42', hair: '#4a3420' }); },
  (g) => { const q = g.createLinearGradient(0, 0, 0, H); q.addColorStop(0, '#141b28'); q.addColorStop(0.6, '#39445a'); q.addColorStop(0.62, '#8a93a0'); q.addColorStop(1, '#4a5261'); g.fillStyle = q; g.fillRect(0, 0, W, H); for (let i = 0; i < 15; i++) { const x = (i * 53) % 270 - 6, h = 120 + ((i * 37) % 70); poly(g, [x - 24, 222, x, 222 - h, x + 24, 222], i % 2 ? '#0c1016' : '#121823'); } poly(g, [66, 246, 66, 176, 194, 176, 194, 246], '#1c1510'); poly(g, [52, 180, 128, 128, 208, 180], '#c0c7d0'); poly(g, [62, 180, 128, 136, 198, 180], '#2c241e'); poly(g, [92, 220, 92, 196, 114, 196, 114, 220], '#d99a3c'); poly(g, [146, 220, 146, 196, 168, 196, 168, 220], '#0a0807'); ellipse(g, 198, 48, 15, 15, '#c9c7b4'); },
  (g) => { ground(g, '#3b2c1f', '#0e0a07'); ellipse(g, 128, 172, 88, 88, '#1f140d'); ellipse(g, 128, 172, 78, 78, '#34493a'); for (let i = 0; i < 5; i++) { g.save(); g.translate(128, 172); g.rotate(i * 1.05 - 0.6); g.fillStyle = i === 4 ? '#5a1c16' : '#c4b48c'; g.fillRect(24, -14, 20, 30); g.restore(); } for (const [x, y] of [[128, 42], [26, 172], [230, 172]]) { g.fillStyle = '#2a1b12'; g.fillRect(x - 20, y - 20, 40, 40); } g.fillStyle = '#4a3020'; g.save(); g.translate(150, 318); g.rotate(0.35); g.fillRect(-20, -20, 40, 40); g.restore(); },
  (g) => { g.fillStyle = '#1a120d'; g.fillRect(0, 0, W, H); for (let i = 0; i < 9; i++) { const k = 0.8 ** i, w = W * k, h = H * k, v = Math.max(8, 74 - i * 9); g.fillStyle = `rgb(${v + 14},${v},${v * 0.72})`; g.fillRect((W - w) / 2, (H - h) / 2 - i * 3, w, h); g.fillStyle = `rgba(230,170,90,${0.5 - i * 0.05})`; g.beginPath(); g.ellipse(W / 2, (H - h) / 2 - i * 3 + h * 0.1, w * 0.05, w * 0.03, 0, 0, 7); g.fill(); } ellipse(g, 128, 146, 5, 13, '#050403'); ellipse(g, 128, 131, 4, 5, '#050403'); },
  // Hung only after enough nights. Three more, and one place left for another.
  (g) => { g.fillStyle = '#3f3a2c'; g.fillRect(0, 0, W, H); for (let x = 8; x < W; x += 32) for (let y = 14; y < H; y += 38) { g.fillStyle = 'rgba(150,132,92,.5)'; g.beginPath(); g.ellipse(x + (Math.floor(y / 38) % 2) * 16, y, 6, 11, 0, 0, 7); g.fill(); } g.strokeStyle = 'rgba(20,14,8,.65)'; g.lineWidth = 3; g.strokeRect(58, 72, 140, 196); ellipse(g, 128, 164, 5, 5, '#120d08'); g.fillStyle = 'rgba(10,7,4,.45)'; g.fillRect(62, 76, 132, 188); },
  (g) => { g.fillStyle = '#2b2018'; g.fillRect(0, 0, W, H); const q = g.createLinearGradient(0, 40, 0, 300); q.addColorStop(0, '#1b2636'); q.addColorStop(1, '#55647a'); g.fillStyle = q; g.fillRect(28, 40, 200, 252); for (const [x, y, c, s] of [[70, 156, '#8a3a2a', 0.5], [112, 146, '#46657a', 0.54], [152, 150, '#9c7834', 0.52], [192, 160, '#5f6e4a', 0.48]] as const) { sitter(g, x, y, s, { coat: c, hair: c, skin: '#100c0a' }); ellipse(g, x, y, 15, 20, '#0c0908'); } g.fillStyle = '#4a3626'; g.fillRect(122, 40, 12, 252); g.fillRect(28, 158, 200, 11); g.strokeStyle = '#5c4430'; g.lineWidth = 14; g.strokeRect(28, 40, 200, 252); },
  (g) => { ground(g, '#4a3826', '#120c08'); ellipse(g, 120, 176, 74, 60, '#1c120b'); ellipse(g, 120, 172, 68, 55, '#2f4335'); for (const [x, y] of [[120, 76], [22, 172], [212, 172], [120, 276]]) { g.fillStyle = '#5a3c26'; g.fillRect(x - 17, y - 17, 34, 34); g.fillStyle = '#3a2516'; g.fillRect(x - 13, y - 13, 26, 26); } poly(g, [172, 344, 256, 262, 256, 344], 'rgba(4,2,1,.85)'); poly(g, [196, 304, 256, 236, 256, 290, 214, 328], 'rgba(4,2,1,.8)'); },
];
/** The family and the strangers; anything a night has earned comes after them. */
const COMMON = 8;
export const PICTURES = SCENES.length;

export function paintGallery(): { material: THREE.MeshStandardMaterial; eyes: boolean[] } {
  const c = document.createElement('canvas'); c.width = W * 4; c.height = H * 3; const g = c.getContext('2d', { willReadFrequently: true }); if (!g) throw new Error('2D canvas is not available');
  SCENES.forEach((draw, n) => {
    const t = document.createElement('canvas'); t.width = W; t.height = H; const q = t.getContext('2d', { willReadFrequently: true })!; draw(q);
    const src = q.getImageData(0, 0, W, H).data, r = prng(n + 3), ox = (n % 4) * W, oy = Math.floor(n / 4) * H; g.save(); g.beginPath(); g.rect(ox, oy, W, H); g.clip(); g.drawImage(t, ox, oy);
    for (let i = 0; i < 5200; i++) { const big = i < 1600, x = r() * W, y = r() * H, k = (Math.floor(y) * W + Math.floor(x)) * 4, j = (r() - 0.5) * 26, a = Math.sin(x * 0.03 + n) * 1.2 + Math.cos(y * 0.025) * 1.1 + (r() - 0.5) * 0.7, l = big ? 8 + r() * 10 : 3 + r() * 5; g.strokeStyle = `rgba(${src[k] + j},${src[k + 1] + j},${src[k + 2] + j * 0.8},${big ? 0.35 : 0.5})`; g.lineWidth = big ? 4 : 1.7; g.beginPath(); g.moveTo(ox + x - Math.cos(a) * l, oy + y - Math.sin(a) * l); g.lineTo(ox + x + Math.cos(a) * l, oy + y + Math.sin(a) * l); g.stroke(); }
    g.strokeStyle = 'rgba(12,8,5,.35)'; g.lineWidth = 0.6; for (let i = 0; i < 46; i++) { let x = ox + r() * W, y = oy + r() * H; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (r() - 0.5) * 20; y += (r() - 0.4) * 20; g.lineTo(x, y); } g.stroke(); } // craquelure
    const v = g.createRadialGradient(ox + W / 2, oy + H / 2, 90, ox + W / 2, oy + H / 2, 220); v.addColorStop(0, 'rgba(30,16,4,.08)'); v.addColorStop(1, 'rgba(8,5,2,.75)'); g.fillStyle = v; g.fillRect(ox, oy, W, H); g.restore();
  });
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  return { material: lit(new THREE.MeshStandardMaterial({ map, roughness: 0.5 })), eyes: [true, true, true, true, false, false, false, false, false, false, false] };
}
export const pictureOf = (n: number) => (n >= EXTRA_PORTRAIT ? COMMON + (((n - EXTRA_PORTRAIT) / 8) % (PICTURES - COMMON)) : n % COMMON);
/** A canvas quad showing picture `n`. */
export function pictureGeometry(n: number): THREE.PlaneGeometry { const g = new THREE.PlaneGeometry(0.51, 0.69), uv = g.getAttribute('uv'), i = pictureOf(n), x = i % 4, y = Math.floor(i / 4); for (let k = 0; k < uv.count; k++) uv.setXY(k, (x + uv.getX(k)) / 4, 1 - (y + 1 - uv.getY(k)) / 3); return g; }
