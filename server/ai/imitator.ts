/**
 * The Imitator. It wears one of your faces, makes your sounds in the wrong rooms, and joins whoever is alone.
 * Two people looking at it together see it for what it is; one person needs a steady light and more nerve.
 */
import { clamp, dist2 } from '../../shared/geom';
import type { PlayerSim } from '../game/player';
import { Enemy, type Spot } from './enemy';

export class Imitator extends Enemy {
  readonly kind = 'imitator' as const;
  protected override damage = 42; protected override reach = 1.0;
  private spot: Spot | null = null; private lureAt = 0; private doubt = 0; private rageUntil = 0; private pleaded = false;

  protected choose() { const all = this.m.everyone.filter((p) => p.life !== 'dead'); const t = this.m.rng.pick(all.length ? all : this.m.everyone); this.mask = t.id; }
  enrage(at: PlayerSim | null) { this.target = at?.present ? at : this.nearestPlayer(); this.rageUntil = this.now + 40; this.mood = 1; this.enter('chase'); }
  override get hunting() { return this.state === 'chase' && this.mood > 0.5; }
  withdraw() { this.enter('leave'); }
  hear(at: Spot) { if (this.state === 'wander' && !this.lulled && this.m.rng.chance(0.5)) this.spot = { ...at }; }

  protected think(dt: number) {
    if (this.state === 'arrive') { if (!this.mask) this.choose(); this.lureAt = this.now + 8; return this.enter('wander'); }
    if (this.lulled) { this.anim = 'idle'; return; }
    if (this.state !== 'exposed' && this.state !== 'leave' && this.now > this.rageUntil) this.judge(dt);
    switch (this.state) {
      case 'wander': return this.wander(dt);
      case 'approach': return this.approach(dt);
      case 'chase': return this.chase(dt);
      case 'exposed': this.anim = 'flinch'; this.mood = 1; if (this.since() > 1.5) this.enter('leave'); return;
      case 'leave': {
        this.spot ??= this.farSpot(); const r = this.go(this.spot, 4, dt); if (r === false && this.since() < 14) return;
        this.spot = null; this.doubt = 0; this.mask = ''; this.enter('arrive'); return; // it comes back as somebody else until it is unmasked
      }
    }
  }
  /** Being seen properly is the only thing that hurts it. */
  private judge(dt: number) {
    const eyes = this.m.observers(this.pos, 1.5, 7.5, 0.5), lit = eyes.filter((p) => p.light).length;
    const rate = eyes.length >= 2 ? 0.75 : eyes.length === 1 && lit ? (this.m.present.length === 1 ? 0.34 : 0.2) : -0.12;
    this.doubt = clamp(this.doubt + rate * dt, 0, 1); this.mood = this.doubt; this.m.threats.progress(this, this.doubt);
    if (this.doubt > 0.35 && !this.pleaded) { this.pleaded = true; this.m.speak('mimic_doubt', this.pos); } else if (this.doubt === 0) this.pleaded = false;
    if (this.doubt >= 1) { this.m.sound('imitator_reveal', this.pos); this.m.say(eyes.length > 1 ? 'İkiniz de ona dikkatle bakıyorsunuz ve artık hiç kimse olmuyor.' : 'Işığı yüzünde tutuyorsun, ta ki ortada yüz kalmayana dek.', 'good'); this.m.addDread(-6); this.spot = null; this.enter('exposed'); }
  }
  private lure() {
    if (this.now < this.lureAt) return; const m = this.m; this.lureAt = this.now + m.rng.range(9, 17);
    const wearing = m.players.get(this.mask), room = m.roomOf(this.pos), at = { ...this.pos };
    const tricks: (() => void)[] = [
      () => { for (let i = 0; i < 6; i++) m.after(i * 0.42, () => m.sound('step_wood', { x: at.x + i * 0.12, z: at.z, y: 0.1, level: at.level })); },
      () => m.sound('door_open', at), () => m.sound('drawer', at), () => m.sound('knock', at),
      () => { if (wearing && !m.solo) m.fx({ k: 'ping', by: wearing.id, kind: 'come', x: at.x, y: 1.4, z: at.z, level: at.level }); else m.speak('mimic_call', at); },
      () => m.sound('hey', at), () => m.speak('mimic_call', at), () => m.speak('mimic_call', at),
    ];
    m.rng.pick(tricks)(); void room;
  }
  private alone(): PlayerSim | null {
    const m = this.m; return m.present.filter((p) => !p.hidden && !p.seated && !m.present.some((q) => q !== p && q.move.level === p.move.level && dist2(q.move.x, q.move.z, p.move.x, p.move.z) < 6)).sort((a, b) => this.gap(a) - this.gap(b))[0] ?? null;
  }
  private wander(dt: number) {
    this.lure();
    const p = this.alone(); if (p && this.since() > 9 && this.gap(p) < 16) { this.target = p; return this.enter('approach'); }
    if (!this.spot) { const n = this.nearestPlayer(), near = this.m.view.rooms.filter((r) => n && r.level === n.move.level && dist2(r.x + r.w / 2, r.z + r.d / 2, n.move.x, n.move.z) < 12); this.spot = this.m.standIn(this.m.rng.pick(near.length ? near : this.m.view.rooms)); }
    if (!this.spot || this.go(this.spot, 1.9, dt, { anim: 'walk' }) !== false) { this.anim = 'idle'; if (this.since() > 4 && this.m.tickNo % 60 === 0 && this.m.rng.chance(0.5)) this.spot = null; }
  }
  private approach(dt: number) {
    const t = this.target; if (!t?.present || t.hidden || this.alone() !== t || this.since() > 25) { this.target = null; this.spot = null; return this.enter('wander'); }
    if (this.gap(t) < 1.5 && this.canSee(t.pos, t.eye, 3)) { this.m.sound('imitator_turn', this.pos); this.rageUntil = this.now + 6; return this.enter('chase'); }
    this.go(t.pos, 2.15, dt, { near: 1.2, anim: 'walk' });
  }
  private chase(dt: number) {
    const t = this.target; this.mood = 1;
    if (!t?.present || t.hidden || this.now > this.rageUntil) { this.target = null; this.spot = null; if (this.m.view.env.exitOpen && this.nearestPlayer()) return this.enrage(null); return this.enter('leave'); }
    if (this.strike(t, dt, 0.45)) { this.spot = null; if (!this.m.view.env.exitOpen) this.enter('leave'); return; }
    if (!this.swinging) this.go(t.pos, 3.3 * this.aggression, dt, { near: 0.7, anim: 'run' });
  }
}
