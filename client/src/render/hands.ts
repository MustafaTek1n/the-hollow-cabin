/**
 * Your own hand and the cards in it. They are drawn on their own canvas above the scene, at the screen's full resolution, so the
 * print stays sharp however far the game has lowered its own resolution, and grain and fog never touch it.
 */
import * as THREE from 'three';
import { PLAYER_COLORS } from '../../../shared/constants';
import type { CardInst } from '../../../shared/types';
import { cardTexture } from './cardArt';
import { handModel } from './characters';

const W = 0.088, H = 0.1364, THICK = 0.0007;
/** Where the cards are pinched, below the middle of the hand's thumb. */
const PIVOT = new THREE.Vector3(0.004, -0.075, 0);
const outline = (inset = 0) => { const r = 0.0052, x = W / 2 - inset, y = H / 2 - inset, s = new THREE.Shape(); s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y); return s; };
const face = (() => { const g = new THREE.ShapeGeometry(outline(), 6), p = g.getAttribute('position'), uv = g.getAttribute('uv'); for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / W + 0.5, p.getY(i) / H + 0.5); return g; })();
const edge = new THREE.ExtrudeGeometry(outline(0.0001), { depth: THICK, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, -THICK / 2);
const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

class Held {
  readonly object = new THREE.Group(); readonly front: THREE.Mesh; readonly p = new THREE.Vector3(); a = 0; private material: THREE.MeshStandardMaterial;
  constructor(readonly card: CardInst, stockMat: THREE.Material, backMat: THREE.Material) {
    this.material = new THREE.MeshStandardMaterial({ map: cardTexture(card.id, card.smudged), roughness: 0.82 }); this.front = new THREE.Mesh(face, this.material); const back = new THREE.Mesh(face, backMat), body = new THREE.Mesh(edge, stockMat);
    this.front.position.z = THICK / 2 + 0.00005; back.position.z = -THICK / 2 - 0.00005; back.rotation.y = Math.PI; for (const m of [this.front, back, body]) { m.castShadow = m.receiveShadow = true; this.object.add(m); }
  }
  dispose() { this.object.removeFromParent(); this.material.dispose(); }
}

/** away: out of sight. table: held to play from. Cards are only ever in your hand while you sit in your chair. */
export type HandPose = 'away' | 'table';
interface Stance { x: number; y: number; z: number; rx: number; ry: number; rz: number; step: number; reach: number }
const STANCE: Record<HandPose, Stance> = {
  away: { x: -0.05, y: -0.4, z: 0, rx: -0.35, ry: 0, rz: 0.1, step: 0.11, reach: 0.066 },
  table: { x: -0.012, y: -0.118, z: 0, rx: -0.12, ry: 0, rz: 0.03, step: 0.23, reach: 0.068 },
};

export class HandView {
  readonly canvas = document.createElement('canvas'); private gl: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(34, 1, 0.05, 3); private rig = new THREE.Group(); private fan = new THREE.Group(); private hand: THREE.Mesh | null = null;
  private cards = new Map<number, Held>(); private key = new THREE.SpotLight(0xffd9a8, 5, 3, 0.7, 0.6, 1.6); private fill = new THREE.HemisphereLight(0x9fb0c8, 0x3a2a1c, 0.9); private now: Stance = { ...STANCE.away }; private light = 0.7; private drawn = false; private ray = new THREE.Raycaster();
  private stock = new THREE.MeshStandardMaterial({ color: 0xa8946c, roughness: 0.95 }); private back: THREE.MeshStandardMaterial;
  pose: HandPose = 'away'; selected = 0; hover = 0;

  constructor() {
    this.canvas.id = 'hand'; this.canvas.setAttribute('aria-hidden', 'true'); this.gl = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true, stencil: false }); this.gl.toneMapping = THREE.ACESFilmicToneMapping; this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.back = new THREE.MeshStandardMaterial({ map: cardTexture(null), roughness: 0.85 }); this.cam.position.set(0, 0, 0.62); this.key.position.set(0.32, 0.5, 0.62); this.key.target.position.set(0, -0.06, 0); this.key.castShadow = true; this.key.shadow.mapSize.set(1024, 1024); this.key.shadow.camera.near = 0.2; this.key.shadow.camera.far = 1.6; this.key.shadow.bias = -0.0004; this.key.shadow.normalBias = 0.0012; this.key.shadow.radius = 5;
    this.rig.add(this.fan); this.scene.add(this.rig, this.key, this.key.target, this.fill);
  }
  /** Whose sleeve this is. */
  wear(color: number) { if (this.hand) { this.hand.geometry.dispose(); this.hand.removeFromParent(); } this.hand = handModel(PLAYER_COLORS[color] ?? 0xb9b4aa); this.hand.castShadow = this.hand.receiveShadow = true; this.rig.add(this.hand); }
  setCards(hand: CardInst[]) {
    const seen = new Set(hand.map((c) => c.uid)); for (const [uid, c] of this.cards) if (!seen.has(uid)) { c.dispose(); this.cards.delete(uid); if (this.selected === uid) this.selected = 0; }
    for (const c of hand) if (!this.cards.has(c.uid)) { const h = new Held(c, this.stock, this.back); h.object.position.set(0.24, 0.16, 0.05); h.object.rotation.set(0, -1.2, -0.6); h.a = -0.6; this.fan.add(h.object); this.cards.set(c.uid, h); }
  }
  get count() { return this.cards.size; }
  resize() { const w = innerWidth, h = innerHeight; this.gl.setPixelRatio(Math.min(devicePixelRatio, 2)); this.gl.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
  pick(ndc: THREE.Vector2): number {
    this.hover = 0; if (this.pose !== 'table') return 0; this.ray.setFromCamera(ndc, this.cam); let d = Infinity; for (const [uid, c] of this.cards) { const h = this.ray.intersectObject(c.front, false)[0]; if (h && h.distance < d) { d = h.distance; this.hover = uid; } } return this.hover;
  }
  /** `lit` is how much light there is where you stand, 0 to 1. */
  update(dt: number, t: number, lit: number) {
    const s = STANCE[this.cards.size ? this.pose : 'away'], n = this.now, k = this.pose === 'table' ? 9 : 6; for (const q of Object.keys(s) as (keyof Stance)[]) n[q] = damp(n[q], s[q] + (q === 'y' && this.selected ? -0.05 : 0), k, dt);
    this.light = damp(this.light, Math.max(lit, this.pose === 'table' ? 0.72 : 0.12), 4, dt); this.key.intensity = 5.2 * this.light; this.fill.intensity = 1.5 * this.light;
    if (n.y < -0.38) { if (this.drawn) { this.gl.clear(); this.drawn = false; } return; }
    this.rig.position.set(n.x, n.y + Math.sin(t * 1.4) * 0.0012, n.z); this.rig.rotation.set(n.rx, n.ry, n.rz + Math.sin(t * 0.9) * 0.006, 'YXZ');
    const list = [...this.cards], m = (list.length - 1) / 2; let i = 0;
    for (const [uid, c] of list) {
      const j = i++ - m, up = this.hover === uid && this.pose === 'table', a = -j * Math.min(n.step, 1.02 / Math.max(1, list.length - 1)), r = n.reach + H / 2 + (up ? 0.022 : 0); c.a = damp(c.a, up ? a * 0.55 : a, 11, dt); // a card you point at rises and straightens
      const p = c.p.set(PIVOT.x - Math.sin(c.a) * r, PIVOT.y + Math.cos(c.a) * r, (i - m) * 0.0011 + (up ? 0.012 : 0)); c.object.position.lerp(p, 1 - Math.exp(-11 * dt)); c.object.rotation.set(0, damp(c.object.rotation.y, -j * 0.035, 9, dt), c.a); c.object.visible = uid !== this.selected;
    }
    this.gl.render(this.scene, this.cam); this.drawn = true;
  }
}
