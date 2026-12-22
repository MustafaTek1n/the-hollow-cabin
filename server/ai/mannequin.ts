/**
 * The Mannequin. It stands perfectly still for as long as anyone can see it, and only then. It cannot turn a handle, so every
 * door you close is a wall to it; shut it in a room alone and it has nowhere left to go.
 */
import { dist2 } from '../../shared/geom';
import type { PlayerSim } from '../game/player';
import { Enemy, type Spot } from './enemy';

export class Mannequin extends Enemy {
  readonly kind = 'mannequin' as const;
  protected override damage = 30; protected override reach = 0.95; protected override opensDoors = false; protected override climbs = false;
  /** Nobody can shut away what nobody has found. */
  seen = false; private away: Spot | null = null; private restUntil = 0; private tapAt = 0; private walked = 0;

  enrage(at: PlayerSim | null) { this.target = at?.present ? at : this.nearestPlayer(); this.enter('stalk'); }
  withdraw() { this.restUntil = this.now + 12; this.target = null; this.enter('still'); }
  hear() { /* it has no ears */ }
  /** Only while it is really coming: frozen under somebody's eyes or stopped by a door, it is furniture. */
  override get hunting() { return this.state === 'stalk' && (this.speed > 0 || this.swinging) && !!this.target && this.target.move.level === this.level && this.gap(this.target) < 4; }

  /** Eyes on it (anywhere on their screen, which is wider than what they are looking at), and enough light to see it by. */
  watched(): boolean {
    const m = this.m, room = m.roomOf(this.pos), bright = !!room?.lit && m.view.env.power;
    return m.observers(this.pos, 1.3, 15, 1.12, true).some((p) => bright || p.light || dist2(p.move.x, p.move.z, this.x, this.z) < 2.6);
  }
  protected think(dt: number) {
    if (this.state === 'arrive') return this.enter('still');
    if (this.watched()) { this.seen = true; this.windup = 0; this.anim = 'idle'; return; }
    if (this.lulled || this.now < this.restUntil) { this.anim = 'idle'; return; }
    if (this.state === 'retreat') { // it has had what it came for; for a while it would rather not be found
      this.away ??= this.farSpot(); if (this.since() > 45 || this.go(this.away, 2.7, dt, { near: 0.6, anim: 'walk' }) !== false) { this.restUntil = Math.max(this.now + 15, this.stateAt + 55); this.enter('still'); } return;
    }
    const t = [...this.m.present].filter((p) => !p.hidden && !p.climb && p.move.level === this.level).sort((a, b) => this.gap(a) - this.gap(b))[0];
    if (!t) { this.target = null; this.anim = 'idle'; return this.enter('still'); }
    this.target = t; this.enter('stalk');
    if (this.strike(t, dt, 0.3)) { this.target = null; this.away = null; return this.enter('retreat'); }
    if (this.swinging) return;
    const x = this.x, z = this.z, r = this.go(t.pos, 2.7 * this.aggression, dt, { near: 0.7, anim: 'walk' });
    this.walked += dist2(x, z, this.x, this.z); if (this.walked > 0.9) { this.walked = 0; this.m.sound('mannequin_step', this.pos, { vol: 0.55 }); }
    if (r === null) { this.anim = 'idle'; if (this.now > this.tapAt) { this.tapAt = this.now + this.m.rng.range(9, 16); this.m.sound('knock', this.pos, { vol: 0.45 }); } } // a closed door between you
  }
}
