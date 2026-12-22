/**
 * Collision and sight for both sides of the wire. The cabin is made of axis-aligned pieces, so a circle
 * against boxes is exact, cheap, and gives client prediction and server simulation identical answers.
 */
import { CEIL_H, DOOR_W, WALL } from './constants';
import { clamp, dirVec, inRoom } from './geom';
import { PROPS, type PropKind } from './props';
import type { DoorState, LinkState, RoomState } from './types';

export interface Solid { x0: number; z0: number; x1: number; z1: number; h: number; id?: string }

/** Axis-aligned footprint of a prop; fractional rotations use a slightly shrunk rotated bounding box. */
export function footprint(kind: PropKind, x: number, z: number, rot: number): Solid {
  const def = PROPS[kind], a = (rot * Math.PI) / 2, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  const k = Math.abs(rot - Math.round(rot)) < 0.01 ? 1 : 0.88;
  const hw = ((def.w * c + def.d * s) / 2) * k, hd = ((def.w * s + def.d * c) / 2) * k;
  return { x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd, h: def.h };
}

function wallSolids(r: RoomState, doors: DoorState[]): Solid[] {
  const out: Solid[] = [], x1 = r.x + r.w, z1 = r.z + r.d, half = DOOR_W / 2;
  const mine = doors.filter((d) => d.a === r.id || d.b === r.id);
  const run = (horizontal: boolean, line: number, from: number, to: number, lo: number, hi: number) => {
    const cuts = mine.filter((d) => (horizontal ? d.axis === 'x' && d.z === line : d.axis === 'z' && d.x === line)).map((d) => (horizontal ? d.x : d.z)).sort((a, b) => a - b);
    let at = from;
    for (const c of [...cuts, Infinity]) {
      const end = Math.min(c - half, to);
      if (end > at) out.push(horizontal ? { x0: at, x1: end, z0: lo, z1: hi, h: CEIL_H } : { z0: at, z1: end, x0: lo, x1: hi, h: CEIL_H });
      at = c + half;
      if (at >= to) break;
    }
  };
  run(true, r.z, r.x, x1, r.z, r.z + WALL);
  run(true, z1, r.x, x1, z1 - WALL, z1);
  run(false, r.x, r.z, z1, r.x, r.x + WALL);
  run(false, x1, r.z, z1, x1 - WALL, x1);
  return out;
}
export function doorSolid(d: DoorState): Solid {
  const h = DOOR_W / 2, t = 0.06;
  return d.axis === 'x' ? { x0: d.x - h, x1: d.x + h, z0: d.z - t, z1: d.z + t, h: CEIL_H, id: d.id } : { x0: d.x - t, x1: d.x + t, z0: d.z - h, z1: d.z + h, h: CEIL_H, id: d.id };
}

export class CollisionWorld {
  private rooms: { room: RoomState; solids: Solid[]; sight: Solid[] }[] = [];
  private doors: { door: DoorState; solid: Solid }[] = [];

  /** Rebuild after any structural change. A few hundred boxes, so there is no incremental path to get wrong. */
  rebuild(rooms: RoomState[], doors: DoorState[], links: LinkState[]): void {
    this.rooms = rooms.map((room) => {
      const solids = wallSolids(room, doors), sight = [...solids];
      for (const p of room.props) {
        const def = PROPS[p.kind];
        if (!def.solid) continue;
        const f = { ...footprint(p.kind, p.x, p.z, p.rot), id: p.id };
        solids.push(f);
        const sh = def.sight ?? def.h;
        if (sh > 0) sight.push({ ...f, h: sh });
      }
      for (const l of links) if (l.lower === room.id || l.upper === room.id) {
        // Below, only the ladder itself is in the way. Above, a little less than the opening: your feet stay on the boards, and you can still pass beside it.
        if (l.lower === room.id) { const o = dirVec(l.dirLower), x = l.x - o.x * 0.3, z = l.z - o.z * 0.3, hx = o.x ? 0.05 : 0.24, hz = o.z ? 0.05 : 0.24; solids.push({ x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz, h: 0.3, id: l.id }); }
        else { const k = 0.3; solids.push({ x0: l.x - k, x1: l.x + k, z0: l.z - k, z1: l.z + k, h: 0.3, id: l.id }); }
      }
      return { room, solids, sight };
    });
    this.doors = doors.map((door) => ({ door, solid: doorSolid(door) }));
  }

  private near(level: number, x: number, z: number, pad: number, noDoors = false): Solid[] {
    const out: Solid[] = [];
    for (const r of this.rooms) if (r.room.level === level && inRoom(r.room, x, z, pad)) out.push(...r.solids);
    if (!noDoors) for (const d of this.doors) if (!d.door.open && d.door.level === level && Math.abs(d.door.x - x) < 1.5 && Math.abs(d.door.z - z) < 1.5) out.push(d.solid);
    return out;
  }

  /** True when a circle overlaps nothing. `ignoreDoors` treats every door as open. */
  clear(level: number, x: number, z: number, r: number, ignoreDoors = false): boolean {
    if (!this.rooms.some((q) => q.room.level === level && inRoom(q.room, x, z))) return false;
    for (const s of this.near(level, x, z, r)) {
      if (ignoreDoors && s.id?.startsWith('d')) continue;
      const dx = x - clamp(x, s.x0, s.x1), dz = z - clamp(z, s.z0, s.z1);
      if (dx * dx + dz * dz < r * r - 1e-6) return false;
    }
    return true;
  }

  /** Slide a circle by (dx, dz). Substeps keep fast movers from tunnelling through a closed door. */
  move(level: number, x: number, z: number, dx: number, dz: number, r: number, ghost = false): { x: number; z: number } {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (r * 0.5)));
    const solids = this.near(level, x, z, r + Math.abs(dx) + Math.abs(dz) + 0.1, ghost);
    for (let i = 0; i < steps; i++) {
      const px = x, pz = z;
      x += dx / steps; z += dz / steps;
      for (let pass = 0; pass < 3; pass++) {
        let hit = false;
        for (const s of solids) {
          const cx = clamp(x, s.x0, s.x1), cz = clamp(z, s.z0, s.z1);
          let nx = x - cx, nz = z - cz;
          const q = nx * nx + nz * nz;
          if (q >= r * r) continue;
          hit = true;
          if (q > 1e-9) { const l = Math.sqrt(q); nx /= l; nz /= l; x = cx + nx * r; z = cz + nz * r; }
          else {
            // Centre is inside the box: leave by the nearest face.
            const e = [x - s.x0, s.x1 - x, z - s.z0, s.z1 - z], m = Math.min(...e), k = e.indexOf(m);
            if (k === 0) x = s.x0 - r; else if (k === 1) x = s.x1 + r; else if (k === 2) z = s.z0 - r; else z = s.z1 + r;
          }
        }
        if (!hit) break;
      }
      if (!this.rooms.some((q) => q.room.level === level && inRoom(q.room, x, z))) { x = px; z = pz; break; }
    }
    return { x, z };
  }

  /** Is the straight line between two eye points unobstructed? Low furniture only blocks low sight lines. */
  sees(level: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, ignore?: string): boolean {
    const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), z0 = Math.min(az, bz), z1 = Math.max(az, bz);
    const dx = bx - ax, dz = bz - az;
    const blocks = (s: Solid): boolean => {
      if (s.id && s.id === ignore) return false;
      let t0 = 0, t1 = 1;
      for (const [o, d, lo, hi] of [[ax, dx, s.x0, s.x1], [az, dz, s.z0, s.z1]] as const) {
        if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return false; continue; }
        let a = (lo - o) / d, b = (hi - o) / d;
        if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, b);
        if (t0 > t1) return false;
      }
      return Math.min(ay + (by - ay) * t0, ay + (by - ay) * t1) < s.h;
    };
    for (const r of this.rooms) {
      const q = r.room;
      if (q.level !== level || q.x > x1 || q.x + q.w < x0 || q.z > z1 || q.z + q.d < z0) continue;
      for (const s of r.sight) if (blocks(s)) return false;
    }
    for (const d of this.doors) if (!d.door.open && d.door.level === level && blocks(d.solid)) return false;
    return true;
  }
}
