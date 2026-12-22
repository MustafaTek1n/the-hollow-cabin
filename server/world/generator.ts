/**
 * The cabin's floor plan. Rooms are integer rectangles that touch edge to edge; a door exists where two
 * sockets coincide. Everything is decided here, on the server, from the match seed.
 */
import { footprint } from '../../shared/collision';
import { PROPS } from '../../shared/props';
import { Rng } from '../../shared/rng';
import { dirVec, opposite } from '../../shared/geom';
import type { Candidate, Dir, DoorState, LinkState, RoomState, RoomType, Socket } from '../../shared/types';
import { Layout, TEMPLATES, type LSpot, type Side } from './templates';

interface Rect { x: number; z: number; w: number; d: number }
const SIDE_DIR: Record<Side, Dir> = { s: 0, e: 1, n: 2, w: 3 };
const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.z < b.z + b.d && b.z < a.z + a.d;

/** Rotate a local point of a w x d room by `rot` quarter turns, keeping the room in positive space. */
export function rotPoint(x: number, z: number, w: number, d: number, rot: Dir): { x: number; z: number } {
  switch (rot) {
    case 0: return { x, z };
    case 1: return { x: z, z: w - x };
    case 2: return { x: w - x, z: d - z };
    case 3: return { x: d - z, z: x };
  }
}
const sidePoint = (side: Side, at: number, w: number, d: number) =>
  side === 'n' ? { x: at, z: 0 } : side === 's' ? { x: at, z: d } : side === 'w' ? { x: 0, z: at } : { x: w, z: at };

interface Fit { host: RoomState; socket: Socket | null; type: RoomType; rot: Dir; x: number; z: number; level: number; loops: number; open: number }

/** Things that only lie on the floor, and how much of it they cover. */
const FLAT: Record<string, [number, number]> = { rug: [2.6, 1.8], rug_round: [2.4, 2.4], debris: [1, 1], papers: [0.8, 0.8] };
export class CabinPlan {
  rooms: RoomState[] = []; doors: DoorState[] = []; links: LinkState[] = [];
  docSpots = new Map<number, LSpot[]>();
  private nextRoom = 1; private nextId = 1;
  constructor(readonly rng: Rng) {}

  uid(prefix: string): string { return prefix + this.nextId++; }
  room(id: number): RoomState {
    const r = this.rooms.find((q) => q.id === id);
    if (!r) throw new Error(`No room ${id}`);
    return r;
  }

  private sockets(type: RoomType, rot: Dir): { x: number; z: number; dir: Dir }[] {
    const t = TEMPLATES[type];
    return t.sockets.map(([side, at]) => {
      const p = sidePoint(side, at, t.w, t.d), q = rotPoint(p.x, p.z, t.w, t.d, rot);
      return { ...q, dir: ((SIDE_DIR[side] + rot) % 4) as Dir };
    });
  }
  private free(rect: Rect, level: number, except?: number): boolean {
    return !this.rooms.some((r) => r.level === level && r.id !== except && overlap(r, rect));
  }

  private fits(type: RoomType): Fit[] {
    const t = TEMPLATES[type], out: Fit[] = [];
    const vertical = type === 'basement' || type === 'attic';
    if (vertical) {
      const L = new Layout(t.w, t.d, new Rng(1)); t.build(L);
      const level = t.levels[0];
      for (const host of this.rooms) {
        if (host.level !== 0 || !host.hatch || this.links.some((l) => l.lower === host.id || l.upper === host.id)) continue;
        for (const rot of [0, 1, 2, 3] as Dir[]) {
          const p = rotPoint(L.hatch!.x, L.hatch!.z, t.w, t.d, rot);
          const rect = { x: host.hatch.x - p.x, z: host.hatch.z - p.z, w: rot % 2 ? t.d : t.w, d: rot % 2 ? t.w : t.d };
          if (this.free(rect, level)) out.push({ host, socket: null, type, rot, x: rect.x, z: rect.z, level, loops: 0, open: 9 });
        }
      }
      return out;
    }
    for (const host of this.rooms) {
      if (!t.levels.includes(host.level)) continue;
      for (const s of host.sockets) {
        if (s.door) continue;
        for (const rot of [0, 1, 2, 3] as Dir[]) {
          const socks = this.sockets(type, rot);
          for (const q of socks) {
            if (q.dir !== opposite(s.dir)) continue;
            const rect = { x: s.x - q.x, z: s.z - q.z, w: rot % 2 ? t.d : t.w, d: rot % 2 ? t.w : t.d };
            if (!this.free(rect, host.level)) continue;
            let loops = -1;
            for (const e of socks) if (this.matching(rect.x + e.x, rect.z + e.z, e.dir, host.level)) loops++;
            out.push({ host, socket: s, type, rot, x: rect.x, z: rect.z, level: host.level, loops, open: this.openness(rect, socks, host.level) });
          }
        }
      }
    }
    return out;
  }
  /** How many doorways would still have room to grow behind them if `rect` were built. */
  private openness(rect: Rect, socks: { x: number; z: number; dir: Dir }[], level: number): number {
    const roomy = (x: number, z: number, dir: Dir) => {
      const v = dirVec(dir), c = 4; // an 8 m probe square directly outside the doorway
      const probe = { x: x + v.x * c - c, z: z + v.z * c - c, w: c * 2, d: c * 2 };
      return !overlap(probe, rect) && this.free(probe, level);
    };
    let n = socks.filter((q) => roomy(rect.x + q.x, rect.z + q.z, q.dir)).length;
    for (const r of this.rooms) if (r.level === level) for (const s of r.sockets) if (!s.door && roomy(s.x, s.z, s.dir)) n++;
    return n;
  }
  private matching(x: number, z: number, dir: Dir, level: number): { room: RoomState; socket: Socket } | null {
    for (const room of this.rooms) if (room.level === level)
      for (const socket of room.sockets) if (!socket.door && socket.x === x && socket.z === z && socket.dir === opposite(dir)) return { room, socket };
    return null;
  }

  /** Last resort: a short passage that reaches past whatever is in the way. */
  private bridge(): boolean {
    const f = this.fits('passage').sort((a, b) => b.open - a.open)[0];
    if (!f) return false;
    const room = this.build('passage', f.level, f.x, f.z, f.rot);
    this.rooms.push(room); this.connect(room);
    return true;
  }
  private soft = new Set<string>();
  /** Forget breaches nobody used, and brick up any window a used one cut through. */
  private settle(): void {
    if (!this.soft.size) return;
    for (const r of this.rooms) {
      r.sockets = r.sockets.filter((s) => s.door || !this.soft.has(s.id));
      r.windows = r.windows.filter((w) => !r.sockets.some((s) => this.soft.has(s.id) && Math.hypot(s.x - w.x, s.z - w.z) < 1.3));
    }
    this.soft.clear();
  }
  /** Every prepared doorway is boxed in: the cabin opens new ones wherever a wall has clear floor on it. */
  private breach(levels: number[]): void {
    for (const r of this.rooms) {
      if (!levels.includes(r.level) || r.type === 'corridor' || r.type === 'study' || r.type === 'secret') continue;
      for (const dir of [0, 1, 2, 3] as Dir[]) {
        const v = dirVec(dir), len = v.x ? r.d : r.w;
        for (let at = 1.5; at <= len - 1.5; at++) {
          const x = v.x ? (v.x > 0 ? r.x + r.w : r.x) : r.x + at, z = v.x ? r.z + at : v.z > 0 ? r.z + r.d : r.z;
          const near = (o: { x: number; z: number }, m: number) => Math.abs(o.x - x) < m && Math.abs(o.z - z) < m;
          if (r.sockets.some((s) => near(s, 0.9) || (near(s, 1.6) && !this.soft.has(s.id)))) continue;
          const cx = x - v.x * 0.6, cz = z - v.z * 0.6, hx = v.x ? 0.6 : 0.62, hz = v.z ? 0.6 : 0.62;
          const blocked = r.props.some((p) => {
            const def = PROPS[p.kind], f = footprint(p.kind, p.x, p.z, p.rot);
            return (def.solid || def.act || p.kind === 'vent') && f.x0 < cx + hx && f.x1 > cx - hx && f.z0 < cz + hz && f.z1 > cz - hz;
          }) || (r.hatch && Math.abs(r.hatch.x - cx) < 1.1 && Math.abs(r.hatch.z - cz) < 1.1);
          if (!blocked) { const id = this.uid('s'); this.soft.add(id); r.sockets.push({ id, x, z, dir, door: null }); }
        }
      }
    }
  }

  private pending = new Map<number, Fit>();
  /** Offer up to `max` distinct boarded doorways the room could grow behind. */
  candidates(type: RoomType, max = 6): Candidate[] {
    this.pending.clear();
    this.settle();
    const score = (f: Fit) => Math.min(f.open, 5) + f.loops * 1.5;
    const groups = new Map<string, Fit[]>();
    let fits = this.fits(type);
    if (!fits.length) { this.breach(TEMPLATES[type].levels); fits = this.fits(type); }
    for (let i = 0; !fits.length && i < 5 && type !== 'passage'; i++) { if (!this.bridge()) break; fits = this.fits(type); }
    for (const f of fits) {
      const k = f.socket ? f.socket.id : `h${f.host.id}`;
      const g = groups.get(k); if (g) g.push(f); else groups.set(k, [f]);
    }
    const best = [...groups.values()].map((g) => { this.rng.shuffle(g); g.sort((a, b) => score(b) - score(a)); return g[0]; });
    // Never offer a spot that would strangle later growth while healthier ones exist.
    const healthy = best.filter((f) => f.open >= 3), pool = healthy.length ? healthy : best.sort((a, b) => b.open - a.open).slice(0, 1);
    this.rng.shuffle(pool).sort((a, b) => b.loops - a.loops);
    return pool.slice(0, max).map((f, i) => {
      this.pending.set(i, f);
      const t = TEMPLATES[type];
      return {
        id: i, room: f.host.id, x: f.x, z: f.z, w: f.rot % 2 ? t.d : t.w, d: f.rot % 2 ? t.w : t.d, level: f.level,
        dx: f.socket ? f.socket.x : f.host.hatch!.x, dz: f.socket ? f.socket.z : f.host.hatch!.z, loops: f.loops,
      };
    });
  }
  commit(option: number): { room: RoomState; doors: DoorState[]; link: LinkState | null } {
    const f = this.pending.get(option);
    if (!f) throw new Error(`Unknown placement option ${option}`);
    this.pending.clear();
    const room = this.build(f.type, f.level, f.x, f.z, f.rot);
    this.rooms.push(room);
    let link: LinkState | null = null;
    if (!f.socket) {
      const hostIsLower = f.level > f.host.level;
      const lower = hostIsLower ? f.host : room, upper = hostIsLower ? room : f.host;
      link = { id: this.uid('l'), lower: lower.id, upper: upper.id, level: lower.level, x: f.host.hatch!.x, z: f.host.hatch!.z, dirLower: lower.hatch!.dir, dirUpper: upper.hatch!.dir };
      this.links.push(link); const { x, z } = link; // nothing soft is left hanging over the hole
      upper.props = upper.props.filter((p) => { const flat = FLAT[p.kind]; if (!flat) return true; const [w, d] = Math.round(p.rot) % 2 ? [flat[1], flat[0]] : flat; return Math.abs(p.x - x) > w / 2 + 0.55 || Math.abs(p.z - z) > d / 2 + 0.55; });
    }
    const doors = this.connect(room);
    if (f.socket && !doors.length) throw new Error('Room committed without a door');
    this.settle();
    return { room, doors, link };
  }
  /** Grow without asking anyone. Returns null only if the plan is truly boxed in. */
  autoPlace(type: RoomType) {
    const c = this.candidates(type);
    return c.length ? this.commit(this.rng.pick(c).id) : null;
  }

  private connect(room: RoomState): DoorState[] {
    const made: DoorState[] = [];
    for (const s of room.sockets) {
      if (s.door) continue;
      const m = this.matchingExcept(s, room);
      if (!m) continue;
      const door: DoorState = {
        id: this.uid('d'), a: m.room.id, b: room.id, level: room.level, x: s.x, z: s.z, axis: s.dir % 2 ? 'z' : 'x',
        open: false, lock: TEMPLATES[room.type].lock ?? TEMPLATES[m.room.type].lock ?? '', until: 0,
      };
      s.door = m.socket.door = door.id;
      this.doors.push(door); made.push(door);
    }
    return made;
  }
  private matchingExcept(s: Socket, room: RoomState) {
    for (const r of this.rooms) if (r !== room && r.level === room.level)
      for (const q of r.sockets) if (!q.door && q.x === s.x && q.z === s.z && q.dir === opposite(s.dir)) return { room: r, socket: q };
    return null;
  }

  private build(type: RoomType, level: number, ox: number, oz: number, rot: Dir): RoomState {
    const t = TEMPLATES[type], L = new Layout(t.w, t.d, this.rng);
    t.build(L);
    const P = (x: number, z: number) => { const q = rotPoint(x, z, t.w, t.d, rot); return { x: ox + q.x, z: oz + q.z }; };
    const room: RoomState = {
      id: this.nextRoom++, type, level, x: ox, z: oz, w: rot % 2 ? t.d : t.w, d: rot % 2 ? t.w : t.d, rot,
      props: L.props.map((p) => ({ id: this.uid('p'), kind: p.kind, ...P(p.x, p.z), y: p.y, rot: (p.rot + rot) % 4, v: p.v, s: p.s, ...(p.data ? { data: p.data } : {}) })),
      lights: L.lights.map((l) => ({ id: this.uid('i'), kind: l.kind, ...P(l.x, l.z), y: l.y, electric: l.electric })),
      sockets: this.sockets(type, rot).map((s) => ({ id: this.uid('s'), x: ox + s.x, z: oz + s.z, dir: s.dir, door: null })),
      windows: L.windows.map((w) => { const s = sidePoint(w.side, w.at, t.w, t.d); return { ...P(s.x, s.z), dir: ((SIDE_DIR[w.side] + rot) % 4) as Dir, w: w.w }; }),
      hatch: L.hatch ? { ...P(L.hatch.x, L.hatch.z), dir: ((L.hatch.dir + rot) % 4) as Dir } : null,
      lit: true, visited: false,
    };
    this.docSpots.set(room.id, L.docs.map((s) => ({ ...P(s.x, s.z), y: s.y, rot: s.rot + rot })));
    return room;
  }

  start(extra: RoomType): void {
    this.rooms.push(this.build('living', 0, 0, 0, 0));
    for (const t of ['hall', 'kitchen', extra] as RoomType[]) if (!this.autoPlace(t)) throw new Error(`Could not place starting room ${t}`);
    this.rooms[0].visited = true;
  }

  /** Rooms that could be lifted out without cutting anything else off. */
  detachable(): RoomState[] {
    return this.rooms.filter((r) => {
      if (['living', 'hall', 'basement', 'attic', 'study', 'secret'].includes(r.type) || r.level !== 0) return false;
      if (this.links.some((l) => l.lower === r.id || l.upper === r.id)) return false;
      const rest = this.rooms.filter((q) => q !== r);
      return this.reachable(rest[0].id, r.id).size === rest.length;
    });
  }
  /** Slide a detached room to a different doorway, keeping its furniture as the players left it. */
  relocate(room: RoomState): { doors: DoorState[]; dropped: string[] } | null {
    const old = new Set(room.sockets.map((s) => s.door).filter((d): d is string => !!d));
    const options: { dx: number; dz: number }[] = [];
    for (const host of this.rooms) {
      if (host === room || host.level !== room.level) continue;
      for (const s of host.sockets) {
        if (s.door) continue;
        for (const q of room.sockets) {
          if (q.dir !== opposite(s.dir)) continue;
          const dx = s.x - q.x, dz = s.z - q.z;
          if ((dx || dz) && this.free({ x: room.x + dx, z: room.z + dz, w: room.w, d: room.d }, room.level, room.id)) options.push({ dx, dz });
        }
      }
    }
    if (!options.length) return null;
    const { dx, dz } = this.rng.pick(options);
    for (const r of this.rooms) for (const s of r.sockets) if (s.door && old.has(s.door)) s.door = null;
    this.doors = this.doors.filter((d) => !old.has(d.id));
    for (const g of [[room], room.props, room.lights, room.sockets, room.windows, this.docSpots.get(room.id) ?? []] as { x: number; z: number }[][])
      for (const o of g) { o.x += dx; o.z += dz; }
    if (room.hatch) { room.hatch.x += dx; room.hatch.z += dz; }
    return { doors: this.connect(room), dropped: [...old] };
  }

  /** Room ids reachable on foot, ignoring locks. */
  reachable(from: number, without?: number): Set<number> {
    const seen = new Set([from]), q = [from];
    while (q.length) {
      const c = q.pop()!;
      const next = [
        ...this.doors.filter((d) => d.a === c || d.b === c).map((d) => (d.a === c ? d.b : d.a)),
        ...this.links.filter((l) => l.lower === c || l.upper === c).map((l) => (l.lower === c ? l.upper : l.lower)),
      ];
      for (const n of next) if (n !== without && !seen.has(n)) { seen.add(n); q.push(n); }
    }
    return seen;
  }
}
