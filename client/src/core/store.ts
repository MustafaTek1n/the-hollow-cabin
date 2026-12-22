/** Client copy of the match. Structural state arrives as patches; motion arrives as snapshots and is replayed slightly in the past. */
import { wrapPi } from '../../../shared/geom';
import type { CardInst, Delta, DocView, EnemySnap, FullState, GameView, PlayerSnap, PropPatch, PropState, Role, RoomState, Snap, DoorState } from '../../../shared/types';

export interface StoreEvents {
  full(v: GameView): void; room(r: RoomState): void; door(d: DoorState): void; dropDoor(id: string): void; links(): void;
  prop(p: PropPatch): void; addProp(room: number, p: PropState): void; dropProp(room: number, id: string): void; structure(): void; slices(d: Delta): void;
}
const DELAY = 0.14;

export class Store {
  view: GameView | null = null; hand: CardInst[] = []; docs: DocView[] = []; you = ''; /** Only set for whoever the house has turned. */ role: Role | null = null;
  private snaps: Snap[] = []; private offset = 0; private synced = false; private rate = 0;
  constructor(private ev: StoreEvents) {}
  get me() { return this.view?.players.find((p) => p.id === this.you) ?? null; }
  get latest() { return this.snaps.at(-1) ?? null; }

  full(s: FullState) { this.view = s.view; this.hand = s.hand; this.docs = s.docs; this.you = s.you; this.role = s.role; this.snaps = []; this.synced = false; this.clock(s.now); this.ev.full(s.view); }
  private clock(serverNow: number) { const o = serverNow - performance.now() / 1000; if (!this.synced || Math.abs(o - this.offset) > 0.5) { this.offset = o; this.synced = true; } else this.offset += (o - this.offset) * 0.04; }
  /** Match time as the server sees it now, estimated. */
  get now() { return performance.now() / 1000 + this.offset; }

  delta(d: Delta) {
    const v = this.view; if (!v) return;
    for (const r of d.rooms ?? []) { const i = v.rooms.findIndex((q) => q.id === r.id); if (i >= 0) v.rooms[i] = r; else v.rooms.push(r); }
    for (const id of d.dropDoors ?? []) { v.doors = v.doors.filter((q) => q.id !== id); this.ev.dropDoor(id); }
    if (d.links) { v.links = d.links; this.ev.links(); }
    for (const k of d.doors ?? []) { const i = v.doors.findIndex((q) => q.id === k.id); if (i >= 0) v.doors[i] = k; else v.doors.push(k); this.ev.door(k); }
    for (const r of d.rooms ?? []) this.ev.room(r);
    const room = (id: number) => v.rooms.find((r) => r.id === id);
    for (const p of d.props ?? []) { const q = room(p.room)?.props.find((x) => x.id === p.id); if (!q) continue; const { room: _r, id: _i, ...change } = p; Object.assign(q, change); this.ev.prop(p); }
    for (const a of d.addProps ?? []) { const r = room(a.room); if (r && !r.props.some((x) => x.id === a.prop.id)) { r.props.push(a.prop); this.ev.addProp(a.room, a.prop); } }
    for (const a of d.dropProps ?? []) { const r = room(a.room); if (r) { r.props = r.props.filter((x) => x.id !== a.id); this.ev.dropProp(a.room, a.id); } }
    for (const [id, lit] of d.lit ?? []) { const r = room(id); if (r) r.lit = lit; }
    if (d.table) v.table = d.table; if (d.inv) v.inv = d.inv; if (d.goals) v.goals = d.goals; if (d.env) v.env = d.env; if (d.players) v.players = d.players; if (d.markers) v.markers = d.markers;
    if (d.rooms || d.doors || d.dropDoors || d.links || d.props || d.addProps || d.dropProps) this.ev.structure();
    this.ev.slices(d);
  }
  snap(s: Snap) { this.clock(s.t); this.snaps.push(s); if (this.snaps.length > 24) this.snaps.shift(); this.rate++; if (this.view) this.view.env.time = s.t; }

  /** Everyone else, interpolated between the two snapshots that straddle the display time. */
  sample(): { players: Map<string, PlayerSnap>; enemies: Map<number, EnemySnap> } {
    const players = new Map<string, PlayerSnap>(), enemies = new Map<number, EnemySnap>(), t = this.now - DELAY; let i = this.snaps.length - 1; while (i > 0 && this.snaps[i].t > t) i--;
    const a = this.snaps[i], b = this.snaps[i + 1] ?? a; if (!a || !b) return { players, enemies }; const k = b === a ? 0 : Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))), m = (p: number, q: number) => p + (q - p) * k;
    for (const q of b.p) { const p = a.p.find((x) => x[0] === q[0]); if (!p || Math.hypot(p[1] - q[1], p[3] - q[3]) > 2) { players.set(q[0], q); continue; } players.set(q[0], [q[0], m(p[1], q[1]), m(p[2], q[2]), m(p[3], q[3]), p[4] + wrapPi(q[4] - p[4]) * k, m(p[5], q[5]), q[6], q[7]]); }
    for (const q of b.e) { const p = a.e.find((x) => x[0] === q[0]); if (!p || Math.hypot(p[2] - q[2], p[4] - q[4]) > 2.5) { enemies.set(q[0], q); continue; } enemies.set(q[0], [q[0], q[1], m(p[2], q[2]), m(p[3], q[3]), m(p[4], q[4]), p[5] + wrapPi(q[5] - p[5]) * k, q[6], m(p[7], q[7]), q[8], m(p[9], q[9]), q[10]]); }
    return { players, enemies };
  }
  clear() { this.view = null; this.hand = []; this.docs = []; this.role = null; this.snaps = []; this.synced = false; }
}
