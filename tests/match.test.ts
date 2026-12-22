import { describe, expect, it } from 'vitest';
import { CARDS } from '../shared/cards';
import { SPRINT } from '../shared/constants';
import { dist2 } from '../shared/geom';
import { Rng } from '../shared/rng';
import { BTN, type ServerEvents } from '../shared/types';
import { EFFECTS } from '../server/game/cardplay';
import { buildMystery } from '../server/game/lore';
import { Match, type Bus } from '../server/game/match';
import { simulate } from './sim';

const mute: Bus = { all: () => undefined, to: () => undefined };
const fresh = (n = 2, seed = 5, bus: Bus = mute) => new Match(bus, Array.from({ length: n }, (_, i) => ({ id: `u${i}`, name: `P${i}`, color: i })), seed);
const run = (m: Match, s: number) => { for (let i = 0; i < s * 30 && !m.ending; i++) m.tick(); };
const calm = (m: Match) => { m.view.env.stillUntil = 1e9; };
const cmd = (q: number, f: number, yaw: number, b = 0) => ({ q, f, r: 0, b, yaw, pitch: 0 });

describe('whole matches, played by bots through the public API', () => {
  it('reaches an ending for 1, 2, 3 and 4 players, and most groups that play well escape', () => {
    const endings: string[] = [];
    for (const n of [1, 2, 3, 4]) for (let s = 1; s <= 4; s++) { const r = simulate(s * 131 + n, n); expect(r.match.ending, `seed ${s * 131 + n}, ${n} players`).not.toBeNull(); endings.push(r.match.ending!.id); }
    expect(endings.filter((e) => e === 'dawn' || e === 'chair' || e === 'left').length).toBeGreaterThan(9);
  }, 120_000);
  it('is deterministic for a seed', () => {
    const a = simulate(4242, 2, { limit: 200 }).match, b = simulate(4242, 2, { limit: 200 }).match;
    expect(JSON.stringify(a.view)).toBe(JSON.stringify(b.view));
  });
  it('keeps enemies inside the cabin and out of the furniture', () => {
    let seen = 0;
    simulate(77 * 6, 4, { limit: 500, each: (m) => { for (const e of m.enemies) if (!e.travelling && !(e.kind === 'crawler' && e.anim === 'vent')) { seen++; expect(m.world.clear(e.level, e.x, e.z, 0.14, true), `${e.kind} ${e.state} at ${e.x},${e.z}`).toBe(true); } } });
    expect(seen).toBeGreaterThan(1000);
  });
});

describe('cards', () => {
  it('each non-room card has its own effect, and no two leave the same mark', () => {
    const ids = Object.values(CARDS).filter((c) => !c.room).map((c) => c.id);
    expect(Object.keys(EFFECTS).sort()).toEqual([...ids].sort());
    const marks = new Map<string, string>();
    for (const id of ids) {
      const fx: unknown[] = [], m = fresh(3, 11, { all: (ev, ...a) => { if (ev === 'fx') fx.push(...(a[0] as unknown[])); }, to: () => undefined });
      calm(m); m.tick(); fx.length = 0;
      const before = JSON.stringify([m.view, m.docs.length, m.enemies.length]);
      EFFECTS[id](m, { by: m.players.get('u0')!, house: false }); m.tick();
      const after = JSON.stringify([m.view, m.docs.length, m.enemies.length]);
      expect(after === before && !fx.length, `${id} did nothing`).toBe(false);
      const key = JSON.stringify([m.view.inv, { ...m.view.env, time: 0 }, m.enemies.map((e) => e.kind + e.state), m.view.markers.map((k) => k.id), m.docs.map((d) => d.id), m.view.table.struck, m.view.table.seizedUntil, m.view.rooms.length, fx.filter((f) => (f as { k: string }).k === 'msg'), m.everyone.map((p) => [p.hand.length, p.move.x])]);
      expect(marks.get(key), `${id} and ${marks.get(key)} are identical`).toBeUndefined(); marks.set(key, id);
    }
  });
  it('playing a room card opens the room where the player chose', () => {
    const m = fresh(2); calm(m); const p = m.players.get('u0')!, card = m.card('library'); p.hand = [card]; p.move.x = 6.4; p.move.z = 5.6; p.seated = true;
    m.table.op('u0', { op: 'play', uid: card.uid }); expect(p.hand).toHaveLength(0); run(m, 3);
    const pl = m.view.table.placement!; expect(pl.options.length).toBeGreaterThan(1);
    m.table.op('u1', { op: 'place', option: pl.options[0].id }); expect(m.view.table.placement).not.toBeNull(); // not theirs to place
    const o = pl.options[1]; m.table.op('u0', { op: 'place', option: o.id });
    const r = m.view.rooms.find((q) => q.type === 'library')!; expect([r.x, r.z]).toEqual([o.x, o.z]);
  });
  it('group cards wait for a majority', () => {
    const m = fresh(3); calm(m); const p = m.players.get('u0')!, c = m.card('secret'); p.hand = [c]; p.seated = true;
    m.table.op('u0', { op: 'play', uid: c.uid }); const v = m.view.table.vote!; expect(v.need).toBe(2); expect(p.hand).toHaveLength(1);
    m.table.op('u1', { op: 'vote', id: v.id, yes: false }); m.table.op('u2', { op: 'vote', id: v.id, yes: false }); expect(m.view.table.vote).toBeNull(); expect(p.hand).toHaveLength(1);
    m.table.op('u0', { op: 'play', uid: c.uid }); m.table.op('u1', { op: 'vote', id: m.view.table.vote!.id, yes: true }); expect(p.hand).toHaveLength(0);
  });
  it('the house plays when nobody does', () => {
    const m = fresh(2); m.view.env.dread = 0; run(m, m.view.table.hungerAt + 4); expect(m.view.table.history[0]?.by).toBe('Ev');
  });
  it('names are always uniquely deducible from five truths', () => {
    for (let s = 1; s < 300; s++) { const q = buildMystery(new Rng(s)); expect(q.choices).toContain(q.name); expect(q.truths).toHaveLength(7); }
  });
});

describe('authority', () => {
  it('ignores speed hacks: a flood of commands buys no extra distance', () => {
    const m = fresh(1); calm(m); const p = m.players.get('u0')!; p.move.x = 7.8; p.move.z = 1.2; let q = 0; const x0 = p.move.x, z0 = p.move.z;
    let worst = 0;
    for (let i = 0; i < 90; i++) { m.commands('u0', Array.from({ length: 10 }, () => cmd(++q, 99, 0.0 + (i % 40 < 20 ? 0 : Math.PI), BTN.sprint))); const a = [p.move.x, p.move.z]; m.tick(); worst = Math.max(worst, dist2(a[0], a[1], p.move.x, p.move.z)); }
    expect(worst).toBeLessThanOrEqual((SPRINT / 30) * 9.01); // the largest burst the lag allowance permits
    expect(dist2(x0, z0, p.move.x, p.move.z)).toBeLessThan(SPRINT * 3 * 1.4);
  });
  it('refuses to touch things out of reach, through hands, or while down', () => {
    const m = fresh(2); calm(m); const far = m.loot.closed().find((s) => s.room.type === 'kitchen')!;
    m.acts.request('u0', far.prop.id); run(m, 4); expect(far.prop.s).toBe(0);
    const p = m.players.get('u0')!, table = m.propsOf('card_table')[0]; m.hurt(p, 200, 'cabin'); m.acts.request('u0', table.prop.id); expect(p.seated).toBe(false);
    m.table.op('u1', { op: 'draw' }); expect(m.players.get('u1')!.hand).toHaveLength(3); // not sitting down
  });
  it('a player cannot play a card from another hand', () => {
    const m = fresh(2); calm(m); const [a, b] = m.everyone; a.seated = true; const n = b.hand.length; m.table.op('u0', { op: 'play', uid: b.hand[0].uid }); expect(b.hand).toHaveLength(n); expect(m.stats.cards).toBe(0);
  });
  it('walls, furniture and closed doors stop players', () => {
    const m = fresh(1); calm(m); const p = m.players.get('u0')!, r = new Rng(3); let q = 0, yaw = 0;
    for (let i = 0; i < 6000; i++) { if (i % 25 === 0) yaw = r.range(-3.1, 3.1); m.commands('u0', [cmd(++q, 1, yaw, BTN.sprint)]); m.tick(); expect(m.world.clear(p.move.level, p.move.x, p.move.z, 0.2)).toBe(true); }
    expect(m.roomOf(p.pos)?.type).toBe('living'); // every door is still shut
  });
});

describe('cooperation, death and return', () => {
  it('the boiler needs both ends worked at once', () => {
    let m: Match | null = null; for (let s = 1; s < 40 && !m; s++) { const k = fresh(2, s); if (k.goals.stake('boiler')) m = k; }
    calm(m!); m!.table.grow('basement'); const [a, b] = m!.everyone, L = m!.propsOf('flue_lever')[0], B = m!.propsOf('boiler')[0];
    const stand = (p: typeof a, o: typeof L) => { const s = m!.nav.standable(o.room.level, o.prop.x, o.prop.z)!; p.move.x = s.x; p.move.z = s.z; p.move.level = o.room.level; };
    stand(b, B); m!.acts.request('u1', B.prop.id); run(m!, 4); expect(m!.view.env.boilerProgress).toBe(0);
    stand(a, L); m!.acts.request('u0', L.prop.id); run(m!, 14); expect(m!.goals.stake('boiler')!.done).toBe(true); expect(m!.goals.won).toBe(1); expect(m!.goals.seals).toBe(0);
  });
  it('a teammate can revive the fallen; bleeding out returns their cards to the deck', () => {
    const m = fresh(2); calm(m); const [a, b] = m.everyone; b.move.x = a.move.x + 0.8; b.move.z = a.move.z; m.hurt(b, 500, 'cabin'); expect(b.life).toBe('down');
    m.acts.request('u0', 'u1'); run(m, 6); expect(b.life).toBe('alive'); expect(m.stats.revives).toBe(1);
    const cards = b.hand.length, deck = m.view.table.deck; m.hurt(b, 500, 'cabin'); run(m, 62); expect(b.life).toBe('dead'); expect(m.view.table.deck).toBe(deck + cards);
  });
  it('a dropped player keeps their seat, and rejoining delivers the whole state', () => {
    const got: string[] = [], m = fresh(2, 5, { all: () => undefined, to: (id: string, ev: string) => { if (ev !== "snap") got.push(id + ev); } } as Bus); calm(m); run(m, 2); m.drop('u1'); run(m, 10); expect(m.players.get('u1')!.life).toBe('alive');
    got.length = 0; m.rejoin('u1'); expect(got).toContain('u1full'); expect(m.players.get('u1')!.present).toBe(true);
    m.drop('u1'); run(m, 95); expect(m.players.get('u1')!.life).toBe('dead');
  });
  it('some may leave without the others', () => {
    const m = fresh(2); calm(m); m.goals.openDoor(); const a = m.players.get('u0')!, d = m.propsOf('exit_door')[0]; a.move.x = d.prop.x; a.move.z = d.prop.z + 0.6; m.acts.request('u0', d.prop.id); run(m, 2); expect(a.life).toBe('escaped'); run(m, 100); expect(m.ending?.id).toBe('left');
  });
  it('hiding works unless you were seen going in', () => {
    const m = fresh(1, 9); calm(m); const p = m.players.get('u0')!, w = m.propsOf('wardrobe')[0]; expect(w).toBeTruthy(); const s = m.nav.standable(w.room.level, w.prop.x, w.prop.z)!; p.move.x = s.x; p.move.z = s.z;
    m.acts.request('u0', w.prop.id); expect(p.hidden).toBe(w.prop.id); m.acts.request('u0', w.prop.id); expect(p.hidden).toBeNull(); expect(dist2(p.move.x, p.move.z, s.x, s.z)).toBeLessThan(0.01);
  });
});
export type { ServerEvents };
