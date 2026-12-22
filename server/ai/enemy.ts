/** Shared body and senses for everything that hunts in the cabin. Each archetype supplies its own mind. */
import { ENEMY_R, LEVEL_H } from '../../shared/constants';
import { clamp, dist2, wrapPi } from '../../shared/geom';
import type { EnemyAnim, EnemyKind, EnemySnap } from '../../shared/types';
import type { Match } from '../game/match';
import type { PlayerSim } from '../game/player';
import type { Waypoint } from './nav';

export interface Spot { level: number; x: number; z: number }
interface Transit { t: number; dur: number; from: Spot; to: Spot; via: 'link' | 'vent' }

export abstract class Enemy {
  abstract readonly kind: EnemyKind;
  state = 'arrive'; stateAt = 0;
  yaw = 0; anim: EnemyAnim = 'idle'; speed = 0; mood = 0; mask = ''; gone = false;
  target: PlayerSim | null = null; lastSeen: (Spot & { t: number }) | null = null;
  protected aware = new Map<string, number>();
  protected path: Waypoint[] = []; private goal: Spot | null = null; private repathAt = 0; private stuck = 0;
  protected transit: Transit | null = null; private opening: { id: string; until: number } | null = null;
  /** What it cannot do: turn a handle, climb a ladder. */
  protected opensDoors: boolean = true; protected climbs: boolean = true;
  protected attackAt = 0; protected windup = 0; private banishAt = 0; protected might = 1;
  protected bodyHeight = 1.7; protected damage = 40; protected reach = 1.05; protected attackPause = 2.2;

  constructor(protected m: Match, readonly id: number, public x: number, public z: number, public level: number) {
    this.stateAt = m.now;
  }
  get pos(): Spot { return { level: this.level, x: this.x, z: this.z }; }
  protected get now() { return this.m.now; }
  protected since() { return this.now - this.stateAt; }
  protected enter(s: string) { if (this.state !== s) { this.state = s; this.stateAt = this.now; this.path = []; this.goal = null; this.windup = 0; } }
  protected get aggression() {
    const e = this.m.view.env;
    return this.might * (e.exitOpen ? 1.12 : 1) * (this.now < e.hungerUntil ? 1.12 : 1) * (1 + (this.m.scale - 1) * 0.25) * (1 + (this.m.dread / 100) * 0.08);
  }
  protected get lulled() { return this.now < this.m.view.env.lullabyUntil; }

  /** Second card for the same visitor: it moves a little faster. */
  empower() { this.might = Math.min(1.2, this.might + 0.08); }
  /** Its terms were met: it buckles, and a moment later it is not there. */
  banish() { if (!this.banishAt) { this.banishAt = this.now + 1.6; const r = this.m.roomOf(this.pos); if (r) this.m.fx({ k: 'flicker', room: r.id, dur: 1.6 }); } }
  get banished() { return this.banishAt > 0; }
  /** After somebody right now, and not pretending otherwise. */
  get hunting(): boolean { return this.state === 'chase'; }
  rise(): void { /* only the Guest sits */ }
  abstract enrage(at: PlayerSim | null): void;
  abstract hear(at: Spot, faint: number, by?: PlayerSim): void;
  abstract withdraw(): void;
  protected abstract think(dt: number): void;
  sit(_seconds: number): void { /* only the Guest accepts a chair */ }
  /** A player ducked into a hiding place. If we could see it happen, hiding is worthless. */
  sawHide(p: PlayerSim) {
    if (this.level !== p.move.level || !this.canSee({ level: p.move.level, x: p.hideFrom.x, z: p.hideFrom.z }, p.eye, 12)) return;
    if (this.target === p || dist2(this.x, this.z, p.hideFrom.x, p.hideFrom.z) < 6) this.knows = p.id;
  }
  protected knows: string | null = null;

  tick(dt: number) {
    this.speed = 0;
    if (this.banishAt) { this.anim = 'flinch'; this.target = null; this.windup = 0; if (this.now >= this.banishAt) this.gone = true; return; }
    if (this.transit) { this.tickTransit(dt); return; }
    if (this.opening) {
      this.anim = 'open';
      if (this.now < this.opening.until) return;
      const d = this.m.view.doors.find((q) => q.id === this.opening!.id); this.opening = null;
      if (d && !d.open && !d.lock) this.m.setDoor(d, true);
    }
    this.think(dt);
  }

  // ---- senses --------------------------------------------------------------------------------
  protected canSee(o: Spot, height: number, range: number): boolean {
    return o.level === this.level && dist2(this.x, this.z, o.x, o.z) < range && this.m.world.sees(this.level, this.x, this.bodyHeight, this.z, o.x, height, o.z);
  }
  /** Raises awareness of visible players over time; returns the one it is now certain about. */
  protected look(dt: number, range: number): PlayerSim | null {
    let best: PlayerSim | null = null;
    for (const p of this.m.present) {
      const a = this.aware.get(p.id) ?? 0, d = dist2(this.x, this.z, p.move.x, p.move.z);
      let gain = -0.35;
      if (!p.hidden && !p.climb && p.move.level === this.level) {
        const room = this.m.roomOf(p.pos), dark = !(room?.lit && this.m.view.env.power) && !p.light;
        const r = range * (dark ? 0.55 : 1) * (p.move.crouch ? 0.65 : 1) * (p.light ? 1.15 : 1);
        const ang = Math.abs(wrapPi(Math.atan2(p.move.x - this.x, p.move.z - this.z) - this.yaw));
        if (d < r && (ang < 1.15 || d < 1.3) && this.canSee(p.pos, p.eye, r)) gain = 0.6 + 2.6 * (1 - d / r);
      }
      const n = clamp(a + gain * dt, 0, 1.2); this.aware.set(p.id, n);
      if (n >= 1 && (!best || d < dist2(this.x, this.z, best.move.x, best.move.z))) best = p;
    }
    return best;
  }
  protected nearestPlayer(): PlayerSim | null {
    return [...this.m.present].sort((a, b) => this.gap(a) - this.gap(b))[0] ?? null;
  }
  protected gap(p: PlayerSim) { return dist2(this.x, this.z, p.move.x, p.move.z) + Math.abs(p.move.level - this.level) * 6; }

  // ---- body ----------------------------------------------------------------------------------
  protected face(x: number, z: number, dt: number, rate = 7) {
    const want = Math.atan2(x - this.x, z - this.z); this.yaw = wrapPi(this.yaw + clamp(wrapPi(want - this.yaw), -rate * dt, rate * dt));
  }
  /** Walk toward a spot. Returns true on arrival, false while travelling, null when there is no way. */
  protected go(to: Spot, speed: number, dt: number, opts: { vents?: boolean; near?: number; anim?: EnemyAnim } = {}): boolean | null {
    const near = opts.near ?? 0.35;
    if (to.level === this.level && dist2(this.x, this.z, to.x, to.z) <= near) return true;
    const moved = !this.goal || this.goal.level !== to.level || dist2(this.goal.x, this.goal.z, to.x, to.z) > 0.7;
    if ((moved || !this.path.length) && this.now >= this.repathAt) {
      this.repathAt = this.now + 0.35; this.goal = { ...to };
      const r = this.m.nav.path(this.pos, to, { vents: opts.vents, opensDoors: this.opensDoors });
      if (!r || (!this.climbs && r.points.some((q) => q.via === 'link'))) { this.path = []; this.repathAt = this.now + 1.2; return null; }
      this.path = r.points.slice(1);
    }
    let w = this.path[0];
    while (w && !w.via && this.path.length > 1 && dist2(this.x, this.z, w.x, w.z) < 0.18) { this.path.shift(); w = this.path[0]; }
    if (!w) return this.goal && dist2(this.x, this.z, to.x, to.z) < near + 0.6 ? true : false;
    if (w.via) {
      this.path.shift();
      const d = dist2(this.x, this.z, w.x, w.z);
      this.transit = { t: 0, dur: w.via === 'link' ? 1.6 : Math.max(2.4, d / 2.4 + 1.2), from: this.pos, to: { level: w.level, x: w.x, z: w.z }, via: w.via };
      if (w.via === 'link') this.m.sound('ladder', this.pos); else this.m.sound('vent', this.pos);
      return false;
    }
    if (this.tryDoor(w)) return false;
    const dx = w.x - this.x, dz = w.z - this.z, d = Math.hypot(dx, dz), step = Math.min(d, speed * dt);
    if (d > 0.001) {
      const p = this.m.world.move(this.level, this.x, this.z, (dx / d) * step, (dz / d) * step, ENEMY_R - 0.05), got = dist2(p.x, p.z, this.x, this.z);
      this.x = p.x; this.z = p.z; this.speed = got / dt; this.face(w.x, w.z, dt, 9);
      this.stuck = got < step * 0.25 ? this.stuck + dt : 0;
      if (this.stuck > 0.6) { this.stuck = 0; this.path = []; this.repathAt = 0; }
    }
    if (d < 0.15) this.path.shift();
    this.anim = opts.anim ?? (speed > 3 ? 'run' : 'walk');
    return false;
  }
  private tryDoor(w: Waypoint): boolean {
    for (const d of this.m.view.doors) {
      if (d.open || d.level !== this.level || dist2(d.x, d.z, this.x, this.z) > 0.85) continue;
      const ahead = (d.x - this.x) * (w.x - this.x) + (d.z - this.z) * (w.z - this.z) > 0 || dist2(w.x, w.z, d.x, d.z) < 0.5;
      if (!ahead) continue;
      if (!this.opensDoors) { this.path = []; this.repathAt = this.now + 0.5; this.anim = 'idle'; return true; }
      if (d.lock) { this.path = []; this.repathAt = this.now + 0.8; this.anim = 'open'; if (this.m.tickNo % 40 === 0) this.m.sound('door_locked', { x: d.x, z: d.z, level: d.level }); return true; }
      this.opening = { id: d.id, until: this.now + this.doorTime() }; this.face(d.x, d.z, 1, 99);
      this.m.sound(this.kind === 'crawler' ? 'scratch' : 'handle', { x: d.x, z: d.z, level: d.level }); return true;
    }
    return false;
  }
  protected doorTime(): number { return this.state === 'chase' ? 0.55 : 0.9; }
  private tickTransit(dt: number) {
    const t = this.transit!; t.t += dt / t.dur; this.anim = t.via === 'link' ? 'climb' : 'vent';
    if (t.via === 'vent' && Math.floor((t.t * t.dur) / 0.8) !== Math.floor(((t.t - dt / t.dur) * t.dur) / 0.8))
      this.m.sound('skitter', { x: t.from.x + (t.to.x - t.from.x) * t.t, z: t.from.z + (t.to.z - t.from.z) * t.t, y: 0.3, level: t.t < 0.5 ? t.from.level : t.to.level }, { vol: 0.75 });
    if (t.t < 1) return;
    this.x = t.to.x; this.z = t.to.z; this.level = t.to.level; this.transit = null; if (t.via === 'vent') this.m.sound('vent', this.pos);
  }
  get travelling() { return !!this.transit; }
  get inVent() { return this.transit?.via === 'vent'; }

  /** Close in, commit to a visible wind-up, and only land it if the target is still there. Returns true once a swing resolves. */
  protected strike(p: PlayerSim, dt: number, windup = 0.5): boolean {
    const d = dist2(this.x, this.z, p.move.x, p.move.z);
    if (!this.windup) {
      if (d > this.reach || p.move.level !== this.level || this.now < this.attackAt || !this.m.world.sees(this.level, this.x, 1, this.z, p.move.x, 0.9, p.move.z, p.hidden ?? undefined)) return false;
      this.windup = this.now + windup; this.m.sound(`${this.kind}_attack`, this.pos);
    }
    this.anim = 'attack'; this.speed = 0; this.face(p.move.x, p.move.z, dt, 5);
    if (this.now < this.windup) return false;
    this.windup = 0; this.attackAt = this.now + this.attackPause;
    if (d < this.reach + 0.45 && p.present && p.move.level === this.level) { this.m.hurt(p, this.damage, this.kind, this.pos); return true; }
    return false;
  }
  protected get swinging() { return this.windup > 0; }

  /** Leave only when nobody is watching. */
  protected vanishIfUnseen(minDistance = 7): boolean {
    if (this.m.observers(this.pos, this.bodyHeight * 0.8, 16, 0.9).length || this.m.present.some((p) => p.move.level === this.level && dist2(p.move.x, p.move.z, this.x, this.z) < minDistance)) return false;
    this.gone = true; return true;
  }
  protected farSpot(): Spot { return this.m.standIn(this.m.farthestRoom()) ?? this.pos; }

  snap(): EnemySnap {
    const r = (n: number) => Math.round(n * 1000) / 1000, t = this.transit;
    let { x, z } = this, y = this.level * LEVEL_H;
    if (t?.via === 'link') { const k = clamp(t.t, 0, 1); x = t.from.x + (t.to.x - t.from.x) * k; z = t.from.z + (t.to.z - t.from.z) * k; y = (t.from.level + (t.to.level - t.from.level) * k) * LEVEL_H; }
    return [this.id, this.kind, r(x), r(y), r(z), r(this.yaw), this.anim, r(this.speed), this.level, r(this.mood), this.mask];
  }
}
