/** Private sessions: codes, seats, readiness, reconnection, and one Match at a time. */
import { randomBytes, randomInt } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import { DT, MAX_PLAYERS, RECONNECT_GRACE } from '../shared/constants';
import { RULE_IDS } from '../shared/rules';
import type { ClientEvents, Difficulty, JoinResult, LobbyState, ServerEvents } from '../shared/types';
import { Match, type Bus } from './game/match';

export type IO = Server<ClientEvents, ServerEvents>;
export type Sock = Socket<ClientEvents, ServerEvents>;
interface Seat { unlocked: string[]; id: string; token: string; name: string; color: number; ready: boolean; socket: Sock | null; goneAt: number }

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const cleanName = (n: unknown): string => (typeof n === 'string' ? n.replace(/[\p{C}<>]/gu, '').trim().slice(0, 16) : '') || 'Yabancı';

export class Lobby {
  seats: Seat[] = []; phase: LobbyState['phase'] = 'lobby'; difficulty: Difficulty = 'restless'; match: Match | null = null;
  private timer: NodeJS.Timeout | null = null; private last = 0; private carry = 0; emptySince = Date.now();
  constructor(readonly code: string, private onEmpty: (l: Lobby) => void) {}

  private get bus(): Bus {
    return {
      all: (ev, ...a) => { for (const s of this.seats) s.socket?.emit(ev, ...(a as never)); },
      to: (id, ev, ...a) => { this.seats.find((s) => s.id === id)?.socket?.emit(ev, ...(a as never)); },
    };
  }
  state(): LobbyState {
    return {
      code: this.code, phase: this.phase, difficulty: this.difficulty,
      players: this.seats.map((s, i) => ({ id: s.id, name: s.name, color: s.color, ready: s.ready, host: i === 0, connected: !!s.socket })),
    };
  }
  sync() { this.bus.all('lobby', this.state()); }
  isHost(id: string) { return this.seats[0]?.id === id; }

  /** The rule of the last night dealt here, so the next is a different one. */
  private rule = '';
  join(socket: Sock, name: string, token?: string, unlocked: string[] = []): JoinResult {
    const back = token ? this.seats.find((s) => s.token === token) : undefined;
    if (back) {
      if (back.socket && back.socket !== socket) { back.socket.emit('kicked', 'Bu sandalyeye başka bir sekmeden oturuldu.'); back.socket.disconnect(true); }
      back.socket = socket; back.goneAt = 0; this.emptySince = 0;
      this.sync(); if (this.match && this.phase === 'playing') this.match.rejoin(back.id); else if (this.match?.ending) socket.emit('over', this.match.ending);
      return { ok: true, code: this.code, you: back.id, token: back.token };
    }
    if (this.phase !== 'lobby') return { ok: false, error: 'Bu masada oyun sürüyor. Elin bitmesini bekle.' };
    if (this.seats.length >= MAX_PLAYERS) return { ok: false, error: 'Dört sandalye de dolu.' };
    const used = new Set(this.seats.map((s) => s.color)), color = [0, 1, 2, 3].find((c) => !used.has(c)) ?? 0;
    let unique = name; for (let i = 2; this.seats.some((s) => s.name === unique); i++) unique = `${name.slice(0, 13)} ${i}`;
    const seat: Seat = { id: `u${randomBytes(4).toString('hex')}`, token: randomBytes(16).toString('hex'), unlocked, name: unique, color, ready: false, socket, goneAt: 0 };
    this.seats.push(seat); this.emptySince = 0; this.sync();
    return { ok: true, code: this.code, you: seat.id, token: seat.token };
  }
  /** The connection dropped. During a match the seat is held; in the lobby it is held briefly for a page reload. */
  dropped(id: string) {
    const s = this.seats.find((q) => q.id === id); if (!s) return;
    s.socket = null; s.goneAt = Date.now(); s.ready = false;
    if (this.phase === 'playing') this.match?.drop(id);
    this.promote(); this.sync(); this.checkEmpty();
  }
  leave(id: string) {
    const i = this.seats.findIndex((q) => q.id === id); if (i < 0) return;
    if (this.phase === 'playing') this.match?.leave(id);
    this.seats.splice(i, 1); this.promote(); this.sync(); this.checkEmpty();
  }
  kick(by: string, id: string) {
    if (!this.isHost(by) || by === id) return;
    const s = this.seats.find((q) => q.id === id); if (!s) return;
    s.socket?.emit('kicked', 'Masayı kuran kişi seni dışarı aldı.'); this.leave(id);
  }
  /** The host must be somebody who is here. */
  private promote() { const i = this.seats.findIndex((s) => s.socket); if (i > 0) this.seats.unshift(...this.seats.splice(i, 1)); }
  private checkEmpty() { if (!this.seats.some((s) => s.socket)) { this.emptySince ||= Date.now(); if (!this.seats.length) this.close(); } }
  sweep(now: number) {
    if (this.phase !== 'playing') for (const s of [...this.seats]) if (!s.socket && now - s.goneAt > 20_000) this.leave(s.id);
    if (this.emptySince && now - this.emptySince > RECONNECT_GRACE * 1000) this.close();
  }
  private close() { this.stop(); this.onEmpty(this); }

  start(by: string): { ok: boolean; error?: string } {
    if (!this.isHost(by)) return { ok: false, error: 'Kartları yalnızca masayı kuran dağıtabilir.' };
    if (this.phase !== 'lobby') return { ok: false, error: 'Oyun zaten başladı.' };
    const here = this.seats.filter((s) => s.socket);
    if (here.some((s, i) => i > 0 && !s.ready)) return { ok: false, error: 'Herkes hazır değil.' };
    this.seats = here;
    const seed = Number(process.env.HOLLOW_SEED) || randomInt(1, 2 ** 31);
    this.match = new Match(this.bus, here.map((s) => ({ id: s.id, name: s.name, color: s.color })), seed, this.difficulty, { rule: process.env.HOLLOW_RULE ?? this.nextRule(), unlocked: [...new Set(here.flatMap((s) => s.unlocked))] });
    this.phase = 'playing'; this.sync();
    for (const p of this.match.players.values()) this.match.full(p);
    this.last = performance.now(); this.carry = 0;
    this.timer = setInterval(() => this.pump(), 1000 * DT / 2);
    console.log(`[${this.code}] match started: seed ${seed}, ${here.length} player(s), ${this.difficulty}`);
    return { ok: true };
  }
  private nextRule() { const left = RULE_IDS.filter((r) => r !== this.rule); return (this.rule = left[randomInt(left.length)]); }
  private pump() {
    const m = this.match; if (!m) return;
    const now = performance.now(); this.carry = Math.min(this.carry + (now - this.last) / 1000, 0.25); this.last = now;
    if (!this.seats.some((s) => s.socket)) { this.carry = 0; return; } // nobody is here: the night waits
    try { while (this.carry >= DT && !m.ending) { m.tick(); this.carry -= DT; } }
    catch (err) { console.error(`[${this.code}] simulation error at t=${m.now.toFixed(1)} seed=${m.seed}`, err); this.stop(); this.phase = 'lobby'; this.match = null; for (const s of this.seats) s.ready = false; this.bus.all('chat', { from: '', color: -1, text: 'Sunucuda bir hata oldu ve oyun iptal edildi. Lobiye döndünüz.', system: true }); this.sync(); return; }
    if (m.ending) { this.stop(); this.phase = 'ended'; for (const s of this.seats) s.ready = false; console.log(`[${this.code}] ended: ${m.ending.id} after ${m.ending.stats.time}s`); this.sync(); }
  }
  private stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
  /** Back to the lobby with the same group, ready for another night. */
  again(by: string) { if (this.phase === 'ended' && this.isHost(by)) { this.phase = 'lobby'; this.match = null; this.seats = this.seats.filter((s) => s.socket); this.sync(); } }
}

export class Lobbies {
  private all = new Map<string, Lobby>();
  constructor() { setInterval(() => { const now = Date.now(); for (const l of [...this.all.values()]) l.sweep(now); }, 5000).unref(); }
  create(): Lobby {
    let code: string; do code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); while (this.all.has(code));
    const l = new Lobby(code, (q) => this.all.delete(q.code)); this.all.set(code, l); return l;
  }
  find(code: unknown): Lobby | undefined { return typeof code === 'string' ? this.all.get(code.trim().toUpperCase()) : undefined; }
  get size() { return this.all.size; }
}
