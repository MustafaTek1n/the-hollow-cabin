/** Grid navigation over the whole cabin: every level, through doors, up ladders and (for the Crawler) through vents. */
import { ENEMY_R } from '../../shared/constants';
import type { CollisionWorld } from '../../shared/collision';
import { dirVec, inRoom, roomAt } from '../../shared/geom';
import type { DoorState, LinkState, RoomState } from '../../shared/types';

const CELL = 0.25;
export interface Waypoint { x: number; z: number; level: number; via?: 'link' | 'vent' }
interface Edge { to: number; cost: number; via: 'link' | 'vent' }
export interface VentPoint { room: number; level: number; x: number; z: number; wx: number; wz: number }

export class NavGrid {
  private x0 = 0; private z0 = 0; private nx = 0; private nz = 0; private lv0 = 0;
  private open = new Uint8Array(0);
  private edges = new Map<number, Edge[]>();
  private rooms: RoomState[] = []; private world!: CollisionWorld; private doors: DoorState[] = [];
  vents: VentPoint[] = [];

  rebuild(world: CollisionWorld, rooms: RoomState[], doors: DoorState[], links: LinkState[]): void {
    this.world = world; this.doors = doors; this.rooms = rooms;
    this.x0 = Math.min(...rooms.map((r) => r.x)); this.z0 = Math.min(...rooms.map((r) => r.z));
    const x1 = Math.max(...rooms.map((r) => r.x + r.w)), z1 = Math.max(...rooms.map((r) => r.z + r.d));
    this.lv0 = Math.min(...rooms.map((r) => r.level));
    const levels = Math.max(...rooms.map((r) => r.level)) - this.lv0 + 1;
    this.nx = Math.round((x1 - this.x0) / CELL) + 1; this.nz = Math.round((z1 - this.z0) / CELL) + 1;
    this.open = new Uint8Array(this.nx * this.nz * levels);
    for (const r of rooms) {
      const i0 = Math.round((r.x - this.x0) / CELL), j0 = Math.round((r.z - this.z0) / CELL);
      for (let i = 0; i <= r.w / CELL; i++) for (let j = 0; j <= r.d / CELL; j++) {
        const x = r.x + i * CELL, z = r.z + j * CELL;
        if (world.clear(r.level, x, z, ENEMY_R, true)) this.open[this.idx(i0 + i, j0 + j, r.level)] = 1;
      }
    }
    this.fill();
    this.edges.clear();
    const join = (a: number | null, b: number | null, cost: number, via: Edge['via']) => {
      if (a === null || b === null) return;
      for (const [p, q] of [[a, b], [b, a]]) { const l = this.edges.get(p); if (l) l.push({ to: q, cost, via }); else this.edges.set(p, [{ to: q, cost, via }]); }
    };
    for (const l of links) {
      const a = dirVec(l.dirLower), b = dirVec(l.dirUpper);
      join(this.nearest(l.level, l.x + a.x * 0.95, l.z + a.z * 0.95), this.nearest(l.level + 1, l.x + b.x * 0.95, l.z + b.z * 0.95), 5, 'link');
    }
    this.vents = [];
    for (const r of rooms) for (const p of r.props) if (p.kind === 'vent') {
      const v = dirVec(Math.round(p.rot)), c = this.nearest(r.level, p.x + v.x * 0.5, p.z + v.z * 0.5);
      if (c !== null) { const q = this.pos(c); this.vents.push({ room: r.id, level: r.level, x: q.x, z: q.z, wx: p.x, wz: p.z }); }
    }
    for (let i = 0; i < this.vents.length; i++) for (let j = i + 1; j < this.vents.length; j++) {
      const a = this.vents[i], b = this.vents[j], d = Math.hypot(a.x - b.x, a.z - b.z) + Math.abs(a.level - b.level) * 3;
      if (d < 13) join(this.nearest(a.level, a.x, a.z), this.nearest(b.level, b.x, b.z), d * 1.3 + 3, 'vent');
    }
  }

  /** Close every pocket too small to be a room: a gap behind an armchair leads nowhere, and nobody should be sent there. */
  private fill() {
    const seen = new Uint8Array(this.open.length), per = this.nx * this.nz;
    for (let s = 0; s < this.open.length; s++) {
      if (!this.open[s] || seen[s]) continue; const part = [s], level = Math.floor(s / per); seen[s] = 1;
      for (let k = 0; k < part.length; k++) { const c = part[k], i = c % this.nx; for (const q of [i > 0 ? c - 1 : -1, i < this.nx - 1 ? c + 1 : -1, c - this.nx, c + this.nx]) if (q >= 0 && Math.floor(q / per) === level && this.open[q] && !seen[q]) { seen[q] = 1; part.push(q); } }
      if (part.length < 40) for (const c of part) this.open[c] = 0;
    }
  }

  private idx(i: number, j: number, level: number) { return ((level - this.lv0) * this.nz + j) * this.nx + i; }
  private pos(c: number) {
    const i = c % this.nx, r = Math.floor(c / this.nx);
    return { x: this.x0 + i * CELL, z: this.z0 + (r % this.nz) * CELL, level: Math.floor(r / this.nz) + this.lv0 };
  }
  nearest(level: number, x: number, z: number, max = 6): number | null {
    const ci = Math.round((x - this.x0) / CELL), cj = Math.round((z - this.z0) / CELL);
    let best: number | null = null, bd = Infinity;
    const home = roomAt(this.rooms, level, x, z); // never resolve to the far side of a wall
    for (let r = 0; r <= max && best === null; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
      const a = ci + i, b = cj + j;
      if (a < 0 || b < 0 || a >= this.nx || b >= this.nz) continue;
      const k = this.idx(a, b, level), d = i * i + j * j;
      if (this.open[k] && d < bd && (!home || inRoom(home, this.x0 + a * CELL, this.z0 + b * CELL))) { bd = d; best = k; }
    }
    return best;
  }
  standable(level: number, x: number, z: number): { x: number; z: number } | null {
    const c = this.nearest(level, x, z, 10); return c === null ? null : this.pos(c);
  }

  private doorBlocked(level: number, x: number, z: number, canOpen: boolean): boolean {
    for (const d of this.doors) if (d.level === level && !d.open && Math.abs(d.x - x) < 0.3 && Math.abs(d.z - z) < 0.3) return d.lock !== '' || !canOpen;
    return false;
  }

  /** A* returning smoothed waypoints, or null when there is no way through. */
  path(from: { level: number; x: number; z: number }, to: { level: number; x: number; z: number }, opts: { vents?: boolean; opensDoors?: boolean } = {}): { points: Waypoint[]; length: number } | null {
    const s = this.nearest(from.level, from.x, from.z), g = this.nearest(to.level, to.x, to.z, 8);
    if (s === null || g === null) return null;
    const goal = this.pos(g), n = this.open.length;
    const cost = new Float32Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), via = new Uint8Array(n);
    const heap: number[] = [], key = new Float32Array(n);
    const h = (c: number) => { const p = this.pos(c); return (Math.hypot(p.x - goal.x, p.z - goal.z) + Math.abs(p.level - goal.level) * 2) * (opts.vents ? 0.75 : 1); };
    const push = (c: number, k: number) => {
      key[c] = k; heap.push(c); let i = heap.length - 1;
      while (i > 0) { const p = (i - 1) >> 1; if (key[heap[p]] <= key[heap[i]]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop()!;
      if (heap.length) {
        heap[0] = last; let i = 0;
        for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && key[heap[l]] < key[heap[m]]) m = l; if (r < heap.length && key[heap[r]] < key[heap[m]]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; }
      }
      return top;
    };
    const closed = new Uint8Array(n);
    cost[s] = 0; push(s, h(s));
    while (heap.length) {
      const c = pop();
      if (closed[c]) continue;
      closed[c] = 1;
      if (c === g) break;
      const p = this.pos(c), relax = (t: number, w: number, v: number) => {
        const k = cost[c] + w;
        if (k < cost[t]) { cost[t] = k; prev[t] = c; via[t] = v; push(t, k + h(t)); }
      };
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        if (!i && !j) continue;
        const t = c + j * this.nx + i;
        if (t < 0 || t >= n || !this.open[t]) continue;
        const q = this.pos(t);
        if (q.level !== p.level || Math.abs(q.x - p.x) > CELL * 1.5) continue;
        if (i && j && (!this.open[c + i] || !this.open[c + j * this.nx])) continue;
        if (this.doorBlocked(q.level, q.x, q.z, opts.opensDoors !== false)) continue;
        relax(t, i && j ? CELL * 1.414 : CELL, 0);
      }
      for (const e of this.edges.get(c) ?? []) if (e.via === 'link' || opts.vents) relax(e.to, e.cost, e.via === 'link' ? 1 : 2);
    }
    if (s !== g && prev[g] < 0) return null;
    const raw: Waypoint[] = [];
    for (let c = g; c !== -1; c = c === s ? -1 : prev[c]) { const p = this.pos(c); raw.push({ ...p, via: via[c] === 1 ? 'link' : via[c] === 2 ? 'vent' : undefined }); }
    raw.reverse();
    return { points: this.smooth(raw), length: cost[g] };
  }
  private smooth(raw: Waypoint[]): Waypoint[] {
    const out: Waypoint[] = [raw[0]]; let i = 0;
    while (i < raw.length - 1) {
      let j = i + 1;
      if (!raw[j].via) while (j + 1 < raw.length && !raw[j + 1].via && j - i < 28 && this.straight(raw[i], raw[j + 1])) j++;
      out.push(raw[j]); i = j;
    }
    return out;
  }
  private straight(a: Waypoint, b: Waypoint): boolean {
    const d = Math.hypot(a.x - b.x, a.z - b.z), n = Math.ceil(d / 0.12);
    for (let i = 1; i < n; i++) if (!this.world.clear(a.level, a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n, ENEMY_R - 0.02, true)) return false;
    return true;
  }
  /** Walking distance, or Infinity. */
  distance(from: { level: number; x: number; z: number }, to: { level: number; x: number; z: number }): number {
    return this.path(from, to)?.length ?? Infinity;
  }
}
