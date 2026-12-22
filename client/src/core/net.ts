/** The wire: one socket, a remembered seat, and automatic return after a drop. */
import { io, type Socket } from 'socket.io-client';
import type { ClientEvents, Difficulty, JoinResult, ServerEvents } from '../../../shared/types';

import { progress } from './progress';

interface Seat { code: string; token: string; name: string }
const KEY = 'hollow-cabin.seat';
function readSeat(): Seat | null { try { const s = sessionStorage.getItem(KEY); return s ? (JSON.parse(s) as Seat) : null; } catch (e) { console.warn('Oturum deposu yok; sayfayı yenilersen yerini kaybedersin.', e); return null; } }
function writeSeat(s: Seat | null) { try { if (s) sessionStorage.setItem(KEY, JSON.stringify(s)); else sessionStorage.removeItem(KEY); } catch (e) { console.warn('Yerin kaydedilemedi.', e); } }

export class Net {
  readonly socket: Socket<ServerEvents, ClientEvents>; seat: Seat | null = readSeat(); you = '';
  /** We have a seat and know which one is ours. */
  onSeat: () => void = () => undefined;
  onStatus: (s: 'online' | 'offline' | 'lost') => void = () => undefined;
  constructor() {
    this.socket = io({ transports: ['websocket', 'polling'], reconnectionDelayMax: 3000 });
    this.socket.on('connect', () => { this.onStatus('online'); if (this.seat) this.rejoin(); });
    this.socket.on('disconnect', () => this.onStatus('offline'));
    this.socket.on('connect_error', () => this.onStatus('offline'));
  }
  private rejoin() { const s = this.seat!; this.socket.emit('lobby:join', { name: s.name, code: s.code, token: s.token }, (r) => { if (r.ok) { this.you = r.you; if (r.token !== s.token) this.remember(r, s.name); this.onSeat(); } else { this.forget(); this.onStatus('lost'); } }); }
  private remember(r: JoinResult & { ok: true }, name: string) { this.you = r.you; this.seat = { code: r.code, token: r.token, name }; writeSeat(this.seat); this.onSeat(); }
  private guard(ack: (r: JoinResult) => void): boolean { if (this.socket.connected) return true; ack({ ok: false, error: 'Sunucu yanıt vermiyor. Çalışıyor mu?' }); return false; }
  create(name: string, solo: boolean, difficulty: Difficulty): Promise<JoinResult> { return new Promise((done) => { if (this.guard(done)) this.socket.emit('lobby:create', { name, solo, difficulty, unlocked: progress.ids }, (r) => { if (r.ok) this.remember(r, name); done(r); }); }); }
  join(name: string, code: string): Promise<JoinResult> { return new Promise((done) => { if (this.guard(done)) this.socket.emit('lobby:join', { name, code, unlocked: progress.ids }, (r) => { if (r.ok) this.remember(r, name); done(r); }); }); }
  /** What we have earned may have grown since we sat down. */
  tellUnlocked() { this.socket.emit('lobby:unlocked', progress.ids); }
  leave() { this.socket.emit('lobby:leave'); this.forget(); }
  forget() { this.seat = null; this.you = ''; writeSeat(null); }
}
