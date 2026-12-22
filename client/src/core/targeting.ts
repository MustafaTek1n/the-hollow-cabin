/** Finds the thing under the crosshair that the shared rules say you may touch. */
import * as THREE from 'three';
import { LEVEL_H } from '../../../shared/constants';
import type { CollisionWorld } from '../../../shared/collision';
import { dirVec } from '../../../shared/geom';
import { doorPrompt, ghostPrompt, linkPrompt, playerPrompt, propPrompt, type Prompt } from '../../../shared/prompts';
import { PROPS } from '../../../shared/props';
import type { GameView, PlayerMeta, PlayerSnap } from '../../../shared/types';

export interface Target { id: string; prompt: Prompt; at: THREE.Vector3; kind: string }
const RANGE = 2.35, SMALL = new Set(['doc', 'item', 'switch', 'music_box', 'painting', 'medcabinet', 'flue_lever', 'fusebox', 'knock', 'chair', 'telephone']);
/** Ray against a box turned about y. Returns distance, or Infinity. */
function hit(o: THREE.Vector3, d: THREE.Vector3, c: [number, number, number], h: [number, number, number], ry: number): number { const s = Math.sin(-ry), k = Math.cos(-ry), ox = o.x - c[0], oz = o.z - c[2], O = [ox * k + oz * s, o.y - c[1], -ox * s + oz * k], D = [d.x * k + d.z * s, d.y, -d.x * s + d.z * k]; let t0 = 0, t1 = Infinity; for (let i = 0; i < 3; i++) { if (Math.abs(D[i]) < 1e-6) { if (Math.abs(O[i]) > h[i]) return Infinity; continue; } let a = (-h[i] - O[i]) / D[i], b = (h[i] - O[i]) / D[i]; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) return Infinity; } return t0; }

export function findTarget(v: GameView, me: PlayerMeta, eye: THREE.Vector3, dir: THREE.Vector3, level: number, players: Map<string, PlayerSnap>, world: CollisionWorld): Target | null {
  if (me.hidden) { for (const r of v.rooms) { const p = r.props.find((q) => q.id === me.hidden); if (p) return { id: p.id, prompt: propPrompt(v, r, p, me)!, at: eye.clone(), kind: p.kind }; } return null; }
  const dead = me.life === 'dead'; let best: Target | null = null, bd = Infinity; const base = level * LEVEL_H, floor = eye.y - base;
  const offer = (id: string, kind: string, prompt: Prompt | null, t: number, bias = 0) => { if (!prompt || t > RANGE || t - bias >= bd) return; const at = eye.clone().addScaledVector(dir, Math.max(0, t - 0.04)); if (!dead && t > 0.3 && !world.sees(level, eye.x, floor, eye.z, at.x, at.y - base, at.z, id)) return; best = { id, prompt, at, kind }; bd = t - bias; };
  for (const r of v.rooms) { if (r.level !== level || eye.x < r.x - 3 || eye.x > r.x + r.w + 3 || eye.z < r.z - 3 || eye.z > r.z + r.d + 3) continue; for (const p of r.props) { const def = PROPS[p.kind]; if (!def.act || Math.abs(p.x - eye.x) > 3.6 || Math.abs(p.z - eye.z) > 3.6) continue; const small = SMALL.has(p.kind), pad = small ? 0.1 : 0.03, wall = p.y > 0.3 && !['doc', 'item', 'music_box'].includes(p.kind), cy = base + p.y + (wall ? 0 : def.h / 2); offer(p.id, p.kind, dead ? ghostPrompt(v, r, p, null, null, me) : propPrompt(v, r, p, me), hit(eye, dir, [p.x, cy, p.z], [def.w / 2 + pad, def.h / 2 + pad, def.d / 2 + pad], (p.rot * Math.PI) / 2), small ? 0.45 : 0); } }
  const say = (d: GameView['doors'][number]) => (dead ? ghostPrompt(v, null, null, d, null, me) : doorPrompt(v, d));
  for (const d of v.doors) { if (d.level !== level || Math.hypot(d.x - eye.x, d.z - eye.z) > 3) continue; if (!d.open) offer(d.id, 'door', say(d), hit(eye, dir, [d.x, base + 1.05, d.z], [0.5, 1.05, 0.07], d.axis === 'x' ? 0 : Math.PI / 2)); else { offer(d.id, 'door', say(d), hit(eye, dir, [d.x, base + 1.05, d.z], [0.62, 1.12, 0.17], d.axis === 'x' ? 0 : Math.PI / 2), -0.6); } }
  for (const l of v.links) if (level === l.level || level === l.level + 1) { const up = level === l.level, o = dirVec(l.dirLower); offer(l.id, 'link', linkPrompt(l, level), hit(eye, dir, up ? [l.x - o.x * 0.3, base + 1.35, l.z - o.z * 0.3] : [l.x, base, l.z], up ? [0.32, 1.35, 0.32] : [0.5, 0.12, 0.5], 0)); }
  if (!dead) for (const p of players.values()) { if (p[0] === me.id || p[7] !== level) continue; const m = v.players.find((q) => q.id === p[0]); if (m) offer(m.id, 'player', playerPrompt(v, m), hit(eye, dir, [p[1], p[2] + (m.life === 'down' ? 0.25 : 0.9), p[3]], m.life === 'down' ? [0.75, 0.35, 0.75] : [0.32, 0.9, 0.32], 0), 0.3); }
  return best;
}
