/** One fixed step of player movement. The server runs it for real; the client runs it to predict. */
import { CRAWL, CROUCH, DT, PLAYER_R, SPRINT, WALK } from './constants';
import type { CollisionWorld } from './collision';
import { inRoom } from './geom';
import { BTN, type Cmd, type MoveState, type RoomState } from './types';

export interface MoveContext { world: CollisionWorld; rooms: RoomState[]; down: boolean; /** The dead walk through doors. */ ghost?: boolean; /** Tonight running costs more breath. */ cold?: boolean }

/** Metres the Long Hall silently folds back, and how often it does so before letting you go. */
const FOLD = 4, FOLDS = 3;

export function stepMove(s: MoveState, c: Cmd, ctx: MoveContext): void {
  let f = Math.max(-1, Math.min(1, c.f)), r = Math.max(-1, Math.min(1, c.r));
  const len = Math.hypot(f, r);
  if (len > 1) { f /= len; r /= len; }
  s.crouch = !!(c.b & BTN.crouch) && !ctx.down;
  const wants = !!(c.b & BTN.sprint) && f > 0.1 && !s.crouch && !ctx.down && len > 0.1;
  if (s.winded && s.stamina > 0.35) s.winded = false;
  const sprint = wants && !s.winded;
  s.stamina = sprint ? s.stamina - DT / (ctx.cold ? 3.6 : 6.5) : Math.min(1, s.stamina + DT / (len > 0.1 ? 11 : 6));
  if (s.stamina <= 0) { s.stamina = 0; s.winded = true; }

  const speed = ctx.down ? CRAWL : s.crouch ? CROUCH : sprint ? SPRINT : WALK * (f < -0.1 ? 0.8 : 1);
  const sin = Math.sin(c.yaw), cos = Math.cos(c.yaw);
  // Yaw 0 looks down -z, matching the camera.
  const wx = (-sin * f + cos * r) * speed, wz = (-cos * f - sin * r) * speed;
  const k = 1 - Math.exp(-DT * 13);
  s.vx += (wx - s.vx) * k; s.vz += (wz - s.vz) * k;
  if (len < 0.01 && Math.hypot(s.vx, s.vz) < 0.03) { s.vx = 0; s.vz = 0; return; }

  const ox = s.x, oz = s.z;
  const p = ctx.world.move(s.level, s.x, s.z, s.vx * DT, s.vz * DT, PLAYER_R, ctx.ghost);
  s.x = p.x; s.z = p.z;
  foldCorridor(s, ox, oz, ctx.rooms);
}

/** The Long Hall: three identical bays, and a step that puts you back one bay without a seam. */
function foldCorridor(s: MoveState, ox: number, oz: number, rooms: RoomState[]): void {
  const hall = rooms.find((r) => r.type === 'corridor' && r.level === s.level && inRoom(r, s.x, s.z));
  if (!hall) { s.loops = 0; return; }
  if (s.loops >= FOLDS) return;
  const alongX = hall.w > hall.d, mid = alongX ? hall.x + hall.w / 2 : hall.z + hall.d / 2;
  const was = alongX ? ox : oz, now = alongX ? s.x : s.z;
  let shift = 0;
  if (was < mid + 2 && now >= mid + 2) shift = -FOLD;
  else if (was > mid - 2 && now <= mid - 2) shift = FOLD;
  if (!shift) return;
  s.loops++;
  if (alongX) s.x += shift; else s.z += shift;
}
