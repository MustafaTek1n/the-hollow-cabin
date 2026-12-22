/** The card table as an object: deck, spread, offered cards and your teammates' hands. Your own hand is in hands.ts. */
import * as THREE from 'three';
import type { GameView } from '../../../shared/types';
import { PLAYER_COLORS } from '../../../shared/constants';
import { cardTexture } from './cardArt';
import { lit } from './materials';

const W = 0.15, H = 0.2325, TOP = 0.785;
const shape = (() => { const r = 0.009, x = W / 2, y = H / 2, s = new THREE.Shape(); s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y); const g = new THREE.ShapeGeometry(s, 4), p = g.getAttribute('position'), uv = g.getAttribute('uv'); for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / W + 0.5, p.getY(i) / H + 0.5); return g; })();
const mats = new Map<string, THREE.MeshStandardMaterial>();
function mat(id: string | null, smudged: boolean, inHand: boolean): THREE.MeshStandardMaterial { const k = `${id}${smudged}${inHand}`; let m = mats.get(k); if (!m) { const t = cardTexture(id, smudged); m = lit(new THREE.MeshStandardMaterial({ map: t, color: inHand ? 0x8f8f8f : 0xa8a8a8, roughness: 0.75, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: inHand ? 0.1 : 0.03 })); mats.set(k, m); } return m; }
class CardMesh {
  readonly object = new THREE.Group(); private face: THREE.Mesh; private back: THREE.Mesh; readonly goal = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  constructor(readonly id: string | null, readonly smudged: boolean, readonly uid: number, inHand = false) { this.face = new THREE.Mesh(shape, mat(id, smudged, inHand)); this.back = new THREE.Mesh(shape, mat(null, false, inHand)); this.back.rotation.y = Math.PI; this.face.position.z = 0.0006; this.back.position.z = -0.0006; this.face.castShadow = true; this.face.receiveShadow = true; this.object.add(this.face, this.back); }
  ease(dt: number, k = 10) { const a = 1 - Math.exp(-dt * k); this.object.position.lerp(this.goal.p, a); this.object.quaternion.slerp(this.goal.q, a); }
}
const flat = (up: boolean, turn: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(up ? -Math.PI / 2 : Math.PI / 2, 0, turn, 'YXZ'));

/** A tied seat pad, so everybody can see whose chair is whose. */
const CUSHION = (() => { const g = new THREE.BoxGeometry(0.42, 0.075, 0.4, 12, 2, 12), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) { const x = p.getX(i) / 0.21, z = p.getZ(i) / 0.2, e = (1 - x ** 4) * (1 - z ** 4); p.setY(i, p.getY(i) * (0.35 + 0.75 * e)); const r = 1 - 0.07 * (x * x * z * z); p.setX(i, p.getX(i) * r); p.setZ(i, p.getZ(i) * r); } g.computeVertexNormals(); return g; })();
export type TablePick = { t: 'deck' } | { t: 'door' } | { t: 'name' } | null;
export class TableView {
  readonly object = new THREE.Group(); private deck: THREE.InstancedMesh; private deckTop: CardMesh; private spread: CardMesh[] = []; private offers: { door?: CardMesh; name?: CardMesh } = {}; private flying: { card: CardMesh; t: number; from: THREE.Vector3 }[] = []; private backs = new Map<string, CardMesh[]>();
  private cushions = new Map<string, THREE.Mesh>(); hover: TablePick = null; seat = 0; seated = false; private spreadKey = ''; private ray = new THREE.Raycaster();
  constructor(readonly at: THREE.Vector3) { // `at` is the table's centre on the floor
    this.object.position.copy(at); this.deck = new THREE.InstancedMesh(new THREE.BoxGeometry(W, 0.0022, H), lit(new THREE.MeshStandardMaterial({ color: 0x6f6248, roughness: 0.95 })), 50); this.deck.castShadow = true; this.deckTop = new CardMesh(null, false, -1); this.object.add(this.deck, this.deckTop.object); const m = new THREE.Matrix4(); for (let i = 0; i < 50; i++) this.deck.setMatrixAt(i, m.makeRotationY(Math.sin(i * 7.3) * 0.035).setPosition(-0.4, TOP + i * 0.0023, -0.12)); this.ray.layers.enableAll();
  }
  /** Which side of the table you sat down on. */
  sit(x: number, z: number) { this.seat = Math.atan2(x - this.at.x, z - this.at.z); this.seated = true; }
  leave() { this.seated = false; this.hover = null; }
  camera(): { p: THREE.Vector3; look: THREE.Vector3 } { const d = new THREE.Vector3(Math.sin(this.seat), 0, Math.cos(this.seat)); return { p: this.at.clone().addScaledVector(d, 1.02).setY(this.at.y + 1.62), look: this.at.clone().addScaledVector(d, 0.2).setY(this.at.y + 0.84) }; }

  sync(v: GameView, you: string) {
    const n = Math.min(50, v.table.deck); this.deck.count = n; this.deckTop.object.visible = n > 0; this.deckTop.object.position.set(-0.4, TOP + n * 0.0023 + 0.001, -0.12); this.deckTop.object.quaternion.copy(flat(false, 0.03));
    const key = v.table.spread.join(); if (key !== this.spreadKey) { this.spreadKey = key; const old = this.spread; this.spread = v.table.spread.map((id, i, a) => { const c = old.find((q) => q.id === id) ?? new CardMesh(id, false, 0); if (!old.includes(c)) { this.object.add(c.object); c.object.position.set(0, TOP + 0.02, 0); c.object.quaternion.copy(flat(true, 0)); c.object.visible = !this.flying.some((f) => f.card.id === id); } const k = i - (a.length - 1) / 2; c.goal.p.set(0.08 + k * 0.1, TOP + 0.002 + i * 0.0016, -0.36 + Math.abs(k) * 0.02); c.goal.q.copy(flat(true, -k * 0.07 + Math.sin(i * 5) * 0.05)); return c; }); for (const c of old) if (!this.spread.includes(c)) this.object.remove(c.object); }
    for (const [k, on] of [['door', v.table.offerDoor], ['name', !!v.table.offerName]] as const) { const have = this.offers[k]; if (on && !have) { const c = new CardMesh(k, false, 0, true); c.object.position.set(0, TOP + 0.6, 0); this.object.add(c.object); this.offers[k] = c; } else if (!on && have) { this.object.remove(have.object); delete this.offers[k]; } }
    for (const p of v.players) { if (this.cushions.has(p.id)) continue; const c = v.rooms[0].props.find((q) => q.kind === 'chair' && q.data === p.id); if (!c) continue; const m = new THREE.Mesh(CUSHION, lit(new THREE.MeshStandardMaterial({ color: new THREE.Color(PLAYER_COLORS[p.color]).multiplyScalar(0.8), roughness: 0.95 }))); m.position.set(c.x - this.at.x, 0.488, c.z - this.at.z); m.rotation.y = (c.rot * Math.PI) / 2; m.castShadow = m.receiveShadow = true; this.object.add(m); this.cushions.set(p.id, m); }
    for (const p of v.players) { if (p.id === you) continue; const want = p.seated ? p.cards : 0, have = this.backs.get(p.id) ?? []; while (have.length > want) this.object.remove(have.pop()!.object); while (have.length < want) { const c = new CardMesh(null, false, 0); have.push(c); this.object.add(c.object); } this.backs.set(p.id, have); } for (const [id, l] of this.backs) if (!v.players.some((p) => p.id === id)) { for (const c of l) this.object.remove(c.object); this.backs.delete(id); }
  }
  /** Teammates' hands, held face-down in front of wherever they are sitting. */
  seatOther(id: string, x: number, z: number) { const l = this.backs.get(id); if (!l?.length) return; const a = Math.atan2(x - this.at.x, z - this.at.z); l.forEach((c, i) => { const k = i - (l.length - 1) / 2; c.goal.p.set(Math.sin(a) * 0.62 + Math.cos(a) * k * 0.05, TOP + 0.13 - Math.abs(k) * 0.006, Math.cos(a) * 0.62 - Math.sin(a) * k * 0.05); c.goal.q.setFromEuler(new THREE.Euler(-0.5, a, -k * 0.13, 'YXZ')); }); }
  played(id: string, smudged: boolean, from: THREE.Vector3 | null) { const c = new CardMesh(id, smudged, 0, true), f = from ? from.clone().sub(this.at).setY(1.15) : new THREE.Vector3(0, 1.9, 0); f.multiply(new THREE.Vector3(0.6, 1, 0.6)); c.object.position.copy(f); c.object.quaternion.copy(flat(false, 0)); this.object.add(c.object); this.flying.push({ card: c, t: 0, from: f }); }
  pick(ndc: THREE.Vector2, cam: THREE.Camera): TablePick {
    if (!this.seated) return null; this.ray.setFromCamera(ndc, cam); const list: [THREE.Object3D, TablePick][] = [[this.deckTop.object, { t: 'deck' }], [this.deck, { t: 'deck' }]]; if (this.offers.door) list.push([this.offers.door.object, { t: 'door' }]); if (this.offers.name) list.push([this.offers.name.object, { t: 'name' }]);
    let best: TablePick = null, d = Infinity; for (const [o, p] of list) { const h = this.ray.intersectObject(o, true)[0]; if (h && h.distance < d) { d = h.distance; best = p; } } return (this.hover = best);
  }
  update(dt: number, t: number) {
    const s = Math.sin(this.seat), c = Math.cos(this.seat);
    const o = [this.offers.door, this.offers.name].filter((q): q is CardMesh => !!q); o.forEach((m, i) => { const k = i - (o.length - 1) / 2, up = (this.hover?.t === 'door' && m === this.offers.door) || (this.hover?.t === 'name' && m === this.offers.name); m.goal.p.set(0.42 + k * 0.17 * c, TOP + 0.17 + Math.sin(t * 1.1 + i) * 0.012 + (up ? 0.03 : 0), -0.05 - k * 0.17 * s); m.goal.q.setFromEuler(new THREE.Euler(-0.5, this.seat, 0, 'YXZ')); m.ease(dt, 5); });
    for (const m of this.spread) m.ease(dt, 6); for (const l of this.backs.values()) for (const m of l) m.ease(dt, 9);
    for (const f of [...this.flying]) { f.t += dt; const k = Math.min(1, f.t / 1.15), e = 1 - (1 - k) ** 3; f.card.object.position.lerpVectors(f.from, new THREE.Vector3(0, TOP + 0.006, 0.02), e).setY(THREE.MathUtils.lerp(f.from.y, TOP + 0.006, e) + Math.sin(k * Math.PI) * 0.2); f.card.object.quaternion.slerpQuaternions(flat(false, 0), flat(true, 0.08), THREE.MathUtils.smoothstep(k, 0.25, 0.8)); (f.card.object.children[0] as THREE.Mesh).scale.setScalar(1 + Math.sin(Math.min(1, f.t / 2.6) * Math.PI) * 0.25); if (f.t > 3) { this.object.remove(f.card.object); this.flying.splice(this.flying.indexOf(f), 1); for (const m of this.spread) if (m.id === f.card.id) { m.object.visible = true; m.object.position.set(0, TOP + 0.01, 0.02); } } }
  }
  dispose() { this.object.removeFromParent(); }
}
