/** Marks on the floor: chalk that was drawn on purpose, and stains that were not. */
import * as THREE from 'three';
import { prng } from './build';
import { lit } from './materials';

const canvas = (draw: (g: CanvasRenderingContext2D, n: number) => void, n = 768) => { const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d')!; g.translate(n / 2, n / 2); draw(g, n); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
function chalk(g: CanvasRenderingContext2D) {
  const r = prng(8), stroke = (path: () => void, w: number) => { for (let i = 0; i < 5; i++) { g.save(); g.translate((r() - 0.5) * 3, (r() - 0.5) * 3); g.lineWidth = w * (0.4 + r() * 0.6); g.strokeStyle = `rgba(214,206,186,${0.25 + r() * 0.3})`; g.setLineDash([8 + r() * 26, r() * 7]); g.beginPath(); path(); g.stroke(); g.restore(); } };
  for (const [q, w] of [[360, 9], [336, 4], [212, 5]]) stroke(() => g.arc(0, 0, q, 0, 7), w); for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * 1.2566, b = a + 2.5133; stroke(() => { g.moveTo(Math.cos(a) * 336, Math.sin(a) * 336); g.lineTo(Math.cos(b) * 336, Math.sin(b) * 336); }, 5); }
  for (let i = 0; i < 28; i++) { const a = (i / 28) * 6.283; g.save(); g.rotate(a); g.translate(0, -274); const k = i % 4; stroke(() => { g.moveTo(-10, 16); g.lineTo(0, -18); if (k) g.lineTo(12, 14); if (k > 1) { g.moveTo(-8, 0); g.lineTo(10, -4); } if (k > 2) g.arc(0, 8, 7, 0, 5); }, 4); g.restore(); }
  for (let i = 0; i < 900; i++) { const a = r() * 6.3, d = 180 + r() * 195; g.fillStyle = `rgba(214,206,186,${r() * 0.09})`; g.fillRect(Math.cos(a) * d, Math.sin(a) * d, 2 + r() * 4, 2 + r() * 4); }
}
function stain(g: CanvasRenderingContext2D, n: number) { const r = prng(21); for (let i = 0; i < 70; i++) { const a = r() * 6.3, d = r() ** 1.6 * n * 0.33, s = n * (0.03 + r() * 0.13), x = Math.cos(a) * d, y = Math.sin(a) * d, q = g.createRadialGradient(x, y, s * 0.1, x, y, s); q.addColorStop(0, 'rgba(22,10,6,.34)'); q.addColorStop(0.75, 'rgba(26,12,7,.2)'); q.addColorStop(1, 'rgba(26,12,7,0)'); g.fillStyle = q; g.fillRect(x - s, y - s, s * 2, s * 2); } for (let i = 0; i < 26; i++) { const a = r() * 6.3, d = n * (0.2 + r() * 0.26); g.fillStyle = 'rgba(22,10,6,.4)'; g.beginPath(); g.ellipse(Math.cos(a) * d, Math.sin(a) * d, 2 + r() * 7, 2 + r() * 5, a, 0, 7); g.fill(); } }
const mats = new Map<string, THREE.MeshStandardMaterial>();
export function decal(kind: 'ritual_circle' | 'stain', x: number, z: number, rot: number, size: number): THREE.Mesh {
  let m = mats.get(kind); if (!m) { m = lit(new THREE.MeshStandardMaterial({ map: canvas(kind === 'stain' ? stain : chalk, kind === 'stain' ? 256 : 768), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, roughness: kind === 'stain' ? 0.35 : 0.95 })); mats.set(kind, m); }
  const o = new THREE.Mesh(new THREE.PlaneGeometry(size, size), m); o.rotation.set(-Math.PI / 2, 0, rot); o.position.set(x, 0.006, z); o.receiveShadow = true; o.renderOrder = 1; o.layers.set(1); return o;
}
