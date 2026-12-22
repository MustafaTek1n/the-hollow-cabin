import { describe, expect, it } from 'vitest';
import { Match } from '../server/game/match';
import { TASKS } from '../shared/constants';
import { BTN } from '../shared/types';
import { simulate } from './sim';

const bus = { all: () => undefined, to: () => undefined } as never;
const night = (n = 1) => { const m = new Match(bus, Array.from({ length: n }, (_, i) => ({ id: `u${i}`, name: `P${i}`, color: i })), 4242, 'restless'); m.view.env.stillUntil = 0; return m; };
const run = (m: Match, s: number, each?: () => void) => { for (let i = 0; i < s * 30 && !m.ending; i++) { each?.(); m.tick(); } };
const play = (m: Match, id: string) => { const p = m.everyone[0]; p.seated = true; const c = m.card(id); p.hand.push(c); m.table.state.busyUntil = 0; m.table.op(p.id, { op: 'play', uid: c.uid }); p.seated = false; run(m, 2.5); };

describe('creatures', () => {
  it('never come unless a card or a wrong answer lets them in', () => {
    const m = night(); m.view.env.dread = 70;
    run(m, 400, () => { m.view.env.dread = 70; m.view.env.lastCallEnd = 0; m.table.state.hungerAt = m.now + 100; }); expect(m.enemies).toHaveLength(0);
  });
  it('do not tire of waiting: nothing leaves before its terms are met', () => {
    for (const [card, kind] of [['visitor', 'guest'], ['upstairs', 'crawler'], ['uninvited', 'imitator'], ['hungry', 'crawler']] as const) {
      const m = night(), p = m.everyone[0]; play(m, card); expect(m.enemies[0]?.kind, card).toBe(kind); expect(m.view.goals.threats).toHaveLength(1);
      run(m, 300, () => { p.hp = 100; p.battery = 0; m.view.env.dread = 20; m.table.state.hungerAt = m.now + 100; m.director['nextEvent'] = m.now + 50; }); expect(m.enemies, card).toHaveLength(1);
    }
  });
  it('the Tall Guest goes when every light is out', () => {
    const m = night(); play(m, 'visitor'); const t = () => m.view.goals.threats[0]; expect(t().task).toBe('dark');
    for (const r of m.view.rooms) r.visited = true; run(m, 0.5); expect(t().need).toBeGreaterThan(2);
    const lit = m.view.rooms.filter((r) => r.lit); for (const r of lit.slice(1)) m.setLit(r, false); run(m, 0.5); expect(m.enemies).toHaveLength(1);
    m.setLit(lit[0], false); run(m, 3); expect(m.enemies).toHaveLength(0); expect(m.view.goals.threats).toHaveLength(0);
  });
  it('the Forgotten Guest goes when its song has been heard', () => {
    const m = night(), p = m.everyone[0]; play(m, 'forgotten'); expect(m.view.goals.threats[0].task).toBe('song'); const g = m.propsOf('gramophone')[0]; p.move.x = g.prop.x - 1; p.move.z = g.prop.z + 1;
    m.patch(g.room, g.prop, { s: 1 }); m.director.gramophone(g.room, g.prop); run(m, 10, () => (p.hp = 100)); expect(m.enemies).toHaveLength(1); run(m, 14, () => (p.hp = 100)); expect(m.enemies).toHaveLength(0);
  });
  it('the Crawler goes after a beam has been held in its eyes often enough', () => {
    const m = night(), p = m.everyone[0]; play(m, 'upstairs'); const e = m.enemies[0]; let q = 0;
    for (let i = 0; i < 2; i++) { expect(m.enemies).toHaveLength(1); e.state = 'stalk'; e.level = 0; run(m, 2, () => { e.x = p.move.x; e.z = p.move.z - 3; p.hp = 100; m.commands(p.id, [{ q: ++q, f: 0, r: 0, b: BTN.light, yaw: 0, pitch: 0 }]); }); }
    run(m, 3); expect(m.enemies).toHaveLength(0);
  });
  it('a hungry house takes its Crawler back when it is fed', () => {
    const m = night(), p = m.everyone[0]; play(m, 'hungry'); expect(m.view.goals.threats[0].task).toBe('feed'); p.seated = true; p.hand = [m.card('rain'), m.card('candle'), m.card('nails')];
    for (let i = 0; i < 2; i++) m.table.op(p.id, { op: 'burn', uid: p.hand[0].uid }); run(m, 3); expect(m.enemies).toHaveLength(0);
  });
  it('every task but the last is answered with a danger card, and the house says so first', () => {
    const m = night(), p = m.everyone[0], [a, b] = m.view.goals.stakes; m.goals.complete(a.id, 'x'); run(m, 8); expect(m.enemies).toHaveLength(0); run(m, 14, () => (p.hp = 100)); expect(m.view.goals.threats).toHaveLength(1); expect(m.view.table.history[0].by).toBe('Ev');
    m.goals.complete(b.id, 'x'); run(m, 60, () => (p.hp = 100)); expect(m.view.goals.threats).toHaveLength(2); expect(m.view.goals.act).toBe(2);
    for (let i = 0; i < 9 && m.goals.won < TASKS; i++) { const s = m.view.goals.stakes.find((q) => !q.done); if (s) m.goals.complete(s.id, 'x'); if (m.goals.won < TASKS) run(m, 40, () => { p.hp = 100; m.view.env.dread = 10; }); }
    expect(m.goals.seals).toBe(3); const n = m.view.goals.threats.length; run(m, 30, () => { p.hp = 100; m.table.state.hungerAt = m.now + 100; }); expect(m.view.goals.threats.length).toBeLessThanOrEqual(n);
  });
  it('a second card of the same kind does not bring a twin', () => { const m = night(); play(m, 'visitor'); play(m, 'forgotten'); expect(m.enemies).toHaveLength(1); expect(m.view.goals.threats).toHaveLength(1); });
  it('can be sent away by players who know how', () => {
    let came = 0, left = 0; for (let i = 0; i < 6; i++) { let before = 0; simulate(900 + i, 1 + (i % 4), { each: (m) => { const n = m.view.goals.threats.length; if (m.view.env.exitOpen) return; if (n > before) came += n - before; if (n < before) left += before - n; before = n; } }); }
    expect(came).toBeGreaterThan(3); expect(left / came).toBeGreaterThan(0.5);
  });
});
