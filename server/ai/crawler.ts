/**
 * The Crawler. Lives in the ductwork, hunts by ear, checks under beds, and cannot bear a light held on it
 * or an open flame. You hear it long before you see it.
 */
import { dist2, wrapPi } from '../../shared/geom';
import { PROPS } from '../../shared/props';
import type { PlayerSim } from '../game/player';
import { Enemy, type Spot } from './enemy';

export class Crawler extends Enemy {
  readonly kind = 'crawler' as const;
  protected override bodyHeight = 0.55; protected override damage = 30; protected override reach = 0.95; protected override attackPause = 1.4;
  private spot: Spot | null = null; private burn = 0; private nestUntil = 0; private bites = 0; private beds: { id: string; at: Spot }[] = []; private loseAt = 0;

  enrage(at: PlayerSim | null) { this.target = at?.present ? at : this.nearestPlayer(); this.loseAt = this.now + 12; this.enter('chase'); }
  withdraw() { this.enter('flee'); }
  hear(at: Spot, faint: number, by?: PlayerSim) {
    if (this.lulled || this.state === 'flee' || this.state === 'chase') return;
    if (this.state === 'nest') { this.nestUntil -= 4 * (1 - faint); return; }
    this.spot = { ...at }; if (faint < 0.35 && by && this.canSee(by.pos, by.eye, 9)) { this.target = by; this.pounce(); } else this.enter('stalk');
  }
  protected override doorTime() { return 1.5; }

  protected think(dt: number) {
    if (this.lulled) { this.anim = 'idle'; if (this.state === 'chase') this.enter('stalk'); return; }
    if (this.state !== 'flee' && this.state !== 'nest' && this.scorched(dt)) return;
    switch (this.state) {
      case 'arrive': this.nestUntil = this.now + 6; return this.enter('nest');
      case 'nest': return this.nest();
      case 'stalk': return this.stalk(dt);
      case 'chase': return this.chase(dt);
      case 'search': return this.search(dt);
      case 'flinch': this.anim = 'flinch'; if (this.since() > 0.7) this.enter('flee'); return;
      case 'flee': return this.flee(dt);
    }
  }
  /** A flashlight held on it, or a candle it must cross, breaks its nerve. */
  private scorched(dt: number): boolean {
    let lit = false;
    for (const p of this.m.present) {
      if (!p.light || p.move.level !== this.level) continue;
      const d = dist2(p.move.x, p.move.z, this.x, this.z);
      if (d > 8.5 || Math.abs(wrapPi(Math.atan2(-(this.x - p.move.x), -(this.z - p.move.z)) - p.yaw)) > 0.27 || !this.m.world.sees(this.level, p.move.x, p.eye, p.move.z, this.x, 0.5, this.z)) continue;
      lit = true;
    }
    this.burn = Math.max(0, this.burn + (lit ? dt : -dt * 0.6)); this.mood = Math.min(1, this.burn / 1.3);
    const beam = this.burn >= 1.3; if (!beam && !this.m.candleNear(this.pos, 1.9)) return false;
    if (beam) this.m.threats.hit('glare', this);
    this.burn = 0; this.m.sound('crawler_hurt', this.pos); this.enter('flinch'); return true;
  }
  private nest() {
    this.anim = 'vent'; // inside the walls: not drawn, only heard
    if (this.m.tickNo % 100 === 0) this.m.sound('skitter', this.pos, { vol: 0.55 });
    if (this.now < this.nestUntil) return;
    const p = this.nearestPlayer(); if (!p) return;
    const options = this.m.nav.vents.filter((v) => { const s = { level: v.level, x: v.x, z: v.z }; const d = dist2(v.x, v.z, p.move.x, p.move.z); return v.level === p.move.level && d > 3.5 && d < 13 && !this.m.observers(s, 0.4, 12, 0.7).length && !this.m.candleNear(s, 2.5); });
    if (!options.length) { this.nestUntil = this.now + 3; return; }
    const v = this.m.rng.pick(options); this.x = v.x; this.z = v.z; this.level = v.level; this.yaw = Math.atan2(v.x - v.wx, v.z - v.wz);
    this.m.sound('vent', { x: v.wx, z: v.wz, level: v.level }); this.spot = p.pos; this.bites = 0; this.enter('stalk');
  }
  private pounce() { this.loseAt = this.now + 7; this.m.sound('crawler_screech', this.pos); this.enter('chase'); }
  private stalk(dt: number) {
    const p = this.look(dt, 8 * this.aggression); if (p) { this.target = p; return this.pounce(); }
    if (this.m.tickNo % 55 === 0) this.m.sound('skitter', this.pos, { vol: 0.6 });
    if (this.since() > 26) return this.enter('flee');
    if (!this.spot || this.go(this.spot, 1.6, dt, { vents: true, near: 0.7, anim: 'crawl' }) !== false) return this.startSearch(this.spot ?? this.pos);
  }
  private chase(dt: number) {
    const t = this.target; if (!t?.present) return this.enter('flee');
    if (t.hidden) {
      const h = this.m.findProp(t.hidden);
      if (this.knows === t.id && h?.prop.kind !== 'wardrobe') { if (this.go(t.hideFrom.x ? { level: t.move.level, x: t.hideFrom.x, z: t.hideFrom.z } : t.pos, 3.4, dt, { near: 0.5, anim: 'run' }) === false) return; this.m.hurt(t, this.damage, 'crawler', this.pos); this.knows = null; return this.enter('flee'); }
      return this.startSearch({ level: t.move.level, x: t.hideFrom.x, z: t.hideFrom.z });
    }
    if (this.strike(t, dt, 0.32)) { if (++this.bites >= 2 || this.m.rng.chance(0.45)) this.enter('flee'); return; }
    if (this.swinging) return;
    if (this.canSee(t.pos, t.eye, 13)) { this.lastSeen = { ...t.pos, t: this.now }; this.loseAt = Math.max(this.loseAt, this.now + 2.2); }
    if (this.m.candleNear(t.pos, 2) && this.gap(t) < 3.4) { this.anim = 'flinch'; this.face(t.move.x, t.move.z, dt); if (this.since() > 6) this.enter('flee'); return; }
    if (this.now > this.loseAt || this.since() > 15) return this.startSearch(this.lastSeen ?? this.pos);
    const goal = this.now - (this.lastSeen?.t ?? 0) < 1 ? t.pos : this.lastSeen ?? t.pos;
    if (this.go(goal, 3.75 * this.aggression, dt, { near: 0.6, anim: 'run' }) === null) this.enter('flee');
  }
  private startSearch(at: Spot) {
    this.beds = this.m.view.rooms.filter((r) => r.level === at.level).flatMap((r) => r.props.filter((p) => PROPS[p.kind].checkedBy === 'crawler' && dist2(p.x, p.z, at.x, at.z) < 7).map((p) => ({ id: p.id, at: { level: r.level, x: p.x, z: p.z } }))).slice(0, 2);
    this.spot = { level: at.level, x: at.x, z: at.z }; this.enter('search');
  }
  private search(dt: number) {
    const p = this.look(dt, 6.5); if (p) { this.target = p; return this.pounce(); }
    if (this.since() > 13) return this.enter('flee');
    if (this.spot) { if (this.go(this.spot, 2, dt, { near: 0.8, anim: 'crawl' }) === false) return; this.spot = null; }
    const b = this.beds[0]; if (!b) { this.anim = 'search'; this.yaw += dt * 1.3; return; }
    if (this.go(b.at, 1.9, dt, { near: 1.35, anim: 'crawl' }) === false) return;
    this.beds.shift(); this.m.sound('sniff', this.pos); const found = this.m.present.find((q) => q.hidden === b.id);
    if (found && this.m.rng.chance(0.55)) { this.m.say('Bakacağı tek yer zaten burasıydı.', 'bad', found.id); this.m.hurt(found, this.damage, 'crawler', this.pos); this.enter('flee'); }
  }
  private flee(dt: number) {
    if (!this.spot || this.since() < dt * 2) { const v = [...this.m.nav.vents].filter((q) => q.level === this.level).sort((a, b) => dist2(a.x, a.z, this.x, this.z) - dist2(b.x, b.z, this.x, this.z)); this.spot = v[0] ? { level: v[0].level, x: v[0].x, z: v[0].z } : this.farSpot(); }
    const r = this.go(this.spot, 4.3, dt, { near: 0.4, anim: 'run' });
    if (r === false && this.since() < 14) return;
    this.m.sound('vent', this.pos); this.spot = null; this.target = null; this.aware.clear(); this.nestUntil = this.now + this.m.rng.range(9, 17) / this.m.scale; this.enter('nest');
  }
}
