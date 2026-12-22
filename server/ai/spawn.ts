import { dist2 } from '../../shared/geom';
import type { EnemyKind, RoomState } from '../../shared/types';
import type { Match } from '../game/match';
import { Crawler } from './crawler';
import type { Enemy } from './enemy';
import { TallGuest } from './guest';
import { Imitator } from './imitator';
import { Mannequin } from './mannequin';
import { Shadow } from './shadow';

const KINDS = { guest: TallGuest, crawler: Crawler, imitator: Imitator, mannequin: Mannequin, shadow: Shadow };
/** Bring something in, always out of sight and never within a few steps of anyone (nearer only when the cabin is too small for more). */
export function spawnEnemy(m: Match, kind: EnemyKind, id: number, at: { x?: number; z?: number; level?: number }): Enemy | null {
  let spot = at.x !== undefined && at.z !== undefined ? m.nav.standable(at.level ?? 0, at.x, at.z) && { level: at.level ?? 0, ...m.nav.standable(at.level ?? 0, at.x, at.z)! } : null;
  // The mannequin needs a room that can be shut: doors, and no ladder or endless hall.
  const fit = (r: RoomState) => kind !== 'mannequin' || (r.level === 0 && r.type !== 'living' && r.type !== 'corridor' && m.view.doors.some((d) => !d.hidden && (d.a === r.id || d.b === r.id)));
  for (let i = 0; i < 60 && !spot; i++) {
    const room = i < 12 ? m.farthestRoom(m.present, (r) => r.type !== 'study' && fit(r)) : m.rng.pick(m.view.rooms.filter(fit)), s = m.standIn(room);
    if (!s || m.present.some((p) => p.move.level === s.level && dist2(p.move.x, p.move.z, s.x, s.z) < (i < 30 ? 6 : 3)) || m.observers(s, 1.6, 16, 1).length) continue;
    const p = m.present[0]; if (p && !m.nav.path(s, p.pos, { vents: kind === 'crawler' })) continue;
    spot = s;
  }
  if (!spot) return null;
  return new KINDS[kind](m, id, spot.x, spot.z, spot.level);
}
