/**
 * The cabin may hold sixty lamps, but only a fixed handful of GPU lights ever exist. Each frame the most
 * important visible sources claim them, fade in, and are clipped to their room (see materials.ts).
 */
import * as THREE from 'three';
import { LEVEL_H } from '../../../shared/constants';
import { dirVec } from '../../../shared/geom';
import type { LightState, RoomState } from '../../../shared/types';
import type { Quality } from '../core/settings';
import { lightMask, MAX_POINTS, MAX_SPOTS } from './materials';

export type LampKind = LightState['kind'] | 'moon' | 'rite' | 'exit';
export interface Lamp { id: string; kind: LampKind; x: number; y: number; z: number; room: RoomState; on: boolean; electric: boolean; phase: number; flickerUntil: number; dir?: number; level?: number }
export interface Portal { x: number; z: number; axis: 'x' | 'z'; open: number }
const SPEC: Record<LampKind, { color: number; power: number; range: number; waver: number; key?: boolean }> = {
  ceiling: { color: 0xffc88e, power: 10, range: 11, waver: 0.02, key: true }, lamp: { color: 0xffb873, power: 4.6, range: 7.5, waver: 0.02 }, candle: { color: 0xff9a4a, power: 3, range: 7, waver: 0.16 },
  fire: { color: 0xff7a30, power: 7, range: 10, waver: 0.3, key: true }, lantern: { color: 0xffb060, power: 3.4, range: 7, waver: 0.06, key: true }, ember: { color: 0xff4a1a, power: 1.6, range: 5, waver: 0.25 }, moon: { color: 0x86aede, power: 2.1, range: 8, waver: 0 }, rite: { color: 0xff2a14, power: 5, range: 8, waver: 0.3 }, exit: { color: 0xbfd8f0, power: 9, range: 12, waver: 0.05, key: true },
};
export const QUALITY_LIGHTS: Record<Quality, { points: number; keys: number; remotes: number; map: number }> = { low: { points: 5, keys: 0, remotes: 1, map: 512 }, medium: { points: 8, keys: 1, remotes: 3, map: 1024 }, high: { points: MAX_POINTS, keys: 2, remotes: 3, map: 1024 } };

function cookie(): THREE.CanvasTexture { // the uneven disc a cheap torch throws
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); const q = g.createRadialGradient(128, 128, 4, 128, 128, 126);
  for (const [s, v] of [[0, 1], [0.16, 0.96], [0.3, 0.7], [0.42, 0.62], [0.5, 0.42], [0.8, 0.16], [1, 0]]) q.addColorStop(s, `rgb(${v * 255},${v * 250},${v * 238})`); g.fillStyle = q; g.fillRect(0, 0, 256, 256);
  g.globalAlpha = 0.12; g.strokeStyle = '#000'; for (let i = 0; i < 6; i++) { g.lineWidth = 2 + (i % 3); g.beginPath(); g.arc(128 + i, 128 - i, 18 + i * 13, 0, 7); g.stroke(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
interface Slot<L extends THREE.Light> { light: L; lamp: Lamp | null; level: number }

export class LightPool {
  readonly group = new THREE.Group(); readonly flash: THREE.SpotLight; remotes: THREE.SpotLight[] = [];
  private points: Slot<THREE.PointLight>[] = []; private keys: Slot<THREE.SpotLight>[] = []; private frame = 0; private q: Quality = 'medium';
  readonly ambient = new THREE.HemisphereLight(0x8296b4, 0x3a2c20, 0.62);
  constructor() {
    this.flash = new THREE.SpotLight(0xfff0d8, 0, 19, 0.5, 0.45, 1.5); this.flash.map = cookie(); this.flash.castShadow = true; this.flash.shadow.camera.near = 0.12; this.flash.shadow.camera.far = 19; this.flash.shadow.bias = -0.0012; this.flash.shadow.normalBias = 0.02; this.flash.shadow.radius = 2.2; this.group.add(this.ambient, this.flash, this.flash.target);
  }
  setQuality(q: Quality) {
    this.q = q; const n = QUALITY_LIGHTS[q]; for (const s of [...this.points, ...this.keys]) { this.group.remove(s.light); s.light.dispose(); } for (const r of this.remotes) { this.group.remove(r, r.target); r.dispose(); }
    this.flash.shadow.mapSize.set(n.map, n.map); this.flash.shadow.map?.dispose(); this.flash.shadow.map = null;
    this.keys = Array.from({ length: n.keys }, () => { const l = new THREE.SpotLight(0xffffff, 0, 12, 1.22, 0.55, 2); l.castShadow = true; l.shadow.mapSize.set(n.map, n.map); l.shadow.camera.near = 0.08; l.shadow.camera.far = 12; l.shadow.bias = -0.0016; l.shadow.normalBias = 0.03; l.shadow.radius = 3; l.shadow.autoUpdate = false; this.group.add(l, l.target); return { light: l, lamp: null, level: 0 }; });
    this.remotes = Array.from({ length: n.remotes }, () => { const l = new THREE.SpotLight(0xfff0d8, 0, 13, 0.42, 0.7, 1.7); this.group.add(l, l.target); return l; });
    this.points = Array.from({ length: n.points }, () => { const l = new THREE.PointLight(0xffffff, 0, 8, 2); this.group.add(l); return { light: l, lamp: null, level: 0 }; });
  }

  /** `portals(room)` lists that room's doorways with how far open they are. */
  update(dt: number, time: number, lamps: Lamp[], eye: THREE.Vector3, portals: (r: RoomState) => Portal[], stirred: Set<number>, calm: boolean) {
    this.frame++;
    const want = lamps.filter((l) => l.on).map((l) => { const d = Math.hypot(l.x - eye.x, l.y - eye.y, l.z - eye.z), held = this.points.some((s) => s.lamp?.id === l.id); return { l, score: ((SPEC[l.kind].power + 1) / (1 + d * d * 0.12)) * (held ? 1.3 : 1) }; }).sort((a, b) => b.score - a.score);
    this.assign(this.points, want.map((w) => w.l), dt); this.assign(this.keys, want.filter((w) => SPEC[w.l.kind].key).map((w) => w.l), dt);
    const wave = (l: Lamp) => { const s = SPEC[l.kind]; let v = 1 - s.waver * (0.5 + 0.28 * Math.sin(time * 9.1 + l.phase) + 0.22 * Math.sin(time * 17.3 + l.phase * 2.7)); if (l.flickerUntil > time) v *= calm ? 0.6 + 0.2 * Math.sin(time * 4) : Math.sin(time * 41 + l.phase) * Math.sin(time * 17 + l.phase) > -0.1 ? 1 : 0.06; return v * (l.level ?? 1); };
    this.points.forEach((s, i) => { const l = s.lamp; if (!l || s.level < 0.004) { s.light.intensity = 0; return; } const spec = SPEC[l.kind], keyed = this.keys.some((k) => k.lamp === l && k.level > 0.5); s.light.position.set(l.x, l.y + (l.kind === 'ceiling' ? -0.08 : l.kind === 'candle' ? 0.2 : 0), l.z); s.light.color.set(spec.color); s.light.distance = spec.range; s.light.intensity = spec.power * wave(l) * s.level * (keyed ? 0.6 : 1); this.mask('P', i, s.light.position, l.room, portals(l.room)); });
    this.keys.forEach((s, i) => {
      const l = s.lamp; if (!l || s.level < 0.004) { s.light.intensity = 0; return; } const spec = SPEC[l.kind], v = dirVec(l.dir ?? 0); s.light.color.set(spec.color); s.light.distance = spec.range + 2;
      if (l.kind === 'ceiling') { s.light.position.set(l.x, l.y - 0.02, l.z); s.light.target.position.set(l.x, l.y - 2, l.z + 0.001); s.light.angle = 1.27; } else { s.light.position.set(l.x + v.x * 0.25, l.y + 0.12, l.z + v.z * 0.25); s.light.target.position.set(l.x + v.x * 3, l.y - 0.25, l.z + v.z * 3); s.light.angle = 1.2; }
      s.light.target.updateMatrixWorld(); s.light.intensity = spec.power * 1.9 * wave(l) * s.level; this.mask('S', i + 1, s.light.position, l.room, portals(l.room)); if (stirred.has(l.room.id) && this.frame % (this.q === 'high' ? 1 : 2) === 0) s.light.shadow.needsUpdate = true;
    });
    this.open('S', 0);
  }
  /** A teammate's torch, clipped to the room they stand in. */
  remote(i: number, on: boolean, at: THREE.Vector3, to: THREE.Vector3, room: RoomState | null, portals: Portal[]) {
    const l = this.remotes[i]; if (!l) return; l.intensity = on && room ? 26 : 0; if (!on || !room) return; l.position.copy(at); l.target.position.copy(to); l.target.updateMatrixWorld(); this.mask('S', 1 + this.keys.length + i, at, room, portals);
  }
  private assign<L extends THREE.Light>(slots: Slot<L>[], want: Lamp[], dt: number) {
    const top = want.slice(0, slots.length), used = new Set(slots.map((s) => s.lamp));
    for (const s of slots) { const keep = s.lamp && top.some((l) => l.id === s.lamp!.id); if (keep) { s.lamp = top.find((l) => l.id === s.lamp!.id)!; s.level = Math.min(1, s.level + dt * 5); } else { s.level = Math.max(0, s.level - dt * 8); if (s.level <= 0) { const n = top.find((l) => ![...used].some((u) => u?.id === l.id)); s.lamp = n ?? null; if (n) { used.add(n); const sh = (s.light as unknown as THREE.SpotLight).shadow; if (sh && s.light.castShadow) sh.needsUpdate = true; } } } }
  }
  private mask(k: 'P' | 'S', i: number, at: THREE.Vector3, r: RoomState, doors: Portal[]) {
    if (k === 'S' && i >= MAX_SPOTS) return; const lo = lightMask[`hc${k}Min`].value[i], hi = lightMask[`hc${k}Max`].value[i], y = r.level * LEVEL_H; lo.set(r.x - 0.01, y - 0.25, r.z - 0.01); hi.set(r.x + r.w + 0.01, y + 3.24, r.z + r.d + 0.01); lightMask[`hc${k}Pos`].value[i].copy(at);
    const open = doors.filter((d) => d.open > 0.02).sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z)); for (let j = 0; j < 2; j++) { const d = open[j], v = lightMask[`hc${k}Door`].value[i * 2 + j]; if (d) v.set(d.x, d.z, d.axis === 'x' ? 1 : 2, d.open); else v.w = 0; }
  }
  private open(k: 'P' | 'S', i: number) { lightMask[`hc${k}Min`].value[i].setScalar(-1e4); lightMask[`hc${k}Max`].value[i].setScalar(1e4); }
}
