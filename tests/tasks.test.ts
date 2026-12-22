import { describe, expect, it } from 'vitest';
import { hourClues } from '../server/game/lore';
import { Match } from '../server/game/match';
import { STAKE_ROOM } from '../server/game/objectives';
import { propPrompt } from '../shared/prompts';
import { Rng } from '../shared/rng';
import { BTN, type DocView, type PropState, type RoomState, type StakeId } from '../shared/types';

const quiet = { all: () => undefined, to: () => undefined } as never;
/** A calm night whose first hand holds this task. */
const night = (id: StakeId, n = 1) => {
  for (let s = 1; s < 900; s++) {
    const m = new Match(quiet, Array.from({ length: n }, (_, i) => ({ id: `u${i}`, name: `P${i}`, color: i })), s, 'restless'); if (!m.goals.tonight.includes(id)) continue;
    while (!m.goals.stake(id)) { for (const q of [...m.view.goals.stakes]) if (!q.done) m.goals.complete(q.id, 'x'); m.goals['nextHand'](); }
    m['timers'] = []; m.enemies = []; m.view.env.stillUntil = 1e9; const room = STAKE_ROOM[id]; if (room) m.table.grow(room); m.tick(); return m;
  }
  throw new Error(id);
};
let q = 0;
const run = (m: Match, s: number, each?: () => void) => { for (let i = 0; i < s * 30 && !m.ending; i++) { each?.(); m.view.env.dread = 10; m.tick(); } };
const look = (m: Match, id: string, yaw: number, f = 0, light = true) => m.commands(id, [{ q: ++q, f, r: 0, b: light ? BTN.light : 0, yaw, pitch: 0 }]);
const stand = (m: Match, o: { room: RoomState; prop: PropState }, i = 0) => { const p = m.everyone[i], s = m.nav.standable(o.room.level, o.prop.x, o.prop.z)!; p.move.x = s.x; p.move.z = s.z; p.move.level = o.room.level; p.move.vx = p.move.vz = 0; };
const use = (m: Match, o: { room: RoomState; prop: PropState }, s = 2.5) => { stand(m, o); m.acts.request('u0', o.prop.id); run(m, s); };

describe('a night', () => {
  it('deals seven different tasks out of nine in three hands, and never the hard ones first', () => {
    const seen = new Set<string>();
    for (let s = 1; s < 60; s++) { const m = new Match(quiet, [{ id: 'u0', name: 'A', color: 0 }], s, 'restless'), t = m.goals.tonight; expect(new Set(t).size).toBe(7); expect(m.view.goals.stakes.map((k) => k.id)).toEqual(t.slice(0, 2)); for (const k of t.slice(0, 2)) expect(['ritual', 'mirror', 'walk']).not.toContain(k); t.forEach((k) => seen.add(k)); }
    expect(seen.size).toBe(9);
  });
  it('breaks a seal per hand, deals the next one, and offers the door after the third', () => {
    const m = night('dolls'); m.view.env.stillUntil = 0; const start = m.goals.seals; expect(start).toBeLessThan(3);
    for (let hand = m.view.goals.act; hand <= 3; hand++) { expect(m.view.goals.act).toBe(hand); expect(m.view.table.offerDoor).toBe(false); for (const s of [...m.view.goals.stakes]) if (!s.done) m.goals.complete(s.id, 'x'); expect(m.goals.seals).toBe(hand); run(m, 30, () => { m.everyone[0].hp = 100; m.enemies = []; }); }
    expect(m.view.table.offerDoor).toBe(true); expect(m.propsOf('exit_door')[0].prop.s).toBe(3);
  });
  it('leaves a task alone until it has been dealt', () => {
    const m = new Match(quiet, [{ id: 'u0', name: 'A', color: 0 }], 3, 'restless'); m.view.goals.stakes = []; m.table.grow('ritual'); const a = m.propsOf('altar')[0]; expect(propPrompt(m.view, a.room, a.prop, m.everyone[0].meta())?.blocked).toBe('Henüz sırası gelmedi');
  });
});

describe('the clocks', () => {
  it('three testimonies always name one hour, and no two are enough', () => {
    for (let h = 1; h <= 12; h++) for (let s = 1; s < 25; s++) { const c = hourClues(h, new Rng(s * 100 + h)); expect(new Set(c).size).toBe(3); expect(c.join(' ')).not.toMatch(/undefined|(^|[^n] )birden önce/); }
  });
  it('are set in one room and struck in the other; a wrong hour is only loud', () => {
    const m = night('clock'), set = m.propsOf('clock').find((c) => c.room.type === 'living')!, strike = m.propsOf('clock').find((c) => c.room.type === 'hall')!, s = m.goals.stake('clock')!;
    const papers = m.view.rooms.flatMap((r) => r.props).filter((p) => m.loot.hasNeeded(p.id)); expect(papers.length).toBeGreaterThanOrEqual(3);
    const wrong = (m.goals.hour % 12) + 1; while ((set.prop.s || 12) !== wrong) use(m, set, 0.6); use(m, strike, 2.4); expect(s.done).toBe(false);
    while ((set.prop.s || 12) !== m.goals.hour) use(m, set, 0.6); use(m, strike, 2.4); expect(s.done).toBe(true);
  });
});

describe('the portraits', () => {
  it('hang where a night begins, and turn only in the order on the list', () => {
    const docs: DocView[] = [], m = night('portraits'); m.bus.to = ((_: string, ev: string, d: DocView) => { if (ev === 'doc') docs.push(d); }) as never;
    const all = m.propsOf('painting'), four = all.filter((p) => p.prop.v % 8 < 4); expect(four.map((p) => p.prop.v % 8).sort()).toEqual([0, 1, 2, 3]); expect(four.every((p) => ['living', 'hall'].includes(p.room.type))).toBe(true);
    const list = m.propsOf('doc').find((d) => d.prop.data === "Iris'in Listesi"); if (list) { use(m, list, 0.3); expect(docs.some((d) => d.id === 'order')).toBe(true); }
    const s = m.goals.stake('portraits')!, by = (k: number) => four.find((p) => p.prop.v % 8 === m.goals.order[k])!;
    for (const p of four) { use(m, p, 0.2); expect(p.prop.data).toContain('portresi'); }
    use(m, by(0), 1.6); expect(s.step).toBe(1); use(m, by(2), 1.6); expect(s.step).toBe(0); expect(four.every((p) => !p.prop.s)).toBe(true);
    for (const k of [0, 1, 2, 3]) use(m, by(k), 1.6); expect(s.done).toBe(true);
  });
});

describe('the vigil', () => {
  it('gives four candles, wants four rooms at once, and never leaves you without', () => {
    const m = night('vigil'), s = m.goals.stake('vigil')!, guest = m.view.rooms.find((r) => r.type === 'guest')!, p = m.everyone[0]; m.view.inv.candle = 0;
    const at = (r: RoomState) => { const c = m.nav.standable(r.level, r.x + r.w / 2, r.z + r.d / 2)!; p.move.x = c.x; p.move.z = c.z; p.move.level = r.level; }; at(guest); run(m, 1); expect(m.view.inv.candle).toBe(4);
    m.view.inv.candle = 1; run(m, 30); expect(m.view.markers.some((k) => k.id === 'candles')).toBe(true); m.view.inv.candle = 4;
    const rooms = m.view.rooms.filter((r) => r !== guest && ['living', 'hall', 'kitchen'].includes(r.type)); for (const r of rooms) { at(r); m.acts.useItem('u0', 'candle'); } run(m, 1); expect(s.step).toBe(3); expect(s.done).toBe(false);
    at(guest); m.acts.useItem('u0', 'candle'); run(m, 1); expect(s.done).toBe(true);
  });
});

describe('the mirror', () => {
  it('needs darkness and an unbroken stare', () => {
    const m = night('mirror'), s = m.goals.stake('mirror')!, g = m.propsOf('mirror').find((c) => c.room.type === 'bedroom')!, p = m.everyone[0]; stand(m, g);
    const yaw = () => Math.atan2(-(g.prop.x - p.move.x), -(g.prop.z - p.move.z)); run(m, 5, () => look(m, 'u0', yaw(), 0, true)); expect(s.live).toBe(0);
    m.setLit(g.room, false); run(m, 5, () => look(m, 'u0', yaw(), 0, true)); expect(s.live).toBe(0); run(m, 10, () => look(m, 'u0', yaw(), 0, false)); const half = s.live; expect(half).toBeGreaterThan(0.2);
    run(m, 5, () => look(m, 'u0', yaw() + Math.PI, 0, false)); expect(s.live).toBeLessThan(half); run(m, 40, () => look(m, 'u0', yaw(), 0, false)); expect(s.done).toBe(true);
  });
});

describe('the long hall', () => {
  const walk = (n: number, turn: boolean) => {
    const m = night('walk', n), s = m.goals.stake('walk')!, r = m.view.rooms.find((c) => c.type === 'corridor')!, p = m.everyone[0], along = r.w > r.d; p.move.level = r.level; p.move.x = along ? r.x + 1 : r.x + r.w / 2; p.move.z = along ? r.z + r.d / 2 : r.z + 1; const yaw = along ? -Math.PI / 2 : Math.PI; let peak = 0;
    if (n > 1) { const o = m.everyone[1]; o.move.level = r.level; o.move.x = r.x + r.w / 2; o.move.z = r.z + r.d / 2; }
    run(m, 14, () => { peak = Math.max(peak, s.live); look(m, 'u0', turn && peak > 0.4 ? yaw + Math.PI : yaw, turn && peak > 0.4 ? 0 : 1); }); return { s, peak };
  };
  it('ends for whoever walks it alone without looking back', () => { expect(walk(1, false).s.done).toBe(true); });
  it('starts over when they turn round', () => { const w = walk(1, true); expect(w.peak).toBeGreaterThan(0.4); expect(w.s.done).toBe(false); expect(w.s.live).toBe(0); });
  it('does not count company', () => { expect(walk(2, false).peak).toBe(0); });
});
