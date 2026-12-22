/** Chairs, turns, bargains, the house's own game, the pact, the dead, the new visitors, and the rule of the night. */
import { describe, expect, it } from 'vitest';
import { CollisionWorld } from '../shared/collision';
import { CARDS } from '../shared/cards';
import { TURN_TIME } from '../shared/constants';
import { dirVec, dist2 } from '../shared/geom';
import { Rng } from '../shared/rng';
import { RULE_IDS } from '../shared/rules';
import { BTN } from '../shared/types';
import { opened, UNLOCKS, validUnlocks } from '../shared/unlocks';
import { CabinPlan } from '../server/world/generator';
import { Match, type Bus } from '../server/game/match';
import type { Mannequin } from '../server/ai/mannequin';

const quiet: Bus = { all: () => undefined, to: () => undefined };
const heard: [string, string, unknown][] = [], ears: Bus = { all: (e, ...a) => { heard.push(['*', e, a[0]]); }, to: (id, e, ...a) => { heard.push([id, e, a[0]]); } };
const night = (n: number, opts: { rule?: string; unlocked?: string[] } = {}, seed = 11, bus = quiet) => { const m = new Match(bus, Array.from({ length: n }, (_, i) => ({ id: `u${i}`, name: `Oyuncu ${i}`, color: i })), seed, 'restless', { rule: '', ...opts }); m.view.env.stillUntil = 1e9; return m; };
const run = (m: Match, s: number, each: () => void = () => undefined) => { for (let i = 0; i < s * 30; i++) { each(); m.tick(); } };
const chair = (m: Match, id: string) => m.propsOf('chair').find((c) => c.prop.data === id)!;
const sit = (m: Match, id: string) => { const p = m.players.get(id)!, c = chair(m, id); p.move.level = 0; p.move.x = c.prop.x + (c.prop.x - 5) * 0.5; p.move.z = c.prop.z + (c.prop.z - 4.2) * 0.5; m.acts.request(id, c.prop.id); return p; };
const free = (m: Match) => { m.table.state.busyUntil = 0; m.table.state.placement = null; };

describe('your own chair', () => {
  it('gives everyone one chair, all different, and nobody else may sit in it', () => {
    const m = night(4), c = m.everyone.map((p) => chair(m, p.id).prop.id); expect(new Set(c).size).toBe(4); const p = m.players.get('u0')!, other = chair(m, 'u1'); p.move.x = other.prop.x; p.move.z = other.prop.z; m.acts.request('u0', other.prop.id); expect(p.seated).toBe(false);
    m.acts.request('u0', m.propsOf('card_table')[0].prop.id); expect(p.seated).toBe(false); sit(m, 'u0'); expect(p.seated).toBe(true); expect(dist2(p.move.x, p.move.z, 5, 4.2)).toBeLessThan(1.3); m.table.op('u0', { op: 'leave' }); expect(p.seated).toBe(false); expect(m.world.clear(0, p.move.x, p.move.z, 0.26)).toBe(true);
  });
  it('is out of reach while something is after you, and throws you out if it comes', () => {
    const m = night(2), p = sit(m, 'u0'); const e = m.spawn('guest', { x: 7.6, z: 6.6, level: 0 })!; e.enrage(p); m.tick(); expect(p.hunted).toBe(true); expect(p.seated).toBe(false); sit(m, 'u0'); expect(p.seated).toBe(false); expect(p.meta().hunted).toBe(true);
    m.enemies = []; m.tick(); expect(p.hunted).toBe(false); sit(m, 'u0'); expect(p.seated).toBe(true);
  });
  it('only cards played from the chair count', () => { const m = night(1), p = m.players.get('u0')!, n = p.hand.length; m.table.op('u0', { op: 'play', uid: p.hand[0].uid }); expect(p.hand).toHaveLength(n); });
});

describe('turns', () => {
  it('pass to the next player when a card is played', () => {
    const m = night(3); for (const p of m.everyone) { sit(m, p.id); p.hand = [m.card('rain'), m.card('candle')]; } expect(m.view.table.turn.id).toBe('u0');
    m.table.op('u1', { op: 'play', uid: m.players.get('u1')!.hand[0].uid }); expect(m.players.get('u1')!.hand).toHaveLength(2);
    m.table.op('u0', { op: 'play', uid: m.players.get('u0')!.hand[0].uid }); expect(m.players.get('u0')!.hand).toHaveLength(1); expect(m.view.table.turn.id).toBe('u1');
    free(m); m.table.op('u0', { op: 'play', uid: m.players.get('u0')!.hand[0].uid }); expect(m.players.get('u0')!.hand).toHaveLength(1); m.table.op('u1', { op: 'pass' }); expect(m.view.table.turn.id).toBe('u2'); m.kill(m.players.get('u2')!, 'x'); m.tick(); expect(m.view.table.turn.id).toBe('u0');
  });
  it('do not wait for ever, and never bind somebody playing alone', () => {
    const m = night(2); run(m, TURN_TIME + 41); expect(m.view.table.turn.id).toBe('u1'); run(m, TURN_TIME + 1); expect(m.view.table.turn.id).toBe('u0');
    const s = night(1), p = sit(s, 'u0'); for (let i = 0; i < 3; i++) { const c = s.card('candle'); p.hand = [c]; free(s); s.table.op('u0', { op: 'play', uid: c.uid }); expect(p.hand).toHaveLength(0); }
  });
});

describe('bargains', () => {
  const play = (m: Match, id: string, who = 'u0') => { const p = sit(m, who), c = m.card(id); p.hand.push(c); free(m); m.view.table.turn.id = who; m.table.op(who, { op: 'play', uid: c.uid }); return p; };
  it('take blood and send something away', () => { const m = night(1); m.threats.invite('guest', 'dark'); m.enemies[0].tick = () => undefined; const p = play(m, 'blood'); expect(p.hp).toBe(50); run(m, 3); expect(m.view.goals.threats).toHaveLength(0); });
  it('take the light and give what is needed', () => { const m = night(1), before = JSON.stringify(m.view.inv), p = play(m, 'lantern'); expect(p.battery).toBe(0); run(m, 3); expect(JSON.stringify(m.view.inv)).not.toBe(before); });
  it('take a friend\'s card, or two of your own', () => {
    const m = night(2), o = m.players.get('u1')!, n = o.hand.length; play(m, 'tithe'); expect(o.hand).toHaveLength(n - 1); const s = night(1), p = sit(s, 'u0'); p.hand = [s.card('rain'), s.card('rain'), s.card('key')]; const c = s.card('tithe'); p.hand.push(c); s.table.op('u0', { op: 'play', uid: c.uid }); expect(p.hand).toHaveLength(1);
  });
  it('refuse those who cannot pay', () => { const m = night(1), p = sit(m, 'u0'), c = m.card('blood'); p.hand.push(c); p.hp = 20; m.table.op('u0', { op: 'play', uid: c.uid }); expect(p.hand).toContain(c); expect(p.hp).toBe(20); });
  it('every open task can be moved along a step', () => { for (let seed = 1; seed < 30; seed++) { const m = night(1, {}, seed), p = m.players.get('u0')!; for (let i = 0; i < 12; i++) { expect(m.goals.nudge(p)).toBeTruthy(); m.roomsGrew(); m.tick(); } } });
});

describe('Thirteen', () => {
  const deal = (m: Match) => { const p = sit(m, 'u0'); m.view.env.time = 100; free(m); m.table.op('u0', { op: 'gamble' }); return p; };
  it('is won by coming closer, lost by going over, and ties are the house\'s', () => {
    for (const [mine, house, want] of [[[9, 3], [9, 2], 'won'], [[9, 1], [9, 1], 'lost'], [[2, 2], [9], 'lost'], [[6, 4], [9, 5], 'won']] as const) { const m = night(1); deal(m); const g = m.view.table.gamble!; g.mine = [...mine]; g.house = [...house]; m.table.op('u0', { op: 'stay' }); expect(g.phase, `${mine} ${house}`).toBe(want); }
    const m = night(1); deal(m); const g = m.view.table.gamble!; g.mine = [9, 4 + 0]; g.mine = [6, 6]; let i = 0; while (g.phase === 'play' && i++ < 9) m.table.op('u0', { op: 'hit' }); expect(g.phase).not.toBe('play');
  });
  it('pays with progress and collects with a visitor', () => {
    const w = night(1); deal(w); const a = w.view.table.gamble!; a.mine = [9, 4]; a.house = [9]; w.table.op('u0', { op: 'stay' }); expect(['won', 'lost']).toContain(a.phase); if (a.phase === 'won') { run(w, 6); expect(w.view.table.gamble).toBeNull(); }
    const l = night(1), p = deal(l); l.view.table.gamble!.mine = [1, 1]; l.view.table.gamble!.house = [9, 2]; l.table.op('u0', { op: 'stay' }); run(l, 10, () => { p.hp = 100; }); expect(l.view.goals.threats.length + Number(l.view.env.dread > 15)).toBeGreaterThan(0); expect(l.view.table.gambleAt).toBeGreaterThan(l.now);
  });
  it('is fair enough: a careful player wins between a third and just over half', () => {
    let won = 0; const N = 600, m = night(1); for (let i = 0; i < N; i++) { const p = sit(m, 'u0'); void p; m.table.state.gambleAt = 0; free(m); m.table.state.gamble = null; m.table.op('u0', { op: 'gamble' }); const g = m.view.table.gamble!; while (g.phase === 'play' && g.mine.reduce((a, b) => a + b, 0) < 10) m.table.op('u0', { op: 'hit' }); if (g.phase === 'play') m.table.op('u0', { op: 'stay' }); if (g.phase === 'won') won++; }
    expect(won / N).toBeGreaterThan(0.33); expect(won / N).toBeLessThan(0.55);
  });
});

describe('the pact', () => {
  const turned = (n: number) => { for (let s = 1; s < 60; s++) { const m = night(n, {}, s); m.recruit(); if (m.traitor) return m; } throw new Error('nobody ever agreed'); };
  it('tells only the one it turned', () => {
    heard.length = 0; const m = night(3, {}, 11, ears); for (let i = 0; i < 40 && !m.traitor; i++) m.recruit(); const t = m.traitor!; expect(t).toBeTruthy(); const roles = heard.filter((h) => h[1] === 'role'); expect(roles).toHaveLength(1); expect(roles[0][0]).toBe(t.id);
    expect(JSON.stringify(m.view)).not.toContain('exposed'); expect(m.view.table.pact).toBe(true); for (const p of m.everyone) expect(!!m.role(p)).toBe(p.id === t.id);
  });
  it('sometimes turns nobody, and is never in a deck for one', () => { let none = 0; for (let s = 1; s < 60; s++) { const m = night(2, {}, s); m.recruit(); if (!m.traitor) none++; } expect(none).toBeGreaterThan(8); expect(none).toBeLessThan(45); const m = night(1); m.recruit(); expect(m.traitor).toBeNull(); expect(CARDS.pact.min).toBe(2); });
  it('lets the friend of the house point at somebody, then wait', () => { const m = turned(2), t = m.traitor!, o = m.everyone.find((p) => p.id !== t.id)!; m.view.env.time = t.readyAt + 1; const room = m.roomOf(o.pos)!; room.lit = true; m.betray(t.id); expect(room.lit).toBe(false); room.lit = true; m.betray(t.id); expect(room.lit).toBe(true); m.betray(o.id); expect(room.lit).toBe(true); });
  it('is broken by a right accusation; a wrong one hurts', () => {
    const m = turned(3), t = m.traitor!, [a, b] = m.everyone.filter((p) => p.id !== t.id); sit(m, a.id); m.view.env.time = 200; m.table.op(a.id, { op: 'accuse', id: b.id }); expect(m.view.table.vote?.barred).toBe(b.id); m.table.op(b.id, { op: 'vote', id: m.view.table.vote!.id, yes: false }); m.table.op(t.id, { op: 'vote', id: m.view.table.vote!.id, yes: true }); expect(a.hp).toBe(75); expect(t.exposed).toBe(false);
    m.view.env.time = 400; sit(m, a.id); m.table.op(a.id, { op: 'accuse', id: t.id }); m.table.op(b.id, { op: 'vote', id: m.view.table.vote!.id, yes: true }); expect(t.exposed).toBe(true); expect(a.hp).toBe(75);
  });
  it('wins when somebody else is left inside', () => { const m = turned(2), t = m.traitor!, o = m.everyone.find((p) => p.id !== t.id)!; m.kill(o, 'x'); m.end('left'); expect(m.ending!.traitor).toMatchObject({ won: true, exposed: false }); const w = turned(2); for (const p of w.everyone) p.life = 'escaped'; w.end('dawn'); expect(w.ending!.traitor!.won).toBe(false); });
});

describe('the dead', () => {
  it('walk through doors, move small things, and tire', () => {
    const m = night(2), g = m.players.get('u1')!; m.kill(g, 'x'); expect(g.ghost).toBe(true); const d = m.view.doors.find((q) => q.a === 1 && q.axis === 'x')!; m.setDoor(d, false); g.move.level = 0; g.move.x = d.x; g.move.z = d.z - 1; let q = 0; run(m, 2, () => m.commands('u1', [{ q: ++q, f: 1, r: 0, b: 0, yaw: Math.PI, pitch: 0 }])); expect(g.move.z).toBeGreaterThan(d.z + 0.3); expect(d.open).toBe(false);
    d.lock = ''; g.move.x = d.x; g.move.z = d.z + 0.6; g.battery = 60; m.acts.request('u1', d.id); expect(d.open).toBe(true); m.acts.request('u1', d.id); expect(d.open).toBe(false); m.acts.request('u1', d.id); expect(d.open).toBe(false); run(m, 6); expect(g.battery).toBeGreaterThan(35);
    const s = m.propsOf('switch').find((x) => x.room.type === 'living')!; g.move.x = s.prop.x; g.move.z = s.prop.z - 0.5; g.battery = 100; const lit = s.room.lit; m.acts.request('u1', s.prop.id); expect(s.room.lit).toBe(!lit); m.acts.request('u1', chair(m, 'u1').prop.id); expect(g.seated).toBe(false);
  });
  it('are seen by no creature and cannot play', () => { const m = night(2), g = m.players.get('u1')!, n = m.players.get('u0')!.hand.length; m.kill(g, 'x'); expect(m.present).toHaveLength(1); m.table.op('u1', { op: 'draw' }); expect(g.hand).toHaveLength(0); expect(m.players.get('u0')!.hand).toHaveLength(n); m.shout('u1', 1); });
  it('can call a creature away with a knock', () => { const m = night(2), g = m.players.get('u1')!; m.kill(g, 'x'); let at: unknown = null; const e = m.spawn('crawler', { x: 7, z: 6.6, level: 0 })!; e.hear = (p) => { at = p; }; g.move.x = 2; g.move.z = 6.9; g.battery = 100; m.acts.request('u1', 'knock'); expect(at).toMatchObject({ x: 2 }); expect(g.battery).toBe(60); g.battery = 10; at = null; m.acts.request('u1', 'knock'); expect(at).toBeNull(); });
});

describe('new visitors', () => {
  const still = (m: Match, id: string, yaw: number) => { const p = m.players.get(id)!; let q = p.ack; return () => { m.commands(id, [{ q: ++q, f: 0, r: 0, b: BTN.light, yaw, pitch: 0 }]); p.hp = 100; }; };
  it('the mannequin only moves while nobody looks, and cannot open a door', () => {
    const m = night(1), p = m.players.get('u0')!; p.move.x = 7.4; p.move.z = 6.8; const e = m.threats.invite('mannequin', 'shut', { x: 7.4, z: 1.6, level: 0 })! as Mannequin; const x = e.x, z = e.z; run(m, 3, still(m, 'u0', 0)); expect(dist2(e.x, e.z, x, z)).toBeLessThan(0.05); expect(e.seen).toBe(true); run(m, 1.2, still(m, 'u0', Math.PI)); expect(dist2(e.x, e.z, x, z)).toBeGreaterThan(1);
    const w = night(1), o = w.players.get('u0')!, r = w.view.rooms.find((q) => q.type === 'kitchen')!; for (const d of w.view.doors) w.setDoor(d, false, true); const k = w.spawn('mannequin', { x: r.x + 3, z: r.z + 5, level: 0 })!; o.move.x = 5; o.move.z = 6.6; run(w, 12); expect(w.view.doors.every((d) => !d.open)).toBe(true); expect(w.roomOf(k.pos)).toBe(r);
  });
  it('the mannequin leaves once it is shut in a room', () => {
    const m = night(1), p = m.players.get('u0')!, r = m.view.rooms.find((q) => q.type === 'kitchen')!, s = m.nav.standable(0, r.x + r.w / 2, r.z + r.d / 2)!, e = m.threats.invite('mannequin', 'shut', { ...s, level: 0 })! as Mannequin; p.move.x = 1.4; p.move.z = 2.8; expect(m.view.doors.filter((d) => (d.a === r.id || d.b === r.id) && !d.lock).every((d) => d.open)).toBe(true);
    for (const d of m.view.doors) m.setDoor(d, false, true); run(m, 6); expect(m.view.goals.threats).toHaveLength(1); e.seen = true; run(m, 6); expect(m.view.goals.threats).toHaveLength(0); run(m, 2); expect(m.enemies).toHaveLength(0);
  });
  it('the shadow puts lights out and is burnt when one comes on over it', () => {
    const m = night(1), p = m.players.get('u0')!; p.move.x = 1.4; p.move.z = 2.8; for (const r of m.view.rooms) if (r.type !== 'kitchen') m.setLit(r, false); const k = m.view.rooms.find((q) => q.type === 'kitchen')!, s = m.nav.standable(0, k.x + 1.5, k.z + 5)!, e = m.threats.invite('shadow', 'lit', { ...s, level: 0 })!; run(m, 14); expect(k.lit).toBe(false);
    const t = m.view.goals.threats[0]; expect(t.n).toBe(0); expect(m.roomOf(e.pos)).toBe(k); m.setLit(k, true); m.threats.lit(k); expect(m.view.goals.threats[0].n).toBe(1); m.threats.lit(k); expect(m.view.goals.threats[0].n).toBe(1); run(m, 6); m.threats.lit(m.roomOf(e.pos)!); expect(m.view.goals.threats).toHaveLength(0);
  });
  it('the telephone rings where it can be reached, moves when answered, and stops', () => {
    for (let seed = 1; seed < 25; seed++) {
      const m = night(1, {}, seed), p = m.players.get('u0')!; m.table.grow('library'); m.table.grow('attic'); for (const r of m.view.rooms) r.visited = true; m.threats.ring(); const where: string[] = [];
      for (let i = 0; i < 2; i++) { const f = m.propsOf('telephone'); expect(f, `seed ${seed}`).toHaveLength(1); where.push(f[0].prop.id); const v = dirVec(f[0].prop.rot as 0), at = { level: f[0].room.level, x: f[0].prop.x + v.x * 0.65, z: f[0].prop.z + v.z * 0.65 }; expect(m.world.clear(at.level, at.x, at.z, 0.27, true), `seed ${seed}`).toBe(true); Object.assign(p.move, at); m.acts.request('u0', f[0].prop.id); expect(p.hold).toBeTruthy(); run(m, 12, () => { Object.assign(p.move, i ? {} : {}); }); }
      expect(m.view.goals.threats).toHaveLength(0); expect(m.propsOf('telephone')).toHaveLength(0); expect(where[0]).not.toBe(where[1]);
    }
  });
});

describe('voices', () => { it('carry further the louder they are', () => { const m = night(1), p = m.players.get('u0')!; p.move.x = 1.6; p.move.z = 7.3; let n = 0; const e = m.spawn('crawler', { x: 8.2, z: 2, level: 0 })!; e.hear = () => { n++; }; m.shout('u0', 0.2); expect(n).toBe(0); m.shout('u0', 0.9); expect(n).toBe(1); m.shout('u0', 0.05); expect(n).toBe(1); }); });

describe('the rule of the night', () => {
  it('is one of seven and shapes the night', () => {
    expect(RULE_IDS).toHaveLength(7); const seen = new Set<string>(); for (let s = 1; s < 80; s++) seen.add(new Match(quiet, [{ id: 'u0', name: 'A', color: 0 }], s).view.rule); expect(seen.size).toBe(7);
    const drain = (rule: string) => { const m = night(1, { rule }); let q = 0; run(m, 30, () => m.commands('u0', [{ q: ++q, f: 0, r: 0, b: BTN.light, yaw: 0, pitch: 0 }])); return 100 - m.players.get('u0')!.battery; }; expect(drain('dim') / drain('')).toBeCloseTo(2, 1);
    expect(night(1, { rule: 'hungry' }).view.table.hungerSpan).toBeLessThan(night(1).view.table.hungerSpan * 0.7); expect(night(1, { rule: 'brittle' }).healing).toBe(30);
    const breath = (rule: string) => { const m = night(1, { rule }), p = m.players.get('u0')!; p.move.x = 7.4; p.move.z = 7.2; let q = 0; run(m, 1.2, () => m.commands('u0', [{ q: ++q, f: 1, r: 0, b: BTN.sprint, yaw: 0, pitch: 0 }])); return 1 - p.move.stamina; }; expect(breath('cold')).toBeGreaterThan(breath('') * 1.5);
    const doors = (rule: string) => { const m = night(1, { rule }); m.view.env.stillUntil = 0; m.table.state.hungerAt = 1e9; const d = m.view.doors.find((q) => !q.lock && q.a === 1)!; m.players.get('u0')!.move.x = 1.4; m.players.get('u0')!.move.z = 2.8; m.setDoor(d, true); run(m, 14); return d.open; }; expect(doors('doors')).toBe(false);
    const bulbs = night(1, { rule: 'bulbs' }); bulbs.view.env.stillUntil = 0; bulbs.table.state.hungerAt = 1e9; bulbs.players.get('u0')!.move.x = 1.4; run(bulbs, 60); expect(bulbs.view.rooms.some((r) => r.visited && !r.lit)).toBe(true);
    const loud = (rule: string) => { const m = night(1, { rule }); let n = 0; const e = m.spawn('crawler', { x: 8.2, z: 2, level: 0 })!; e.hear = () => { n++; }; m.noise({ level: 0, x: 1.5, z: 7 }, 6); return n; }; expect(loud('thin')).toBe(1); expect(loud('')).toBe(0);
  });
});

describe('what nights earn', () => {
  it('opens in order and only from the list', () => { expect(opened(0)).toHaveLength(0); expect(opened(3).map((u) => u.id)).toEqual(UNLOCKS.slice(0, 3).map((u) => u.id)); expect(opened(99)).toHaveLength(UNLOCKS.length); expect(validUnlocks(['guestbook', 'door', 7, 'xx'])).toEqual(['guestbook']); expect(validUnlocks('all')).toEqual([]); for (const u of UNLOCKS) if (u.kind === 'card') expect(CARDS[u.id].locked).toBe(true); expect(Object.values(CARDS).filter((c) => c.locked)).toHaveLength(UNLOCKS.filter((u) => u.kind === 'card').length); });
  it('puts earned cards in the deck and portraits on the walls, never unearned ones', () => {
    const deck = (m: Match) => [...(m.table as unknown as { deck: { id: string }[] }).deck, ...m.everyone.flatMap((p) => p.hand)].map((c) => c.id); expect(deck(night(1)).some((id) => CARDS[id].locked)).toBe(false); expect(deck(night(1, { unlocked: ['lasttea'] }))).toContain('lasttea');
    const m = night(1, { unlocked: ['p1', 'p2', 'p3'] }); for (const r of ['guest', 'ritual', 'children', 'bedroom', 'study', 'secret'] as const) m.table.grow(r); expect(m.propsOf('painting').filter((p) => p.prop.v >= 1004).length).toBeGreaterThan(1); for (const id of ['guestbook', 'lasttea', 'keyhole', 'silverbell']) { const p = sit(m, 'u0'), c = m.card(id); p.hand = [c]; free(m); m.table.op('u0', { op: 'play', uid: c.uid }); run(m, 3); expect(m.view.table.history[0].card).toBe(id); }
  });
});

describe('ladders', () => {
  it('leave room to walk round them and never cut a doorway off', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const p = new CabinPlan(new Rng(seed)); p.start('bedroom'); for (const t of ['library', 'guest', 'storage', 'attic', 'basement'] as const) p.autoPlace(t); const w = new CollisionWorld(); w.rebuild(p.rooms, p.doors, p.links);
      for (const l of p.links) for (const r of p.rooms.filter((q) => q.id === l.lower || q.id === l.upper)) {
        const S = 0.1, nx = Math.round(r.w / S), nz = Math.round(r.d / S), ok = (i: number, j: number) => i >= 0 && j >= 0 && i < nx && j < nz && w.clear(r.level, r.x + (i + 0.5) * S, r.z + (j + 0.5) * S, 0.27, true), seen = new Set<number>(), at = (x: number, z: number) => Math.floor((z - r.z) / S) * nx + Math.floor((x - r.x) / S), v = dirVec(l.lower === r.id ? l.dirLower : l.dirUpper), first = at(l.x + v.x * 0.95, l.z + v.z * 0.95), q = [first]; expect(ok(first % nx, Math.floor(first / nx)), `${seed} ${r.type} landing`).toBe(true); seen.add(first);
        while (q.length) { const a = q.pop()!, i = a % nx, j = Math.floor(a / nx); for (const [x, z] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) { const k = z * nx + x; if (!seen.has(k) && ok(x, z)) { seen.add(k); q.push(k); } } }
        for (const s of r.sockets.filter((q) => q.door)) { const d = dirVec(s.dir); expect(seen.has(at(s.x - d.x * 0.4, s.z - d.z * 0.4)), `${seed} ${r.type} door`).toBe(true); }
        let round = 0; for (let a = 0; a < 16; a++) if (seen.has(at(l.x + Math.cos((a / 8) * Math.PI) * 0.75, l.z + Math.sin((a / 8) * Math.PI) * 0.75))) round++; expect(round, `${seed} ${r.type} round`).toBeGreaterThanOrEqual(8);
      }
    }
  });
});
