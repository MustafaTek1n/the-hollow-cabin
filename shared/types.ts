import type { PropKind } from './props';

export type RoomType =
  | 'living' | 'hall' | 'kitchen' | 'bedroom' | 'bathroom' | 'basement' | 'attic' | 'storage' | 'library'
  | 'children' | 'ritual' | 'study' | 'secret' | 'corridor' | 'guest' | 'passage';

export type Dir = 0 | 1 | 2 | 3; // quarter turns; 0 faces +z, 1 +x, 2 -z, 3 -x

export interface PropState {
  id: string; kind: PropKind;
  x: number; y: number; z: number;
  /** Rotation in quarter turns; decorative props may use fractions. */
  rot: number;
  /** Variant for cosmetic variety, and payload for pickups (see `data`). */
  v: number;
  /** Dynamic state: 0 default, 1 used/open/on. Meaning depends on kind. */
  s: number;
  data?: string;
}
export interface LightState {
  id: string; kind: 'ceiling' | 'lamp' | 'candle' | 'fire' | 'lantern' | 'ember';
  x: number; y: number; z: number; electric: boolean;
}
export interface Socket { id: string; x: number; z: number; dir: Dir; door: string | null }
export interface WindowState { x: number; z: number; dir: Dir; w: number }
export interface RoomState {
  id: number; type: RoomType; level: number;
  x: number; z: number; w: number; d: number; rot: Dir;
  props: PropState[]; lights: LightState[]; sockets: Socket[]; windows: WindowState[];
  /** Where a ladder may pass, in world space. */
  hatch: { x: number; z: number; dir: Dir } | null;
  lit: boolean; visited: boolean;
}
export type LockKind = '' | 'key' | 'swollen' | 'curse' | 'nailed';
export interface DoorState {
  id: string; a: number; b: number; level: number; x: number; z: number;
  axis: 'x' | 'z'; open: boolean; lock: LockKind; until: number; hidden?: boolean;
}
/** A ladder between `level` and `level + 1`. Each dir points from the shaft to where a climber steps off. */
export interface LinkState { id: string; lower: number; upper: number; level: number; x: number; z: number; dirLower: Dir; dirUpper: Dir }

export type ItemId = 'key' | 'battery' | 'medkit' | 'candle' | 'nails' | 'keepsake' | 'doll' | 'cipher';
export type Inventory = Record<ItemId, number>;

export type CardCat = 'room' | 'event' | 'resource' | 'danger' | 'mystery' | 'bargain';
export interface CardInst { uid: number; id: string; /** Smudged cards hide their risk and may carry a sting. */ smudged: boolean }
export interface HistoryEntry { card: string; by: string; note: string }

export interface Candidate { id: number; room: number; x: number; z: number; w: number; d: number; level: number; dx: number; dz: number; loops: number }
export interface Placement { by: string; card: CardInst; type: RoomType; options: Candidate[]; until: number }
export interface Vote { id: number; title: string; body: string; yes: string[]; no: string[]; need: number; until: number; kind: 'card' | 'door' | 'accuse'; /** Somebody who may not vote on it. */ barred?: string }
/** One round of Thirteen against the house: nearest to thirteen without passing it, and a tie is the house's. */
export interface GambleState { by: string; mine: number[]; house: number[]; phase: 'play' | 'won' | 'lost'; until: number }

export interface TableState {
  deck: number; discard: number;
  spread: string[]; history: HistoryEntry[];
  hungerAt: number; hungerSpan: number;
  busyUntil: number; seizedUntil: number;
  placement: Placement | null; vote: Vote | null;
  offerDoor: boolean; offerName: string[] | null; struck: string[];
  /** Whose turn it is to play. With company, a turn that is not used moves on by itself. */
  turn: { id: string; until: number };
  gamble: GambleState | null; gambleAt: number;
  /** The Pact has been played: somebody may be working for the house, and may be accused. */
  pact: boolean; accuseAt: number;
}
export interface StakeState { id: StakeId; title: string; hint: string; step: number; need: number; done: boolean; known: boolean; /** How far along a held or timed part is, 0 to 1. */ live: number }
export type StakeId = 'boiler' | 'cipher' | 'ritual' | 'dolls' | 'clock' | 'portraits' | 'vigil' | 'mirror' | 'walk';
/** shut: close it in a room; lit: turn a light on over it; answer: pick up the telephone; dark: put out the lights; song: play the record through; glare: a beam in its eyes; feed: burn cards; unmask: look until it stops being anyone. */
export type ThreatTask = 'dark' | 'song' | 'glare' | 'feed' | 'unmask' | 'shut' | 'lit' | 'answer';
export interface ThreatState { id: number; kind: EnemyKind | 'phone'; task: ThreatTask; title: string; how: string; n: number; need: number }
/** The night is dealt in three hands of tasks; each hand won breaks a seal. */
export interface GoalState { act: number; threats: ThreatState[]; stakes: StakeState[]; truths: number; glyphs: number[]; line: string }
export interface EnvState {
  time: number; dread: number; hour: number;
  power: boolean; rainUntil: number; watcherUntil: number; lullabyUntil: number; whisperUntil: number;
  lockdownUntil: number; hungerUntil: number; stillUntil: number;
  finaleEnd: number; lastCallEnd: number; exitOpen: boolean;
  ritualProgress: number; ritualActive: boolean; boilerProgress: number; flueUntil: number;
}
export type LifeState = 'alive' | 'down' | 'dead' | 'escaped';
export interface PlayerMeta {
  id: string; name: string; color: number; connected: boolean;
  life: LifeState; hp: number; battery: number; cards: number; hidden: string | null; seated: boolean;
  bleedEnd: number;
  /** Match time at which the deck will deal to this player again. */
  drawAt: number;
  /** Something is after them right now: no sitting down. */
  hunted: boolean;
}
export type DocKind = 'truth' | 'lore' | 'cipher' | 'photo';
export interface DocView { id: string; kind: DocKind; title: string; body: string; glyphs?: { g: number; n: number | null }[] }
export interface Marker { id: string; x: number; z: number; y: number; level: number; label: string; until: number; color: string }

/** The complete public state. The server mutates it, the client mirrors it. */
export interface GameView {
  seed: number; /** Tonight's rule, see shared/rules.ts. */ rule: string; rooms: RoomState[]; doors: DoorState[]; links: LinkState[];
  table: TableState; inv: Inventory; goals: GoalState; env: EnvState; players: PlayerMeta[]; markers: Marker[];
}

export interface MoveState {
  x: number; z: number; level: number; vx: number; vz: number;
  stamina: number; winded: boolean; crouch: boolean; loops: number;
}
export interface Cmd { q: number; f: number; r: number; b: number; yaw: number; pitch: number }
export const BTN = { sprint: 1, crouch: 2, light: 4 } as const;

export type EnemyKind = 'guest' | 'crawler' | 'imitator' | 'mannequin' | 'shadow';
export type EnemyAnim = 'idle' | 'walk' | 'run' | 'attack' | 'search' | 'stare' | 'open' | 'vent' | 'climb' | 'flinch' | 'sit' | 'crawl';

/** x, y, z, yaw, pitch, flags */
export const PF = { crouch: 1, sprint: 2, light: 4, hidden: 8, down: 16, climb: 32, seated: 64, moving: 128, busy: 256, ghost: 512 } as const;
export type PlayerSnap = [id: string, x: number, y: number, z: number, yaw: number, pitch: number, flags: number, level: number];
export type EnemySnap = [id: number, kind: EnemyKind, x: number, y: number, z: number, yaw: number, anim: EnemyAnim, speed: number, level: number, mood: number, mask: string];
export interface Snap { t: number; ack: number; you: MoveState | null; hold: number; p: PlayerSnap[]; e: EnemySnap[] }

export interface PropPatch { room: number; id: string; s?: number; x?: number; y?: number; z?: number; rot?: number; data?: string }
export interface Delta {
  rooms?: RoomState[]; dropRooms?: number[]; props?: PropPatch[]; addProps?: { room: number; prop: PropState }[]; dropProps?: { room: number; id: string }[];
  lit?: [number, boolean][]; doors?: DoorState[]; dropDoors?: string[]; links?: LinkState[];
  table?: TableState; inv?: Inventory; goals?: GoalState; env?: EnvState; players?: PlayerMeta[]; markers?: Marker[];
}
export interface FullState { view: GameView; hand: CardInst[]; docs: DocView[]; you: string; now: number; role: Role | null }
/** Known only to the one it belongs to. */
export interface Role { exposed: boolean; readyAt: number }

/** One-shot cues: they never carry state, only presentation. */
export type Fx =
  | { k: 'sound'; id: string; x?: number; y?: number; z?: number; level?: number; vol?: number; rate?: number }
  | { k: 'msg'; text: string; tone?: 'plain' | 'dread' | 'good' | 'bad' }
  | { k: 'card'; card: string; by: string; house: boolean; smudged: boolean }
  | { k: 'flicker'; room: number; dur: number }
  | { k: 'shade'; x: number; z: number; level: number; dur: number; yaw: number }
  | { k: 'shake'; amt: number }
  | { k: 'hurt'; from: number }
  | { k: 'ping'; by: string; kind: PingKind; x: number; y: number; z: number; level: number }
  | { k: 'glow'; ids: string[]; dur: number }
  | { k: 'gesture'; by: string }
  | { k: 'seal'; n: number }
  | { k: 'dragged' }
  /** The telephone borrows a voice: one of yours if it has heard any, otherwise line `n` of its own. */
  | { k: 'echo'; n: number; x: number; y: number; z: number; level: number }
  | { k: 'thunder' };
export type PingKind = 'look' | 'come' | 'danger' | 'quiet';

export type EndingId = 'dawn' | 'left' | 'consumed' | 'collapse' | 'chair';
export interface Ending {
  id: EndingId; title: string; text: string; /** Tells one night from another, so that none is counted twice. */ night: string;
  stats: { time: number; rooms: number; cards: number; truths: number; seals: number; revives: number };
  fates: { id: string; name: string; color: number; fate: string; /** Walked out alive. */ out: boolean }[];
  traitor?: { name: string; id: string; won: boolean; exposed: boolean };
}

export type Difficulty = 'merciful' | 'restless' | 'merciless';
export interface LobbyPlayer { id: string; name: string; color: number; ready: boolean; host: boolean; connected: boolean }
export interface LobbyState { code: string; phase: 'lobby' | 'playing' | 'ended'; difficulty: Difficulty; players: LobbyPlayer[] }

export type CardOp =
  | { op: 'draw' } | { op: 'play'; uid: number } | { op: 'burn'; uid: number }
  | { op: 'vote'; id: number; yes: boolean } | { op: 'place'; option: number }
  | { op: 'door' } | { op: 'name'; name: string } | { op: 'leave' } | { op: 'pass' }
  | { op: 'gamble' } | { op: 'hit' } | { op: 'stay' } | { op: 'accuse'; id: string };

export interface ClientEvents {
  'lobby:create': (p: { name: string; solo?: boolean; difficulty?: Difficulty; unlocked?: string[] }, ack: (r: JoinResult) => void) => void;
  'lobby:join': (p: { name: string; code: string; token?: string; unlocked?: string[] }, ack: (r: JoinResult) => void) => void;
  'lobby:ready': (ready: boolean) => void;
  /** What this player's nights have opened by now. */
  'lobby:unlocked': (ids: string[]) => void;
  'lobby:difficulty': (d: Difficulty) => void;
  'lobby:start': (ack: (r: { ok: boolean; error?: string }) => void) => void;
  'lobby:kick': (id: string) => void;
  'lobby:again': () => void;
  'lobby:leave': () => void;
  cmds: (c: Cmd[]) => void;
  act: (p: { id: string | null }) => void;
  card: (p: CardOp) => void;
  item: (p: { use: ItemId }) => void;
  dial: (p: { id: string; code: number[] }) => void;
  ping: (p: { kind: PingKind; x: number; y: number; z: number }) => void;
  chat: (text: string) => void;
  /** The house's friend whispers to it. */
  betray: () => void;
  /** How loudly this player is speaking, 0 to 1. The sound itself never comes here. */
  voice: (level: number) => void;
  rtc: (p: { to: string; data: unknown }) => void;
  sync: () => void;
}
export type JoinResult = { ok: true; code: string; you: string; token: string } | { ok: false; error: string };
export interface ServerEvents {
  lobby: (s: LobbyState) => void;
  full: (s: FullState) => void;
  delta: (d: Delta) => void;
  hand: (h: CardInst[]) => void;
  role: (r: Role | null) => void;
  rtc: (p: { from: string; data: unknown }) => void;
  doc: (d: DocView, open: boolean) => void;
  snap: (s: Snap) => void;
  fx: (f: Fx[]) => void;
  chat: (m: { from: string; color: number; text: string; system?: boolean }) => void;
  over: (e: Ending) => void;
  kicked: (reason: string) => void;
}
