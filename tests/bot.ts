/** A plain-minded player for simulation tests. It reaches the game only through the same calls a socket would make. */
import { cardDef } from '../shared/cards';
import { DT } from '../shared/constants';
import { dist2, wrapPi } from '../shared/geom';
import { PROPS } from '../shared/props';
import { BTN, type DocView } from '../shared/types';
import type { Waypoint } from '../server/ai/nav';
import type { Match } from '../server/game/match';
import type { PlayerSim } from '../server/game/player';
import { STAKE_ROOM } from '../server/game/objectives';

type Spot = { level: number; x: number; z: number };
export class Bot {
  docs = new Map<string, DocView>(); private q = 0; private path: Waypoint[] = []; private goal: Spot | null = null; private pathAt = 0; private actAt = 0; private stuck = 0; private lx = 0; private lz = 0;
  private lostUntil = 0; private tries: number | null = null; private banned = new Map<string, number>(); private task = ''; quits = false; private atTable = 0;
  constructor(readonly m: Match, readonly id: string, readonly index: number) {}
  get p(): PlayerSim { return this.m.players.get(this.id)!; }
  private dim = false; private sentAt = -1;
  /** One command a tick, like a real client. A second thought in the same tick replaces the first. */
  private send(f: number, yaw: number, b = 0) {
    const c = { q: ++this.q, f, r: 0, b: b | (this.dim ? 0 : BTN.light), yaw, pitch: 0 }, last = this.p.queue.at(-1);
    if (this.sentAt === this.m.tickNo && last) Object.assign(last, c); else this.m.commands(this.id, [c]); this.sentAt = this.m.tickNo;
  }
  /** Seconds of standing about after each thing done, to play at the pace of people who read, talk and get lost. */
  dawdle = 0; private idleUntil = 0; private restAt = 0; private lastTask = '';
  private act(id: string | null, every = 0.5) { if (id === null || this.m.now >= this.actAt) { this.actAt = this.m.now + every; this.m.acts.request(this.id, id); } }

  /** Walk; true on arrival. */
  private goto(s: Spot, near: number, sprint = false): boolean {
    const p = this.p, m = this.m;
    if (p.move.level === s.level && dist2(p.move.x, p.move.z, s.x, s.z) <= near && m.roomOf(p.pos) === m.roomOf(s)) { this.send(0, Math.atan2(-(s.x - p.move.x), -(s.z - p.move.z))); return true; }
    if (!this.goal || dist2(this.goal.x, this.goal.z, s.x, s.z) > 0.5 || this.goal.level !== s.level || m.now > this.pathAt) { this.goal = { ...s }; this.pathAt = m.now + 2; const r = this.pathTo(s); this.path = r ? (dist2(r[0].x, r[0].z, p.move.x, p.move.z) > 0.2 ? r : r.slice(1)) : []; if (r && m.now < this.lostUntil) { const c = m.roomOf(p.pos); if (c) this.path.unshift({ level: c.level, x: c.x + c.w / 2, z: c.z + c.d / 2 }); } if (!r) { this.banned.set(this.task, m.now + 25); this.send(0, p.yaw); return false; } }
    while (this.path.length > 1 && !this.path[0].via && dist2(p.move.x, p.move.z, this.path[0].x, this.path[0].z) < 0.25) this.path.shift();
    const w = this.path[0]; if (!w) { this.send(0, p.yaw); this.pathAt = 0; return false; }
    if (w.via === 'link') { const l = m.view.links.find((k) => dist2(k.x, k.z, p.move.x, p.move.z) < 1.8); this.send(0, p.yaw); if (l) { this.act(l.id, 1.6); this.pathAt = m.now + 1.7; } return false; }
    for (const d of m.view.doors) if (!d.open && d.level === p.move.level && dist2(d.x, d.z, p.move.x, p.move.z) < 1.2 && (d.x - p.move.x) * (w.x - p.move.x) + (d.z - p.move.z) * (w.z - p.move.z) > 0) {
      this.send(0, p.yaw); if (d.lock === 'curse' || (d.lock === 'key' && !m.view.inv.key)) { this.pathAt = 0; return false; }
      if (!d.lock) this.act(d.id, 0.6); else if (p.hold?.id !== d.id) this.act(d.id, 0.3); this.pathAt = m.now + 2; return false;
    }
    const yaw = Math.atan2(-(w.x - p.move.x), -(w.z - p.move.z)); this.send(Math.abs(wrapPi(yaw - p.yaw)) > 1.2 ? 0.3 : 1, yaw, sprint ? BTN.sprint : 0);
    if (m.tickNo % 30 === 0) { if (dist2(p.move.x, p.move.z, this.lx, this.lz) < 0.15) { if (++this.stuck > 4) { this.stuck = 0; this.pathAt = 0; this.lostUntil = m.now + 1; this.banned.set(this.task, m.now + 15); } } else this.stuck = 0; this.lx = p.move.x; this.lz = p.move.z; }
    return false;
  }
  private pathTo(s: Spot) {
    // A person can shoulder a swollen door, so plan through it.
    const locks = this.m.view.doors.filter((d) => d.lock === 'swollen' || (d.lock === 'key' && this.m.view.inv.key > 0) || d.lock === 'nailed').map((d) => [d, d.lock] as const);
    for (const [d] of locks) d.lock = ''; const r = this.m.nav.path(this.p.pos, s); for (const [d, l] of locks) d.lock = l; return r?.points ?? null;
  }
  private get chair() { return this.m.propsOf('chair').find((c) => c.prop.data === this.id)!; }
  private sit() { const c = this.chair, at = { level: 0, x: c.prop.x + (c.prop.x - 5) * 0.5, z: c.prop.z + (c.prop.z - 4.2) * 0.5 }; this.use(c.prop.id, at, 0.55); this.task = 'table'; }
  /** Plays Thirteen whenever the house will have it. */
  gambler = false;
  private ok(k: string) { return (this.banned.get(k) ?? 0) < this.m.now; }
  private use(id: string, s: Spot, near: number, sprint = false) { this.task = id; if (this.p.hold?.id === id) { this.send(0, this.p.yaw); return; } if (this.goto(s, near, sprint)) this.act(id, 0.5); }

  step() {
    const m = this.m, p = this.p, v = m.view; this.dim = false;
    if (this.dawdle && this.task !== this.lastTask) { this.lastTask = this.task; if (/^[pvr]/.test(this.task) && m.now > this.restAt) this.idleUntil = m.now + this.dawdle * (0.4 + ((this.q * 37 + this.index * 11) % 100) / 80), this.restAt = this.idleUntil + 20; }
    if (p.climb) { this.goal = null; return; }
    if (p.life !== 'alive' || !p.connected) return;
    if (v.table.vote && !v.table.vote.yes.includes(this.id)) m.table.op(this.id, { op: 'vote', id: v.table.vote.id, yes: true });
    if (v.table.placement?.by === this.id) m.table.op(this.id, { op: 'place', option: m.rng.pick(v.table.placement.options).id });
    const door = m.propsOf('exit_door')[0];
    if (v.env.exitOpen) { if (p.seated) m.table.op(this.id, { op: 'leave' }); if (p.hidden) this.act(p.hidden); return this.use(door.prop.id, { level: 0, x: door.prop.x, z: door.prop.z + 0.5 }, 1.2, true); }
    const threat = m.enemies.filter((e) => ['chase', 'approach'].includes(e.state) && e.target === p && e.level === p.move.level && !e.travelling).sort((a, b) => dist2(a.x, a.z, p.move.x, p.move.z) - dist2(b.x, b.z, p.move.x, p.move.z))[0];
    if (threat && dist2(threat.x, threat.z, p.move.x, p.move.z) < 7 && !p.hidden) {
      if (p.seated) m.table.op(this.id, { op: 'leave' });
      if (threat.kind !== 'guest') { this.send(-1, Math.atan2(-(threat.x - p.move.x), -(threat.z - p.move.z))); return; }
      const far = m.view.rooms.filter((r) => r.level === p.move.level).sort((a, b) => dist2(b.x + b.w / 2, b.z + b.d / 2, threat.x, threat.z) - dist2(a.x + a.w / 2, a.z + a.d / 2, threat.x, threat.z))[0]; this.task = 'flee'; this.goto({ level: far.level, x: far.x + far.w / 2, z: far.z + far.d / 2 }, 1, true); return;
    }
    if (p.hidden) { this.act(p.hidden); return; }
    const fallen = m.everyone.find((o) => o !== p && o.life === 'down' && this.ok(o.id)); if (fallen && !p.seated) return this.use(fallen.id, fallen.pos, 1.3, true);
    if (p.hp < 45 && v.inv.medkit && !p.seated) m.acts.useItem(this.id, 'medkit'); if (p.battery < 10) m.acts.useItem(this.id, 'battery');
    if (v.env.dread > 60 && v.inv.candle && p.free && m.tickNo % 40 === this.index) m.acts.useItem(this.id, 'candle');

    if (m.now < this.idleUntil && !v.goals.threats.length && !v.env.lastCallEnd && !v.env.ritualActive) { this.send(0, p.yaw); return; }
    if (p.seated) return this.play();
    if (this.expel()) return;
    if (!v.env.power && this.index === 0) { const f = m.propsOf('fusebox')[0]; if (this.ok(f.prop.id)) return this.use(f.prop.id, { level: f.room.level, x: f.prop.x, z: f.prop.z }, 1.4); }
    if (this.stakes()) return;
    const dealer = v.table.turn.id === this.id || (p.hand.length < 2 && m.now > p.drawReadyAt), last = v.table.offerDoor || !!v.table.offerName;
    if ((dealer || last) && m.now > v.table.seizedUntil && m.now > this.atTable && this.ok('table') && (p.hand.length || m.now > p.drawReadyAt)) return this.sit();
    this.scavenge();
  }
  private play() {
    const m = this.m, p = this.p, st = m.view.table; this.send(0, p.yaw); if (m.tickNo % 20) return;
    if (st.offerName && m.view.goals.truths >= 5) { m.table.op(this.id, { op: 'name', name: m.goals.mystery.name }); return; }
    if (st.offerDoor) { m.table.op(this.id, { op: 'door' }); return; }
    if (m.now >= p.drawReadyAt && p.hand.length < 5) { m.table.op(this.id, { op: 'draw' }); return; }
    if (m.view.goals.threats.some((t) => t.task === 'feed') && p.hand.length) { const c = [...p.hand].sort((a, b) => Number(cardDef(b.id).cat === 'event') - Number(cardDef(a.id).cat === 'event'))[0]; m.table.op(this.id, { op: 'burn', uid: c.uid }); return; }
    if (st.gamble?.by === this.id) { if (st.gamble.phase === 'play') m.table.op(this.id, { op: st.gamble.mine.reduce((a, b) => a + b, 0) < 10 ? 'hit' : 'stay' }); return; }
    if (m.now < st.busyUntil || st.placement || st.vote) return;
    if (this.gambler && st.turn.id === this.id && m.now > st.gambleAt && !m.view.goals.threats.length) { m.table.op(this.id, { op: 'gamble' }); return; }
    const need = m.view.goals.stakes.filter((s) => !s.done).flatMap((s) => STAKE_ROOM[s.id] ?? []) as string[], rank = (id: string) => { const d = cardDef(id); return need.includes(id) ? 0 : d.cat === 'resource' ? 1 : d.cat === 'mystery' ? 2 : d.cat === 'room' ? (need.some((n) => m.view.rooms.some((r) => r.type === n)) ? 5 : 3) : d.cat === 'event' ? 4 : 6; };
    const c = [...p.hand].sort((a, b) => rank(a.id) - rank(b.id))[0];
    if (st.turn.id !== this.id) { if (p.hand.length >= 5 || m.now < p.drawReadyAt) { this.atTable = m.now + 12; m.table.op(this.id, { op: 'leave' }); } return; }
    if (c && (rank(c.id) <= 3 || st.hungerAt - m.now < 25 || p.hand.length >= 5)) { m.table.op(this.id, { op: 'play', uid: c.uid }); return; }
    this.atTable = m.now + 35 + this.dawdle * 4; m.table.op(this.id, { op: 'leave' });
  }
  /** Do what sends a creature away. The first two bots see to it; the others carry on. */
  private expel(): boolean {
    const m = this.m, p = this.p, list = m.view.goals.threats; if (!list.length || (m.present.indexOf(p) > 1 && list[0].task !== 'unmask')) return false;
    for (const t of list) {
      if (t.task === 'dark') {
        const lit = m.view.rooms.filter((r) => r.lit && r.visited && m.view.env.power).flatMap((r) => r.props.filter((q) => q.kind === 'switch' && this.ok(q.id)).map((q) => ({ r, q }))).sort((a, b) => dist2(a.q.x, a.q.z, p.move.x, p.move.z) - dist2(b.q.x, b.q.z, p.move.x, p.move.z));
        const go = lit[Math.min(lit.length - 1, m.present.indexOf(p))]; if (go) { this.use(go.q.id, { level: go.r.level, x: go.q.x, z: go.q.z }, 1.2, true); return true; }
      } else if (t.task === 'song') {
        const g = m.propsOf('gramophone')[0], at = { level: g.room.level, x: g.prop.x, z: g.prop.z }; if (!this.ok(g.prop.id) || m.present.indexOf(p) > 0) continue;
        if (!g.prop.s) this.use(g.prop.id, at, 1.4); else { this.task = g.prop.id; this.goto(at, 2.2); } return true;
      } else if (t.task === 'unmask') {
        const e = m.enemies.find((q) => q.id === t.id); if (!e || !this.ok('unmask')) continue; this.task = 'unmask'; if (this.goto(e.pos, 4)) this.send(0, Math.atan2(-(e.x - p.move.x), -(e.z - p.move.z))); return true;
      } else if (t.task === 'feed' && p.hand.length && m.present.indexOf(p) === 0 && this.ok('table')) { this.sit(); return true; }
      else if (t.task === 'answer') { const f = m.propsOf('telephone')[0]; if (!f || !this.ok(f.prop.id) || m.present.indexOf(p) > 0) continue; this.use(f.prop.id, { level: f.room.level, x: f.prop.x + [0, 1, 0, -1][f.prop.rot] * 0.65, z: f.prop.z + [1, 0, -1, 0][f.prop.rot] * 0.65 }, 0.6); return true; }
      else if (t.task === 'lit') {
        const e = m.enemies.find((q) => q.id === t.id), r = e && m.roomOf(e.pos), s = r?.props.find((q) => q.kind === 'switch'); if (!e || !r || !s || r.lit || m.present.indexOf(p) > 0 || !this.ok(s.id)) continue;
        if (!v0(m)) { if (!m.view.inv.candle) continue; this.task = s.id; if (this.goto(e.pos, 1.8)) m.acts.useItem(this.id, 'candle'); return true; }
        this.use(s.id, { level: r.level, x: s.x, z: s.z }, 1.6, true); return true;
      } else if (t.task === 'shut') {
        const e = m.enemies.find((q) => q.id === t.id), r = e && m.roomOf(e.pos); if (!e || !r || m.present.indexOf(p) > 0 || !this.ok('shut')) continue; this.task = 'shut'; this.tries ??= m.now; if (m.now - this.tries > 90) { this.tries = null; this.banned.set('shut', m.now + 90); continue; } const ways = m.view.doors.filter((d) => !d.hidden && (d.a === r.id || d.b === r.id));
        const stare = () => this.send(0, Math.atan2(-(e.x - p.move.x), -(e.z - p.move.z))), side = (d: (typeof ways)[number], out: boolean) => { const k = d.axis === 'x' ? { x: 0, z: 1 } : { x: 1, z: 0 }, a = { level: d.level, x: d.x + k.x * 0.85, z: d.z + k.z * 0.85 }, b = { level: d.level, x: d.x - k.x * 0.85, z: d.z - k.z * 0.85 }; return (m.roomOf(a) === r) === out ? b : a; };
        if (!(e as { seen?: boolean }).seen) { if (this.goto(e.pos, 3)) stare(); return true; }
        const mine = m.roomOf(p.pos) === r, open = ways.filter((d) => d.open).sort((a, b) => dist2(a.x, a.z, p.move.x, p.move.z) - dist2(b.x, b.z, p.move.x, p.move.z));
        if (mine) { const d = open.at(-1) ?? ways.filter((q) => !q.lock)[0]; const inner = open.find((q) => q !== d); if (inner && dist2(inner.x, inner.z, p.move.x, p.move.z) < 9) { if (this.goto(side(inner, false), 0.5)) this.act(inner.id, 0.6); return true; } if (d) this.goto(side(d, true), 0.35); return true; }
        const d = open[0]; if (!d) { stare(); return true; } const beyond = this.pathTo(side(d, true))?.some((w) => m.roomOf(w) === r) ?? true; if (this.goto(side(d, !beyond), 0.6)) { stare(); this.act(d.id, 0.6); } return true;
      }
    }
    return false;
  }
  private walking = false;
  private stakes(): boolean {
    const m = this.m, p = this.p, v = m.view, at = (r: { room: { level: number }; prop: { x: number; z: number } }): Spot => ({ level: r.room.level, x: r.prop.x, z: r.prop.z }), n = m.present.length;
    for (const s of v.goals.stakes) {
      if (s.done || !s.known) continue;
      if (s.id === 'boiler' && v.rooms.some((r) => r.type === 'basement')) {
        const L = m.propsOf('flue_lever')[0], B = m.propsOf('boiler')[0], mine = m.present.indexOf(p);
        if (!this.ok('boiler')) continue;
        const lever = n > 1 ? mine === 0 : v.env.flueUntil - m.now < 3; if (n > 1 && mine > 1) continue;
        const t = lever ? L : B; this.task = 'boiler';
        if (p.hold?.id === t.prop.id) { this.send(0, p.yaw); if (lever && n === 1 && p.hold.t > 1.2) this.act(null); return true; }
        if (this.goto(at(t), lever ? 1.3 : 1.7, true)) this.act(t.prop.id, 0.4); return true;
      }
      if (s.id === 'clock' && s.step >= 3 && this.ok('clock') && (m.present.indexOf(p) === 0)) {
        const c = m.propsOf('clock'), set = c.find((q) => q.room.type === 'living')!, strike = c.find((q) => q.room.type === 'hall')!, right = (set.prop.s || 12) === m.goals.hour; this.task = 'clock';
        if (p.hold?.id === strike.prop.id) { this.send(0, p.yaw); return true; }
        const t = right ? strike : set; if (this.goto(at(t), 1.5)) this.act(t.prop.id, 0.5); return true;
      }
      if (s.id === 'portraits' && !this.docs.has('order') && m.present.indexOf(p) === 0) { const d = m.propsOf('doc').find((q) => q.prop.data === "Iris'in Listesi"); if (d && this.ok(d.prop.id)) { this.use(d.prop.id, at(d), 1.4); return true; } }
      if (s.id === 'portraits' && this.docs.has('order') && this.ok('portraits') && m.present.indexOf(p) === 0) {
        const faces = m.propsOf('painting').filter((q) => q.prop.v % 8 < 4 && !q.prop.s), t = faces.find((q) => !q.prop.data) ?? faces.find((q) => q.prop.v % 8 === m.goals.order[s.step]); if (!t) continue; this.task = 'portraits';
        if (p.hold?.id === t.prop.id) { this.send(0, p.yaw); return true; }
        if (this.goto(at(t), 1.4)) this.act(t.prop.id, 0.5); return true;
      }
      if (s.id === 'vigil' && v.rooms.some((r) => r.type === 'guest') && this.ok('vigil') && m.present.indexOf(p) === (n > 1 ? 1 : 0)) {
        const lit = new Set(m.propsOf('placed_candle').map((c) => c.room)), g = v.rooms.find((r) => r.type === 'guest')!; if (!g.visited || (v.inv.candle && !lit.has(g))) { this.task = 'vigil'; if (this.goto({ level: g.level, x: g.x + g.w / 2, z: g.z + g.d / 2 }, 1.2) && v.inv.candle) m.acts.useItem(this.id, 'candle'); return true; }
        if (v.inv.candle) { const next = v.rooms.filter((r) => !lit.has(r) && r.visited && this.ok(`v${r.id}`)).sort((a, b) => dist2(a.x + a.w / 2, a.z + a.d / 2, p.move.x, p.move.z) + Math.abs(a.level - p.move.level) * 9 - dist2(b.x + b.w / 2, b.z + b.d / 2, p.move.x, p.move.z) - Math.abs(b.level - p.move.level) * 9)[0]; if (next) { this.task = `v${next.id}`; const s2 = m.nav.standable(next.level, next.x + next.w / 2, next.z + next.d / 2); if (s2 && this.goto({ level: next.level, ...s2 }, 0.9)) m.acts.useItem(this.id, 'candle'); return true; } }
      }
      if (s.id === 'mirror' && v.rooms.some((r) => r.type === 'bedroom') && this.ok('mirror') && m.present.indexOf(p) < Math.max(1, Math.ceil(n * 0.5))) {
        const g = m.propsOf('mirror').find((q) => q.room.type === 'bedroom')!, sw = g.room.props.find((q) => q.kind === 'switch')!; this.dim = true;
        if (g.room.lit && v.env.power && m.present.indexOf(p) === 0) { this.task = 'mirror'; if (this.goto({ level: g.room.level, x: sw.x, z: sw.z }, 1.3)) this.act(sw.id, 0.6); return true; }
        this.task = 'mirror'; this.goto(at(g), 2.2 - m.present.indexOf(p) * 0.6); return true;
      }
      if (s.id === 'walk' && v.rooms.some((r) => r.type === 'corridor') && this.ok('walk')) {
        const r = v.rooms.find((q) => q.type === 'corridor')!, along = r.w > r.d, L = Math.max(r.w, r.d), mid = along ? r.z + r.d / 2 : r.x + r.w / 2, who = m.present.indexOf(p); if (who > 0) { this.task = 'out'; if (m.roomOf(p.pos) === r) this.goto({ level: 0, x: 7 - who, z: 6 }, 1); else if (m.roomOf(m.present[0].pos) === r) this.send(0, p.yaw); else if (m.roomOf(p.pos)?.type !== 'living') this.goto({ level: 0, x: 7 - who, z: 6 }, 1); else continue; return true; }
        const door = v.doors.find((d) => !d.hidden && (d.a === r.id || d.b === r.id) && d.level === r.level), a0 = along ? r.x : r.z, pos = (along ? p.move.x : p.move.z) - a0, low = door ? (along ? door.x : door.z) - a0 < L / 2 : true; this.task = 'walk';
        if (this.walking || (m.roomOf(p.pos) === r && (low ? pos < 1.6 : pos > L - 1.6))) { this.walking = m.roomOf(p.pos) === r && s.live < 1 && (low ? pos < L - 0.6 : pos > 0.6); const side = (mid - (along ? p.move.z : p.move.x)) * 0.5, dx = along ? (low ? 1 : -1) : side, dz = along ? side : (low ? 1 : -1); this.send(1, Math.atan2(-dx, -dz)); return true; }
        const e = low ? a0 + 1.1 : a0 + L - 1.1; this.goto(along ? { level: r.level, x: e, z: mid } : { level: r.level, x: mid, z: e }, 0.3); return true;
      }
      if (s.id === 'dolls' && v.inv.doll && v.rooms.some((r) => r.type === 'children') && this.ok('dolls')) { const t = m.propsOf('tea_table')[0]; this.use(t.prop.id, at(t), 1.6); this.task = 'dolls'; return true; }
      if (s.id === 'cipher' && this.docs.has('cipher0') && this.docs.has('cipher1') && this.ok('cipher')) {
        const b = m.propsOf('lockbox')[0]; if (!b) continue; this.task = 'cipher';
        if (this.goto(at(b), 1.4) && m.now > this.actAt) { this.actAt = m.now + 3; const key = new Map<number, number>(); for (const o of bots.get(m) ?? []) for (const d of o.docs.values()) for (const g of d.glyphs ?? []) if (g.n !== null) key.set(g.g, g.n); m.goals.dial(this.id, b.prop.id, v.goals.glyphs.map((g) => key.get(g) ?? 0)); } return true;
      }
      if (s.id === 'ritual' && this.ok('ritual')) {
        const a = m.propsOf('altar')[0], c = m.propsOf('ritual_circle').find((q) => q.room.type === 'ritual'); if (!a || !c) continue;
        if (v.env.ritualActive) { this.task = 'ritual'; this.goto({ ...at(c), x: c.prop.x + (this.index - 1) * 0.7 }, 0.8, true); return true; }
        if (s.step >= 3 && (n === 1 || m.present.indexOf(p) > 0)) { this.task = 'ritual'; if (n === 1) this.use(a.prop.id, at(a), 1.5); else this.goto({ ...at(c), x: c.prop.x + (this.index - 1) * 0.7 }, 0.8); return true; }
        if (s.step >= 3 && m.present.slice(1).filter((o) => o.move.level === c.room.level && dist2(o.move.x, o.move.z, c.prop.x, c.prop.z) < 1.9).length >= Math.ceil(n * 0.6) - 1) { this.use(a.prop.id, at(a), 1.5); return true; }
        if (v.inv.keepsake) { this.use(a.prop.id, at(a), 1.5); return true; }
      }
    }
    return false;
  }
  private scavenge() {
    const m = this.m, p = this.p; let best: { id: string; s: Spot; d: number; e: number } | null = null;
    for (const r of m.view.rooms) for (const q of r.props) {
      const a = PROPS[q.kind].act; if (!((a === 'search' && q.s === 0) || a === 'read' || a === 'take' || a === 'gift' || a === 'answer') || !this.ok(q.id) || m.everyone.some((o) => o !== p && o.hold?.id === q.id)) continue;
      const d = dist2(q.x, q.z, p.move.x, p.move.z) + Math.abs(r.level - p.move.level) * 9 + ((this.index * 7 + r.id * 3) % 5); if (!best || d < best.d) best = { id: q.id, s: { level: r.level, x: q.x, z: q.z }, d, e: Math.min(Math.max(PROPS[q.kind].w, PROPS[q.kind].d) / 2, 1.1) };
    }
    if (best) this.use(best.id, best.s, 1.35 + best.e * 0.3); else { const r = m.view.rooms.find((q) => !q.visited); if (r) { this.task = `r${r.id}`; const s = m.nav.standable(r.level, r.x + r.w / 2, r.z + r.d / 2); if (s) this.goto({ level: r.level, ...s }, 0.8); } else this.send(0, p.yaw); }
  }
}
const v0 = (m: Match) => m.view.env.power;
export const bots = new WeakMap<Match, Bot[]>();
export { DT };
