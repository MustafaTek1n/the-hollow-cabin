/** What this browser has earned over its nights. Kept here only; the server is told which cards and portraits may join a cabin. */
import { opened, UNLOCKS, type Unlock } from '../../../shared/unlocks';
import type { Ending } from '../../../shared/types';

const KEY = 'hollow-cabin.nights';
interface Saved { points: number; nights: number; won: number; /** The last night counted. */ last: string }
function read(): Saved { try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>, n = (v: unknown) => (typeof v === 'number' && v >= 0 ? Math.floor(v) : 0); return { points: n(s.points), nights: n(s.nights), won: n(s.won), last: typeof s.last === 'string' ? s.last : '' }; } catch (e) { console.warn('Geçmiş geceler okunamadı.', e); return { points: 0, nights: 0, won: 0, last: '' }; } }

class Progress {
  value = read();
  get ids(): string[] { return opened(this.value.points).map((u) => u.id); }
  get list(): { u: Unlock; open: boolean }[] { return UNLOCKS.map((u, i) => ({ u, open: i < this.value.points })); }
  /** A night counts once it was really played. Leaving it alive opens twice as much. Returns what is new. */
  finish(e: Ending, you: string): Unlock[] {
    if (e.night === this.value.last || (e.stats.time < 240 && !e.stats.seals)) return []; const t = e.traitor, me = e.fates.find((f) => f.id === you), won = t?.id === you && !t.exposed ? t.won : e.id === 'chair' || !!me?.out, before = this.value.points;
    this.value = { points: Math.min(UNLOCKS.length, before + (won ? 2 : 1)), nights: this.value.nights + 1, won: this.value.won + (won ? 1 : 0), last: e.night };
    try { localStorage.setItem(KEY, JSON.stringify(this.value)); } catch (err) { console.warn('Bu gece kaydedilemedi.', err); }
    return UNLOCKS.slice(before, this.value.points);
  }
}
export const progress = new Progress();
