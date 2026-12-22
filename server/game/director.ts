/** Paces the night: small wrongnesses first, then the things that cause them. */
import { FINALE_TIME } from '../../shared/constants';
import { clamp, dirVec, dist2, roomAt } from '../../shared/geom';
import { PROPS } from '../../shared/props';
import type { EnemyKind, PropState, RoomState } from '../../shared/types';
import { UNLOCKS } from '../../shared/unlocks';
import type { Match } from './match';
import type { PlayerSim } from './player';

export const PORTRAITS = [
  'Aldous Marrow, otururken. Ellerin çevresi defalarca yeniden boyanmış.', 'Iris Marrow. Arkanda duran kişiye bakıyor.', 'Wren, yedi yaşında. Çerçeve bir çocuğun uzanabileceği kadar alçağa asılmış.',
  'Tobias ve köpeği. Hiç köpek olmadı.', 'Beş kişilik bir aile. Yüzlerden biri tuvale kadar kazınmış.', 'Kışın kabin. Henüz bulmadığın bir odada ışık yanıyor.',
  'Yukarıdan resmedilmiş bir kart masası. Senin sandalyen çekilmiş.', 'Bu koridorun bir resmi.',
];

export class Director {
  private nextEvent = 22; private blackoutEnd = 0;
  constructor(private m: Match) {}
  portraitLine(v: number) { return UNLOCKS.flatMap((u) => (u.kind === 'portrait' && u.v === v ? [u.text] : []))[0] ?? PORTRAITS[v % PORTRAITS.length]; }
  private openSince = new Map<string, number>(); private bulbAt = 40;
  /** Tonight's rule, where it needs a hand. */
  private rule() {
    const m = this.m, now = m.now;
    if (m.view.rule === 'doors' && m.tickNo % 15 === 0) for (const d of m.view.doors) {
      if (!d.open) { this.openSince.delete(d.id); continue; }
      const since = this.openSince.get(d.id); if (since === undefined) { this.openSince.set(d.id, now); continue; }
      if (now - since < 11 || m.everyone.some((p) => p.move.level === d.level && dist2(p.move.x, p.move.z, d.x, d.z) < 1.5) || m.enemies.some((e) => e.level === d.level && dist2(e.x, e.z, d.x, d.z) < 1.2)) continue;
      this.openSince.delete(d.id); m.setDoor(d, false, true); m.sound('door_creak', { x: d.x, z: d.z, level: d.level }, { vol: 0.6 });
    }
    if (m.view.rule === 'bulbs' && now > this.bulbAt) {
      this.bulbAt = now + m.rng.range(28, 55); const lit = m.view.rooms.filter((r) => r.lit && r.visited && r.props.some((p) => p.kind === 'switch')); if (!lit.length || !m.view.env.power) return;
      const r = m.rng.pick(lit); m.fx({ k: 'flicker', room: r.id, dur: 1 }); m.after(1, () => { m.setLit(r, false); const s = r.props.find((q) => q.kind === 'switch')!; m.sound('switch', { x: s.x, z: s.z, y: 1.2, level: r.level }); });
    }
  }

  tick() {
    const m = this.m, env = m.view.env, now = m.now;
    const still = now < env.stillUntil;
    if (!still && !env.exitOpen) m.addDread(0.015 * (1 / 30) * (env.power ? 1 : 1.5));
    for (const d of m.view.doors) if (d.lock === 'curse' && now > d.until + 1) { d.lock = ''; m.doorChanged(d); }
    if (this.blackoutEnd && now > this.blackoutEnd) this.restorePower(null);
    if (still || env.exitOpen) return;
    this.rule();
    if (now > this.nextEvent) {
      const k = env.dread / 100; this.nextEvent = now + m.rng.range(1, 1.7) * (38 - 22 * k);
      this.haunt();
    }
  }

  // ---- small wrongnesses ---------------------------------------------------------------------
  private haunt() {
    const m = this.m; if (!m.present.length) return;
    const p = m.rng.pick(m.present), d = m.dread;
    const options: [number, () => boolean][] = [
      [10, () => this.footsteps(p)], [9, () => this.doorMoves(p)], [8, () => this.flicker(p)], [8, () => this.furniture(p)], [6, () => this.knockOnWall(p)],
      [m.enemies.length ? 7 : 0, () => this.shade(p)], [d > 20 ? 6 : 1, () => { m.sound('whisper', { x: p.move.x - Math.cos(p.yaw) * 0.6, y: 1.6, z: p.move.z + Math.sin(p.yaw) * 0.6, level: p.move.level }, { to: p.id, vol: 0.7 }); return true; }],
      [4, () => this.lightsOut(p)], [d > 30 ? 3 : 0, () => this.playsItself()], [3, () => { m.sound('groan'); return true; }], [2, () => { m.sound('breath', { x: p.move.x + Math.sin(p.yaw) * 1.1, y: 1.7, z: p.move.z + Math.cos(p.yaw) * 1.1, level: p.move.level }, { to: p.id, vol: 0.8 }); return true; }],
    ];
    for (let i = 0; i < 5; i++) if (m.rng.weighted(options, (o) => o[0])[1]()) return;
  }
  unsettle() { for (let i = 0; i < 3; i++) this.m.after(i * 1.6, () => this.haunt()); }

  private otherRoom(p: PlayerSim): RoomState | null {
    const here = this.m.roomOf(p.pos), near = this.m.view.rooms.filter((r) => r !== here && r.level === p.move.level && dist2(r.x + r.w / 2, r.z + r.d / 2, p.move.x, p.move.z) < 13);
    return near.length ? this.m.rng.pick(near) : null;
  }
  private footsteps(p: PlayerSim) {
    const r = this.otherRoom(p), m = this.m; if (!r) return false;
    if (m.everyone.some((q) => m.roomOf(q.pos) === r)) return false;
    const a = m.standIn(r), b = m.standIn(r); if (!a || !b) return false;
    const n = m.rng.int(4, 7); for (let i = 0; i < n; i++) m.after(i * 0.55, () => m.sound('step_heavy', { x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n, y: 0.1, level: r.level }, { vol: 0.8 }));
    return true;
  }
  private doorMoves(p: PlayerSim) {
    const m = this.m, now = m.now;
    if (now < m.view.env.lockdownUntil) return false;
    const c = m.view.doors.filter((d) => !d.lock && d.level === p.move.level && dist2(d.x, d.z, p.move.x, p.move.z) > 2 && dist2(d.x, d.z, p.move.x, p.move.z) < 10 && !m.everyone.some((q) => q.move.level === d.level && dist2(d.x, d.z, q.move.x, q.move.z) < 1.4));
    if (!c.length) return false;
    const d = m.rng.pick(c); d.open = !d.open; m.doorChanged(d); m.sound('door_creak', { x: d.x, z: d.z, level: d.level }); return true;
  }
  private flicker(p: PlayerSim) { const r = this.m.roomOf(p.pos); if (!r) return false; this.m.fx({ k: 'flicker', room: r.id, dur: this.m.rng.range(1.2, 3) }); this.m.sound('buzz', { x: r.x + r.w / 2, z: r.z + r.d / 2, y: 2.2, level: r.level }, { vol: 0.5 }); return true; }
  /** Something is not where you left it. Only ever happens behind your back. */
  private furniture(p: PlayerSim) {
    const m = this.m, c = m.view.rooms.filter((r) => r.visited && r.level === p.move.level).flatMap((room) => room.props.filter((q) => ['chair', 'stool', 'rocking_chair', 'armchair'].includes(q.kind) && room.type !== 'living').map((prop) => ({ room, prop })));
    for (const { room, prop } of m.rng.shuffle(c)) {
      if (m.observers({ level: room.level, x: prop.x, z: prop.z }, 0.6, 14, 1.0).length || m.everyone.some((q) => q.move.level === room.level && dist2(q.move.x, q.move.z, prop.x, prop.z) < 1.4)) continue;
      const old = { x: prop.x, z: prop.z, rot: prop.rot }, within = room.props.filter((q) => (PROPS[q.kind].act === 'search' || q.kind === 'doc') && dist2(q.x, q.z, prop.x, prop.z) < 2.4 && this.reach(room, q));
      for (let i = 0; i < 12; i++) {
        const a = m.rng.range(0, Math.PI * 2), x = old.x + Math.cos(a) * 0.55, z = old.z + Math.sin(a) * 0.55;
        prop.x = x; prop.z = z; prop.rot = old.rot + m.rng.range(-1.4, 1.4);
        const others = room.props.some((o) => o !== prop && PROPS[o.kind].solid && dist2(o.x, o.z, x, z) < 0.35 + Math.max(PROPS[o.kind].w, PROPS[o.kind].d) / 2 + 0.3);
        const door = room.sockets.some((s) => dist2(s.x, s.z, x, z) < 1.5), wall = x < room.x + 0.5 || x > room.x + room.w - 0.5 || z < room.z + 0.5 || z > room.z + room.d - 0.5;
        if (others || door || wall || (room.hatch && dist2(room.hatch.x, room.hatch.z, x, z) < 1.7)) continue;
        m.rebuild(); if (!this.passable(room) || within.some((q) => !this.reach(room, q))) continue; // never leave something standing in the only way through
        m.patch(room, prop, { x, z, rot: prop.rot }); m.sound('scrape', { x, z, y: 0.2, level: room.level }); return true;
      }
      Object.assign(prop, old); m.rebuild();
    }
    return false;
  }
  /** Can you still get your hands on this? */
  private reach(room: RoomState, q: PropState): boolean {
    const m = this.m, s = room.sockets[0]; if (!s) return true; const v = dirVec(s.dir), from = { level: room.level, x: s.x - v.x * 0.6, z: s.z - v.z * 0.6 };
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, x = q.x + Math.cos(a) * 0.95, z = q.z + Math.sin(a) * 0.95; if (x < room.x || x > room.x + room.w || z < room.z || z > room.z + room.d || !m.world.clear(room.level, x, z, 0.3, true)) continue; if (m.nav.path(from, { level: room.level, x, z })) return true; }
    return false;
  }
  /** Can you still walk from every way into this room to every other? */
  private passable(room: RoomState): boolean {
    const m = this.m, ways = [...room.sockets.map((s) => { const v = dirVec(s.dir); return { level: room.level, x: s.x - v.x * 0.6, z: s.z - v.z * 0.6 }; }), ...m.view.links.filter((l) => l.lower === room.id || l.upper === room.id).map((l) => { const v = dirVec(l.lower === room.id ? l.dirLower : l.dirUpper); return { level: room.level, x: l.x + v.x * 0.95, z: l.z + v.z * 0.95 }; })];
    return ways.every((w, i) => { if (!i) return true; const p = m.nav.path(ways[0], w); return !!p && p.length < room.w + room.d + 4; });
  }
  private knockOnWall(p: PlayerSim) {
    const m = this.m, r = m.roomOf(p.pos), s = r?.sockets.find((q) => !q.door); if (!r || !s) return false;
    m.sound('knock', { x: s.x, z: s.z, level: r.level }, { vol: 0.8 }); return true;
  }
  private shade(p: PlayerSim) {
    const m = this.m;
    for (let i = 0; i < 14; i++) {
      const a = p.yaw + m.rng.range(-0.9, 0.9), d = m.rng.range(5, 11), x = p.move.x - Math.sin(a) * d, z = p.move.z - Math.cos(a) * d;
      if (!roomAt(m.view.rooms, p.move.level, x, z) || !m.world.clear(p.move.level, x, z, 0.35, true) || !m.world.sees(p.move.level, p.move.x, p.eye, p.move.z, x, 1.7, z)) continue;
      m.fx({ k: 'shade', x, z, level: p.move.level, dur: m.rng.range(0.5, 1.1), yaw: Math.atan2(p.move.x - x, p.move.z - z) }, p.id); m.sound('shade', { x, z, level: p.move.level }, { to: p.id, vol: 0.6 }); return true;
    }
    return false;
  }
  private lightsOut(p: PlayerSim) { const m = this.m, r = m.roomOf(p.pos); if (!r?.lit || !m.view.env.power) return false; m.setLit(r, false); const s = r.props.find((q) => q.kind === 'switch'); m.sound('switch', s ? { x: s.x, z: s.z, y: 1.2, level: r.level } : undefined); return true; }
  private playsItself() { const g = this.m.propsOf('gramophone')[0]; if (!g || g.prop.s) return false; this.m.patch(g.room, g.prop, { s: 1 }); this.gramophone(g.room, g.prop); return true; }

  // ---- machinery -----------------------------------------------------------------------------
  gramophone(room: RoomState, g: PropState) {
    const m = this.m, at = { x: g.x, z: g.z, y: 1, level: room.level };
    if (!g.s) { m.sound('needle', at); return; }
    m.sound('needle', at);
    const pulse = () => { const f = m.findProp(g.id); if (!f || !f.prop.s || m.ending) return; m.noise(at, 15); m.after(3, pulse); };
    pulse(); m.after(28, () => { const f = m.findProp(g.id); if (f?.prop.s) m.patch(f.room, f.prop, { s: 0 }); });
  }
  blackout() {
    const m = this.m; m.view.env.power = false; m.mark('env'); this.blackoutEnd = m.now + 150; m.sound('power_down'); m.say('Bütün ampuller söndü. Sigorta kutusu holde.', 'bad');
    m.fx({ k: 'glow', ids: m.loot.closed(true).filter((s) => m.loot.hasNeeded(s.prop.id)).map((s) => s.prop.id), dur: 150 });
    const f = m.propsOf('fusebox')[0]; if (f) m.marker('fuse', { x: f.prop.x, y: 1.4, z: f.prop.z, level: f.room.level }, 'Sigorta kutusu', 150);
  }
  restorePower(p: PlayerSim | null) {
    const m = this.m; this.blackoutEnd = 0; if (m.view.env.power || m.view.env.exitOpen) return;
    m.view.env.power = true; m.mark('env'); for (const r of m.view.rooms) if (r.lit) m.threats.lit(r); m.unmark('fuse'); m.sound('power_up'); m.fx({ k: 'glow', ids: [], dur: 0 }); m.say(p ? `${p.name} ışıkları geri getirdi.` : 'Işıklar kendiliğinden geri geldi.', 'good'); if (p) m.addDread(-4);
  }
  knock() {
    const m = this.m, rooms = m.view.rooms.filter((r) => r.visited && r.sockets.some((s) => !s.door)); if (!rooms.length) { m.sound('knock'); return; }
    const near = rooms.sort((a, b) => Math.min(...m.present.map((p) => dist2(p.move.x, p.move.z, a.x + a.w / 2, a.z + a.d / 2)), 99) - Math.min(...m.present.map((p) => dist2(p.move.x, p.move.z, b.x + b.w / 2, b.z + b.d / 2)), 99))[0];
    const s = m.rng.pick(near.sockets.filter((q) => !q.door)), v = dirVec(s.dir);
    const k = m.addProp(near, { kind: 'knock', x: s.x - v.x * 0.2, y: 0, z: s.z - v.z * 0.2, rot: (s.dir + 2) % 4, v: 0, s: 0 });
    const again = () => { if (m.findProp(k.id)) { m.sound('knock', { x: s.x, z: s.z, level: near.level }); m.after(6, again); } }; again();
    for (const t of [2.4, 15, 27]) m.after(t, () => { if (m.findProp(k.id)) m.speak('guest_knock', { x: s.x, z: s.z, level: near.level }); });
    m.after(35, () => { const f = m.findProp(k.id); if (!f) return; m.dropProp(f.room, k.id); m.addDread(8); m.say('Vuruşlar kesildi. Ama çalan gitmedi.', 'dread'); });
  }
  answerKnock(p: PlayerSim, room: RoomState, q: PropState) {
    const m = this.m; m.dropProp(room, q.id);
    if (m.rng.chance(0.55)) { m.give('medkit'); m.give('key'); m.table.free(p); m.say('Kimse yok. Tahtaların üstüne bir ilk yardım çantası, bir anahtar ve bir kart dizilmiş.', 'good'); m.sound('place', { x: q.x, z: q.z, level: room.level }); }
    else { m.say('Bir şey, yüzünü kapının öbür tarafına dayamış.', 'bad'); m.sound('stinger', { x: q.x, z: q.z, level: room.level }); m.addDread(8); m.fx({ k: 'flicker', room: room.id, dur: 3 }); m.threats.invite('guest', 'dark'); }
  }
  /** The rite is loud. */
  lure(room: RoomState) { const at = this.m.standIn(room); if (at) for (const e of this.m.enemies) e.hear(at, 0.3); }
  finale() {
    const m = this.m;
    (['guest', 'crawler', 'imitator'] as EnemyKind[]).slice(0, clamp(m.present.length + 1, 2, 3)).forEach((k, i) => m.after(4 + i * 9, () => m.spawn(k)?.enrage(null)));
    for (let t = 6; t < FINALE_TIME; t += 9) m.after(t, () => { m.fx({ k: 'shake', amt: 0.35 }); m.sound('groan'); });
  }
}
