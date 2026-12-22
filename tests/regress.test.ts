/** Things that once went wrong at the table, found by playing it badly on purpose. */
import { describe, expect, it } from 'vitest';
import { dist2 } from '../shared/geom';
import { BTN } from '../shared/types';
import { Rng } from '../shared/rng';
import { Layout, TEMPLATES } from '../server/world/templates';
import { CabinPlan } from '../server/world/generator';
import { Match, type Bus } from '../server/game/match';

const quiet: Bus = { all: () => undefined, to: () => undefined };
const night = (n: number, seed = 11) => { const m = new Match(quiet, Array.from({ length: n }, (_, i) => ({ id: `u${i}`, name: `Oyuncu ${i}`, color: i })), seed, 'restless', { rule: '' }); return m; };
const run = (m: Match, s: number, each: () => void = () => undefined) => { for (let i = 0; i < s * 30; i++) { each(); m.tick(); } };
const sit = (m: Match, id: string) => { const p = m.players.get(id)!, c = m.propsOf('chair').find((q) => q.prop.data === id)!; p.move.level = 0; p.move.x = c.prop.x + (c.prop.x - 5) * 0.5; p.move.z = c.prop.z + (c.prop.z - 4.2) * 0.5; m.acts.request(id, c.prop.id); return p; };
const free = (m: Match) => { m.table.state.busyUntil = 0; m.table.state.placement = null; };

describe('votes', () => {
  const asked = (n: number) => { const m = night(n); for (const p of m.everyone) sit(m, p.id); free(m); const p = m.players.get('u0')!, c = m.card('secret'); p.hand.push(c); m.table.state.turn.id = 'u0'; m.table.op('u0', { op: 'play', uid: c.uid }); expect(m.view.table.vote).toBeTruthy(); return { m, p, c, id: m.view.table.vote!.id }; };
  it('a card on the table for a vote cannot be burnt and then played as well', () => { const { m, p, c, id } = asked(2); m.table.op('u0', { op: 'burn', uid: c.uid }); expect(p.hand).toContain(c); m.table.op('u1', { op: 'vote', id, yes: true }); expect(p.hand).not.toContain(c); });
  it('a card that left the hand meanwhile is not played', () => { const { m, p, c, id } = asked(2), n = m.stats.cards; p.hand = p.hand.filter((q) => q !== c); m.table.op('u1', { op: 'vote', id, yes: true }); expect(m.stats.cards).toBe(n); expect(m.view.table.vote).toBeNull(); });
  it('the yes of somebody who has died since is not counted', () => { const { m, id } = asked(4), n = m.stats.cards; m.table.op('u1', { op: 'vote', id, yes: true }); m.kill(m.players.get('u1')!, 'x'); run(m, 1); expect(m.view.table.vote?.yes).toEqual(['u0']); expect(m.stats.cards).toBe(n); });
  it('falls if whoever asked is gone', () => { const { m } = asked(3); m.kill(m.players.get('u0')!, 'x'); run(m, 1); expect(m.view.table.vote).toBeNull(); });
});

describe('the last question', () => {
  it('can be answered once, not with every name at the same time', () => {
    const m = night(1), said: string[] = []; sit(m, 'u0'); free(m); m.goals.speakName = (n: string) => { said.push(n); }; m.table.state.offerName = ['A', 'B', 'C', 'D'];
    for (const name of ['A', 'B', 'C', 'D']) m.table.op('u0', { op: 'name', name }); run(m, 3); expect(said).toEqual(['A']);
  });
  it('the door opens once', () => { const m = night(1); let n = 0; sit(m, 'u0'); free(m); m.goals.openDoor = () => { n++; }; m.table.state.offerDoor = true; m.table.op('u0', { op: 'door' }); m.table.op('u0', { op: 'door' }); run(m, 3); expect(n).toBe(1); });
});

describe('the house\'s game', () => {
  it('pulling the plug loses the hand', () => { const m = night(2), p = sit(m, 'u0'); sit(m, 'u1'); m.view.env.time = 100; free(m); m.table.state.turn.id = 'u0'; m.table.op('u0', { op: 'gamble' }); expect(m.view.table.gamble?.phase).toBe('play'); m.drop(p.id); expect(m.view.table.gamble?.phase).toBe('lost'); });
  it('is not played for nothing', () => { const m = night(1); sit(m, 'u0'); m.view.env.time = 100; free(m); for (const s of m.goals.state.stakes) s.done = true; m.table.op('u0', { op: 'gamble' }); expect(m.view.table.gamble).toBeNull(); });
});

describe('the mannequin', () => {
  it('does not keep anybody off a chair while it stands frozen', () => {
    const m = night(1), p = m.players.get('u0')!, e = m.spawn('mannequin', { x: 7.4, z: 3.8, level: 0 })!; p.move.x = 7.4; p.move.z = 6.8; let q = p.ack; const face = (yaw: number) => () => { m.commands('u0', [{ q: ++q, f: 0, r: 0, b: BTN.light, yaw, pitch: 0 }]); p.hp = 100; };
    let near = 0; run(m, 0.8, () => { face(Math.PI)(); near += Number(p.hunted); }); expect(near).toBeGreaterThan(0); run(m, 0.3, face(0)); expect(dist2(e.x, e.z, p.move.x, p.move.z)).toBeLessThan(4);
    let hunted = 0; run(m, 3, () => { face(0)(); hunted += Number(p.hunted); }); expect(hunted).toBe(0);
  });
});

it('every night can be told from the others', () => { const ends: string[] = []; for (const seed of [3, 4]) { const m = night(1, seed); run(m, 1); m.end('left'); ends.push(m.ending!.night); } expect(new Set(ends).size).toBe(2); });

describe('the house itself', () => {
  it('hangs no lamp in a ladder shaft', () => { for (const [k, t] of Object.entries(TEMPLATES)) { const L = new Layout(t.w, t.d, new Rng(1)); t.build(L); if (L.hatch) for (const l of L.lights) if (l.kind === 'ceiling') expect(Math.hypot(l.x - L.hatch.x, l.z - L.hatch.z), `${k} ${l.x},${l.z}`).toBeGreaterThan(0.95); } });
  it('sends nobody into a gap they cannot be reached in', () => {
    for (let seed = 1; seed < 25; seed++) { const m = night(1, seed); for (const t of ['bedroom', 'library', 'guest', 'storage', 'children', 'attic', 'basement'] as const) m.table.grow(t); for (const d of m.view.doors) d.lock = ''; for (const r of m.view.rooms) for (let i = 0; i < 12; i++) { const s = m.standIn(r); if (s) expect(m.nav.path(s, { x: 7.4, z: 6.6, level: 0 }), `${seed} ${r.type} ${s.x},${s.z}`).toBeTruthy(); } }
  });
  it('leaves no rug lying over a cellar hatch', () => {
    let cellars = 0; for (let seed = 1; seed < 60; seed++) { const plan = new CabinPlan(new Rng(seed)); plan.start('bathroom'); for (const t of ['bedroom', 'guest', 'library', 'basement'] as const) plan.autoPlace(t);
      for (const l of plan.links) { cellars++; const up = plan.rooms.find((r) => r.id === l.upper)!; for (const r of up.props.filter((q) => q.kind.startsWith('rug'))) { const turned = Math.round(r.rot) % 2; expect(Math.abs(r.x - l.x) > (turned ? 0.9 : 1.3) + 0.5 || Math.abs(r.z - l.z) > (turned ? 1.3 : 0.9) + 0.5).toBe(true); } } }
    expect(cellars).toBeGreaterThan(20);
  });
});

describe('the shadow', () => {
  it('gives up on a room it cannot get into and goes for the next', () => {
    let dark = 0; for (const seed of [3, 5, 8, 13]) { const m = night(1, seed); for (const t of ['study', 'bedroom'] as const) m.table.grow(t); const p = m.players.get('u0')!; for (const r of m.view.rooms) m.setLit(r, true); const e = m.spawn('shadow')!; const lit = () => m.view.rooms.filter((r) => r.lit).length, n = lit(); run(m, 70, () => { p.hp = 100; }); dark += Number(lit() < n); void e; }
    expect(dark).toBe(4);
  });
  it('is burnt when the power comes back over it', () => { const m = night(1); m.view.env.power = false; const r = m.view.rooms.find((q) => q.type === 'kitchen')!, s = m.standIn(r)!; m.setLit(r, true); const e = m.spawn('shadow', s)!; e.enrage(null); m.tick(); let burnt = 0; const f = e as unknown as { scorch: () => void }, was = f.scorch.bind(e); f.scorch = () => { burnt++; was(); }; m.director.restorePower(null); expect(burnt).toBeGreaterThan(0); });
});
