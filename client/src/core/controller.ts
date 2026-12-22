/** Your own body: predicts movement with the server's own step function, then quietly corrects when the server disagrees. */
import { CollisionWorld } from '../../../shared/collision';
import { DT, EYE_CROUCH, EYE_DOWN, EYE_STAND, LEVEL_H } from '../../../shared/constants';
import { stepMove } from '../../../shared/movement';
import { BTN, PF, type Cmd, type GameView, type MoveState, type PlayerMeta, type Snap } from '../../../shared/types';
import type { Input } from './input';

export class Controller {
  readonly world = new CollisionWorld(); state: MoveState | null = null; private prev: MoveState | null = null; private pending: Cmd[] = []; private q = 0; private carry = 0; private err = { x: 0, z: 0 };
  light = true; flags = 0; y = 0; eye = EYE_STAND; speed = 0; corrections = 0; private raw: [number, number, number] | null = null;
  rebuild(v: GameView) { this.world.rebuild(v.rooms, v.doors, v.links); }
  reset() { this.state = this.prev = null; this.pending = []; this.err = { x: 0, z: 0 }; this.q = 0; this.carry = 0; this.raw = null; }
  get steerable() { return !(this.flags & (PF.hidden | PF.seated | PF.climb)); }

  onSnap(s: Snap, v: GameView, me: PlayerMeta | null) {
    const mine = s.p.find((p) => p[0] === me?.id); if (!s.you) return; if (mine) { this.flags = mine[6]; this.raw = [mine[1], mine[2], mine[3]]; }
    if (this.state === null) { this.state = { ...s.you }; this.prev = { ...s.you }; return; }
    const before = { x: this.state.x, z: this.state.z }; this.pending = this.pending.filter((c) => c.q > s.ack); const st: MoveState = { ...s.you }; const ctx = { world: this.world, rooms: v.rooms, down: me?.life === 'down', ghost: me?.life === 'dead', cold: v.rule === 'cold' };
    if (this.steerable) for (const c of this.pending) stepMove(st, c, ctx); const dx = before.x - st.x, dz = before.z - st.z, d = Math.hypot(dx, dz);
    if (d > 0.002) { if (d < 1.2 && this.state.level === st.level) { this.err.x += dx; this.err.z += dz; if (d > 0.05) this.corrections++; } else { this.err.x = this.err.z = 0; this.prev = { ...st }; } if (this.prev && d < 1.2) { this.prev.x -= dx; this.prev.z -= dz; } } this.state = st;
  }
  /** Advance the local simulation; returns the commands to send. */
  step(dt: number, input: Input, v: GameView, me: PlayerMeta, frozen: boolean): Cmd[] {
    const out: Cmd[] = []; if (!this.state) return out; this.carry = Math.min(this.carry + dt, 0.25);
    while (this.carry >= DT) { this.carry -= DT; const a = input.axis(), still = frozen || !this.steerable || me.life === 'escaped' || (me.life === 'dead' && v.players.length < 2); const c: Cmd = { q: ++this.q, f: still ? 0 : a.f, r: still ? 0 : a.r, b: (a.sprint ? BTN.sprint : 0) | (a.crouch ? BTN.crouch : 0) | (this.light ? BTN.light : 0), yaw: Math.round(input.yaw * 1e4) / 1e4, pitch: Math.round(input.pitch * 1e4) / 1e4 }; out.push(c); this.pending.push(c); if (this.pending.length > 90) this.pending.shift(); this.prev = { ...this.state }; if (this.steerable) stepMove(this.state, c, { world: this.world, rooms: v.rooms, down: me.life === 'down', ghost: me.life === 'dead', cold: v.rule === 'cold' }); }
    this.speed = Math.hypot(this.state.vx, this.state.vz); const k = Math.exp(-dt * 11); this.err.x *= k; this.err.z *= k; const want = me.life === 'down' ? EYE_DOWN : this.state.crouch ? EYE_CROUCH : EYE_STAND; this.eye += (want - this.eye) * (1 - Math.exp(-dt * 10)); return out;
  }
  /** Smooth position for the camera, between fixed steps. */
  position(): { x: number; y: number; z: number; level: number } {
    const s = this.state!, p = this.prev ?? s, k = this.carry / DT; if (this.flags & PF.climb && this.raw) return { x: this.raw[0], y: this.raw[1], z: this.raw[2], level: s.level }; const jump = Math.hypot(s.x - p.x, s.z - p.z) > 1;
    return { x: (jump ? s.x : p.x + (s.x - p.x) * k) + this.err.x, y: s.level * LEVEL_H, z: (jump ? s.z : p.z + (s.z - p.z) * k) + this.err.z, level: s.level };
  }
}
