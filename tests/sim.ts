import { Match, type Bus } from '../server/game/match';
import type { Difficulty, DocView, ServerEvents } from '../shared/types';
import { Bot, bots } from './bot';

export interface SimResult { match: Match; seconds: number; events: Record<string, number>; bytes: number }
export function simulate(seed: number, players: number, opts: { difficulty?: Difficulty; limit?: number; /** Seconds each bot idles between jobs. */ dawdle?: number; each?: (m: Match, b: Bot[]) => void } = {}): SimResult {
  const list: Bot[] = [], events: Record<string, number> = {}; let bytes = 0;
  const note = (ev: string, a: unknown[]) => { events[ev] = (events[ev] ?? 0) + 1; bytes += JSON.stringify(a).length; };
  const bus: Bus = {
    all: (ev, ...a) => note(ev, a),
    to: (id, ev, ...a) => { note(ev, a); if (ev === 'doc') { const d = a[0] as DocView; list.find((b) => b.id === id)?.docs.set(d.id, d); } },
  };
  const m = new Match(bus as Bus & ServerEvents, Array.from({ length: players }, (_, i) => ({ id: `u${i}`, name: ['Ada', 'Bo', 'Cy', 'Dee'][i], color: i })), seed, opts.difficulty);
  for (let i = 0; i < players; i++) { const b = new Bot(m, `u${i}`, i); b.dawdle = opts.dawdle ?? 0; list.push(b); } bots.set(m, list);
  const limit = (opts.limit ?? 7200) * 30;
  for (let i = 0; i < limit && !m.ending; i++) { for (const b of list) b.step(); m.tick(); opts.each?.(m, list); }
  return { match: m, seconds: m.now, events, bytes };
}
