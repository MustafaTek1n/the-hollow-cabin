/** People and things that walk: skinned GLB models posed in code, so gait always matches the distance really covered. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneRig } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { PLAYER_COLORS } from '../../../shared/constants';
import { PF, type EnemyAnim, type EnemyKind } from '../../../shared/types';
import { blob } from './atmosphere';
import { Builder } from './build';
import { lit } from './materials';

type ModelName = 'survivor' | 'imitator' | 'guest' | 'crawler' | 'mannequin' | 'hand';
const models = new Map<ModelName, THREE.Group>();
export async function loadModels(onProgress: (f: number) => void): Promise<void> {
  const L = new GLTFLoader(), names: ModelName[] = ['survivor', 'imitator', 'guest', 'crawler', 'mannequin', 'hand']; let n = 0;
  await Promise.all(names.map(async (k) => { const g = await L.loadAsync(`/models/${k}.glb`); models.set(k, g.scene as THREE.Group); onProgress(++n / names.length); }));
}

/** The hand you see at the bottom of your own view, in a sleeve of your colour. */
export function handModel(tint: number): THREE.Mesh {
  let src: THREE.Mesh | null = null; models.get('hand')?.traverse((o) => { if ((o as THREE.Mesh).isMesh) src = o as THREE.Mesh; }); if (!src) throw new Error('Model hand is not loaded');
  const g = (src as THREE.Mesh).geometry.clone(); dye(g, tint); return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
}
function dye(g: THREE.BufferGeometry, tint: number) { const mark = g.getAttribute('_tint'); if (!mark) return; const c = g.getAttribute('color').clone(), T = new THREE.Color(tint); for (let i = 0; i < c.count; i++) { const k = mark.getX(i); c.setXYZ(i, c.getX(i) * (1 - k + k * T.r * 1.2), c.getY(i) * (1 - k + k * T.g * 1.2), c.getZ(i) * (1 - k + k * T.b * 1.2)); } g.setAttribute('color', c); }

interface Rig { root: THREE.Group; bones: Map<string, THREE.Object3D>; rest: Map<string, THREE.Vector3>; mesh: THREE.SkinnedMesh; material: THREE.MeshStandardMaterial }
function makeRig(name: ModelName, tint?: number): Rig {
  const src = models.get(name); if (!src) throw new Error(`Model ${name} is not loaded`);
  const root = cloneRig(src) as THREE.Group, bones = new Map<string, THREE.Object3D>(), rest = new Map<string, THREE.Vector3>(); let mesh!: THREE.SkinnedMesh;
  root.traverse((o) => { if ((o as THREE.Bone).isBone) { bones.set(o.name, o); rest.set(o.name, o.position.clone()); } if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh; });
  const material = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: (mesh.material as THREE.MeshStandardMaterial).roughness })); mesh.material = material; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  if (tint !== undefined && mesh.geometry.getAttribute('_tint')) { mesh.geometry = mesh.geometry.clone(); dye(mesh.geometry, tint); }
  return { root, bones, rest, mesh, material };
}
const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

/** Bone targets for this frame; everything eases toward them so no pose ever snaps. */
class Pose {
  private rot = new Map<string, [number, number, number]>(); drop = 0; lean = 0;
  set(b: string, x: number, y = 0, z = 0) { this.rot.set(b, [x, y, z]); }
  add(b: string, x: number, y = 0, z = 0) { const r = this.rot.get(b) ?? [0, 0, 0]; this.rot.set(b, [r[0] + x, r[1] + y, r[2] + z]); }
  clear() { this.rot.clear(); this.drop = 0; this.lean = 0; }
  apply(rig: Rig, dt: number, k: number) {
    for (const [n, o] of rig.bones) { const r = this.rot.get(n) ?? [0, 0, 0]; o.rotation.set(damp(o.rotation.x, r[0], k, dt), damp(o.rotation.y, r[1], k, dt), damp(o.rotation.z, r[2], k, dt)); }
    const h = rig.bones.get('hips'), at = rig.rest.get('hips'); if (h && at) h.position.y = damp(h.position.y, at.y - this.drop, k, dt);
  }
}
const S = Math.sin, C = Math.cos;
/** Shared biped gait. `phase` advances with distance; negative x swings a limb forward. */
function gait(p: Pose, phase: number, amp: number, knee: number, arms: number, t: number) {
  for (const [n, o] of [['L', 0], ['R', Math.PI]] as const) { const a = phase + o; p.set(`thigh${n}`, -S(a) * amp - amp * 0.12); p.set(`shin${n}`, Math.max(0, C(a)) * knee + knee * 0.12); p.set(`foot${n}`, -Math.max(0, C(a)) * 0.25 + S(a) * 0.12); p.set(`arm${n}`, S(a) * arms, 0, n === 'L' ? -0.3 : 0.3); p.set(`fore${n}`, -0.2 - Math.max(0, -S(a)) * arms * 0.7); }
  p.add('hips', 0, S(phase) * amp * 0.16, 0); p.add('chest', amp * 0.12, -S(phase) * amp * 0.24, 0); p.drop += Math.abs(C(phase)) * 0; p.drop -= Math.abs(S(phase)) * amp * 0.035; p.add('chest', S(t * 1.5) * 0.012);
}

export type StepListener = (kind: 'player' | EnemyKind, at: THREE.Vector3, run: boolean, level: number) => void;
function nameplate(text: string, color: number): THREE.Sprite {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96; const g = c.getContext('2d')!; g.font = '46px "Hollow Fell", serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = '#000'; g.shadowBlur = 12; g.fillStyle = `#${new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.45).getHexString()}`; g.fillText(text, 256, 48); g.fillText(text, 256, 48);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: true, opacity: 0.85 })); s.scale.set(1.05, 0.197, 1); s.layers.set(1); return s;
}

export class Survivor {
  readonly object = new THREE.Group(); private rig: Rig; private pose = new Pose(); private phase = 0; private last = new THREE.Vector3(); private torch: THREE.Group; private beam: THREE.Mesh; private shade = blob(0.62, 0.62); readonly plate: THREE.Sprite; private stepped = 0; flags = 0; level = 0;
  /** The dead, as the dead see each other. */
  faint(on: boolean) { const m = this.rig.material; if (m.transparent === on) return; m.transparent = on; m.opacity = on ? 0.34 : 1; m.depthWrite = !on; m.needsUpdate = true; this.shade.visible = this.torch.visible = !on; this.rig.mesh.castShadow = !on; }
  readonly hand = new THREE.Vector3(); readonly aim = new THREE.Vector3();
  constructor(readonly id: string, name: string, color: number) {
    this.rig = makeRig('survivor', PLAYER_COLORS[color] ?? PLAYER_COLORS[0]); this.object.add(this.rig.root, this.shade); this.plate = nameplate(name, PLAYER_COLORS[color] ?? 0xffffff); this.plate.position.y = 2.02; this.object.add(this.plate);
    const b = new Builder(); b.cyl(0.017, 0.017, 0.15, { rot: [Math.PI / 2, 0, 0], mat: 'metal', color: 0x3c4038, seg: 12 }); b.cyl(0.028, 0.02, 0.045, { at: [0, 0, 0.09], rot: [Math.PI / 2, 0, 0], mat: 'metal', color: 0x5a5e54, seg: 14 }); this.torch = b.group(); this.beam = new THREE.Mesh(new THREE.CircleGeometry(0.025, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.6, 3.8) })); this.beam.position.z = 0.114; this.torch.add(this.beam); this.torch.position.set(0.02, -0.12, 0.05); this.torch.rotation.x = Math.PI / 2; this.rig.bones.get('handR')!.add(this.torch);
  }
  update(dt: number, t: number, at: THREE.Vector3, yaw: number, pitch: number, flags: number, level: number, eye: THREE.Vector3, onStep: StepListener) {
    this.flags = flags; this.level = level; const moved = Math.hypot(at.x - this.last.x, at.z - this.last.z), speed = moved > 2 ? 0 : moved / Math.max(dt, 1e-3); this.last.copy(at); this.object.position.copy(at); this.object.rotation.y = yaw + Math.PI; this.object.visible = !(flags & PF.hidden);
    const p = this.pose, down = flags & PF.down, crouch = flags & PF.crouch, run = speed > 3.3, amp = Math.min(1, speed / 1.2) * (run ? 0.78 : 0.46); p.clear(); if (moved < 2) this.phase += (moved / (run ? 1.05 : crouch ? 0.5 : 0.68)) * Math.PI;
    if (flags & PF.climb) { const k = t * 7; for (const [n, o] of [['L', 0], ['R', Math.PI]] as const) { p.set(`arm${n}`, -2.5 + S(k + o) * 0.35, 0, n === 'L' ? -0.2 : 0.2); p.set(`fore${n}`, -0.5 - S(k + o) * 0.4); p.set(`thigh${n}`, -0.8 + S(k + o) * 0.55); p.set(`shin${n}`, 1.1 - S(k + o) * 0.4); } }
    else if (down) { p.set('hips', 1.42); p.drop = 0.78; const k = S(this.phase * 2) * Math.min(1, speed * 3); p.set('armL', -2.5 + k * 0.4, 0, -0.2); p.set('armR', -2.5 - k * 0.4, 0, 0.2); p.set('foreL', -0.6 - k * 0.5); p.set('foreR', -0.6 + k * 0.5); p.set('head', -0.7); p.set('thighL', -k * 0.4); p.set('thighR', k * 0.4); p.set('shinL', 0.4 + k * 0.3); p.set('shinR', 0.4 - k * 0.3); p.add('chest', S(t * 3) * 0.02); }
    else {
      gait(p, this.phase, amp, run ? 1.3 : 0.75, amp * 0.9, t); if (run) p.add('spine', 0.16);
      if (crouch) { p.drop += 0.4; for (const n of ['L', 'R']) { p.add(`thigh${n}`, -0.95); p.add(`shin${n}`, 1.6); p.add(`foot${n}`, -0.6); } p.add('spine', 0.32); p.add('chest', 0.18); p.add('neck', -0.3); }
      if (flags & PF.light) { p.set('armR', -1.0 - pitch * 0.8, 0, 0.12); p.set('foreR', -0.5); p.set('handR', 0.05); } if (flags & PF.busy) { p.set('armL', -1.2 + S(t * 9) * 0.1, 0, -0.1); p.set('foreL', -0.55 + S(t * 11) * 0.12); p.set('armR', -1.15 + S(t * 8 + 1) * 0.1, 0, 0.1); p.set('foreR', -0.55 + S(t * 10) * 0.12); p.add('spine', 0.2); }
      if (flags & PF.seated) { p.add('spine', 0.35); p.set('armL', -0.9, 0, -0.1); p.set('armR', -0.9, 0, 0.1); p.set('foreL', -0.6); p.set('foreR', -0.6); } p.add('head', -pitch * 0.55 + (crouch ? -0.2 : 0));
    }
    p.apply(this.rig, dt, 14); this.beam.visible = !!(flags & PF.light); const d = eye.distanceTo(at); this.plate.position.y = down ? 0.8 : crouch ? 1.6 : 2.02; (this.plate.material as THREE.SpriteMaterial).opacity = THREE.MathUtils.clamp(1.4 - d / 9, 0, 0.85); this.shade.scale.set(down ? 0.8 : 0.62, 1, down ? 1.8 : 0.62); this.shade.visible = !(flags & PF.climb);
    this.torch.getWorldPosition(this.hand); const cp = Math.cos(pitch); this.aim.set(this.hand.x - Math.sin(yaw) * cp * 4, this.hand.y + Math.sin(pitch) * 4, this.hand.z - Math.cos(yaw) * cp * 4);
    const st = Math.floor(this.phase / Math.PI); if (st !== this.stepped) { this.stepped = st; if (speed > 0.4 && !down && !crouch && !(flags & PF.climb)) onStep('player', at, run, level); }
  }
  dispose() { this.object.removeFromParent(); this.rig.mesh.geometry.dispose(); this.rig.material.dispose(); (this.plate.material as THREE.SpriteMaterial).map?.dispose(); }
}

/** A hole in the shape of a man: black in the middle, unravelling at the edge, with nothing for a lamp to land on. */
const SMOKE = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, k: { value: 0.6 } },
  vertexShader: `#include <common>
#include <skinning_pars_vertex>
uniform float t; varying vec3 vN, vV, vP; void main(){
 #include <skinbase_vertex>
 #include <beginnormal_vertex>
 #include <skinnormal_vertex>
 #include <begin_vertex>
 #include <skinning_vertex>
 vP = transformed; float w = sin(transformed.y * 9. + t * 2.3) * sin(transformed.x * 13. - t * 1.7 + transformed.z * 11.); transformed += normalize(objectNormal) * (.012 + .022 * w);
 vec4 mv = modelViewMatrix * vec4(transformed, 1.); vN = normalize(normalMatrix * objectNormal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `uniform float t, k; varying vec3 vN, vV, vP; void main(){ float f = abs(dot(normalize(vN), normalize(vV))); float n = sin(vP.y * 21. - t * 3.) * sin(vP.x * 27. + t * 2.) * .5 + .5; float a = smoothstep(.02, .5, f + n * .18); float low = smoothstep(.0, .5, vP.y); gl_FragColor = vec4(vec3(.0012, .0012, .002), a * k * (.35 + .65 * low)); }` });
export class Creature {
  readonly object = new THREE.Group(); private rigs: Rig[]; private pose = new Pose(); private phase = 0; private last = new THREE.Vector3(); private stepped = 0; private shade: THREE.Mesh; private plate: THREE.Sprite | null = null; private since = 0; private was: EnemyAnim = 'idle'; private fade = 0; private smoke = SMOKE();
  constructor(readonly kind: EnemyKind, mask?: { name: string; color: number }) {
    this.rigs = kind === 'imitator' ? [makeRig('survivor', PLAYER_COLORS[mask?.color ?? 0]), makeRig('imitator', PLAYER_COLORS[mask?.color ?? 0])] : [makeRig(kind === 'shadow' ? 'guest' : kind)]; if (kind === 'shadow') for (const r of this.rigs) { r.mesh.material = this.smoke; r.mesh.castShadow = false; } for (const r of this.rigs) this.object.add(r.root); this.shade = blob(kind === 'crawler' ? 1.2 : 0.7, kind === 'crawler' ? 1.4 : 0.7); this.object.add(this.shade);
    if (kind === 'imitator' && mask) { this.plate = nameplate(mask.name, PLAYER_COLORS[mask.color]); this.plate.position.y = 2.02; this.object.add(this.plate); }
  }
  update(dt: number, t: number, at: THREE.Vector3, yaw: number, anim: EnemyAnim, mood: number, level: number, eye: THREE.Vector3, onStep: StepListener) {
    const moved = Math.hypot(at.x - this.last.x, at.z - this.last.z), speed = moved > 2.5 ? 0 : moved / Math.max(dt, 1e-3); this.last.copy(at); this.object.position.copy(at); this.object.rotation.y = yaw; if (anim !== this.was) { this.was = anim; this.since = 0; } this.since += dt; const p = this.pose; p.clear();
    if (this.kind === 'shadow') { this.smoke.uniforms.t.value = t; this.smoke.uniforms.k.value = damp(this.smoke.uniforms.k.value as number, anim === 'flinch' ? 0.25 : 0.55 + mood * 0.45, 5, dt); }
    if (this.kind === 'mannequin') return this.still(dt, t, at, moved, anim, eye);
    this.fade = damp(this.fade, anim === 'vent' ? 0 : 1, 9, dt); this.object.visible = this.fade > 0.05; this.object.scale.setScalar(this.kind === 'crawler' ? 0.35 + 0.65 * this.fade : 1);
    if (this.kind === 'crawler') this.crawl(p, t, moved, speed, anim, mood); else this.stand(p, t, moved, speed, anim, mood, at, eye, yaw);
    const k = anim === 'attack' ? 22 : this.kind === 'guest' ? 7 : 12; for (const r of this.rigs) p.apply(r, dt, k); if (this.rigs[1]) { const shown = mood > 0.55 || anim === 'attack' || anim === 'flinch'; this.rigs[0].root.visible = !shown; this.rigs[1].root.visible = shown; if (this.plate) (this.plate.material as THREE.SpriteMaterial).opacity = shown ? 0 : THREE.MathUtils.clamp(1.4 - eye.distanceTo(at) / 9, 0, 0.85); }
    const st = Math.floor(this.phase / Math.PI); if (st !== this.stepped) { this.stepped = st; if (speed > 0.25 && anim !== 'vent') onStep(this.kind, at, speed > 2.8, level); }
  }
  /** It only ever moves between one glance and the next: no easing, no idle sway, a new pose each time it has travelled. */
  private still(dt: number, t: number, at: THREE.Vector3, moved: number, anim: EnemyAnim, eye: THREE.Vector3) {
    this.phase += moved; const p = this.pose, n = Math.floor(this.phase / 0.55), k = (i: number) => S(n * 12.9898 + i * 4.137) * 0.5, step = n % 2 ? 1 : -1, near = eye.distanceTo(at) < 3.2; this.object.visible = true;
    p.set('thighL', -0.22 * step); p.set('thighR', 0.22 * step); p.set('shinL', step > 0 ? 0.1 : 0.3); p.set('shinR', step > 0 ? 0.3 : 0.1); p.set('armL', -0.15 + k(1) * 0.7, 0, -0.12 - Math.abs(k(2)) * 0.3); p.set('armR', -0.15 + k(3) * 0.7, 0, 0.12 + Math.abs(k(4)) * 0.3); p.set('foreL', -0.35 - Math.abs(k(5)) * 0.9); p.set('foreR', -0.35 - Math.abs(k(6)) * 0.9); p.set('head', k(7) * 0.2, k(8) * 0.35, k(9) * 0.45); p.set('chest', 0, k(10) * 0.2);
    if (near) { p.set('armL', -1.35, 0, 0.1); p.set('armR', -1.2, 0, -0.1); p.set('foreL', -0.35); p.set('foreR', -0.5); p.set('head', 0.12, 0, 0.3 * step); } if (anim === 'attack') { p.set('armL', -1.9, 0, 0.25); p.set('armR', -1.9, 0, -0.25); p.set('spine', 0.3); }
    if (anim === 'flinch') { p.set('spine', 1.1); p.set('head', 1); p.set('armL', 0.2); p.set('armR', 0.2); p.drop = 0.5; }
    const seen = this.since; void seen; for (const r of this.rigs) p.apply(r, dt, anim === 'attack' ? 26 : moved > 0 ? 60 : 0.0001); void t;
  }
  private stand(p: Pose, t: number, moved: number, speed: number, anim: EnemyAnim, mood: number, at: THREE.Vector3, eye: THREE.Vector3, yaw: number) {
    const G = this.kind === 'guest' || this.kind === 'shadow', run = speed > 2.5; if (moved < 2.5) this.phase += (moved / (G ? (run ? 1.5 : 1.0) : run ? 1.05 : 0.68)) * Math.PI; const amp = Math.min(1, speed) * (run ? 0.72 : G ? 0.42 : 0.4); gait(p, this.phase, amp, run ? 1.25 : 0.7, G ? 0.06 : amp * 0.25, t);
    const toEye = Math.atan2(eye.x - at.x, eye.z - at.z) - yaw, look = Math.atan2(S(toEye), C(toEye)), track = THREE.MathUtils.clamp(look, -1.35, 1.35), near = eye.distanceTo(at) < 12;
    if (G) { p.add('neck', 0.18); p.add('spine', 0.05); p.add('armL', 0, 0, 0.26); p.add('armR', 0, 0, -0.26); if (near) { p.add('neck', 0, track * 0.4); p.add('head', 0, track * 0.6); } const tilt = 0.12 + mood * 0.62; p.add('head', S(t * 0.6) * 0.04, 0, tilt * (0.85 + 0.15 * S(t * 0.9)) + (mood > 0.6 ? S(t * 38) * 0.035 * mood : 0)); for (const [n, s] of [['L', 1], ['R', -1]] as const) { p.add(`hand${n}`, 0.1 + mood * 0.5 * (0.5 + 0.5 * S(t * 7 + s)), 0, 0); p.add(`fore${n}`, -0.1 - mood * 0.35); } if (run) { p.add('spine', 0.32); p.add('neck', -0.35); for (const [n, s] of [['L', 1], ['R', -1]] as const) { p.set(`arm${n}`, -1.25 + S(this.phase + s) * 0.2, 0, -s * 0.12); p.set(`fore${n}`, -0.35); p.set(`hand${n}`, -0.3); } } }
    else { if (near) p.add('head', 0, THREE.MathUtils.clamp(look, -2.1, 2.1), 0); p.add('head', 0, 0, mood * 0.7); if (run) for (const [n, s] of [['L', 1], ['R', -1]] as const) { p.set(`arm${n}`, -1.4, 0, s * 0.5); p.set(`fore${n}`, 0.5 + S(t * 21) * 0.3); } if (anim === 'flinch') { p.add('spine', -0.5, S(t * 30) * 0.3, S(t * 23) * 0.4); p.set('head', -0.9, S(t * 26), 0.6); p.set('armL', -2.2, 0, 1); p.set('armR', -0.4, 0, -1.6); p.set('foreL', 1.2); } }
    if (anim === 'attack') { const w = Math.min(1, this.since / 0.5), hit = this.since > (G ? 0.5 : 0.4); for (const [n, s] of [['L', 1], ['R', -1]] as const) { p.set(`arm${n}`, hit ? -1.1 : -2.4 * w, 0, -s * (hit ? 0.1 : 0.7 * w)); p.set(`fore${n}`, hit ? -0.1 : -0.7 * w); } p.add('spine', hit ? 0.55 : -0.2 * w); p.add('head', -0.3); }
    if (anim === 'open' || anim === 'search') { p.set('armR', -1.25 + S(t * 3) * 0.12, 0, 0.05); p.set('foreR', -0.25); if (anim === 'search') { p.add('head', 0, S(t * 1.4) * 0.8); p.add('spine', 0.2); } }
    if (anim === 'sit') { p.drop = 0.72; for (const n of ['L', 'R']) { p.set(`thigh${n}`, -1.52); p.set(`shin${n}`, 1.5); p.set(`arm${n}`, -0.75, 0, n === 'L' ? -0.12 : 0.12); p.set(`fore${n}`, -0.75); p.set(`hand${n}`, 0.2 + S(t * 6 + (n === 'L' ? 1 : 0)) * 0.15); } p.add('spine', 0.1); }
    if (anim === 'climb') { const k = t * 5; for (const [n, o] of [['L', 0], ['R', Math.PI]] as const) { p.set(`arm${n}`, -2.6 + S(k + o) * 0.3); p.set(`fore${n}`, -0.4); p.set(`thigh${n}`, -0.7 + S(k + o) * 0.5); p.set(`shin${n}`, 1.0); } }
  }
  private crawl(p: Pose, t: number, moved: number, speed: number, anim: EnemyAnim, mood: number) {
    if (moved < 2.5) this.phase += (moved / 0.34) * Math.PI; const amp = Math.min(1, speed * 0.8), f = this.phase; // diagonal pairs, each limb lifting as it swings
    for (const [n, s, o] of [['armL', 1, 0], ['armR', -1, Math.PI], ['thighL', 1, Math.PI], ['thighR', -1, 0]] as const) { const a = f + o, lift = Math.max(0, C(a)) * amp, sw = S(a) * amp * 0.42, arm = n.startsWith('arm'); p.set(n, 0, -sw * s, s * (0.06 + lift * 0.32)); p.set(arm ? `fore${n.slice(3)}` : `shin${n.slice(5)}`, -lift * 0.25 * (arm ? 1 : -1), 0, -s * lift * 0.36); }
    const j = anim === 'search' || anim === 'crawl' ? 1 : 0.4; p.set('spine', S(f * 2) * 0.03 * amp, S(f) * 0.12 * amp, 0); p.set('chest', 0, -S(f) * 0.12 * amp, S(f) * 0.05 * amp); p.set('neck', -0.28 + S(t * 2.1) * 0.06, S(t * 1.7) * 0.35 * j, 0); p.set('head', -0.2 + (S(t * 13) > 0.93 ? 0.4 : 0), S(t * 2.3 + 1) * 0.3 * j, S(t * 1.1) * 0.4 * j + mood * S(t * 45) * 0.25); p.set('jaw', 0.18 + 0.12 * S(t * 3)); p.drop = 0.04 * S(t * 1.6);
    if (anim === 'run') { p.add('neck', -0.25); p.set('jaw', 0.55); p.drop = 0.08; } if (anim === 'attack') { const hit = this.since > 0.28; p.set('armL', 0, hit ? 0.5 : -0.5, hit ? 0.1 : 0.75); p.set('armR', 0, hit ? -0.5 : 0.5, hit ? -0.1 : -0.75); p.set('spine', hit ? 0.1 : -0.4); p.set('neck', hit ? 0.1 : -0.5); p.set('jaw', 0.95); p.drop = hit ? 0 : -0.1; } if (anim === 'flinch') { p.drop = 0.2; p.set('neck', 0.6, S(t * 34) * 0.5); p.set('head', 0.5, 0, S(t * 40) * 0.6); p.set('jaw', 0.8); for (const [n, s] of [['armL', 1], ['armR', -1]] as const) p.set(n, 0, 0, s * 0.35); }
  }
  dispose() { this.object.removeFromParent(); this.smoke.dispose(); for (const r of this.rigs) { r.material.dispose(); if (this.kind === 'imitator') r.mesh.geometry.dispose(); } }
}

/** A figure at the end of the hall that is gone when you look again. */
export class Shade {
  readonly object: THREE.Group; private rig: Rig; private until = 0; private from = 0; private mat = new THREE.MeshBasicMaterial({ color: 0x010101, transparent: true, opacity: 0 });
  constructor() { this.rig = makeRig('guest'); this.rig.mesh.material = this.mat; this.rig.mesh.castShadow = false; this.object = this.rig.root; this.object.visible = false; this.rig.bones.get('head')!.rotation.z = 0.5; }
  show(t: number, x: number, y: number, z: number, yaw: number, dur: number) { this.object.position.set(x, y, z); this.object.rotation.y = yaw; this.from = t; this.until = t + dur; this.object.visible = true; }
  update(t: number) { if (!this.object.visible) return; const k = Math.min((t - this.from) / 0.12, (this.until - t) / 0.18, 1); this.mat.opacity = Math.max(0, k) * 0.94; if (t > this.until) this.object.visible = false; }
}
