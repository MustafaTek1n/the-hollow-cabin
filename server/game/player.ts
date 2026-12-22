import { EYE_CROUCH, EYE_DOWN, EYE_STAND } from '../../shared/constants';
import { BTN, type CardInst, type Cmd, type LifeState, type MoveState, type PlayerMeta } from '../../shared/types';

export interface Hold { id: string; t: number; need: number; noiseAt: number }
export interface Climb { link: string; up: boolean; t: number; x0: number; z0: number; x1: number; z1: number; sx: number; sz: number }

/** Server-side player. Nothing here is ever read from a client except the raw command stream. */
export class PlayerSim {
  move: MoveState = { x: 0, z: 0, level: 0, vx: 0, vz: 0, stamina: 1, winded: false, crouch: false, loops: 0 };
  yaw = 0; pitch = 0; buttons = 0;
  queue: Cmd[] = []; ack = 0; budget = 0;
  connected = true; life: LifeState = 'alive'; hp = 100; battery = 100;
  hand: CardInst[] = []; drawReadyAt = 0;
  hold: Hold | null = null; hidden: string | null = null; hideFrom = { x: 0, z: 0 }; hiddenAt = 0;
  /** Where they stood before sitting down. */ sitFrom = { x: 0, z: 0 }; hunted = false;
  seated = false; climb: Climb | null = null; bleedEnd = 0; secondWinds = 0;
  noiseAt = 0; stepAt = 0; goneAt = 0; lastPing = 0; sprinting = false; speed = 0;
  constructor(readonly id: string, public name: string, readonly color: number) {}

  get alive() { return this.life === 'alive'; }
  /** In play and at the keyboard: enemies, votes and objectives only count these. */
  get present() { return this.connected && this.life === 'alive'; }
  /** Dead, still here. */
  get ghost() { return this.connected && this.life === 'dead'; }
  get free() { return this.present && !this.hidden && !this.seated && !this.climb; }
  get light() { return this.alive && !!(this.buttons & BTN.light) && this.battery > 0 && !this.seated; }
  get eye() { return this.life === 'down' ? EYE_DOWN : this.move.crouch ? EYE_CROUCH : EYE_STAND; }
  get pos() { return { level: this.move.level, x: this.move.x, z: this.move.z }; }

  meta(): PlayerMeta {
    return {
      id: this.id, name: this.name, color: this.color, connected: this.connected, life: this.life, hp: Math.ceil(this.hp),
      battery: Math.ceil(this.battery / 2) * 2, cards: this.hand.length, hidden: this.hidden, seated: this.seated, bleedEnd: this.bleedEnd, drawAt: this.drawReadyAt, hunted: this.hunted,
    };
  }
}
