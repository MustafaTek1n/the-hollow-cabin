/** Stakes, seals, truths and the way out. */
import { DT, FINALE_TIME, HANDS, TASKS, LAST_CALL_TIME, TRUTHS_NEEDED } from '../../shared/constants';
import { dist2 } from '../../shared/geom';
import type { DocView, GoalState, PropState, RoomState, StakeId, StakeState } from '../../shared/types';
import { buildMystery, FAMILY, hourClues, orderDoc, PHOTO_TEXT, PORTRAIT_OF, STAKE_LORE, WITNESS } from './lore';
import type { Match } from './match';
import type { PlayerSim } from './player';

/** The room each task cannot be done without. The clocks stand in rooms that are always open. */
export const STAKE_ROOM: Partial<Record<StakeId, RoomState['type']>> = { boiler: 'basement', cipher: 'library', ritual: 'ritual', dolls: 'children', portraits: 'attic', vigil: 'guest', mirror: 'bedroom', walk: 'corridor' };
const NEED: Record<StakeId, number> = { boiler: 1, cipher: 2, ritual: 3, dolls: 3, clock: 3, portraits: 4, vigil: 4, mirror: 1, walk: 1 };
/** Too much to ask of the first hand. */
const LATER: StakeId[] = ['ritual', 'mirror', 'walk'];
const MIRROR_TIME = 40, WALK_LENGTH = 20;

/** Any portrait that is not one of the four. */
const stranger = (v: number) => (v % 8 < FAMILY.length ? v + FAMILY.length : v);

export class Objectives {
  readonly state: GoalState;
  readonly mystery: ReturnType<typeof buildMystery>;
  private legend: number[]; // digit for each of the eight glyphs
  private leaves = 0; private ritualGrace = 0; private laughAt = 0;
  private photo = 0; private lastCallStep = 0;
  readonly tonight: StakeId[]; readonly hour: number; private clues: DocView[]; readonly order: number[];
  private candles = false; private shortAt = 0; private stare = 0;
  private walker: { id: string; dir: 1 | -1; far: number; at: number; mark: number } | null = null; private scold = 0;

  constructor(private m: Match) {
    const rng = m.rng;
    this.mystery = buildMystery(rng);
    const all = rng.shuffle(Object.keys(NEED) as StakeId[]), first = all.filter((k) => !LATER.includes(k)).slice(0, HANDS[0]);
    this.tonight = [...first, ...all.filter((k) => !first.includes(k))].slice(0, TASKS);
    this.hour = rng.int(1, 12); this.order = rng.shuffle([0, 1, 2, 3]);
    this.clues = hourClues(this.hour, rng).map((c, i): DocView => ({ id: `hour${i}`, kind: 'lore', title: WITNESS[i][0], body: `${WITNESS[i][1]} ${c}` }));
    this.legend = rng.shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, 8);
    this.state = {
      act: 1, stakes: this.tonight.slice(0, HANDS[0]).map((id) => this.deal(id)),
      threats: [], truths: 0, glyphs: rng.shuffle([0, 1, 2, 3, 4, 5, 6, 7]).slice(0, 4), line: 'Dış kapı yerinde yok. Kart masasına otur ve ona karşılık ortaya ne konduğunu öğren.',
    };
  }
  private deal(id: StakeId): StakeState { return { id, title: STAKE_LORE[id].title, hint: STAKE_LORE[id].hint, step: 0, need: NEED[id], done: false, known: true, live: 0 }; }
  get won() { return this.state.stakes.filter((s) => s.done).length; }
  get seals() { let n = 0, left = this.won; for (const k of HANDS) if ((left -= k) >= 0) n++; return n; }
  private open(id: StakeId) { const s = this.stake(id); return s && !s.done ? s : undefined; }
  stake(id: StakeId) { return this.state.stakes.find((s) => s.id === id); }

  opening() {
    // The four who must be turned hang where every night begins; nobody else may wear their faces.
    const start = this.m.view.rooms.filter((r) => r.type === 'living' || r.type === 'hall').flatMap((r) => r.props.filter((p) => p.kind === 'painting'));
    this.m.rng.shuffle(start).forEach((p, i) => { p.v = i < FAMILY.length ? i + 8 * (p.v % 9) : stranger(p.v); });
    this.set(this.state.stakes);
  }
  /** Lay out what a hand's tasks need: their papers, and whatever does not wait for a room. */
  private set(list: StakeState[]) {
    const m = this.m, rooms = m.rng.shuffle(m.view.rooms.filter((r) => r.type !== 'living'));
    list.forEach((s, i) => {
      if (!m.loot.paper(rooms[i % rooms.length], STAKE_LORE[s.id].doc)) m.loot.paper(m.view.rooms[0], STAKE_LORE[s.id].doc);
      if (s.id === 'clock') { const seen = new Set<number>(); for (const c of this.clues) m.loot.hide({ doc: c }, seen); }
    });
  }
  /** The next two tasks. Rooms that are already open are made ready for them; the cards for the others come to the top. */
  private nextHand() {
    const m = this.m; if (m.ending || this.state.act >= HANDS.length) return;
    const fresh = this.tonight.slice(this.state.stakes.length, this.state.stakes.length + HANDS[this.state.act]).map((id) => this.deal(id));
    this.state.act++; this.state.stakes.push(...fresh); this.set(fresh);
    for (const s of fresh) for (const r of m.view.rooms) if (STAKE_ROOM[s.id] === r.type) this.ready(s.id, r);
    m.table.want(fresh.map((s) => STAKE_ROOM[s.id]).filter((t): t is RoomState['type'] => !!t)); m.loot.restock(4 + m.present.length * 2);
    this.line(); m.mark('goals'); m.sound('card_play', { x: 5, y: 0.8, z: 4.2, level: 0 });
    m.say(`${this.state.act}. el dağıtıldı: ${fresh.map((s) => s.title).join(', ')}.`, 'dread'); m.after(6, () => m.say('Boşalttığın çekmecelerin bazıları yeniden dolmuş.', 'plain'));
  }
  onRoom(r: RoomState) {
    if (r.type !== 'living' && r.type !== 'hall') for (const p of r.props) if (p.kind === 'painting') p.v = stranger(p.v);
    for (const s of this.state.stakes) if (STAKE_ROOM[s.id] === r.type) this.ready(s.id, r);
  }
  private ready(id: StakeId, r: RoomState) {
    const seen = new Set<number>([r.id]);
    if (id === 'ritual') for (let i = 0; i < 3; i++) this.m.loot.hide('keepsake', seen);
    if (id === 'dolls') for (let i = 0; i < 3; i++) this.m.loot.hide('doll', seen);
    if (id === 'cipher') for (let i = 0; i < 2; i++) this.m.loot.hide('cipher', seen);
    if (id === 'portraits' && !this.m.loot.paper(r, orderDoc(this.order))) this.m.loot.hide({ doc: orderDoc(this.order) });
  }
  entered(r: RoomState, p: PlayerSim) {
    this.m.addDread(1.5);
    if (r.type === 'corridor') this.m.say('Az öncekinden daha uzun.', 'dread', p.id);
  }
  private line() {
    const n = this.seals, env = this.m.view.env;
    this.state.line = env.exitOpen ? 'Kapı açık. Çık buradan.'
      : n === HANDS.length ? 'Kapı yeniden senin. Masaya otur ve onu oyna.'
        : `Ortaya konanları geri kazan. Kapıda ${HANDS.length - n} mühür kaldı.`;
  }

  // ---- documents -----------------------------------------------------------------------------
  foundDoc(d: DocView, p: PlayerSim) {
    if (d.kind === 'cipher') { this.foundCipher(p); return; }
    this.m.addDoc(d, p.id);
    if (d.id.startsWith('hour')) { const s = this.stake('clock'); if (s) { s.step = Math.min(s.need, s.step + 1); this.m.mark('goals'); } }
  }
  foundCipher(p: PlayerSim) {
    const n = this.leaves++, s = this.stake('cipher');
    if (s) { s.step = Math.min(2, s.step + 1); this.m.mark('goals'); }
    this.m.give('cipher');
    this.m.addDoc({ id: `cipher${n}`, kind: 'cipher', title: `Şifre Yaprağı ${n === 0 ? 'I' : 'II'}`, body: '' }, p.id);
  }
  /** Cipher leaves read differently for every reader: with company, each sees only their share of the lines. */
  docFor(d: DocView, reader: PlayerSim): DocView {
    if (d.kind !== 'cipher') return d;
    const leaf = Number(d.id.slice(6)), group = this.m.everyone.filter((p) => p.connected && p.life !== 'dead'), me = Math.max(0, group.indexOf(reader));
    const glyphs = [0, 1, 2, 3].map((i) => { const g = leaf * 4 + i; return { g, n: group.length < 2 || i % Math.min(group.length, 4) === me % 4 ? this.legend[g] : null }; });
    return { ...d, glyphs, body: group.length < 2 ? 'Dört işaret, dört sayı.' : 'Satırların yalnızca bir kısmı senin için yerinde duruyor. Kalanını başka biri okumalı.' };
  }
  /** The readers changed, so the lines are dealt out again. */
  reshareCipher() { for (const d of this.m.docs) if (d.kind === 'cipher') for (const p of this.m.everyone) this.m.bus.to(p.id, 'doc', this.docFor(d, p), false); }
  truth(p: PlayerSim | null) {
    const t = this.mystery.truths[this.state.truths]; if (!t) { this.m.table.free(p); return; }
    this.state.truths++; this.m.addDoc(t, p?.id); this.m.mark('goals');
    this.m.say(`Misafir hakkında bir gerçek. ${this.state.truths}/${TRUTHS_NEEDED}.`, 'good');
    if (this.state.truths === TRUTHS_NEEDED) {
      this.offerName();
      if (!this.m.view.table.offerName) this.m.say('Adını söyleyecek kadar çok şey biliyorsun. Ama kapı geri kazanılmadan duymaz.', 'dread');
    }
  }
  /** The other way out, open only to a group that has both the door and the truth. */
  private offerName() {
    if (this.seals < HANDS.length || this.state.truths < TRUTHS_NEEDED || this.m.view.env.exitOpen) return;
    this.m.view.table.offerName = this.mystery.choices.filter((n) => !this.m.view.table.struck.includes(n)); this.m.mark('table');
    this.m.say('Kapı kartının yanında ikinci bir kart var. Boş ve bir isim bekliyor.', 'dread');
  }
  photograph(p: PlayerSim | null) {
    const from = p?.pos ?? { x: 5, z: 4, level: 0 }, s = this.m.loot.needed(from);
    this.m.addDoc({ id: `photo${this.photo}`, kind: 'photo', title: 'Fotoğraf', body: PHOTO_TEXT[this.photo++ % PHOTO_TEXT.length] }, p?.id);
    if (s) this.m.marker('photo', { x: s.prop.x, y: 1, z: s.prop.z, level: s.room.level }, 'İhtiyacın olan bir şey', 90);
    else this.m.say('Çarpı henüz bir şeyi göstermiyor. Ait olduğu oda hâlâ tahtalarla kapalı.', 'plain');
  }

  /** Move one of tonight's open tasks a step along, as if somebody had done it. Says what happened. */
  nudge(p: PlayerSim): string {
    const m = this.m, open = this.state.stakes.filter((s) => !s.done), at = (s: StakeState) => STAKE_ROOM[s.id], missing = open.filter((s) => at(s) && !m.view.rooms.some((r) => r.type === at(s)));
    // A thing you were looking for comes first, then the room a task is waiting for, then the task itself.
    const thing = m.loot.conjure(); if (thing) { m.loot.gain(p, thing); return 'Aradığınız bir şey masanın üstünde duruyor.'; }
    for (const s of missing) if (m.table.grow(at(s)!)) return `${s.title} için gereken oda açıldı.`;
    for (const s of m.rng.shuffle([...open])) switch (s.id) {
      case 'clock': { const c = this.clues.find((d) => !m.docs.some((q) => q.id === d.id)); if (!c) continue; m.loot.forget(c.id); this.foundDoc(c, p); return 'Bir tanık ifadesi daha.'; }
      case 'portraits': {
        const t = m.propsOf('painting').find((q) => q.prop.v % 8 === this.order[s.step] && !q.prop.s && (q.room.type === 'living' || q.room.type === 'hall')); if (!t) continue;
        m.patch(t.room, t.prop, { data: PORTRAIT_OF[t.prop.v % 8], s: 1 }); s.step++; m.mark('goals'); if (s.step >= s.need) this.complete('portraits', 'Dördü de duvara bakıyor. İlk kez kimse izlemiyor.'); return `${FAMILY[t.prop.v % 8]} kendiliğinden duvara döndü.`;
      }
      case 'boiler': m.view.env.boilerProgress = Math.min(0.75, m.view.env.boilerProgress + 0.5); s.live = m.view.env.boilerProgress; m.view.env.flueUntil = Math.max(m.view.env.flueUntil, m.now + 90); m.mark('env', 'goals'); return 'Kazan yarıya kadar ısındı ve baca bir buçuk dakika açık.';
      case 'vigil': m.give('candle', 2); return 'Çantanızda iki mum daha var.';
      case 'mirror': if (s.live > 0.7) continue; s.live = 0.7; m.mark('goals'); return 'Aynadaki yansıma seni beklemiş. Az kaldı.';
      default: continue;
    }
    m.addDread(-15); return 'Ev bir an için geri çekildi.';
  }

  // ---- stakes --------------------------------------------------------------------------------
  complete(id: StakeId, line: string) {
    const s = this.stake(id); if (!s || s.done) return;
    s.done = true; s.step = s.need; s.live = 0; this.line();
    const n = this.seals, m = this.m, whole = this.state.stakes.every((q) => q.done);
    m.addDread(-28); m.mark('goals'); m.say(line, 'good'); m.sound(whole ? 'seal' : 'unlock');
    if (this.won < TASKS) m.table.answer(whole);
    if (!whole) return;
    m.fx({ k: 'seal', n });
    const door = m.propsOf('exit_door')[0]; m.patch(door.room, door.prop, { s: n });
    if (n < HANDS.length) m.after(26, () => this.nextHand());
    else { m.view.table.offerDoor = true; m.mark('table'); m.say('Üçüncü mühür de kırıldı. Masanın sana bir kartı daha var.', 'dread'); this.offerName(); }
  }
  dial(pid: string, propId: string, code: number[]) {
    const m = this.m, p = m.players.get(pid), f = m.findProp(propId), s = this.stake('cipher');
    if (!p?.free || !f || f.prop.kind !== 'lockbox' || !s || s.done || !m.inReach(p, f.prop.x, f.prop.z, f.room.level, 2.4)) return;
    const right = Array.isArray(code) && code.length === 4 && this.state.glyphs.every((g, i) => this.legend[g] === code[i]);
    const at = { x: f.prop.x, z: f.prop.z, y: 1, level: f.room.level };
    if (right) { m.patch(f.room, f.prop, { s: 1 }); m.sound('unlock', at); this.complete('cipher', 'Dört kadran yerine oturdu. İçinde pirinç bir mühür var, hâlâ sıcak.'); }
    else { m.sound('door_locked', at); m.addDread(5); m.noise(p.pos, 6, p); m.say('Kadranlar geri fırladı. Bir yerlerde, bir şey bunu duydu.', 'bad', p.id); }
  }
  altar(p: PlayerSim, room: RoomState, q: PropState) {
    const s = this.stake('ritual'), m = this.m, env = m.view.env; if (!s || s.done) return;
    if (s.step < 3) { if (!m.take('keepsake')) return; s.step++; m.patch(room, q, { s: s.step }); m.sound('place', { x: q.x, z: q.z, level: room.level }); m.mark('goals'); if (s.step === 3) m.say('Üçü de sunakta. Çemberde birlikte durun, sonra başlayın.', 'dread'); return; }
    env.ritualActive = true; env.ritualProgress = 0; this.ritualGrace = 6; m.patch(room, q, { s: 4 }); m.mark('env');
    m.say(`${p.name} ayini başlattı. Çemberin içinde kalın.`, 'dread'); m.sound('ritual_start', { x: q.x, z: q.z, level: room.level }); m.director.lure(room);
  }
  seatDoll(p: PlayerSim, room: RoomState, q: PropState) {
    const s = this.stake('dolls'), m = this.m; if (!s || s.done || !m.take('doll')) return;
    s.step++; m.patch(room, q, { s: s.step }); m.mark('goals'); m.sound('place', { x: q.x, z: q.z, level: room.level });
    if (s.step >= 3) { m.sound('music_box', { x: q.x, z: q.z, level: room.level }); this.complete('dolls', 'Üç davetli de yerine oturdu. İçlerinden biri teşekkür ediyor.'); }
    else m.say(`${p.name} bir bebek oturttu. ${3 - s.step} tane kaldı.`, 'good');
  }

  tick() {
    const env = this.m.view.env;
    this.tickBoiler(env); this.tickRitual(env); this.tickDolls(); this.tickVigil(); this.tickMirror(env); this.tickWalk(); this.tickLastCall(env);
  }
  private tickBoiler(env: Match['view']['env']) {
    const s = this.stake('boiler'), m = this.m; if (!s || s.done) return;
    const holds = (kind: string) => m.present.find((p) => p.hold && m.findProp(p.hold.id)?.prop.kind === kind);
    const lever = holds('flue_lever'), wheel = holds('boiler');
    if (lever && lever.hold!.t > 0.8) {
      const until = m.now + (m.present.length === 1 ? 32 : 4);
      if (env.flueUntil < m.now) { m.sound('lever', { ...lever.pos }); m.say(m.present.length === 1 ? 'Baca açık. Yarım dakika içinde yavaşça kapanacak.' : 'Biri kolu tuttuğu sürece baca açık kalır.', 'plain', lever.id); }
      env.flueUntil = Math.max(env.flueUntil, until);
      if (m.tickNo % 30 === 0) m.mark('env');
    }
    const lp = m.propsOf('flue_lever')[0];
    if (lp) { const on = env.flueUntil > m.now ? 1 : 0; if (lp.prop.s !== on) m.patch(lp.room, lp.prop, { s: on }); }
    const before = env.boilerProgress;
    if (wheel && env.flueUntil > m.now) {
      env.boilerProgress = Math.min(1, env.boilerProgress + DT / (m.present.length === 1 ? 8 : 11));
      if (m.tickNo % 36 === 0) { m.sound('wheel', { ...wheel.pos }); m.noise(wheel.pos, 9, wheel); }
    } else {
      env.boilerProgress = Math.max(0, env.boilerProgress - DT * 0.012);
      if (wheel && m.tickNo % 90 === 0) m.say('Mutfaktaki baca kapalıyken vana dönmüyor.', 'plain', wheel.id);
    }
    if (before !== env.boilerProgress && m.tickNo % 8 === 0) { s.live = env.boilerProgress; m.mark('env', 'goals'); }
    if (env.boilerProgress >= 1) { const b = m.propsOf('boiler')[0]; if (b) m.patch(b.room, b.prop, { s: 1 }); this.complete('boiler', 'Kazan gürlüyor. Sıcaklık döşemelerden yukarı tırmanıyor.'); m.sound('boiler', b ? { x: b.prop.x, z: b.prop.z, level: b.room.level } : undefined); }
  }
  private tickRitual(env: Match['view']['env']) {
    if (!env.ritualActive) return;
    const m = this.m, c = m.propsOf('ritual_circle').find(({ room }) => room.type === 'ritual'); if (!c) return;
    const inside = m.present.filter((p) => p.move.level === c.room.level && dist2(p.move.x, p.move.z, c.prop.x, c.prop.z) < 1.95).length;
    const need = Math.max(1, Math.ceil(m.present.length * 0.6));
    if (inside >= need) { env.ritualProgress += DT / 28; this.ritualGrace = Math.min(5, this.ritualGrace + DT * 0.3); }
    else this.ritualGrace -= DT;
    if (m.tickNo % 10 === 0) { const s = this.stake('ritual'); if (s) s.live = env.ritualProgress; m.mark('env', 'goals'); }
    if (m.tickNo % 60 === 0) m.noise({ level: c.room.level, x: c.prop.x, z: c.prop.z }, 14);
    if (env.ritualProgress >= 1) { env.ritualActive = false; m.mark('env'); this.complete('ritual', 'Bütün mumlar aynı anda söndü. Borç ödendi.'); }
    else if (this.ritualGrace <= 0) {
      env.ritualActive = false; env.ritualProgress = 0; const s = this.stake('ritual'); if (s) s.live = 0; m.mark('env', 'goals'); m.addDread(9);
      const a = m.propsOf('altar')[0]; if (a) m.patch(a.room, a.prop, { s: 3 });
      m.say('Çember bozuldu. Baştan yapılması gerekecek.', 'bad'); m.sound('stinger');
    }
  }
  // --- the clocks: one is set, the other is struck
  clock(p: PlayerSim, room: RoomState, q: PropState) {
    const m = this.m, at = { x: q.x, z: q.z, y: 1.6, level: room.level }; if (!this.open('clock')) return;
    if (room.type !== 'hall') { m.patch(room, q, { s: ((q.s || 12) % 12) + 1 }); m.sound('tick', at); return; }
    const set = m.propsOf('clock').find((c) => c.room.type === 'living')?.prop.s || 12; m.sound('clock_strike', at); m.noise(p.pos, 14, p);
    if (set === this.hour) this.complete('clock', 'İki saat de durdu. Son elin saatinde, yan yana.');
    else { m.addDread(6); m.say(`Saat ${set} kez vurdu ve kimse kalkmadı. O gece başka bir saatti.`, 'bad'); }
  }
  // --- the portraits: four faces, one order
  /** Looking closely at one of the family tells you who it is, and lets you turn it. */
  portrait(p: PlayerSim, room: RoomState, q: PropState) {
    const s = this.open('portraits'), m = this.m, who = q.v % 8; if (!s || q.s) return;
    if (!q.data) { if (who < FAMILY.length) m.patch(room, q, { data: PORTRAIT_OF[who] }); return; }
    m.sound('scrape', { x: q.x, z: q.z, y: 1.4, level: room.level }, { vol: 0.6 });
    if (this.order[s.step] !== who) {
      for (const o of m.propsOf('painting')) if (o.prop.s) m.patch(o.room, o.prop, { s: 0 });
      s.step = 0; m.mark('goals'); m.addDread(7); m.noise(p.pos, 9, p); m.sound('stinger'); m.say('Hepsi aynı anda yüzünü geri döndü. Sıra bu değildi.', 'bad'); return;
    }
    m.patch(room, q, { s: 1 }); s.step++; m.mark('goals');
    if (s.step >= s.need) this.complete('portraits', 'Dördü de duvara bakıyor. İlk kez kimse izlemiyor.'); else m.say(`${FAMILY[who]} duvara döndü. ${s.need - s.step} yüz kaldı.`, 'good');
  }
  // --- the vigil: four candles in four rooms, burning together
  private tickVigil() {
    const s = this.open('vigil'), m = this.m; if (!s || m.tickNo % 10) return;
    const guest = m.view.rooms.find((r) => r.type === 'guest'); if (!guest) return;
    if (!this.candles && m.present.some((p) => m.roomOf(p.pos) === guest)) { this.candles = true; m.give('candle', 4); m.say('Komodinin üstünde dört mum dizili duruyor. Aldınız.', 'good'); }
    const lit = new Set(m.propsOf('placed_candle').map((c) => c.room)), n = Math.min(lit.has(guest) ? 4 : 3, lit.size);
    if (n !== s.step) { s.step = n; m.mark('goals'); }
    if (n >= 4) return this.complete('vigil', 'Dört alev aynı anda eğildi. Uyuyabilirler artık.');
    // Never leave a group without the means: when candles run short, one drawer has more.
    if (!this.candles || m.view.inv.candle + lit.size >= 4) { this.shortAt = 0; return; }
    if (!this.shortAt) this.shortAt = m.now + 25;
    if (m.now > this.shortAt) { this.shortAt = m.now + 150; const at = m.loot.hide({ item: 'candle', n: 3 }); m.marker('candles', { x: at.prop.x, y: 1, z: at.prop.z, level: at.room.level }, 'Mum', 120); }
  }
  // --- the mirror: stand in the dark and do not look away
  private tickMirror(env: Match['view']['env']) {
    const s = this.open('mirror'), m = this.m; if (!s) return;
    const g = m.propsOf('mirror').find((q) => q.room.type === 'bedroom'); if (!g) return;
    const facing = (p: PlayerSim) => { const dx = g.prop.x - p.move.x, dz = g.prop.z - p.move.z, d = Math.hypot(dx, dz); return p.free && m.roomOf(p.pos) === g.room && d < 3.4 && (dx * -Math.sin(p.yaw) + dz * -Math.cos(p.yaw)) / Math.max(d, 0.01) > 0.8; };
    const here = m.present.filter(facing), dark = (!g.room.lit || !env.power) && !m.present.some((p) => p.light && m.roomOf(p.pos) === g.room), need = Math.max(1, Math.ceil(m.present.length * 0.5)), before = s.live;
    if (here.length >= need && dark) {
      if (!this.stare) { this.stare = 1; m.say('Yansıman senden bir an sonra kıpırdıyor. Gözünü ayırma.', 'dread'); }
      s.live = Math.min(1, s.live + DT / MIRROR_TIME);
      for (const [i, at] of [0.25, 0.5, 0.75].entries()) if (before < at && s.live >= at) { m.sound(['breath', 'step_heavy', 'whisper'][i], { x: here[0].move.x + Math.sin(here[0].yaw) * 1.2, y: 1.5, z: here[0].move.z + Math.cos(here[0].yaw) * 1.2, level: here[0].move.level }); m.addDread(1.5); }
    } else {
      s.live = Math.max(0, s.live - DT * 0.03);
      if (here.length && m.tickNo % 150 === 0) m.say(!dark ? 'Işıkta yalnızca kendini görüyorsun. Lambayı ve fenerleri söndür.' : 'Yanında biri daha olmalı.', 'plain', here[0].id);
    }
    if (s.live !== before && m.tickNo % 8 === 0) m.mark('goals');
    if (s.live >= 1) this.complete('mirror', 'Aynadaki gözünü ilk o kırptı. Iris\'in bıraktığı şey avucunda.');
  }
  // --- the long hall: alone, end to end, without looking back
  private tickWalk() {
    const s = this.open('walk'), m = this.m; if (!s) return; const hall = m.view.rooms.find((r) => r.type === 'corridor'); if (!hall) return;
    const inside = m.present.filter((p) => m.roomOf(p.pos) === hall), along = hall.w > hall.d, a0 = along ? hall.x : hall.z, len = Math.max(hall.w, hall.d);
    const stop = (why: string) => { const w = this.walker; this.walker = null; s.live = 0; m.mark('goals'); if (w && w.far > 2.5) { m.addDread(4); m.sound('stinger', undefined, { to: w.id, vol: 0.6 }); m.say(why, 'bad', w.id); } };
    if (inside.length !== 1) { if (this.walker) stop(inside.length ? 'Koridorda yalnız değilsin. Baştan.' : 'Koridordan çıktın. Baştan.'); if (inside.length > 1 && m.now > this.scold) { this.scold = m.now + 20; for (const p of inside) m.say('Koridor yalnız yürüyeni bekliyor.', 'plain', p.id); } return; }
    const p = inside[0], at = (along ? p.move.x : p.move.z) - a0, look = along ? -Math.sin(p.yaw) : -Math.cos(p.yaw); let w = this.walker;
    if (!w || w.id !== p.id) {
      const dir = at < 2.6 ? 1 : at > len - 2.6 ? -1 : 0; if (!dir || look * dir < 0.6 || !p.free) return;
      p.move.loops = 0; w = this.walker = { id: p.id, dir, far: 0, at, mark: 0 }; m.say('Arkana bakma.', 'dread', p.id);
    }
    if (look * w.dir < -0.15) return stop('Arkana baktın. Koridor baştan başladı.');
    const d = at - w.at; w.at = at; if (Math.abs(d) < 1.5) w.far = Math.max(0, w.far + d * w.dir); // a fold is a jump, not a step
    const mark = Math.floor(w.far / 2.4); if (mark > w.mark) { w.mark = mark; const back = { x: p.move.x - (along ? w.dir * 1.6 : 0), z: p.move.z - (along ? 0 : w.dir * 1.6), y: mark % 3 === 2 ? 1.6 : 0.1, level: hall.level }; m.sound(mark % 3 === 2 ? 'breath' : 'step_heavy', back, { to: p.id, vol: 0.5 + mark * 0.05 }); }
    const live = Math.min(1, w.far / WALK_LENGTH); if (Math.abs(live - s.live) > 0.03 || live === 1) { s.live = live; m.mark('goals'); }
    if (live >= 1) { this.walker = null; this.complete('walk', 'Koridor bitti. Arkandaki adımlar da.'); }
  }
  private tickDolls() {
    const m = this.m;
    if (m.view.inv.doll > 0 && m.now > this.laughAt) {
      if (this.laughAt) { const p = m.present.length ? m.rng.pick(m.present) : null; if (p) { m.sound('giggle', { ...p.pos }, { vol: 0.7 }); m.noise(p.pos, 7, p); } }
      this.laughAt = m.now + m.rng.range(24, 40);
    }
  }
  private tickLastCall(env: Match['view']['env']) {
    const m = this.m;
    if (!env.lastCallEnd) {
      if (env.dread >= 99.5 && !env.exitOpen) { env.lastCallEnd = m.now + LAST_CALL_TIME; this.lastCallStep = 0; m.mark('env'); m.say('Son çağrı. Duvarlar kapanıyor. Mum yak, bir şeyi geri kazan, iyi bir kart oyna.', 'bad'); m.sound('last_call'); }
      return;
    }
    if (env.dread < 86 || env.exitOpen) { env.lastCallEnd = 0; m.mark('env'); m.say('Kabin nefesini bıraktı. Daha değil.', 'good'); return; }
    const gone = Math.floor((1 - (env.lastCallEnd - m.now) / LAST_CALL_TIME) * 10);
    if (gone > this.lastCallStep) { this.lastCallStep = gone; m.fx({ k: 'shake', amt: 0.3 + gone * 0.08 }); m.sound('groan'); const lit = m.view.rooms.filter((r) => r.lit); if (lit.length) m.setLit(m.rng.pick(lit), false); }
    if (m.now >= env.lastCallEnd) m.end('collapse');
  }

  // ---- the way out ---------------------------------------------------------------------------
  openDoor() {
    const m = this.m, env = m.view.env;
    env.exitOpen = true; env.finaleEnd = m.now + FINALE_TIME; env.lastCallEnd = 0; env.power = false; env.lullabyUntil = 0; env.stillUntil = 0; m.view.table.offerDoor = false; m.view.table.offerName = null; m.mark('env', 'table', 'goals');
    for (const d of m.view.doors) if (d.lock) { d.lock = ''; m.doorChanged(d); }
    const door = m.propsOf('exit_door')[0]; m.patch(door.room, door.prop, { s: 5 });
    m.marker('exit', { x: door.prop.x, y: 1.6, z: door.prop.z, level: 0 }, 'Çıkış', FINALE_TIME, '#cfe3f2');
    this.line(); m.say('Kapı açık. KOŞ.', 'bad'); m.sound('exit_open', { x: door.prop.x, z: door.prop.z, level: 0 }); m.fx({ k: 'shake', amt: 0.8 });
    m.director.finale();
  }
  escape(p: PlayerSim) {
    if (!this.m.view.env.exitOpen || !p.present) return;
    p.life = 'escaped'; p.hold = null; this.m.say(`${p.name} dışarıda.`, 'good'); this.m.sound('escape', { ...p.pos });
  }
  speakName(name: string, by: PlayerSim | null) {
    const m = this.m;
    if (name === this.mystery.name) { m.say(`"${name}."`, 'dread'); m.sound('seal'); m.after(1.2, () => m.speak('guest_named', { x: 5, z: 4.2, y: 1.3, level: 0 })); m.after(5.5, () => m.end('chair')); return; }
    m.view.table.offerName = null; m.mark('table'); m.addDread(28); m.fx({ k: 'shake', amt: 0.7 }); m.sound('stinger');
    m.say(`"${name}." Sandalye gıcırdayarak geri çekildi. Adı bu değildi.`, 'bad'); const g = m.threats.invite('guest', 'dark'); g?.enrage(by); if (g) m.after(1, () => m.speak('guest_wrong', g.pos));
  }
}
