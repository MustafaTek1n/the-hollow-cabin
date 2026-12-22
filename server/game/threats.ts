/**
 * What a creature wants before it will go. Nothing walks in by itself: a card (or a wrong answer) lets it in, the card decides
 * what sends it away, and it stays until that is done.
 */
import { SPOKEN } from '../../shared/voice';
import type { EnemyKind, RoomState, ThreatState, ThreatTask } from '../../shared/types';
import type { Enemy } from '../ai/enemy';
import { Mannequin } from '../ai/mannequin';
import { Shadow } from '../ai/shadow';
import { dist2 } from '../../shared/geom';
import type { Match } from './match';
import type { PlayerSim } from './player';

interface Terms { title: string; how: (solo: boolean) => string; need: (m: Match) => number; done: string }
const SONG = 20;
export const TERMS: Record<ThreatTask, Terms> = {
  dark: { title: 'Uzun Misafir', how: () => 'Evdeki bütün ışıkları söndür.', need: (m) => lamps(m).length, done: 'Karanlıkta ağırlanmayı sevmedi. Uzun Misafir gitti.' },
  song: { title: 'Unutulan Misafir', how: () => 'Gramofonu çal ve şarkı bitene dek odadan çıkma.', need: () => SONG, done: 'Şarkısı bitti. Sandalyesini düzeltti ve gitti.' },
  glare: { title: 'Sürünen', how: () => 'Fenerini yüzüne tut. Her seferinde kaçar, sonunda dönmez.', need: (m) => (m.solo || m.difficulty === 'merciful' ? 2 : 3), done: 'Işığa daha fazla dayanamadı. Borular artık sessiz.' },
  feed: { title: 'Aç Sürünen', how: () => 'Masada kart yakıp evi doyur.', need: (m) => (m.solo ? 2 : 3), done: 'Ev doydu. Sürünen\'i geri çağırdı.' },
  unmask: { title: 'Taklitçi', how: (solo) => (solo ? 'Fenerini yüzünde tut, çözülene dek gözünü ayırma.' : 'İki kişi birden yüzüne bakın, çözülene dek.'), need: () => 10, done: '' },
  shut: { title: 'Manken', how: () => 'Bir odaya çek, dışarı çık ve o odanın bütün kapılarını kapat.', need: () => 4, done: 'Kapının ardında bir şey yere devrildi. Manken artık yalnızca bir manken.' },
  lit: { title: 'Gölge', how: () => 'İçinde durduğu karanlık odanın ışığını yak. Elektrik yoksa yanında mum yak.', need: (m) => (m.solo || m.difficulty === 'merciful' ? 2 : 3), done: 'Işık onu ortasından yırttı. Gölge dağıldı.' },
  answer: { title: 'Çalan Telefon', how: () => 'Telefonu bul ve aç. Her açılışta başka bir odada yeniden çalar.', need: (m) => (m.solo ? 2 : 3), done: 'Hat kesildi. Bu kez gerçekten.' },
};
/** What the telephone says to the one who picks it up. */
const ANSWERS = ['Hattın öbür ucunda kendi nefesini duyuyorsun. Bir an geriden.', 'Ses senin. Söylediklerini henüz söylemedin.', 'Biri adını soruyor. Sonra kendi adınmış gibi tekrarlıyor.', 'Arkada bir masa sesi var. Kart dağıtılıyor.'];
/** Rooms whose lights count: the ones somebody has been in and that have a switch. */
const lamps = (m: Match) => m.view.rooms.filter((r) => r.visited && r.props.some((p) => p.kind === 'switch'));

export class Threats {
  private live: { e: Enemy | null; s: ThreatState }[] = []; private shown = '';
  constructor(private m: Match) {}
  get list() { return this.live.map((q) => q.s); }
  of(e: Enemy) { return this.live.find((q) => q.e === e)?.s; }

  /** Let something in on these terms. If one of its kind is already here, that one only grows bolder. */
  invite(kind: EnemyKind, task: ThreatTask, at: { x?: number; z?: number; level?: number } = {}): Enemy | null {
    const m = this.m, here = m.enemies.find((e) => e.kind === kind), e = m.spawn(kind, at); if (!e) return null;
    if (here) { m.say(`${this.of(here)?.title ?? 'O'} zaten içeride. Şimdi daha cesur.`, 'bad'); return e; }
    const t = TERMS[task]; this.live.push({ e, s: { id: e.id, kind, task, title: t.title, how: t.how(m.solo), n: 0, need: Math.max(1, t.need(m)) } }); this.publish();
    m.after(4, () => { const s = this.of(e); if (s) m.say(`${s.title} içeride. ${s.how}`, 'bad'); });
    if (kind === 'mannequin') { const r = m.roomOf(e.pos); for (const d of m.view.doors) if (r && !d.lock && !d.hidden && (d.a === r.id || d.b === r.id)) m.setDoor(d, true, true); m.marker('mannequin', { x: e.x, y: 1.5, z: e.z, level: e.level }, 'Burada bir şey yer değiştirdi', 45, '#d98a6a'); }
    if (task === 'song') { const g = m.propsOf('gramophone')[0]; if (g) m.marker('song', { x: g.prop.x, y: 1.4, z: g.prop.z, level: g.room.level }, 'Gramofon', 900, '#d98a6a'); }
    return e;
  }
  /** Something the players did counted: a beam held in its eyes, a card given to the fire. */
  hit(task: ThreatTask, e?: Enemy) { const q = this.live.find((x) => x.s.task === task && (!e || x.e === e)); if (q) this.set(q, q.s.n + 1); }
  /** A light came on, or a flame was set down: whatever hates it and stands there feels it. */
  lit(room: RoomState, at?: { x: number; z: number }) {
    for (const e of this.m.enemies) if (e instanceof Shadow && this.m.roomOf(e.pos) === room && (!at || dist2(at.x, at.z, e.x, e.z) < 3)) e.scorch();
  }
  /** Send away whoever has been here longest, terms or no terms. */
  dismiss(): string | null { const q = this.live[0]; if (!q || this.m.view.env.exitOpen) return null; this.settle(q); return q.s.title; }

  // ---- the telephone: no body, only a voice --------------------------------------------------
  private phone: { id: string; ringAt: number; talkAt: number } | null = null;
  ring() {
    const m = this.m; if (this.live.some((q) => q.s.task === 'answer')) { m.addDread(8); m.say('Telefon daha yüksek sesle çalıyor.', 'bad'); return; }
    const t = TERMS.answer, s: ThreatState = { id: -m.tickNo - 1, kind: 'phone', task: 'answer', title: t.title, how: t.how(m.solo), n: 0, need: t.need(m) }; this.live.push({ e: null, s }); this.publish(); this.install();
    m.after(4, () => { if (this.phone) m.say(`${t.title}. ${t.how(m.solo)}`, 'bad'); });
  }
  private install() {
    const m = this.m, from = m.present.length ? m.present : m.everyone, rooms = m.view.rooms.filter((r) => r.visited && !['corridor', 'passage'].includes(r.type) && !m.present.some((p) => m.roomOf(p.pos) === r)), near = (r: RoomState) => Math.min(...from.map((p) => dist2(p.move.x, p.move.z, r.x + r.w / 2, r.z + r.d / 2) + Math.abs(p.move.level - r.level) * 6));
    for (const r of [...m.rng.shuffle(rooms).sort((a, b) => Number(near(b) > 7) - Number(near(a) > 7)), ...m.view.rooms]) {
      const at = this.corner(r); if (!at) continue;
      const p = m.addProp(r, { kind: 'telephone', x: at.x, y: 0, z: at.z, rot: at.rot, v: m.rng.int(0, 99), s: 1 }); m.rebuild();
      if (!this.reachable(r, at)) { m.dropProp(r, p.id); m.rebuild(); continue; } // a gap between furniture that nobody can step into
      this.phone = { id: p.id, ringAt: m.now + 0.5, talkAt: m.now + 9 }; return;
    }
  }
  private reachable(r: RoomState, at: { x: number; z: number; rot: number }) {
    const m = this.m, front = { level: r.level, x: at.x + [0, 1, 0, -1][at.rot] * 0.65, z: at.z + [1, 0, -1, 0][at.rot] * 0.65 }, stuck = m.view.doors.filter((d) => d.lock && d.lock !== 'key').map((d) => [d, d.lock] as const);
    for (const [d] of stuck) d.lock = ''; const p = m.nav.path({ level: 0, x: 5, z: 6.4 }, front), end = p?.points.at(-1); for (const [d, l] of stuck) d.lock = l;
    return !!end && dist2(end.x, end.z, front.x, front.z) < 0.5;
  }
  /** A stretch of bare wall, clear of doors, ladders and furniture, with room to stand in front. */
  private corner(r: RoomState): { x: number; z: number; rot: number } | null {
    const m = this.m, out: { x: number; z: number; rot: number }[] = [];
    for (let k = 0.7; k < Math.max(r.w, r.d) - 0.6; k += 0.3) {
      if (k < r.w - 0.6) out.push({ x: r.x + k, z: r.z + 0.38, rot: 0 }, { x: r.x + k, z: r.z + r.d - 0.38, rot: 2 });
      if (k < r.d - 0.6) out.push({ x: r.x + 0.38, z: r.z + k, rot: 1 }, { x: r.x + r.w - 0.38, z: r.z + k, rot: 3 });
    }
    return m.rng.shuffle(out).find((p) => m.world.clear(r.level, p.x, p.z, 0.21, true) && m.nav.standable(r.level, p.x, p.z) && !r.sockets.some((s) => dist2(s.x, s.z, p.x, p.z) < 1.4) && !(r.hatch && dist2(r.hatch.x, r.hatch.z, p.x, p.z) < 1.6) && !r.props.some((q) => ['switch', 'vent', 'fusebox', 'flue_lever', 'painting'].includes(q.kind) && dist2(q.x, q.z, p.x, p.z) < 0.7)
      && m.world.clear(r.level, p.x + [0, 1, 0, -1][p.rot] * 0.65, p.z + [1, 0, -1, 0][p.rot] * 0.65, 0.28, true) && !m.everyone.some((o) => o.move.level === r.level && dist2(o.move.x, o.move.z, p.x, p.z) < 1)) ?? null;
  }
  answered(p: PlayerSim) {
    const m = this.m, f = this.phone && m.findProp(this.phone.id); if (!f) return; const q = this.live.find((x) => x.s.task === 'answer'); this.hangUp();
    m.sound('phone_lift', { x: f.prop.x, y: 1, z: f.prop.z, level: f.room.level }); this.echo(f.room, f.prop, p.id); m.say(m.rng.pick(ANSWERS), 'dread', p.id); if (!q) return;
    this.set(q, q.s.n + 1); if (q.s.n < q.s.need) m.after(8, () => { if (!m.view.env.exitOpen && this.live.includes(q)) this.install(); }); else m.goals.truth(p);
  }
  private hangUp() { const m = this.m, f = this.phone && m.findProp(this.phone.id); this.phone = null; if (f) { m.dropProp(f.room, f.prop.id); m.rebuild(); } }
  private echo(room: RoomState, at: { x: number; z: number }, to?: string) { this.m.fx({ k: 'echo', n: this.m.rng.int(0, SPOKEN.mimic_call.length - 1), x: at.x, y: 1, z: at.z, level: room.level }, to); }
  private tickPhone() {
    const m = this.m, f = this.phone && m.findProp(this.phone.id); if (!f || !this.phone) return;
    const at = { x: f.prop.x, y: 1, z: f.prop.z, level: f.room.level };
    if (m.now > this.phone.ringAt) { this.phone.ringAt = m.now + 6; m.sound('phone_ring', at); m.noise(at, 11); m.addDread(0.25); }
    if (m.now > this.phone.talkAt) { this.phone.talkAt = m.now + 17; this.echo(f.room, f.prop); }
  }
  progress(e: Enemy, share: number) { const q = this.live.find((x) => x.e === e); if (q) this.set(q, Math.floor(share * q.s.need)); }
  private set(q: { e: Enemy | null; s: ThreatState }, n: number) { n = Math.min(q.s.need, Math.max(0, n)); if (n !== q.s.n) { q.s.n = n; this.publish(); } if (n >= q.s.need) this.settle(q); }
  private settle(q: { e: Enemy | null; s: ThreatState }) {
    const m = this.m; this.live = this.live.filter((x) => x !== q); this.publish(); if (q.e) { q.e.banish(); m.sound('banish', q.e.pos); } else this.hangUp(); m.addDread(-15); if (TERMS[q.s.task].done) m.say(TERMS[q.s.task].done, 'good'); if (q.s.task === 'song') m.unmark('song'); this.clearLights();
  }
  private publish() { this.m.view.goals.threats = this.live.map((q) => ({ ...q.s })); this.m.mark('goals'); }

  tick() {
    const m = this.m; if (m.tickNo % 6) return;
    this.tickPhone();
    if (m.view.env.exitOpen) { this.hangUp(); if (this.live.length) { this.live = []; this.publish(); m.unmark('song'); this.clearLights(); } return; } // nobody is sent away now: run
    if (this.live.some((q) => q.e?.gone)) { this.live = this.live.filter((q) => !q.e?.gone); this.publish(); }
    for (const q of [...this.live]) {
      if (q.s.task === 'dark') {
        const all = lamps(m), lit = m.view.env.power ? all.filter((r) => r.lit) : []; if (q.s.need !== Math.max(1, all.length)) { q.s.need = Math.max(1, all.length); this.publish(); }
        this.point(lit.length <= 3 ? lit : []); this.set(q, q.s.need - lit.length);
      } else if (q.s.task === 'song') {
        const g = m.propsOf('gramophone')[0]; if (!g) continue;
        if (!g.prop.s) { this.sung = 0; this.set(q, 0); continue; }
        q.e?.rise(); if (m.present.some((p) => m.roomOf(p.pos) === g.room)) { this.sung += 0.2; this.set(q, Math.floor(this.sung)); }
      } else if (q.s.task === 'shut' && q.e instanceof Mannequin) {
        const e = q.e, room = m.roomOf(e.pos), ways = room ? m.view.doors.filter((d) => !d.hidden && (d.a === room.id || d.b === room.id)) : [];
        const alone = !!room && e.seen && ways.every((d) => !d.open) && !m.present.some((p) => m.roomOf(p.pos) === room);
        this.held = alone ? this.held + 0.2 : 0; this.set(q, Math.floor(this.held));
      }
    }
  }
  private sung = 0; private held = 0;
  /** When only a few lights are left, show where they are. */
  private point(lit: Match['view']['rooms']) {
    const key = lit.map((r) => r.id).join(); if (key === this.shown) return; this.clearLights(); this.shown = key;
    for (const r of lit) { const s = r.props.find((p) => p.kind === 'switch')!; this.m.marker(`lamp${r.id}`, { x: s.x, y: 1.3, z: s.z, level: r.level }, 'Yanan ışık', 900, '#e4c98a'); }
  }
  private clearLights() { for (const id of this.shown.split(',')) if (id) this.m.unmark(`lamp${id}`); this.shown = ''; }
}
