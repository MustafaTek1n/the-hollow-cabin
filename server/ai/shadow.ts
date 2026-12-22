/**
 * The Shadow. It walks from lamp to lamp and puts them out. It is only dangerous in the dark it makes, and it is only hurt when
 * a light comes on in the room it is standing in.
 */
import { dist2 } from '../../shared/geom';
import type { RoomState } from '../../shared/types';
import type { PlayerSim } from '../game/player';
import { Enemy, type Spot } from './enemy';

const LINGER = 9;
export class Shadow extends Enemy {
  readonly kind = 'shadow' as const;
  protected override bodyHeight = 1.9; protected override damage = 20; protected override reach = 1.0; protected override attackPause = 3; protected override opensDoors = true;
  private spot: Spot | null = null; private room: RoomState | null = null; private safeUntil = 0;

  enrage(at: PlayerSim | null) { this.target = at?.present ? at : this.nearestPlayer(); this.enter('hunt'); }
  withdraw() { this.enter('flee'); this.spot = null; }
  hear() { /* it only knows light */ }
  override get hunting() { return this.state === 'hunt' && !!this.target && this.gap(this.target) < 5; }
  private bright(r: RoomState | null) { return !!r?.lit && this.m.view.env.power; }

  /** A lamp or a flame caught it. */
  scorch() {
    if (this.now < this.safeUntil || this.banished || this.travelling) return; this.safeUntil = this.now + 5;
    this.m.sound('shadow_burn', this.pos); this.m.fx({ k: 'flicker', room: this.m.roomOf(this.pos)?.id ?? 1, dur: 1.2 }); this.m.threats.hit('lit', this); this.spot = null; this.enter('flinch');
  }
  protected think(dt: number) {
    const m = this.m; this.mood = this.bright(m.roomOf(this.pos)) ? 0.2 : 1;
    switch (this.state) {
      case 'arrive': return this.enter('seek');
      case 'flinch': this.anim = 'flinch'; if (this.since() > 0.8) this.enter('flee'); return;
      case 'flee': {
        if (!this.spot) { const dark = m.view.rooms.filter((r) => !this.bright(r)); this.spot = m.standIn(m.farthestRoom(m.present, (r) => !dark.length || dark.includes(r))) ?? this.pos; }
        if (this.go(this.spot, 3.6, dt, { near: 0.5, anim: 'run' }) === false && this.since() < 14) return; this.spot = null; return this.enter('seek');
      }
      case 'seek': return this.seek(dt);
      case 'feed': {
        this.anim = 'stare'; const p = this.prey(3.4); if (p) { this.target = p; return this.enter('hunt'); }
        if (this.since() > LINGER) this.enter('seek'); return;
      }
      case 'hunt': {
        const t = this.target; if (!t?.present || t.hidden || t.move.level !== this.level || this.gap(t) > 7 || this.since() > 9 || this.bright(m.roomOf(t.pos)) || m.candleNear(t.pos, 2.2)) { this.target = null; return this.enter('seek'); }
        if (this.strike(t, dt, 0.7)) { this.target = null; this.spot = null; return this.enter('flee'); }
        if (!this.swinging) this.go(t.pos, 2.5 * this.aggression, dt, { near: 0.7 }); return;
      }
    }
  }
  /** Somebody in the dark with it. */
  private prey(range: number): PlayerSim | null {
    const m = this.m; if (this.lulled) return null;
    return m.present.filter((p) => !p.hidden && !p.climb && p.move.level === this.level && this.gap(p) < range && !this.bright(m.roomOf(p.pos)) && !m.candleNear(p.pos, 2.2) && this.canSee(p.pos, p.eye, range)).sort((a, b) => this.gap(a) - this.gap(b))[0] ?? null;
  }
  /** Rooms it could not get into, and until when it will not try again. */
  private shut = new Map<number, number>();
  private seek(dt: number) {
    const m = this.m, near = this.prey(2.2); if (near) { this.target = near; return this.enter('hunt'); } // walked right into
    const lit = m.view.rooms.filter((r) => this.bright(r) && (this.shut.get(r.id) ?? 0) < m.now && r.props.some((p) => p.kind === 'switch'));
    if (!this.room || !lit.includes(this.room)) {
      this.room = lit.sort((a, b) => this.far(a) - this.far(b))[0] ?? null; this.spot = this.room && m.standIn(this.room);
    }
    if (!this.room || !this.spot) { // nothing left to put out: it waits where somebody has to pass
      const p = this.prey(6); if (p) { this.target = p; return this.enter('hunt'); }
      const n = this.nearestPlayer(); if (!n || this.go(n.pos, 1.3, dt, { near: 3 }) !== false) this.anim = 'stare'; return;
    }
    const r = this.go(this.spot, 1.75, dt, { near: 0.4 }); if (r === null) { this.shut.set(this.room.id, m.now + 20); this.room = null; this.spot = null; return; } if (r === false) return;
    if (dist2(this.x, this.z, this.spot.x, this.spot.z) > 0.8) return;
    const room = this.room; this.room = null; this.spot = null; m.setLit(room, false); m.sound('shadow_drink', this.pos); m.addDread(1);
    m.marker('shadow', { x: this.x, y: 1.5, z: this.z, level: this.level }, 'Burası yeni karardı', LINGER, '#8f9bb5'); this.enter('feed');
  }
  private far(r: RoomState) { return dist2(r.x + r.w / 2, r.z + r.d / 2, this.x, this.z) + Math.abs(r.level - this.level) * 8; }
}
