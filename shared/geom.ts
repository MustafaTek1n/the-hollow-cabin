import type { Dir, DoorState, RoomState } from './types';

export const DIRS: readonly { x: number; z: number }[] = [{ x: 0, z: 1 }, { x: 1, z: 0 }, { x: 0, z: -1 }, { x: -1, z: 0 }];
export const dirVec = (d: number) => DIRS[((d % 4) + 4) % 4];
export const opposite = (d: Dir): Dir => ((d + 2) % 4) as Dir;
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const dist2 = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);
export const wrapPi = (a: number) => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
export const inRoom = (r: RoomState, x: number, z: number, pad = 0) =>
  x >= r.x - pad && x <= r.x + r.w + pad && z >= r.z - pad && z <= r.z + r.d + pad;

export function roomAt(rooms: readonly RoomState[], level: number, x: number, z: number): RoomState | null {
  for (const r of rooms) if (r.level === level && inRoom(r, x, z)) return r;
  return null;
}
/** Direction pointing out of `room` through the given door. */
export function doorOutward(room: RoomState, door: DoorState): Dir {
  if (door.axis === 'x') return door.z > room.z + room.d / 2 ? 0 : 2;
  return door.x > room.x + room.w / 2 ? 1 : 3;
}
