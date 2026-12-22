/** The deck, the hands, the votes, and what every card really does. */
import { GAMBLE_TARGET, HAND_LIMIT, TURN_TIME } from '../../shared/constants';
import { CARDS, cardDef } from '../../shared/cards';
import type { CardInst, CardOp, EnemyKind, RoomType, TableState, Vote } from '../../shared/types';
import type { Match } from './match';
import { STAKE_ROOM } from './objectives';
import type { PlayerSim } from './player';

/** Who caused a card, and whether the bargain attached to a danger is honoured. */
interface Play { by: PlayerSim | null; house: boolean }
type Effect = (m: Match, p: Play) => string;
const RESOLVE_DELAY = 1.9;

export class CardTable {
  readonly state: TableState;
  private deck: CardInst[] = []; private discard: CardInst[] = [];
  private onVote: (() => void) | null = null; private voteId = 1; private caller = ''; /** The card a vote is about. */ private pending = 0;

  constructor(private m: Match) {
    const span = ((m.solo ? 170 : 140) / m.scale ** 0.6) * (m.view.rule === 'hungry' ? 0.65 : 1);
    this.state = {
      deck: 0, discard: 0, spread: [], history: [], hungerAt: span + 50, hungerSpan: span, busyUntil: 0, seizedUntil: 0,
      placement: null, vote: null, offerDoor: false, offerName: null, struck: [],
      turn: { id: m.everyone[0].id, until: TURN_TIME + 40 }, gamble: null, gambleAt: 60, pact: false, accuseAt: 0,
    };
  }

  /** Shuffle, then make sure the rooms this match needs surface early and everyone starts with something to do. */
  build(startExtra: RoomType) {
    const rng = this.m.rng, needed = this.m.goals.state.stakes.flatMap((s) => STAKE_ROOM[s.id] ?? []);
    for (const c of Object.values(CARDS)) if (c.id !== startExtra && (c.min ?? 1) <= this.m.everyone.length && (!c.locked || this.m.unlocked.has(c.id))) for (let i = 0; i < c.copies; i++) this.deck.push(this.m.card(c.id));
    rng.shuffle(this.deck);
    for (const c of this.deck) if (['event', 'danger', 'mystery'].includes(cardDef(c.id).cat) && rng.chance(0.2)) c.smudged = true;
    const players = this.m.everyone, opening = this.pull((c) => cardDef(c.id).cat === 'room', players.length);
    players.forEach((p, i) => { p.hand.push(opening[i], ...this.pull((c) => cardDef(c.id).cat !== 'danger' && cardDef(c.id).cat !== 'room', 1), ...this.pull(() => true, 1)); p.drawReadyAt = 20; });
    this.want(needed);
  }
  /** Bring the cards a hand cannot be won without near the top. */
  want(rooms: string[]) { rooms.forEach((id, i) => { const c = this.pull((q) => q.id === id, 1)[0]; if (c) this.deck.splice(this.m.rng.int(i * 4 + 1, i * 4 + 7), 0, c); }); this.count(); }
  private pull(test: (c: CardInst) => boolean, n: number): CardInst[] {
    const out: CardInst[] = [];
    for (let i = 0; i < this.deck.length && out.length < n;) if (test(this.deck[i])) out.push(...this.deck.splice(i, 1)); else i++;
    return out;
  }
  private count() { this.state.deck = this.deck.length; this.state.discard = this.discard.length; this.m.mark('table'); }
  private top(): CardInst | null {
    if (!this.deck.length && this.discard.length) {
      this.deck = this.m.rng.shuffle(this.discard); this.discard = [];
      this.m.addDread(10); this.m.say('Deste bitti. Masa, attığın kartları toplayıp yeniden dağıtıyor.', 'dread');
    }
    return this.deck.shift() ?? null;
  }

  private giveCard(p: PlayerSim): boolean {
    if (p.hand.length >= HAND_LIMIT) return false;
    const c = this.top(); if (!c) return false;
    p.hand.push(c); this.m.sendHand(p); this.count(); return true;
  }
  /** A card found in a drawer. */
  found(p: PlayerSim) {
    if (this.giveCard(p)) { this.m.say(`${p.name} başıboş bir kart buldu.`, 'good'); this.m.sound('card_draw', { ...p.pos }); }
    else { this.m.say('Başıboş bir kart, ama elin dolu. Destenin altına geri dönüyor.', 'plain', p.id); }
  }
  free(p: PlayerSim | null) { for (const q of p ? [p] : this.m.present) this.giveCard(q); }
  /** A dead player's cards return to the deck, so nothing the group needs is ever lost with them. */
  reclaim(p: PlayerSim) { for (const c of p.hand) this.deck.splice(this.m.rng.int(0, Math.min(6, this.deck.length)), 0, c); p.hand = []; this.count(); if (this.state.placement?.by === p.id) this.place(this.m.rng.pick(this.state.placement.options).id); }

  // ---- requests ------------------------------------------------------------------------------
  op(pid: string, o: CardOp) {
    const m = this.m, p = m.players.get(pid);
    if (!p || !p.present || m.ending) return;
    if (o.op === 'vote') return this.vote(p, o.id, o.yes);
    if (o.op === 'leave') { this.forfeit(p); m.stand(p); return; }
    if (o.op === 'place') { const pl = this.state.placement; if (pl && pl.by === pid && pl.options.some((c) => c.id === o.option)) this.place(o.option); return; }
    if (!p.seated) return;
    const st = this.state, now = m.now;
    switch (o.op) {
      case 'draw':
        if (p.hand.length >= HAND_LIMIT) return m.say('Elin dolu.', 'plain', pid);
        if (now < p.drawReadyAt) return m.say(`Deste sana ${Math.ceil(p.drawReadyAt - now)} saniye daha kart vermeyecek.`, 'plain', pid);
        if (this.giveCard(p)) { p.drawReadyAt = now + (m.solo ? 26 : 42); m.sound('card_draw', this.at()); m.mark('table'); }
        return;
      case 'burn': {
        const i = p.hand.findIndex((c) => c.uid === o.uid); if (i < 0) return; if (st.vote && this.pending === o.uid) return m.say('Bu kart şu an oylanıyor.', 'plain', pid);
        const [c] = p.hand.splice(i, 1); this.retire(c); p.drawReadyAt = Math.min(p.drawReadyAt, now); m.addDread(cardDef(c.id).cat === 'danger' ? 7 : 3); m.threats.hit('feed');
        m.sendHand(p); this.count(); m.sound('card_burn', this.at()); this.log(c.id, p.name, 'yakıldı'); return;
      }
      case 'pass': if (this.mine(p) && !m.solo && !st.gamble) this.nextTurn(p); return;
      case 'gamble': {
        const why = this.blocked() ?? this.notYours(p) ?? (now < st.gambleAt ? `Ev ${Math.ceil(st.gambleAt - now)} saniye daha oynamak istemiyor.` : null); if (why) return m.say(why, 'plain', pid);
        if (!this.open) return m.say('Şu an ortada görev yok. Ev neyine oynasın?', 'plain', pid);
        st.gamble = { by: pid, mine: [this.pip()], house: [this.pip()], phase: 'play', until: now + 40 }; st.busyUntil = now + 41; m.mark('table'); m.sound('card_draw', this.at()); return;
      }
      case 'hit': case 'stay': {
        const g = st.gamble; if (!g || g.by !== pid || g.phase !== 'play') return;
        if (o.op === 'hit') { g.mine.push(this.pip()); m.sound('card_draw', this.at()); m.mark('table'); if (sum(g.mine) > GAMBLE_TARGET) this.settle(false, `${sum(g.mine)}. On üçü geçtin.`); else if (sum(g.mine) === GAMBLE_TARGET) this.showdown(); return; }
        return this.showdown();
      }
      case 'accuse': {
        const t = m.players.get(o.id); if (!st.pact || !t || t === p || t.life === 'escaped') return;
        const why = st.vote || st.placement || st.gamble ? 'Önce ortadaki işi bitirin.' : m.traitor?.exposed ? 'Kimin olduğunu zaten biliyorsunuz.' : now < st.accuseAt ? `Yeni bir suçlama için ${Math.ceil(st.accuseAt - now)} saniye bekleyin.` : null; if (why) return m.say(why, 'plain', pid);
        st.accuseAt = now + 90; this.call(p, `${p.name}, ${t.name} için "evle anlaştı" diyor`, 'Doğruysa anlaşma bozulur ve herkes bir kart çeker. Yanlışsa suçlayan yaralanır.', 'accuse', () => m.accuse(p, t.id), t.id); return;
      }
      case 'play': {
        const c = p.hand.find((q) => q.uid === o.uid); if (!c) return;
        const why = this.blocked() ?? this.notYours(p) ?? this.price(p, c); if (why) return m.say(why, 'plain', pid);
        const def = cardDef(c.id), go = () => { this.pending = 0; if (!p.hand.includes(c)) return; const no = this.price(p, c); if (no) return m.say(no, 'plain', pid); p.hand = p.hand.filter((q) => q !== c); if (def.cost) this.pay(p, c.id); m.sendHand(p); this.nextTurn(p); this.resolve(c, { by: p, house: false }); };
        if (def.vote && m.present.length > 1) { this.pending = c.uid; this.call(p, `${p.name} bu kartı oynamak istiyor: ${def.name}`, def.text, 'card', go); } else go();
        return;
      }
      case 'door':
        if (!st.offerDoor) return;
        { const why = this.blocked(); if (why) return m.say(why, 'plain', pid); }
        this.call(p, `${p.name} Kapı'ya uzanıyor`, 'Kabindeki her şey sizi uğurlamaya gelecek. Herkes hazır mı?', 'door', () => { if (!st.offerDoor) return; st.offerDoor = false; st.busyUntil = m.now + 6; m.mark('table'); m.fx({ k: 'card', card: 'door', by: p.name, house: false, smudged: false }); m.after(2, () => m.goals.openDoor()); });
        return;
      case 'name': {
        if (!st.offerName?.includes(o.name)) return;
        const why = this.blocked(); if (why) return m.say(why, 'plain', pid);
        this.call(p, `${p.name} ona "${o.name}" diye seslenmek istiyor`, 'İsim yanlışsa bunu üstüne alınır.', 'door', () => { if (!st.offerName) return; st.offerName = null; st.busyUntil = m.now + 6; m.mark('table'); m.fx({ k: 'card', card: 'name', by: p.name, house: false, smudged: false }); m.after(2, () => m.goals.speakName(o.name, p)); });
        return;
      }
    }
  }
  private blocked(): string | null {
    const st = this.state, now = this.m.now;
    if (now < st.seizedUntil) return 'Masada başka biri oturuyor.';
    if (now < st.busyUntil) return 'Son kart henüz yerine oturmadı.';
    if (st.placement) return 'Bir oda hâlâ yerini arıyor.';
    if (st.vote) return 'Grup hâlâ karar veriyor.';
    if (st.gamble) return 'Evle oynanan el bitmedi.';
    return null;
  }
  // ---- turns ---------------------------------------------------------------------------------
  private mine(p: PlayerSim) { return this.state.turn.id === p.id; }
  private notYours(p: PlayerSim): string | null { return this.mine(p) ? null : `Sıra sende değil. Sıra: ${this.m.players.get(this.state.turn.id)?.name ?? '?'}.`; }
  /** One plays, then the next one does. The dead and the absent are passed over. */
  private nextTurn(after: PlayerSim | null) {
    const m = this.m, all = m.everyone, i = after ? all.indexOf(after) : -1; let next = after;
    for (let k = 1; k <= all.length; k++) { const q = all[(i + k + all.length) % all.length]; if (q.present) { next = q; break; } }
    if (!next) return; const same = next.id === this.state.turn.id; this.state.turn = { id: next.id, until: m.now + TURN_TIME }; m.mark('table');
    if (!same && !m.solo) { m.sound('turn', undefined, { to: next.id }); if (!next.seated) m.say('Oynama sırası sende. Sandalyene dön.', 'plain', next.id); }
  }
  private tickTurn() {
    const st = this.state, m = this.m, p = m.players.get(st.turn.id); if (!m.present.length) return;
    if (!p?.present) return this.nextTurn(p ?? null);
    if (m.solo || p.hunted || this.blocked()) { st.turn.until = Math.max(st.turn.until, m.now + 12); return; }
    if (m.now > st.turn.until) this.nextTurn(p);
  }
  // ---- bargains ------------------------------------------------------------------------------
  private lender(p: PlayerSim) { return this.m.present.filter((q) => q !== p && q.hand.length).sort((a, b) => b.hand.length - a.hand.length)[0] ?? null; }
  /** Is there a task that could move along? */
  private get open() { return !this.m.view.env.exitOpen && this.m.goals.state.stakes.some((s) => !s.done); }
  /** Why a card's price cannot be paid, if it cannot. */
  private price(p: PlayerSim, c: CardInst): string | null {
    if (c.id === 'blood' && p.hp < 30) return 'Verecek kadar canın yok.';
    if (c.id === 'lantern' && p.battery < 40) return 'Fenerin buna yetecek kadar dolu değil.';
    if (c.id === 'tithe' && !this.open) return 'Şu an ilerleyecek bir görev yok.';
    if (c.id === 'tithe' && !this.lender(p) && p.hand.length < 3) return 'Verilecek başka kart yok.';
    return null;
  }
  private pay(p: PlayerSim, id: string) {
    const m = this.m;
    if (id === 'blood') { p.hp = Math.ceil(p.hp / 2); m.fx({ k: 'hurt', from: 0 }, p.id); m.sound('hurt', { ...p.pos }); m.say(`${p.name} elini masaya bastırdı.`, 'bad'); }
    if (id === 'lantern') { p.battery = 0; m.sound('power_down', this.at(), { vol: 0.5 }); m.say(`${p.name} fenerini masaya bıraktı. İçi boşaldı.`, 'bad'); }
    if (id === 'tithe') {
      const o = this.lender(p), from = o ?? p, n = o ? 1 : 2;
      for (let i = 0; i < n && from.hand.length; i++) { const c = m.rng.pick(from.hand); from.hand = from.hand.filter((q) => q !== c); this.retire(c); this.log(c.id, from.name, 'verildi'); }
      m.sendHand(from); this.count(); m.sound('card_burn', this.at()); m.say(o ? `${p.name}, ${o.name} adına bir kart verdi.` : 'İki kartın masaya karıştı.', 'bad');
    }
  }
  // ---- thirteen, against the house -----------------------------------------------------------
  private pip() { return this.m.rng.int(1, 9); }
  private showdown() { const g = this.state.gamble!; while (sum(g.house) < 9) g.house.push(this.pip()); const h = sum(g.house), me = sum(g.mine); this.settle(h > GAMBLE_TARGET || me > h, h > GAMBLE_TARGET ? `Ev ${h} yaptı ve battı.` : `Sende ${me}, evde ${h}.`); }
  private settle(won: boolean, why: string) {
    const m = this.m, st = this.state, g = st.gamble!, p = m.players.get(g.by)!; g.phase = won ? 'won' : 'lost'; g.until = m.now + 5; st.busyUntil = m.now + 5.5; st.gambleAt = m.now + (m.solo ? 150 : 120); st.hungerAt = Math.max(st.hungerAt, m.now + 40); m.mark('table');
    m.sound(won ? 'card_play' : 'toll', this.at(), { vol: 0.7 }); this.nextTurn(p);
    m.after(5, () => {
      if (st.gamble === g) st.gamble = null; m.mark('table'); if (m.ending) return;
      if (won) { m.say(`${why} Ev borcunu ödüyor: ${m.goals.nudge(p)}`, 'good'); return; }
      m.say(`${why} Kaybettin. Ev alacağını kendi gönderiyor.`, 'bad'); if (!this.house()) m.addDread(18);
    });
  }
  /** Pulling the plug is leaving the table. */
  forfeit(p: PlayerSim) { const g = this.state.gamble; if (g?.by === p.id && g.phase === 'play') this.settle(false, 'Masadan kalkan kaybeder.'); }
  /** Thrown out of the chair by something else: the hand is simply dropped. */
  left(p: PlayerSim) { const st = this.state; if (st.gamble?.by === p.id && st.gamble.phase === 'play') { st.gamble = null; st.busyUntil = 0; st.gambleAt = this.m.now + 45; this.nextTurn(p); } }
  private at() { return { x: 5, z: 4.2, y: 0.8, level: 0 }; }
  private log(card: string, by: string, note: string) { this.state.history = [{ card, by, note }, ...this.state.history].slice(0, 14); this.m.mark('table'); }
  /** Rooms the match cannot be won without always find their way back. */
  private retire(c: CardInst) {
    const def = cardDef(c.id);
    if (def.room) this.deck.splice(this.m.rng.int(2, Math.max(2, Math.min(9, this.deck.length))), 0, c); else this.discard.push(c);
  }

  // ---- votes ---------------------------------------------------------------------------------
  private call(p: PlayerSim, title: string, body: string, kind: Vote['kind'], go: () => void, barred?: string) {
    const n = this.m.present.filter((q) => q.id !== barred).length;
    if (n <= 1) return go();
    this.caller = p.id; this.state.vote = { id: this.voteId++, title, body, yes: [p.id], no: [], need: Math.floor(n / 2) + 1, until: this.m.now + 25, kind, barred };
    this.onVote = go; this.m.mark('table'); this.m.sound('vote');
  }
  private vote(p: PlayerSim, id: number, yes: boolean) {
    const v = this.state.vote; if (!v || v.id !== id || v.barred === p.id) return;
    v.yes = v.yes.filter((q) => q !== p.id); v.no = v.no.filter((q) => q !== p.id); (yes ? v.yes : v.no).push(p.id);
    this.m.mark('table'); this.tally(false);
  }
  private tally(final: boolean) {
    const v = this.state.vote; if (!v) return;
    const here = this.m.present.filter((q) => q.id !== v.barred).map((q) => q.id); v.yes = v.yes.filter((q) => here.includes(q)); v.no = v.no.filter((q) => here.includes(q)); // the dead and the absent have no say
    if (!here.includes(this.caller)) { this.state.vote = null; this.onVote = null; this.m.mark('table'); this.m.say('Teklifi yapan artık masada değil. Oylama düştü.', 'plain'); return; }
    const living = here.length, need = Math.min(v.need, Math.floor(living / 2) + 1);
    const pass = v.yes.length >= need, fail = v.no.length > living - need;
    if (!pass && !fail && !final) return;
    const go = this.onVote; this.state.vote = null; this.onVote = null; this.m.mark('table');
    if (pass) go?.(); else this.m.say('Grup bundan vazgeçti.', 'plain');
  }

  // ---- resolution ----------------------------------------------------------------------------
  private resolve(c: CardInst, play: Play) {
    const m = this.m, def = cardDef(c.id), st = this.state, who = play.by?.name ?? 'Ev';
    m.stats.cards++;
    st.busyUntil = m.now + 5; st.hungerAt = m.now + st.hungerSpan; st.spread = [...st.spread, c.id].slice(-7);
    m.fx({ k: 'card', card: c.id, by: who, house: play.house, smudged: c.smudged });
    if (!def.room) this.discard.push(c);
    this.count();
    m.after(RESOLVE_DELAY, () => {
      if (m.ending) return;
      m.addDread(def.dread > 0 ? def.dread / (1 + 0.15 * (m.everyone.length - 1)) : def.dread); // more hands play more cards
      const note = def.room ? this.openRoom(def.room, play, c) : EFFECTS[def.id](m, play);
      this.log(c.id, who, note);
      if (c.smudged) this.sting(play);
    });
  }
  /** Under the smudge there was a second line. */
  private sting(play: Play) {
    const m = this.m, r = m.rng.next();
    if (r < 0.35) { m.addDread(6); m.director.unsettle(); m.say('Lekenin altında ikinci bir satır varmış. Zamanında okuyamadın.', 'bad'); }
    else if (r < 0.65) { if (play.by) this.giveCard(play.by); m.say('Leke bir iyiliği gizliyormuş. Deste bir kart daha veriyor.', 'good'); }
    else m.say('Leke sadece lekeymiş.', 'plain');
  }

  private openRoom(type: RoomType, play: Play, card: CardInst): string {
    const m = this.m;
    if (m.view.rooms.some((r) => r.type === type)) return 'zaten açık';
    const options = m.plan.candidates(type); m.roomsGrew();
    if (!options.length) { this.deck.push(card); this.count(); m.say('Oda, kabini bulamıyor. Desteye geri dönüyor.', 'plain'); return 'yer yok'; }
    if (options.length === 1 || !play.by?.present) { this.commit(m.rng.pick(options).id); return 'yerini kabin seçti'; }
    this.state.placement = { by: play.by.id, card, type, options, until: m.now + 25 }; m.mark('table');
    return 'yeni bir oda';
  }
  private place(option: number) { this.state.placement = null; this.m.mark('table'); this.commit(option); }
  private commit(option: number) {
    const m = this.m, { room, doors, link } = m.plan.commit(option);
    m.roomsGrew(doors);
    const at = { x: link ? link.x : doors[0].x, z: link ? link.z : doors[0].z, level: link ? 0 : room.level };
    m.sound('room_open', at); m.fx({ k: 'shake', amt: 0.55 }); m.noise(at, 8);
    m.marker('newroom', { ...at, y: 1.4 }, cardDef(room.type in CARDS ? room.type : 'symbol').name, 45, '#cfe3f2');
    m.say(`${cardDef(room.type in CARDS ? room.type : 'symbol').name} hep buradaydı.`, 'dread');
  }
  /** A room grown by an effect rather than a card. */
  grow(type: RoomType): boolean { if (this.m.view.rooms.some((r) => r.type === type)) return false; const c = this.m.plan.candidates(type); this.m.roomsGrew(); if (!c.length) return false; this.commit(this.m.rng.pick(c).id); return true; }

  /** Every task but the last is answered: the house plays a danger of its own, a little after it said it would. */
  answer(seal: boolean) {
    const m = this.m; m.after(7, () => { if (!m.view.env.exitOpen) m.say(seal ? 'Bir mühür kırıldı. Ev karşılık verecek: sıradaki kartı o oynuyor.' : 'Ev bunu fark etti. Sıradaki kartı o oynuyor.', 'bad'); });
    const go = () => {
      if (m.ending || m.view.env.exitOpen) return; const st = this.state;
      if (st.placement || st.vote || m.now < st.busyUntil || m.now < st.seizedUntil || m.now < m.view.env.stillUntil) { m.after(3, go); return; }
      this.house();
    };
    m.after(16, go);
  }

  /** The house plays a danger of its own, if there is anything left to send. */
  private house(): boolean {
    const m = this.m, here = new Set<string>(m.view.goals.threats.map((t) => t.kind)), can = Object.keys(BRINGS).filter((k) => !here.has(BRINGS[k])); if (!can.length || here.size >= (m.solo ? 2 : 3)) return false; // enough guests for one evening
    this.resolve(this.pull((q) => can.includes(q.id), 1)[0] ?? m.card(m.rng.pick(can)), { by: null, house: true }); return true;
  }

  // ---- the house plays -----------------------------------------------------------------------
  tick() {
    const m = this.m, st = this.state, now = m.now;
    if (st.vote && (now > st.vote.until || m.present.length < 1)) this.tally(true); else if (st.vote && m.tickNo % 10 === 0) this.tally(false);
    if (st.placement && now > st.placement.until) this.place(m.rng.pick(st.placement.options).id);
    if (now < st.seizedUntil) for (const p of m.present) m.stand(p);
    this.tickTurn(); if (st.gamble?.phase === 'play' && now > st.gamble.until) this.showdown();
    const paused = m.view.env.exitOpen || st.placement || st.vote || st.gamble || now < m.view.env.stillUntil || now < st.seizedUntil;
    if (paused) { st.hungerAt = Math.max(st.hungerAt, now + 12); return; }
    if (now >= st.hungerAt) {
      const c = this.pull((q) => ['event', 'danger'].includes(cardDef(q.id).cat), 1)[0] ?? null;
      st.hungerAt = now + st.hungerSpan; m.mark('table');
      if (!c) { m.addDread(8); m.say('Masa bekliyor. Beklemeyi de hiç sevmiyor.', 'dread'); return; }
      m.say('Kimse oynamadı. Senin yerine ev oynuyor.', 'dread'); this.resolve(c, { by: null, house: true });
    }
  }
}

/** The cards that let something in, and what comes. */
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
export const BRINGS: Record<string, EnemyKind | 'phone'> = { mannequin: 'mannequin', shadow: 'shadow', ringing: 'phone', visitor: 'guest', forgotten: 'guest', upstairs: 'crawler', hungry: 'crawler', uninvited: 'imitator' };
const reward = (p: Play) => !p.house;
export const EFFECTS: Record<string, Effect> = {
  // events
  blackout: (m) => { m.director.blackout(); return 'ışıklar söndü'; },
  rain: (m) => { m.view.env.rainUntil = m.now + 120; m.mark('env'); m.say('Yağmur bir anda boşalıyor, sanki bir şey onu elinden bırakmış gibi.', 'plain'); m.fx({ k: 'thunder' }); return 'yağmur yağdı'; },
  whispers: (m) => {
    m.view.env.whisperUntil = m.now + 60; m.mark('env');
    const p = m.present[0], s = p && m.loot.needed(p.pos);
    if (s) m.marker('whisper', { x: s.prop.x, y: 1, z: s.prop.z, level: s.room.level }, 'İhtiyacın olan bir şey', 60, '#9fb6a8'); else m.say('Duvarlar fısıldıyor, ama henüz işine yarayacak bir şey değil.', 'dread');
    for (const e of m.enemies) if (p) e.hear(p.pos, 0.4); return 'duvarlar konuştu';
  },
  knocking: (m) => { m.director.knock(); return 'biri kapıyı çaldı'; },
  missing: (m, p) => {
    const pool = m.present.filter((q) => q !== p.by || m.solo || m.rng.chance(0.1)), t = pool.length ? m.rng.pick(pool) : m.present[0]; if (!t) return 'kimseyi almadı';
    const r = m.farthestRoom([t]), s = m.standIn(r); if (!s) return 'fikrini değiştirdi';
    t.seated = false; t.hold = null; t.climb = null; if (t.hidden) t.hidden = null; t.move.x = s.x; t.move.z = s.z; t.move.level = s.level; t.move.vx = t.move.vz = 0; t.queue = [];
    m.setLit(r, false); m.fx({ k: 'dragged' }, t.id); m.sound('dragged', { ...t.pos }); if (!m.solo) for (const q of m.everyone) if (q !== t) m.say(`${t.name} nerede?`, 'dread', q.id);
    return `kaybolan: ${t.name}`;
  },
  lockdown: (m) => {
    m.view.env.lockdownUntil = m.now + 35; m.mark('env');
    for (const d of m.view.doors) { m.setDoor(d, false, true); if (!d.lock) { d.lock = 'curse'; d.until = m.view.env.lockdownUntil; } m.doorChanged(d); }
    m.sound('slam'); m.fx({ k: 'shake', amt: 0.6 });
    m.after(35, () => { for (const d of m.view.doors) if (d.lock === 'curse') { d.lock = ''; m.doorChanged(d); } m.say('Mandallar gevşedi.', 'plain'); }); return 'bütün kapılar kilitlendi';
  },
  shifting: (m) => {
    const rooms = m.plan.detachable().filter((r) => !m.everyone.some((p) => m.roomOf(p.pos) === r) && !m.enemies.some((e) => m.roomOf(e) === r));
    for (const r of m.rng.shuffle(rooms)) {
      const moved = m.plan.relocate(r); if (!moved) continue;
      m.removeRoomDoors(moved.dropped); m.loot.refill(r); m.roomsGrew(moved.doors);
      m.sound('room_shift'); m.fx({ k: 'shake', amt: 0.9 }); const d = moved.doors[0]; m.marker('newroom', { x: d.x, y: 1.4, z: d.z, level: r.level }, 'Yer değiştirdi', 45, '#cfe3f2');
      return 'bir oda taşındı';
    }
    m.say('Kabin geriliyor, ama olduğu gibi kalıyor.', 'plain'); return 'hiçbir şey kıpırdamadı';
  },
  still: (m) => { m.view.env.stillUntil = m.now + 60; m.mark('env'); m.say('Hiçbir şey. Bir dakikalığına, gerçekten hiçbir şey.', 'good'); return 'nefesini tuttu'; },
  hour: (m) => { for (const p of m.present) m.table.free(p); m.sound('clock_strike'); m.view.env.hour++; m.mark('env'); m.say('Saat vuruyor. Artık daha geç.', 'dread'); return 'bir saat kayboldu'; },
  // resources
  key: (m) => { m.give('key'); return 'bir anahtar'; },
  battery: (m) => { m.give('battery', 2); return 'iki pil'; },
  medkit: (m) => { m.give('medkit'); return 'bir ilk yardım çantası'; },
  candle: (m) => { m.give('candle', 3); return 'üç mum'; },
  nails: (m) => { m.give('nails', 3); return 'üç çivi'; },
  supplies: (m) => {
    const r = m.farthestRoom(), s = m.standIn(r); if (!s) { m.give('medkit'); return 'küçük bir paket'; }
    m.addProp(r, { kind: 'supply_box', x: s.x, y: 0, z: s.z, rot: 0.2, v: 0, s: 0 }); m.marker('parcel', { x: s.x, y: 0.6, z: s.z, level: s.level }, 'Malzeme paketi', 180); m.sound('thud', s); return 'uzakta bir paket';
  },
  // dangers
  visitor: (m, p) => { m.sound('knock', { x: 4.5, z: 0.2, level: 0 }); m.threats.invite('guest', 'dark'); m.say('Kapının eskiden durduğu yerden üç kibar vuruş.', 'dread'); if (reward(p)) { m.table.free(null); m.goals.truth(p.by); } return 'içeri girdi'; },
  upstairs: (m, p) => { m.threats.invite('crawler', 'glare'); m.sound('vent_crash'); m.say('Havalandırma borusuna bir şey düşüyor ve düşmeye devam ediyor.', 'dread'); if (reward(p)) { m.give('medkit'); m.give('battery', 2); } return 'havalandırmada'; },
  watcher: (m, p) => { m.view.env.watcherUntil = m.now + 75; m.mark('env'); m.say('Kabindeki bütün portreler gözlerini açıyor.', 'dread'); m.sound('choir'); if (reward(p)) m.fx({ k: 'glow', ids: m.loot.closed(true).map((s) => s.prop.id), dur: 75 }); return 'portreler uyandı'; },
  forgotten: (m, p) => {
    m.table.state.seizedUntil = m.now + 40; m.mark('table'); const g = m.threats.invite('guest', 'song', { x: 6.9, z: 4.2, level: 0 }); g?.sit(40); m.say('Boş sandalye boş değil.', 'dread'); m.sound('chair', { x: 6, z: 4.2, level: 0 });
    m.after(41, () => { const t = m.room(1); if (reward(p) && t) m.goals.truth(m.present.find((q) => m.roomOf(q.pos) === t) ?? m.present[0] ?? null); }); return 'yerine oturdu';
  },
  uninvited: (m, p) => { m.threats.invite('imitator', 'unmask'); m.say(m.solo ? 'Kendini içeri girerken duyuyorsun.' : 'İçeri biri giriyor. Oysa hepiniz zaten buradasınız.', 'dread'); if (reward(p) && p.by) { m.table.free(p.by); m.table.free(p.by); } return 'bir kişi fazla'; },
  hungry: (m, p) => {
    m.view.env.hungerUntil = m.now + 60; m.mark('env'); m.sound('growl'); m.say('Döşemeler esniyor. Ev aç.', 'bad'); m.threats.invite('crawler', 'feed');
    if (reward(p)) { const i = m.loot.conjure(); if (i && p.by) m.loot.gain(p.by, i); else m.give('medkit'); } return 'ev acıktı';
  },
  mannequin: (m, p) => { m.sound('thud', m.farthestRoom() && m.standIn(m.farthestRoom()) || undefined); const here = m.threats.invite('mannequin', 'shut'); m.say(here ? 'Bir odada, hiç eşyası olmaması gereken bir köşede biri duruyor.' : 'Üst üste devrilen bir şeylerin sesi. Sonra ayak sesi yok.', 'dread'); if (reward(p)) { m.give('medkit'); m.give('candle', 2); } return 'bir köşede duruyor'; },
  shadow: (m, p) => { m.threats.invite('shadow', 'lit'); m.sound('shadow_drink'); m.say('Lambalardan birinin altında, kimseye ait olmayan bir gölge var.', 'dread'); if (reward(p)) { m.give('battery', 2); m.table.free(p.by); } return 'ışıkları arıyor'; },
  ringing: (m) => { m.threats.ring(); m.say('Evin bir yerinde telefon çalıyor. Bu evde telefon yok.', 'dread'); return 'çalmaya başladı'; },
  // bargains
  blood: (m) => { const who = m.threats.dismiss(); if (who) { m.say(`Bedel kabul edildi. ${who} gitti.`, 'good'); return 'biri geri çağrıldı'; } m.addDread(-28); m.say('Bedel kabul edildi. Duvarlar gevşedi.', 'good'); return 'dehşet azaldı'; },
  lantern: (m, p) => { let n = 0; for (let i = 0; i < 2; i++) { const it = m.loot.conjure(); if (it && p.by) { m.loot.gain(p.by, it); n++; } } if (n < 2) { m.give('medkit'); m.give('key'); m.say('Çantaya bir ilk yardım çantası ve bir anahtar kondu.', 'good'); } return n ? 'arananlar bulundu' : 'küçük bir karşılık'; },
  tithe: (m, p) => { const t = m.goals.nudge(p.by ?? m.everyone[0]); m.say(t, 'good'); return 'bir adım'; },
  // mysteries
  pact: (m) => { m.recruit(); m.say('Kart masadan kalktı ve kimse nereye gittiğini görmedi. Biriniz artık evin tarafında olabilir.', 'dread'); return 'biri evet dedi. Belki'; },
  guestbook: (m) => { let n = 0; for (const e of m.enemies) { if (e.banished) continue; n++; m.marker(`seen${e.id}`, { x: e.x, y: 1.4, z: e.z, level: e.level }, 'Burada biri var', 45, '#d98a6a'); } m.say(n ? `Defterde bu gece için ${n} imza var.` : 'Defterde bu gece için imza yok.', n ? 'dread' : 'good'); m.track = m.now + 45; return n ? `${n} imza` : 'boş sayfa'; },
  lasttea: (m) => { for (const p of m.present) p.hp = Math.min(100, p.hp + 40); m.say('Fincanlar dolu. Kim doldurdu diye sormayın.', 'good'); return 'içiniz ısındı'; },
  keyhole: (m) => { let n = 0; for (const d of m.view.doors) if (['key', 'swollen'].includes(d.lock)) { d.lock = ''; m.doorChanged(d); n++; } m.sound('unlock'); m.say(n ? 'Evin içinde kilitler peş peşe açıldı.' : 'Açılacak kilit kalmamış.', 'plain'); return `${n} kilit açıldı`; },
  silverbell: (m) => {
    m.view.env.lullabyUntil = Math.max(m.view.env.lullabyUntil, m.now + 20); m.mark('env'); m.sound('vote'); m.say('Çan çaldı. Her şey başını kaldırdı ve durdu.', 'dread');
    m.after(20, () => { for (const e of m.enemies) e.hear({ level: 0, x: 5, z: 5.6 }, 0.5); m.say('Çanın sesi bitti. Şimdi geliyorlar.', 'bad'); }); return 'hepsi dinledi';
  },
  photograph: (m, p) => { m.goals.photograph(p.by); return 'bir fotoğraf'; },
  letter: (m, p) => { m.goals.truth(p.by); return 'bir mektup'; },
  secret: (m, p) => { m.goals.truth(p.by); m.goals.truth(p.by); m.director.unsettle(); return 'bir sır'; },
  symbol: (m) => { if (!m.table.grow('secret')) { m.table.free(null); return 'sembol soldu'; } return 'gizli bir oda'; },
  chair: (m) => {
    const st = m.table.state, wrong = m.goals.mystery.choices.filter((n) => n !== m.goals.mystery.name && !st.struck.includes(n)); st.struck.push(...wrong.slice(0, 2));
    if (st.offerName) st.offerName = st.offerName.filter((n) => !st.struck.includes(n)); m.mark('table'); m.say(`Adı hiçbir zaman ${st.struck.join(' ya da ')} olmadı.`, 'good'); return 'iki isim silindi';
  },
  lullaby: (m) => { m.view.env.lullabyUntil = m.now + 40; m.mark('env'); m.addDread(-8); m.sound('lullaby'); m.say('Duvarların içinde bir şey ninniye eşlik ediyor.', 'good'); m.after(40, () => { m.addDread(9); m.sound('stinger'); m.say('Şarkı bitti. Artık uyanık.', 'bad'); for (const e of m.enemies) { const p = m.present[0]; if (p) e.hear(p.pos, 0.2); } }); return 'uyudu'; },
};
