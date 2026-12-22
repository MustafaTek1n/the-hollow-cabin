/**
 * The Tall Guest. He keeps his distance and he hates being looked at: every second of attention feeds him,
 * but if nobody watches, he comes closer. Hiding in wardrobes does not fool him for long.
 */
import { dist2 } from '../../shared/geom';
import { PROPS } from '../../shared/props';
import type { PlayerSim } from '../game/player';
import type { SpokenId } from '../../shared/voice';
import { Enemy, type Spot } from './enemy';

export class TallGuest extends Enemy {
  readonly kind = 'guest' as const;
  protected override bodyHeight = 2.2; protected override damage = 52; protected override reach = 1.15;
  private spot: Spot | null = null; private quarry: PlayerSim | null = null; private seatUntil = 0; private searchList: { id: string; at: Spot }[] = []; private loseAt = 0; private greeted = false; private warned = false; private quietUntil = 0;
  /** He speaks rarely, and never twice in a breath. */
  private say(line: SpokenId, odds = 1) { if (this.now < this.quietUntil || !this.m.rng.chance(odds)) return; this.quietUntil = this.now + 9; this.m.speak(line, this.pos); }

  override sit(seconds: number) { this.seatUntil = this.now + seconds; this.yaw = -Math.PI / 2; this.enter('seated'); }
  override rise() { if (this.state === 'seated') this.enter('lurk'); }
  enrage(at: PlayerSim | null) { this.mood = 1; this.target = at?.present ? at : this.nearestPlayer(); this.loseAt = this.now + 14; this.enter('chase'); }
  withdraw() { this.mood = 0; this.enter('retreat'); }
  hear(at: Spot, faint: number) { if (this.lulled || !['lurk', 'arrive', 'search'].includes(this.state) || faint > 0.8) return; this.spot = { ...at }; if (this.state !== 'search') this.enter('investigate'); }

  protected think(dt: number) {
    const m = this.m, watchers = m.observers(this.pos, 2, 14).filter((p) => { const r = m.roomOf(this.pos); return (r?.lit && m.view.env.power) || p.light || dist2(p.move.x, p.move.z, this.x, this.z) < 4.5; });
    if (this.state === 'seated') { this.anim = 'sit'; if (this.now > this.seatUntil) this.enter('lurk'); return; }
    if (this.lulled) { this.anim = 'idle'; this.mood = Math.max(0, this.mood - dt * 0.1); if (this.state === 'chase') this.enter('lurk'); return; }
    if (this.state !== 'chase' && this.state !== 'retreat') {
      if (watchers.length) {
        const d = Math.min(...watchers.map((p) => dist2(p.move.x, p.move.z, this.x, this.z)));
        this.mood += dt * (0.1 + 0.16 * Math.max(0, 1 - d / 10)) * watchers.length ** 0.5 * this.aggression;
        this.quarry = watchers[0];
        if (m.tickNo % 75 === 0) m.sound('guest_breath', this.pos, { vol: 0.4 + this.mood * 0.6 });
      } else this.mood = Math.max(0, this.mood - dt * 0.045);
      if (this.mood > 0.45 && !this.warned) { this.warned = true; this.say('guest_stare'); } else if (this.mood < 0.15) this.warned = false;
      if (this.mood >= 1) { this.target = watchers[0] ?? this.quarry ?? this.nearestPlayer(); m.sound('guest_rise', this.pos); this.loseAt = this.now + 6; this.enter('chase'); }
    }
    switch (this.state) {
      case 'arrive': this.anim = 'idle'; if (!this.greeted && this.since() > 1) { this.greeted = true; this.say('guest_arrive'); } if (this.since() > 3) this.enter('lurk'); return;
      case 'lurk': return this.lurk(dt, watchers);
      case 'investigate':
        if (watchers.length) return this.stare(watchers[0], dt);
        if (!this.spot || this.go(this.spot, 1.7, dt, { near: 1 }) !== false || this.since() > 14) this.enter('lurk');
        return;
      case 'chase': return this.chase(dt);
      case 'search': return this.search(dt);
      case 'retreat': {
        this.spot ??= this.farSpot();
        const done = this.go(this.spot, 2.6, dt); if (done !== false || this.since() > 16) { this.mood = 0; this.spot = null; this.enter('lurk'); }
        return;
      }
    }
  }
  private stare(p: PlayerSim, dt: number) { this.face(p.move.x, p.move.z, dt, 2.5); this.anim = 'stare'; }

  private lurk(dt: number, watchers: PlayerSim[]) {
    if (watchers.length) { this.spot = null; return this.stare(watchers[0], dt); }
    const q = this.quarry?.present ? this.quarry : (this.quarry = this.nearestPlayer()); if (!q) return;
    const d = this.gap(q), sees = this.canSee(q.pos, q.eye, 12);
    if (d < 1.9 && sees && !q.hidden) { this.mood += dt * 0.55; return this.stare(q, dt); }
    // The longer he is ignored, the nearer he chooses to stand.
    const comfort = Math.max(1.6, 6.5 - this.since() * 0.14 - this.m.dread * 0.02);
    if (sees && d < comfort + 0.8) { this.spot = null; return this.stare(q, dt); }
    if (this.go(q.pos, 1.25, dt, { near: comfort }) === null) { this.anim = 'idle'; if (this.since() > 6) { this.quarry = null; this.enter('arrive'); } }
  }
  private chase(dt: number) {
    const t = this.target;
    if (!t?.present) { this.target = null; this.spot = null; return this.enter('retreat'); }
    if (t.hidden) {
      if (this.knows === t.id) { const h = this.m.findProp(t.hidden); if (h && this.go({ level: h.room.level, x: h.prop.x, z: h.prop.z }, 2.4, dt, { near: 1.25 }) === false && !this.swinging) return; if (this.strike(t, dt, 0.7) || dist2(this.x, this.z, t.move.x, t.move.z) < 1.4) { if (!this.swinging) { this.m.sound('wardrobe', this.pos); this.m.hurt(t, this.damage, 'guest', this.pos); this.after(); } } return; }
      this.lastSeen = { ...t.pos, x: t.hideFrom.x, z: t.hideFrom.z, t: this.now }; this.startSearch(); return;
    }
    this.knows = null;
    if (this.strike(t, dt, 0.55)) return this.after();
    if (this.swinging) return;
    if (this.canSee(t.pos, t.eye, 15)) { this.lastSeen = { ...t.pos, t: this.now }; this.loseAt = Math.max(this.loseAt, this.now + 3.2); }
    if (this.now > this.loseAt || this.since() > 24) return this.startSearch();
    const goal = this.now - (this.lastSeen?.t ?? 0) < 1.5 || !this.lastSeen ? t.pos : this.lastSeen;
    if (this.go(goal, 3.25 * this.aggression, dt, { near: 0.7 }) === null) this.startSearch();
    if (this.m.tickNo % 110 === 0) this.m.sound('guest_breath', this.pos, { vol: 0.9, rate: 1.25 });
  }
  private after() { this.quietUntil = 0; this.m.after(1.6, () => { if (!this.gone) this.say('guest_leave', 0.6); }); this.mood = 0.15; this.knows = null; this.target = null; this.spot = null; this.enter('retreat'); }
  private startSearch() {
    this.mood = 0.45; this.target = null;
    const c = this.lastSeen ?? { ...this.pos, t: 0 };
    this.searchList = this.m.view.rooms.filter((r) => r.level === c.level).flatMap((r) => r.props.filter((p) => PROPS[p.kind].checkedBy === 'guest' && dist2(p.x, p.z, c.x, c.z) < 7).map((p) => ({ id: p.id, at: { level: r.level, x: p.x, z: p.z } }))).sort((a, b) => dist2(a.at.x, a.at.z, c.x, c.z) - dist2(b.at.x, b.at.z, c.x, c.z)).slice(0, 2);
    this.spot = c; this.enter('search'); this.say('guest_search', 0.75);
  }
  private search(dt: number) {
    const p = this.look(dt, 10); if (p) { this.target = p; this.loseAt = this.now + 5; this.aware.clear(); this.m.sound('guest_rise', this.pos, { vol: 0.7 }); return this.enter('chase'); }
    if (this.since() > 17) { this.spot = null; return this.enter('lurk'); }
    if (this.spot) { const r = this.go(this.spot, 2, dt, { near: 0.8 }); if (r === false) return; this.spot = null; this.stateAt = Math.max(this.stateAt, this.now - 8); }
    const next = this.searchList[0]; if (!next) { this.anim = 'search'; this.yaw += dt * 0.9; return; }
    const r = this.go(next.at, 1.8, dt, { near: 1.25 }); if (r === false) return;
    this.anim = 'search'; this.searchList.shift(); this.m.sound('wardrobe', { ...next.at }, { vol: 0.8 });
    const found = this.m.present.find((q) => q.hidden === next.id);
    if (found && this.m.rng.chance(0.4)) { this.m.say('Gardırobun kapağı açılıyor.', 'bad', found.id); this.m.hurt(found, this.damage, 'guest', this.pos); this.after(); }
  }
}
