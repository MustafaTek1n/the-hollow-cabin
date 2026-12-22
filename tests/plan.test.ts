import { describe, expect, it } from 'vitest';
import { CollisionWorld, footprint } from '../shared/collision';
import { DOOR_W, PLAYER_R, WALL } from '../shared/constants';
import { dirVec } from '../shared/geom';
import { PROPS } from '../shared/props';
import { Rng } from '../shared/rng';
import type { RoomType } from '../shared/types';
import { CabinPlan } from '../server/world/generator';

const GROW: RoomType[] = ['bedroom', 'bathroom', 'basement', 'attic', 'library', 'guest', 'children', 'storage', 'ritual', 'corridor', 'study', 'secret'];

it('always finds room to grow', () => {
  let fail = 0;
  for (let seed = 1; seed <= 1500; seed++) {
    const rng = new Rng(seed), plan = new CabinPlan(rng); plan.start(rng.pick<RoomType>(['bedroom', 'bathroom', 'storage']));
    for (const t of rng.shuffle([...GROW])) if (!plan.autoPlace(t)) fail++;
  }
  expect(fail).toBe(0);
});
function grown(seed: number, count = GROW.length): CabinPlan {
  const rng = new Rng(seed), plan = new CabinPlan(rng), types = rng.shuffle([...GROW]);
  const extra = rng.pick<RoomType>(['bedroom', 'bathroom', 'storage']);
  plan.start(extra);
  for (const t of types.filter((q) => q !== extra).slice(0, count)) expect(plan.autoPlace(t), `${t} placed, seed ${seed}`).not.toBeNull();
  return plan;
}
/** Flood the walkable cells of the whole cabin, doors open, ladders included. */
function flood(plan: CabinPlan) {
  const w = new CollisionWorld(); w.rebuild(plan.rooms, plan.doors, plan.links);
  const S = 0.2, key = (l: number, i: number, j: number) => `${l},${i},${j}`;
  const seen = new Set<string>(), q: [number, number, number][] = [];
  const push = (l: number, x: number, z: number) => {
    const i = Math.round(x / S), j = Math.round(z / S), k = key(l, i, j);
    if (seen.has(k) || !w.clear(l, i * S, j * S, PLAYER_R, true)) return;
    seen.add(k); q.push([l, i, j]);
  };
  push(0, 7.6, 3);
  while (q.length) {
    const [l, i, j] = q.pop()!;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) push(l, (i + a) * S, (j + b) * S);
    for (const k of plan.links) for (const [lv, dir, other, od] of [[k.level, k.dirLower, k.level + 1, k.dirUpper], [k.level + 1, k.dirUpper, k.level, k.dirLower]] as const) {
      const v = dirVec(dir), o = dirVec(od);
      if (l === lv && Math.hypot(i * S - (k.x + v.x * 0.95), j * S - (k.z + v.z * 0.95)) < 0.25)
        for (const [a, b] of [[0, 0], [0.1, 0], [0, 0.1], [-0.1, 0], [0, -0.1]]) push(other, k.x + o.x * 0.95 + a, k.z + o.z * 0.95 + b);
    }
  }
  return { near: (l: number, x: number, z: number, r: number) => {
    const n = Math.ceil(r / S), ci = Math.round(x / S), cj = Math.round(z / S);
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) if (Math.hypot(i, j) * S <= r && seen.has(key(l, ci + i, cj + j))) return true;
    return false;
  } };
}

describe('cabin plan', () => {
  it('never overlaps rooms, and every door joins two touching rooms (400 seeds)', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const p = grown(seed);
      for (const a of p.rooms) for (const b of p.rooms) if (a.id < b.id && a.level === b.level)
        expect(a.x < b.x + b.w && b.x < a.x + a.w && a.z < b.z + b.d && b.z < a.z + a.d).toBe(false);
      for (const d of p.doors) for (const id of [d.a, d.b]) {
        const r = p.room(id), h = DOOR_W / 2;
        expect(r.level).toBe(d.level);
        if (d.axis === 'x') { expect([r.z, r.z + r.d]).toContain(d.z); expect(d.x - h > r.x && d.x + h < r.x + r.w).toBe(true); }
        else { expect([r.x, r.x + r.w]).toContain(d.x); expect(d.z - h > r.z && d.z + h < r.z + r.d).toBe(true); }
      }
      expect(p.reachable(1).size).toBe(p.rooms.length);
    }
  });
  it('is identical for the same seed and different for others', () => {
    expect(JSON.stringify(grown(7).rooms)).toBe(JSON.stringify(grown(7).rooms));
    expect(JSON.stringify(grown(7).rooms)).not.toBe(JSON.stringify(grown(8).rooms));
  });
  it('keeps furniture apart, inside walls and out of doorways', () => {
    const issues = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) for (const r of grown(seed).rooms) {
      const solid = r.props.filter((p) => PROPS[p.kind].solid).map((p) => ({ p, f: footprint(p.kind, p.x, p.z, p.rot) }));
      for (const { p, f } of solid) {
        if (f.x0 < r.x + WALL - 0.02 || f.x1 > r.x + r.w - WALL + 0.02 || f.z0 < r.z + WALL - 0.02 || f.z1 > r.z + r.d - WALL + 0.02) issues.add(`${r.type}: ${p.kind} pokes into a wall`);
        for (const s of r.sockets) {
          const v = dirVec(s.dir), cx = s.x - v.x * 0.6, cz = s.z - v.z * 0.6, hx = v.x ? 0.6 : 0.5, hz = v.z ? 0.6 : 0.5;
          if (f.x0 < cx + hx && f.x1 > cx - hx && f.z0 < cz + hz && f.z1 > cz - hz) issues.add(`${r.type}: ${p.kind} blocks a doorway`);
        }
      }
      for (const a of solid) for (const b of solid) if (a.p.id < b.p.id && a.f.x0 < b.f.x1 - 0.01 && b.f.x0 < a.f.x1 - 0.01 && a.f.z0 < b.f.z1 - 0.01 && b.f.z0 < a.f.z1 - 0.01) issues.add(`${r.type}: ${a.p.kind} overlaps ${b.p.kind}`);
    }
    expect([...issues]).toEqual([]);
  });
  it('lets a player walk to every interactable, doorway and ladder', () => {
    const issues = new Set<string>();
    for (let seed = 1; seed <= 24; seed++) {
      const p = grown(seed), f = flood(p);
      for (const r of p.rooms) {
        for (const q of r.props) if (PROPS[q.kind].act && !f.near(r.level, q.x, q.z, 1.55)) issues.add(`${r.type}: cannot reach ${q.kind}`);
        for (const s of r.sockets) { const v = dirVec(s.dir); if (!f.near(r.level, s.x - v.x * 0.5, s.z - v.z * 0.5, 0.25)) issues.add(`${r.type}: socket ${s.dir} walled off`); }
      }
      for (const l of p.links) for (const [lv, dir] of [[l.level, l.dirLower], [l.level + 1, l.dirUpper]] as const) {
        const v = dirVec(dir); if (!f.near(lv, l.x + v.x * 0.95, l.z + v.z * 0.95, 0.25)) issues.add(`ladder blocked: ${p.room(lv === l.level ? l.lower : l.upper).type}`);
      }
    }
    expect([...issues]).toEqual([]);
  });
  it('relocates a room without orphaning anything', () => {
    let moved = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const p = grown(seed, 7), rooms = p.detachable();
      if (!rooms.length) continue;
      const r = rooms[seed % rooms.length], before = [r.x, r.z], res = p.relocate(r);
      if (!res) continue;
      moved++;
      expect([r.x, r.z]).not.toEqual(before);
      expect(res.doors.length).toBeGreaterThan(0);
      expect(p.reachable(1).size).toBe(p.rooms.length);
      for (const q of p.rooms) for (const s of q.sockets) if (s.door) expect(p.doors.some((d) => d.id === s.door)).toBe(true);
    }
    expect(moved).toBeGreaterThan(20);
  });
});
