/** The visible cabin: mirrors room, door and prop state from the server and hides everything you could not see. */
import * as THREE from 'three';
import { CEIL_H, DOOR_H, DOOR_W, LEVEL_H } from '../../../shared/constants';
import { dirVec, roomAt } from '../../../shared/geom';
import { PROPS, type PropKind } from '../../../shared/props';
import { hash } from '../../../shared/rng';
import type { DoorState, GameView, LinkState, PropPatch, PropState, RoomState } from '../../../shared/types';
import { blobs, glow, moonbeam } from './atmosphere';
import { Builder, dispose } from './build';
import { decal } from './decals';
import { Exterior } from './exterior';
import { flame, hearth } from './flame';
import type { Lamp, Portal } from './lights';
import { context, LOOKS, type Ctx, type Look } from './looks';
import { materials } from './materials';
import { paintGallery, pictureGeometry, pictureOf } from './pictures';
import { buildShell } from './shell';

const H = Math.PI / 2;
/** Props that move or rebuild on their own, and so cannot be baked into the room's mesh. */
const LOOSE = new Set<PropKind>(['chair', 'stool', 'armchair', 'rocking_chair', 'doc', 'item', 'placed_candle', 'supply_box', 'altar', 'tea_table', 'exit_door', 'boiler']);
const REBUILDS = new Set<PropKind>(['altar', 'tea_table', 'exit_door', 'boiler']);
interface PropView { state: PropState; look: Look; ctx: Ctx; body: THREE.Group | null; moving: THREE.Group | null; moving2: THREE.Group | null; hold: THREE.Group; t: number; /** Glow of a switch that is off. */ glow?: THREE.Object3D }
interface RoomView { state: RoomState; group: THREE.Group; props: Map<string, PropView>; lamps: Lamp[]; glass: boolean; eyes: THREE.Object3D[]; flames: { lamp: Lamp; mesh: THREE.Object3D }[]; bulbs: { lamp: Lamp; mesh: THREE.Mesh }[]; /** Pictures and clock hands, which change without being rebuilt. */ shown: Map<string, THREE.Object3D> }
const inkMat = new THREE.MeshStandardMaterial({ color: 0x15100c, roughness: 0.8 }), shortHand = new THREE.BoxGeometry(0.011, 0.085, 0.004), longHand = new THREE.BoxGeometry(0.007, 0.125, 0.004);
interface DoorView { state: DoorState; group: THREE.Group; leaf: THREE.Group; extra: THREE.Group; t: number; sign: number; lock: string }

const eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.5, 0.5), transparent: true, opacity: 0, fog: false }), eyeGeo = new THREE.CircleGeometry(0.0065, 10);
const bulbOn = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2.3, 1.2) }), bulbOff = new THREE.MeshStandardMaterial({ color: 0x4a4338, roughness: 0.3 }), bulbGeo = new THREE.SphereGeometry(0.038, 14, 10);

export class CabinWorld {
  readonly scene = new THREE.Group(); readonly exterior: Exterior; private rooms = new Map<number, RoomView>(); private doors = new Map<string, DoorView>(); private links: LinkState[] = []; private gallery = paintGallery();
  private glows = new Map<string, { mesh: THREE.Mesh; until: number }>(); visible = new Set<number>(); readonly stirred = new Set<number>(); private last: RoomState | null = null; private flick = new Map<number, number>(); time = 0;
  constructor() { this.exterior = new Exterior(); this.scene.add(this.exterior.group); }

  // ---- state in ------------------------------------------------------------------------------
  reset(v: GameView) { for (const id of [...this.rooms.keys()]) this.dropRoom(id); for (const id of [...this.doors.keys()]) this.dropDoor(id); this.setGlow([], 0); this.links = v.links; for (const d of v.doors) this.setDoor(d, true); for (const r of v.rooms) this.setRoom(r, v); this.exterior.clear(v.rooms); this.last = null; }
  setLinks(l: LinkState[]) { this.links = l; }
  dropRoom(id: number) { const v = this.rooms.get(id); if (!v) return; this.scene.remove(v.group); dispose(v.group); this.rooms.delete(id); }

  setRoom(r: RoomState, view: Pick<GameView, 'rooms' | 'doors' | 'links'>) {
    const old = this.rooms.get(r.id); this.dropRoom(r.id); void old;
    const g = new THREE.Group(); g.position.set(r.x, r.level * LEVEL_H, r.z); const v: RoomView = { state: r, group: g, props: new Map(), lamps: [], glass: false, eyes: [], flames: [], bulbs: [], shown: new Map() };
    const b = new Builder(), info = buildShell(b, r, view.doors, view.links, (x, z) => !roomAt(view.rooms, r.level, x, z)), shadows: Parameters<typeof blobs>[0] = [];
    for (const p of r.props) {
      const look = LOOKS[p.kind], def = PROPS[p.kind]; const ctx = context(p.kind, p);
      if (!look) { /* decals only */ } else if (!LOOSE.has(p.kind)) { b.with([p.x - r.x, p.y, p.z - r.z], p.rot * H, () => look.build(b, ctx)); if (def.solid) shadows.push({ x: p.x - r.x, z: p.z - r.z, w: def.w + 0.34, d: def.d + 0.34, rot: p.rot * H }); if (look.moving) this.addLoose(v, p, true); }
      else this.addLoose(v, p, false);
      if (p.kind === 'painting') this.hang(v, p);
      if (p.kind === 'clock') this.hands(v, p);
      if (p.kind === 'ritual_circle' || p.kind === 'stain') g.add(decal(p.kind, p.x - r.x, p.z - r.z, p.rot * H, def.w * (p.kind === 'stain' ? 0.8 + (p.v % 5) * 0.12 : 1)));
    }
    g.add(...b.meshes()); const sh = blobs(shadows); if (sh) g.add(sh);
    for (const l of r.lights) {
      const facing = l.kind === 'fire' ? r.props.find((p) => p.kind === 'fireplace') : undefined, lamp: Lamp = { ...l, y: l.y + r.level * LEVEL_H, room: r, on: true, phase: hash(l.id) % 100, flickerUntil: 0, dir: facing ? Math.round(facing.rot) : undefined }; v.lamps.push(lamp);
      if (l.kind === 'candle') { const f = flame(); f.position.set(l.x - r.x, l.y - 0.085, l.z - r.z); g.add(f); v.flames.push({ lamp, mesh: f }); } else if (l.kind === 'fire' && facing) { const f = hearth(); f.position.set(facing.x - r.x, 0.42, facing.z - r.z); f.rotation.y = facing.rot * H; g.add(f); v.flames.push({ lamp, mesh: f }); }
      else if (l.kind === 'ceiling') { const m = new THREE.Mesh(bulbGeo, bulbOn); m.position.set(l.x - r.x, l.y + 0.015, l.z - r.z); g.add(m); v.bulbs.push({ lamp, mesh: m }); }
    }
    for (const w of info.windows) if (w.open) { v.glass = true; const d = dirVec(w.dir), beam = moonbeam({ x: w.x - r.x, z: w.z - r.z, dir: w.dir, w: w.w }, 0); if (beam) g.add(beam); v.lamps.push({ id: `moon${r.id}:${w.x},${w.z}`, kind: 'moon', x: w.x - d.x * 0.8, y: 1.7 + r.level * LEVEL_H, z: w.z - d.z * 0.8, room: r, on: true, electric: false, phase: 0, flickerUntil: 0 }); }
    this.rooms.set(r.id, v); this.scene.add(g); this.exterior.clear(view.rooms);
  }
  private hang(v: RoomView, p: PropState) { const m = new THREE.Mesh(pictureGeometry(p.v), this.gallery.material), o = new THREE.Group(); o.position.set(p.x - v.state.x, p.y, p.z - v.state.z); o.rotation.y = p.rot * H; m.position.z = -0.007; m.receiveShadow = true; o.add(m); if (this.gallery.eyes[pictureOf(p.v)]) { const e = new THREE.Group(); for (const s of [-1, 1]) { const q = new THREE.Mesh(eyeGeo, eyeMat); q.position.set(s * 0.0275, 0.102, -0.004); q.layers.set(1); e.add(q); } e.visible = false; o.add(e); v.eyes.push(e); } o.visible = !p.s; v.shown.set(p.id, o); v.group.add(o); }
  /** The hour a clock has been set to; its long hand never leaves twelve. */
  private hands(v: RoomView, p: PropState) { const o = new THREE.Group(), dial = new THREE.Group(), hour = new THREE.Group(); o.position.set(p.x - v.state.x, p.y, p.z - v.state.z); o.rotation.y = p.rot * H; dial.position.set(0, 1.68, 0.166); const a = new THREE.Mesh(shortHand, inkMat), b = new THREE.Mesh(longHand, inkMat); a.position.y = 0.036; b.position.y = 0.055; hour.add(a); hour.rotation.z = (-(p.s || 12) * Math.PI) / 6; dial.add(hour, b); o.add(dial); v.shown.set(p.id, hour); v.group.add(o); }
  private addLoose(v: RoomView, p: PropState, movingOnly: boolean): PropView {
    const look = LOOKS[p.kind]!, ctx = context(p.kind, p), hold = new THREE.Group(); hold.position.set(p.x - v.state.x, p.y, p.z - v.state.z); hold.rotation.y = p.rot * H; const pv: PropView = { state: p, look, ctx, body: null, moving: null, moving2: null, hold, t: p.s > 0 ? 1 : 0 };
    if (!movingOnly) this.body(pv); if (look.moving) { const mb = new Builder(); look.moving(mb, ctx); pv.moving = mb.group(); hold.add(pv.moving); }
    if (look.moving2) { const mb = new Builder(); look.moving2(mb, ctx); pv.moving2 = mb.group(); hold.add(pv.moving2); }
    if (p.kind === 'switch') { const o = pilot(); pv.glow = o.children[1]; pv.glow.visible = !v.state.lit; hold.add(o); }
    if (p.kind === 'placed_candle') { const f = flame(1.2); f.position.y = 0.15; hold.add(f); const lamp: Lamp = { id: p.id, kind: 'candle', x: p.x, y: v.state.level * LEVEL_H + 0.42, z: p.z, room: v.state, on: true, electric: false, phase: hash(p.id) % 100, flickerUntil: 0 }; v.lamps.push(lamp); }
    v.group.add(hold); v.props.set(p.id, pv); return pv;
  }
  private body(pv: PropView) { if (pv.body) { pv.hold.remove(pv.body); dispose(pv.body); } const b = new Builder(); pv.ctx = context(pv.state.kind, pv.state); pv.look.build(b, pv.ctx); pv.body = b.group(); pv.hold.add(pv.body); }

  addProp(room: number, p: PropState) { const v = this.rooms.get(room); if (v && LOOKS[p.kind] && p.kind !== 'knock') this.addLoose(v, p, false); this.stirred.add(room); }
  dropProp(room: number, id: string) { const v = this.rooms.get(room), p = v?.props.get(id); if (!v) return; v.lamps = v.lamps.filter((l) => l.id !== id); if (p) { v.group.remove(p.hold); dispose(p.hold); v.props.delete(id); } this.clearGlow(id); }
  /** `state` has already been changed by the store; react to what is different. */
  patchProp(c: PropPatch) { const s = this.rooms.get(c.room), o = s?.shown.get(c.id); if (o && s && c.s !== undefined) { if (s.state.props.find((q) => q.id === c.id)?.kind === 'clock') o.rotation.z = (-(c.s || 12) * Math.PI) / 6; else o.visible = !c.s; }
    const v = this.rooms.get(c.room), p = v?.props.get(c.id); if (c.s !== undefined && c.s > 0) this.clearGlow(c.id); if (!v || !p) return; if (c.s !== undefined) { p.ctx.s = c.s; if (REBUILDS.has(p.state.kind)) this.body(p); } }
  setDoor(d: DoorState, snap = false) {
    let v = this.doors.get(d.id);
    if (!v) { const g = new THREE.Group(); g.position.set(d.x, d.level * LEVEL_H, d.z); g.rotation.y = d.axis === 'x' ? 0 : H; const b = new Builder(); for (const s of [-1, 1]) b.box(0.024, DOOR_H, 0.31, { at: [s * (DOOR_W / 2 - 0.004), DOOR_H / 2, 0], color: 0x5e4330, bevel: 0 }); b.box(DOOR_W, 0.024, 0.31, { at: [0, DOOR_H - 0.004, 0], color: 0x5e4330, bevel: 0 }); b.box(DOOR_W, 0.02, 0.32, { at: [0, 0.008, 0], color: 0x6e5038, bevel: 0.006 }); g.add(...b.meshes()); const leaf = new THREE.Group(); leaf.position.x = -DOOR_W / 2 + 0.02; g.add(leaf); const extra = new THREE.Group(); g.add(extra); v = { state: d, group: g, leaf, extra, t: d.open ? 1 : 0, sign: hash(d.id) % 2 ? 1 : -1, lock: '?' }; this.doors.set(d.id, v); this.scene.add(g); leaf.add(doorLeaf(hash(d.id))); }
    v.state = d; if (snap) v.t = d.open ? 1 : 0; if (v.lock !== d.lock) { v.lock = d.lock; dispose(v.extra); v.extra.clear(); const b = new Builder(); if (d.lock === 'nailed') for (const s of [-1, 1]) for (let i = 0; i < 3; i++) b.box(1.24, 0.13, 0.026, { at: [0, 0.55 + i * 0.55, s * 0.17], rot: [0, 0, (i - 1) * 0.12 * s], color: 0xa38a68 }); else if (d.lock === 'key') for (const s of [-1, 1]) { b.box(0.11, 0.16, 0.03, { at: [0.36, 1.0, s * 0.045], mat: 'brass', color: 0x9a7a40, bevel: 0.01 }); b.torus(0.032, 0.008, { at: [0.36, 1.09, s * 0.05], mat: 'metal', color: 0x8a8580, seg: 14 }); b.box(0.012, 0.035, 0.004, { at: [0.36, 0.985, s * 0.062], mat: 'plain', color: 0x080605, bevel: 0 }); } else if (d.lock === 'swollen') for (const s of [-1, 1]) b.quad(0.9, 0.7, { at: [0, 0.4, s * 0.031], rot: [0, s < 0 ? Math.PI : 0, 0], mat: 'boards', color: 0x3a3a34 }); if (!b.empty) v.extra.add(...b.meshes()); }
  }
  dropDoor(id: string) { const v = this.doors.get(id); if (!v) return; this.scene.remove(v.group); dispose(v.group); this.doors.delete(id); }
  flicker(room: number, dur: number) { this.flick.set(room, this.time + dur); for (const l of this.rooms.get(room)?.lamps ?? []) if (l.kind !== 'moon') l.flickerUntil = this.time + dur; }
  setGlow(ids: string[], dur: number) { for (const id of [...this.glows.keys()]) this.clearGlow(id); for (const id of ids) for (const v of this.rooms.values()) { const p = v.state.props.find((q) => q.id === id); if (!p) continue; const d = PROPS[p.kind], m = glow(d.w, d.h, d.d); m.position.set(p.x - v.state.x, p.y + (p.y > 0.6 ? 0 : d.h / 2), p.z - v.state.z); m.rotation.y = p.rot * H; v.group.add(m); this.glows.set(id, { mesh: m, until: this.time + dur }); } }
  private clearGlow(id: string) { const g = this.glows.get(id); if (g) { g.mesh.removeFromParent(); g.mesh.geometry.dispose(); this.glows.delete(id); } }

  // ---- queries -------------------------------------------------------------------------------
  room(id: number) { return this.rooms.get(id)?.state ?? null; }
  portals = (r: RoomState): Portal[] => { const out: Portal[] = []; for (const d of this.doors.values()) if ((d.state.a === r.id || d.state.b === r.id) && d.t > 0.02) out.push({ x: d.state.x, z: d.state.z, axis: d.state.axis, open: d.t }); return out; };
  doorOpen(id: string) { return this.doors.get(id)?.t ?? 0; }

  // ---- frame ---------------------------------------------------------------------------------
  update(dt: number, eye: THREE.Vector3, level: number, env: { power: boolean; watching: boolean; rite: boolean; exitOpen: boolean; boiler: number; time: number }, all: RoomState[]) {
    this.time += dt; materials.time.value = this.time;
    const here = roomAt(all, level, eye.x, eye.z) ?? this.last; this.last = here; this.visible.clear(); const queue: [number, number][] = here ? [[here.id, 0]] : []; if (here) this.visible.add(here.id);
    while (queue.length) { const [id, depth] = queue.shift()!; if (depth > 5) continue; for (const d of this.doors.values()) { const o = d.state.a === id ? d.state.b : d.state.b === id ? d.state.a : -1; if (o < 0 || d.t < 0.015 || this.visible.has(o)) continue; this.visible.add(o); queue.push([o, depth + 1]); } if (depth === 0) for (const l of this.links) { const o = l.lower === id ? l.upper : l.upper === id ? l.lower : -1; if (o >= 0 && Math.hypot(l.x - eye.x, l.z - eye.z) < 5) this.visible.add(o); } }
    let glass = false; eyeMat.opacity += ((env.watching ? 1 : 0) - eyeMat.opacity) * Math.min(1, dt * 2);
    for (const v of this.rooms.values()) {
      const vis = this.visible.has(v.state.id); v.group.visible = vis; if (!vis) continue; glass ||= v.glass; for (const e of v.eyes) e.visible = eyeMat.opacity > 0.02;
      for (const l of v.lamps) l.on = l.kind === 'moon' ? true : l.electric ? env.power && v.state.lit && !(l.flickerUntil > this.time && Math.sin(this.time * 37 + l.phase) < -0.3) : l.kind === 'ember' && v.state.type === 'basement' ? (l.level = 0.6 + env.boiler, true) : true;
      for (const f of v.flames) f.mesh.visible = f.lamp.on; for (const f of v.bulbs) f.mesh.material = f.lamp.on ? bulbOn : bulbOff;
      for (const p of v.props.values()) {
        const s = p.state, tx = s.x - v.state.x, tz = s.z - v.state.z, target = s.kind === 'switch' ? (p.glow && (p.glow.visible = !v.state.lit), v.state.lit ? 1 : 0) : s.kind === 'lockbox' || PROPS[s.kind].act === 'search' ? (s.s > 0 ? 1 : 0) : s.s > 0 ? 1 : 0;
        if (Math.abs(p.hold.position.x - tx) + Math.abs(p.hold.position.z - tz) > 0.001) { p.hold.position.x += (tx - p.hold.position.x) * Math.min(1, dt * 7); p.hold.position.z += (tz - p.hold.position.z) * Math.min(1, dt * 7); p.hold.rotation.y += (s.rot * H - p.hold.rotation.y) * Math.min(1, dt * 7); this.stirred.add(v.state.id); }
        if (p.t !== target) { p.t += Math.sign(target - p.t) * Math.min(Math.abs(target - p.t), dt * 2.4); this.stirred.add(v.state.id); } if (s.kind === 'boiler') (p.ctx as Ctx & { turn?: number }).turn = env.boiler * 25; const ease = p.t * p.t * (3 - 2 * p.t); if (p.moving) p.look.pose?.(p.moving, ease, p.ctx, this.time); if (p.moving2) p.look.pose2?.(p.moving2, ease, p.ctx, this.time);
      }
    }
    for (const d of this.doors.values()) { const t = d.state.open ? 1 : 0; if (d.t !== t) { d.t += Math.sign(t - d.t) * Math.min(Math.abs(t - d.t), dt * 1.9); this.stirred.add(d.state.a); this.stirred.add(d.state.b); } const k = d.t * d.t * (3 - 2 * d.t); d.leaf.rotation.y = d.sign * k * 1.72; d.extra.visible = d.t < 0.02; d.group.visible = this.visible.has(d.state.a) || this.visible.has(d.state.b); }
    for (const [id, g] of this.glows) if (g.until < this.time) this.clearGlow(id);
    this.exterior.group.visible = glass; if (glass) this.exterior.shelter([...this.visible].map((id) => this.rooms.get(id)?.state).filter((r): r is RoomState => !!r && r.level >= 0));
  }
  /** Every lamp in a room we can currently see, plus the event lights. */
  lamps(env: { rite: boolean; exitOpen: boolean }): Lamp[] {
    const out: Lamp[] = []; for (const id of this.visible) { const v = this.rooms.get(id); if (!v) continue; out.push(...v.lamps); const y = v.state.level * LEVEL_H; if (env.rite && v.state.type === 'ritual') { const c = v.state.props.find((p) => p.kind === 'ritual_circle'); if (c) out.push({ id: 'rite', kind: 'rite', x: c.x, y: y + 0.5, z: c.z, room: v.state, on: true, electric: false, phase: 3, flickerUntil: 0 }); } if (env.exitOpen && v.state.type === 'living') { const e = v.state.props.find((p) => p.kind === 'exit_door'); if (e) out.push({ id: 'exit', kind: 'exit', x: e.x, y: 1.3, z: e.z + 0.35, room: v.state, on: true, electric: false, phase: 1, flickerUntil: 0, dir: 0 }); } } return out;
  }
}
/** The small lamp every light switch carries, so you can find it in the dark and from across the room. */
const pilotMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 1.7, 0.45), fog: false }), pilotGeo = new THREE.CapsuleGeometry(0.0065, 0.046, 3, 8), haloMat = new THREE.SpriteMaterial({ color: new THREE.Color(1, 0.55, 0.18), transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
function pilot(): THREE.Group {
  if (!haloMat.map) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, q = g.createRadialGradient(32, 32, 1, 32, 32, 31); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.35, 'rgba(255,255,255,.28)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); haloMat.map = new THREE.CanvasTexture(c); }
  const o = new THREE.Group(), bar = new THREE.Mesh(pilotGeo, pilotMat), halo = new THREE.Sprite(haloMat); bar.rotation.z = H; bar.position.set(0, -0.068, 0.004); halo.position.set(0, -0.068, 0.03); halo.scale.setScalar(0.3); bar.layers.set(1); halo.layers.set(1); o.add(bar, halo); return o;
}
let leaves: THREE.Group[] = [];
function doorLeaf(seed: number): THREE.Group {
  if (!leaves.length) leaves = [0x8a6040, 0x6e4a32, 0x7c8070].map((c) => { const b = new Builder(), w = DOOR_W - 0.045, h = DOOR_H - 0.035; b.with([w / 2, h / 2 + 0.014, 0], 0, () => { b.box(w, h, 0.034, { color: c, grain: 'y' }); for (const s of [-1, 1]) { for (const x of [-1, 1]) { b.box(0.11, h, 0.012, { at: [x * (w / 2 - 0.055), 0, s * 0.02], color: c, grain: 'y' }); for (const [y, ph] of [[0.44, 0.74], [-0.56, 0.62]]) b.box(w / 2 - 0.15, ph, 0.014, { at: [x * (w / 4 - 0.03), y, s * 0.017], color: c, grain: 'y', bevel: 0.007 }); } for (const [y, r] of [[h / 2 - 0.06, 0.12], [-0.03, 0.2], [-h / 2 + 0.1, 0.2]]) b.box(w - 0.2, r, 0.012, { at: [0, y, s * 0.02], color: c }); b.box(0.06, h - 0.3, 0.012, { at: [0, 0.02, s * 0.02], color: c, grain: 'y' }); b.box(0.045, 0.17, 0.008, { at: [w / 2 - 0.06, -0.05, s * 0.028], mat: 'brass', color: 0x8f7440, bevel: 0.003 }); b.cyl(0.009, 0.009, 0.05, { at: [w / 2 - 0.06, -0.02, s * 0.05], rot: [H, 0, 0], mat: 'brass', color: 0x8f7440, seg: 8 }); b.sphere(0.027, { at: [w / 2 - 0.06, -0.02, s * 0.075], mat: 'brass', color: 0xa98a4c, seg: 14 }); } for (const y of [-0.8, 0, 0.8]) b.cyl(0.012, 0.012, 0.09, { at: [-w / 2, y, 0.02], mat: 'brass', color: 0x7a6238, seg: 8 }); }); return b.group(); });
  return leaves[seed % 3].clone();
}
export const roomCentre = (r: RoomState) => new THREE.Vector3(r.x + r.w / 2, r.level * LEVEL_H + CEIL_H / 2, r.z + r.d / 2);
