import { settings } from './settings';
/** Raw keyboard and mouse. Movement works while the pointer is locked; everything else is a named press. */
export type Action = 'use' | 'light' | 'ping' | 'journal' | 'hand' | 'chat' | 'menu' | 'item1' | 'item2' | 'item3' | 'item4' | 'yes' | 'no' | 'crouch' | 'betray' | 'talk';
const KEYS: Record<string, Action> = { KeyE: 'use', KeyF: 'light', KeyQ: 'ping', KeyJ: 'journal', Tab: 'hand', KeyT: 'chat', Enter: 'chat', Escape: 'menu', Digit1: 'item1', Digit2: 'item2', Digit3: 'item3', Digit4: 'item4', KeyY: 'yes', KeyN: 'no', KeyC: 'crouch', KeyG: 'betray', KeyV: 'talk' };
export class Input {
  private held = new Set<string>(); yaw = 0; pitch = 0; locked = false; enabled = true; private crouched = false;
  /** Inside a hiding place you can only turn so far: the middle of the view and how much either way. */
  narrow: { yaw: number; yawBy: number; pitch: number; pitchBy: number } | null = null;
  onDown: (a: Action, e: KeyboardEvent) => void = () => undefined; onUp: (a: Action) => void = () => undefined; onLock: (l: boolean) => void = () => undefined; onMove: (dx: number, dy: number) => boolean = () => false; onClick: () => void = () => undefined;
  constructor(private canvas: HTMLElement) {
    const typing = (e: Event) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    addEventListener('keydown', (e) => { if (typing(e)) return; if (e.code === 'Tab' || (this.locked && (e.code === 'Space' || e.ctrlKey))) e.preventDefault(); if (e.repeat) return; this.held.add(e.code); const a = KEYS[e.code]; if (a === 'crouch') this.crouched = !this.crouched; if (e.code === 'ControlLeft' && settings.value.crouchToggle) this.crouched = !this.crouched; if (a) this.onDown(a, e); });
    addEventListener('keyup', (e) => { this.held.delete(e.code); const a = KEYS[e.code]; if (a) this.onUp(a); }); addEventListener('blur', () => { this.held.clear(); this.onUp('use'); this.onUp('ping'); this.onUp('hand'); this.onUp('talk'); });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === this.canvas; if (!this.locked) this.held.clear(); this.onLock(this.locked); }); document.addEventListener('pointerlockerror', () => console.warn('Tarayıcı fareyi yakalayamadı; yeniden denemek için ekrana tıkla.'));
    document.addEventListener('mousemove', (e) => { if (!this.locked || this.onMove(e.movementX, e.movementY)) return; const s = settings.value, k = 0.0021 * s.sensitivity; this.yaw -= e.movementX * k; this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - e.movementY * k * (s.invertY ? -1 : 1))); this.confine(); }); this.canvas.addEventListener('mousedown', () => { if (this.locked) this.onClick(); });
  }
  confine() { const n = this.narrow; if (!n) return; const d = Math.atan2(Math.sin(this.yaw - n.yaw), Math.cos(this.yaw - n.yaw)); this.yaw = n.yaw + Math.max(-n.yawBy, Math.min(n.yawBy, d)); this.pitch = Math.max(n.pitch - n.pitchBy, Math.min(n.pitch + n.pitchBy, this.pitch)); }
  lock() { if (!this.locked) { const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.((e: Error) => console.warn('Fare yakalanamıyor:', e.message)); } }
  unlock() { if (this.locked) document.exitPointerLock(); }
  axis(): { f: number; r: number; sprint: boolean; crouch: boolean } { if (!this.enabled) return { f: 0, r: 0, sprint: false, crouch: this.crouched }; const d = (a: string, b: string) => (this.held.has(a) || this.held.has(b) ? 1 : 0); return { f: d('KeyW', 'ArrowUp') - d('KeyS', 'ArrowDown'), r: d('KeyD', 'ArrowRight') - d('KeyA', 'ArrowLeft'), sprint: !!d('ShiftLeft', 'ShiftRight'), crouch: this.crouched || (!settings.value.crouchToggle && this.held.has('ControlLeft')) }; }
}
