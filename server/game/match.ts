/**
 * One match: owns the authoritative GameView, runs the fixed-step simulation and reports changes.
 * It knows nothing about sockets or wall-clock time, so tests can run a whole night in milliseconds.
 */
import { Threats } from './threats';
import { RULE_IDS } from '../../shared/rules';
import { UNLOCKS } from '../../shared/unlocks';
import { SPOKEN, VOICE, type SpokenId } from '../../shared/voice';
import { ENDINGS } from './lore';
import { BLEED_TIME, DT, LEVEL_H, RECONNECT_GRACE, REACH, SNAP_RATE, TICK_RATE } from '../../shared/constants';
import { CollisionWorld } from '../../shared/collision';
import { cardDef } from '../../shared/cards';
import { clamp, dirVec, dist2, roomAt } from '../../shared/geom';
import { stepMove } from '../../shared/movement';
import type { PropKind } from '../../shared/props';
import { Rng } from '../../shared/rng';
import {
  PF, type CardInst, type Delta, type Difficulty, type DocView, type DoorState, type Ending, type EndingId, type EnemyKind, type Fx, type GameView, type ItemId,
  type PropPatch, type PropState, type RoomState, type RoomType, type ServerEvents, type Snap, type Cmd,
} from '../../shared/types';
import { NavGrid } from '../ai/nav';
import type { Enemy } from '../ai/enemy';
import { spawnEnemy } from '../ai/spawn';
import { CabinPlan } from '../world/generator';
import { CardTable } from './cardplay';
import { Director } from './director';
import { Interactions } from './interactions';
import { Loot } from './loot';
import { Objectives } from './objectives';
import { PlayerSim } from './player';

type Args<K extends keyof ServerEvents> = Parameters<ServerEvents[K]>;
export interface Bus {
  all<K extends keyof ServerEvents>(ev: K, ...a: Args<K>): void;
  to<K extends keyof ServerEvents>(player: string, ev: K, ...a: Args<K>): void;
}
type Slice = 'table' | 'inv' | 'goals' | 'env' | 'markers' | 'links';
const SCALE: Record<Difficulty, number> = { merciful: 0.7, restless: 1, merciless: 1.35 };

export class Match {
  readonly rng: Rng; readonly plan: CabinPlan;
  readonly world = new CollisionWorld(); readonly nav = new NavGrid();
  readonly view: GameView;
  readonly players = new Map<string, PlayerSim>();
  enemies: Enemy[] = [];
  readonly table: CardTable; readonly goals: Objectives; readonly loot: Loot; readonly director: Director; readonly threats: Threats; readonly acts: Interactions;
  readonly scale: number;
  docs: DocView[] = []; readonly unlocked: Set<string>;
  /** Somebody may be working for the house. Only they and the server know. */
  traitor: { id: string; exposed: boolean; readyAt: number } | null = null;
  stats = { cards: 0, revives: 0 };
  ending: Ending | null = null;
  tickNo = 0;
  /** Until when creatures stay marked on everyone's screen. */
  track = 0;
  private nextId = 1; private timers: { at: number; run: () => void }[] = [];
  private dirty = new Set<Slice>(); private delta: Delta = {}; private fxQueue: Fx[] = []; private fxTo = new Map<string, Fx[]>();
  private lastMetas = ''; private lastEnv = ''; private known = new Map<number, string>();

  constructor(readonly bus: Bus, roster: { id: string; name: string; color: number }[], readonly seed: number, readonly difficulty: Difficulty = 'restless', opts: { /** A rule's id, or '' for a plain night. Left out, one is drawn. */ rule?: string; /** What the group has earned. */ unlocked?: string[] } = {}) {
    this.unlocked = new Set(opts.unlocked ?? []);
    this.rng = new Rng(seed); this.scale = SCALE[difficulty];
    this.plan = new CabinPlan(this.rng);
    for (const r of roster) this.players.set(r.id, new PlayerSim(r.id, r.name, r.color));
    this.view = {
      seed, rule: opts.rule ?? new Rng(seed ^ 0x5bd1).pick(RULE_IDS), rooms: this.plan.rooms, doors: this.plan.doors, links: this.plan.links, players: [], markers: [],
      inv: { key: 0, battery: 1, medkit: roster.length === 1 ? 1 : 0, candle: 1, nails: 0, keepsake: 0, doll: 0, cipher: 0 },
      env: {
        time: 0, dread: 6, hour: 0, power: true, rainUntil: 0, watcherUntil: 0, lullabyUntil: 0, whisperUntil: 0, lockdownUntil: 0, hungerUntil: 0, stillUntil: 0,
        finaleEnd: 0, lastCallEnd: 0, exitOpen: false, ritualProgress: 0, ritualActive: false, boilerProgress: 0, flueUntil: 0,
      },
      table: null as never, goals: null as never,
    };
    this.loot = new Loot(this); this.goals = new Objectives(this); this.table = new CardTable(this);
    this.director = new Director(this); this.threats = new Threats(this); this.acts = new Interactions(this);

    const extra = this.rng.pick<RoomType>(['bedroom', 'bathroom', 'storage']);
    this.plan.start(extra);
    this.view.goals = this.goals.state; this.view.table = this.table.state;
    this.table.build(extra);
    for (const r of this.plan.rooms) this.furnish(r);
    this.rebuild();
    this.goals.opening(); this.dealChairs();
    const seats = [[5.9, 6.6], [4.2, 6.8], [7.6, 3.2], [6.8, 6.9]];
    [...this.players.values()].forEach((p, i) => { p.move.x = seats[i][0]; p.move.z = seats[i][1]; p.yaw = Math.atan2(p.move.x - 5, p.move.z - 4.2); });
    this.view.players = this.metas();
    for (const r of this.plan.rooms) this.known.set(r.id, this.shape(r));
    this.flushNothing();
  }
  /** One chair each, for the whole night. The rest stay empty. */
  private dealChairs() {
    const t = this.propsOf('card_table')[0], chairs = t.room.props.filter((p) => p.kind === 'chair' && dist2(p.x, p.z, t.prop.x, t.prop.z) < 2), order = [1, 3, 0, 2];
    this.everyone.forEach((p, i) => { const c = chairs[order[i]]; if (!c) throw new Error('Not enough chairs at the card table'); c.data = p.id; });
  }
  /** How much a first aid kit mends tonight. */
  get healing() { return this.view.rule === 'brittle' ? 30 : 60; }
  /** Up from the chair, back to where you stood. */
  stand(p: PlayerSim) { if (!p.seated) return; p.seated = false; p.move.x = p.sitFrom.x; p.move.z = p.sitFrom.z; this.table.left(p); }
  private flushNothing() { this.dirty.clear(); this.delta = {}; this.fxQueue = []; this.fxTo.clear(); }

  // ---- time and randomness -------------------------------------------------------------------
  get now() { return this.view.env.time; }
  get dread() { return this.view.env.dread; }
  id(prefix = 'x') { return `${prefix}m${this.nextId++}`; }
  after(delay: number, run: () => void) { this.timers.push({ at: this.now + delay, run }); }

  // ---- queries -------------------------------------------------------------------------------
  get everyone() { return [...this.players.values()]; }
  get present() { return this.everyone.filter((p) => p.present); }
  get solo() { return this.players.size === 1; }
  roomOf(o: { level: number; x: number; z: number }) { return roomAt(this.view.rooms, o.level, o.x, o.z); }
  room(id: number) { return this.view.rooms.find((r) => r.id === id) ?? null; }
  findProp(id: string): { room: RoomState; prop: PropState } | null {
    for (const room of this.view.rooms) { const prop = room.props.find((p) => p.id === id); if (prop) return { room, prop }; }
    return null;
  }
  propsOf(kind: PropKind) { return this.view.rooms.flatMap((room) => room.props.filter((p) => p.kind === kind).map((prop) => ({ room, prop }))); }
  candleNear(o: { level: number; x: number; z: number }, r: number) {
    return this.propsOf('placed_candle').some(({ room, prop }) => room.level === o.level && dist2(prop.x, prop.z, o.x, o.z) < r);
  }
  /** Is anyone looking at this spot with a clear line? */
  observers(o: { level: number; x: number; z: number }, height = 1.5, range = 14, cone = 0.62, seated = false): PlayerSim[] {
    return this.present.filter((p) => {
      if (p.move.level !== o.level || p.hidden || (p.seated && !seated)) return false;
      const dx = o.x - p.move.x, dz = o.z - p.move.z, d = Math.hypot(dx, dz);
      if (d > range) return false;
      if (d > 0.6 && (dx * -Math.sin(p.yaw) + dz * -Math.cos(p.yaw)) / d < Math.cos(cone)) return false;
      return this.world.sees(o.level, p.move.x, p.eye, p.move.z, o.x, height, o.z);
    });
  }
  farthestRoom(from: PlayerSim[] = this.present, filter: (r: RoomState) => boolean = () => true): RoomState {
    const rooms = this.view.rooms.filter((r) => filter(r) && this.standIn(r));
    const score = (r: RoomState) => Math.min(...from.map((p) => dist2(p.move.x, p.move.z, r.x + r.w / 2, r.z + r.d / 2) + Math.abs(p.move.level - r.level) * 7), 99);
    return [...(rooms.length ? rooms : this.view.rooms)].sort((a, b) => score(b) - score(a))[0];
  }
  /** Somewhere to stand in a room, away from furniture. */
  standIn(r: RoomState): { level: number; x: number; z: number } | null {
    for (let i = 0; i < 24; i++) {
      const x = this.rng.range(r.x + 0.6, r.x + r.w - 0.6), z = this.rng.range(r.z + 0.6, r.z + r.d - 0.6);
      const c = this.world.clear(r.level, x, z, 0.32, true) && this.nav.standable(r.level, x, z); if (c && dist2(c.x, c.z, x, z) < 0.45) return { level: r.level, x, z };
    }
    return null;
  }

  // ---- change reporting ----------------------------------------------------------------------
  mark(...s: Slice[]) { for (const k of s) this.dirty.add(k); }
  fx(f: Fx, to?: string) {
    if (!to) { this.fxQueue.push(f); return; }
    const l = this.fxTo.get(to); if (l) l.push(f); else this.fxTo.set(to, [f]);
  }
  /** One of a creature's lines, said from where it stands. */
  speak(line: SpokenId, at: { x: number; z: number; y?: number; level?: number }, opts: { vol?: number; to?: string } = {}) {
    const all = SPOKEN[line].map((_, i) => i), fresh = all.filter((i) => i !== this.lastSaid.get(line)), n = this.rng.pick(fresh.length ? fresh : all); // not the same words twice running
    this.lastSaid.set(line, n); this.sound(`${VOICE}${line}:${n}`, { y: 1.7, ...at }, opts);
  }
  private lastSaid = new Map<SpokenId, number>();
  sound(id: string, at?: { x: number; z: number; y?: number; level?: number }, opts: { vol?: number; rate?: number; to?: string } = {}) {
    this.fx({ k: 'sound', id, vol: opts.vol, rate: opts.rate, ...(at ? { x: at.x, y: at.y ?? 1.2, z: at.z, level: at.level ?? 0 } : {}) }, opts.to);
  }
  say(text: string, tone: 'plain' | 'dread' | 'good' | 'bad' = 'plain', to?: string) { this.fx({ k: 'msg', text, tone }, to); }
  patch(room: RoomState, p: PropState, change: Partial<PropState>) {
    Object.assign(p, change);
    (this.delta.props ??= []).push({ room: room.id, id: p.id, ...change } as PropPatch);
  }
  addProp(room: RoomState, p: Omit<PropState, 'id'>): PropState {
    const prop: PropState = { id: this.id('p'), ...p };
    room.props.push(prop); (this.delta.addProps ??= []).push({ room: room.id, prop });
    return prop;
  }
  dropProp(room: RoomState, id: string) {
    room.props = room.props.filter((p) => p.id !== id);
    this.delta.addProps = this.delta.addProps?.filter((a) => a.prop.id !== id);
    (this.delta.dropProps ??= []).push({ room: room.id, id });
  }
  doorChanged(d: DoorState) { const l = (this.delta.doors ??= []); if (!l.includes(d)) l.push(d); }
  setLit(room: RoomState, lit: boolean) { room.lit = lit; (this.delta.lit ??= []).push([room.id, lit]); }
  marker(id: string, at: { x: number; y: number; z: number; level: number }, label: string, dur: number, color = '#e8b45a') {
    this.view.markers = this.view.markers.filter((m) => m.id !== id);
    this.view.markers.push({ id, ...at, label, until: this.now + dur, color }); this.mark('markers');
  }
  unmark(id: string) { const n = this.view.markers.length; this.view.markers = this.view.markers.filter((m) => m.id !== id); if (n !== this.view.markers.length) this.mark('markers'); }

  addDread(n: number) {
    const e = this.view.env;
    e.dread = clamp(e.dread + (n > 0 ? n * this.scale : n), 0, 100);
  }
  give(item: ItemId, n = 1) { this.view.inv[item] += n; this.mark('inv'); }
  take(item: ItemId): boolean { if (this.view.inv[item] <= 0) return false; this.view.inv[item]--; this.mark('inv'); return true; }
  addDoc(d: DocView, by?: string) {
    if (!this.docs.some((q) => q.id === d.id)) this.docs.push(d);
    for (const p of this.everyone) this.bus.to(p.id, 'doc', this.goals.docFor(d, p), p.id === by);
  }
  sendHand(p: PlayerSim) { this.bus.to(p.id, 'hand', p.hand); }

  // ---- doors, noise, harm --------------------------------------------------------------------
  setDoor(d: DoorState, open: boolean, quiet = false) {
    if (d.open === open) return;
    d.open = open; this.doorChanged(d);
    if (!quiet) this.sound(open ? 'door_open' : 'door_close', { x: d.x, z: d.z, level: d.level });
    if (!open) for (const p of this.present) if (p.move.level === d.level && dist2(p.move.x, p.move.z, d.x, d.z) < 1) this.unstick(p);
  }
  private unstick(p: PlayerSim) { const r = this.world.move(p.move.level, p.move.x, p.move.z, 0, 0, 0.27); p.move.x = r.x; p.move.z = r.z; }
  noise(at: { level: number; x: number; z: number }, radius: number, by?: PlayerSim) {
    const r = radius * (this.now < this.view.env.rainUntil ? 0.45 : 1) * (this.view.rule === 'thin' ? 1.6 : 1);
    for (const e of this.enemies) {
      const d = dist2(e.x, e.z, at.x, at.z) + Math.abs(e.level - at.level) * 4;
      if (d < r) e.hear(at, d / r, by);
    }
  }
  /** A voice in the room: talking carries a few steps, shouting carries through the house. */
  shout(pid: string, level: number) { const p = this.players.get(pid); if (!p?.present || this.ending || level < 0.12) return; this.noise(p.pos, level > 0.6 ? 16 : level > 0.3 ? 7 : 3, p); }
  hurt(p: PlayerSim, amount: number, by: EnemyKind | 'cabin', from?: { x: number; z: number }) {
    if (!p.present) return;
    p.hp -= amount * (this.difficulty === 'merciful' ? 0.75 : 1);
    if (p.hidden) { p.move.x = p.hideFrom.x; p.move.z = p.hideFrom.z; p.hidden = null; }
    this.stand(p); p.hold = null;
    const ang = from ? Math.atan2(from.x - p.move.x, from.z - p.move.z) : 0;
    this.fx({ k: 'hurt', from: ang }, p.id);
    this.sound('hurt', { ...p.pos }); this.addDread(3);
    if (p.hp > 0) return;
    p.hp = 0; p.life = 'down'; p.bleedEnd = this.now + BLEED_TIME; p.climb = null;
    this.say(`${p.name} yere düştü.`, 'bad');
    if (this.solo && p.secondWinds < (this.difficulty === 'merciful' ? 2 : 1)) {
      p.secondWinds++;
      this.after(5, () => {
        if (p.life !== 'down' || this.ending) return;
        this.revive(p, 40); this.addDread(12);
        this.say('Kabinin seninle işi bitmedi. Bir kereliğine ayağa kalkmana izin veriyor.', 'dread', p.id);
        for (const e of this.enemies) e.withdraw();
      });
    }
    void by;
  }
  revive(p: PlayerSim, hp: number) { p.life = 'alive'; p.hp = hp; p.bleedEnd = 0; this.sound('revive', { ...p.pos }); }
  kill(p: PlayerSim, why: string) {
    if (p.life === 'dead' || p.life === 'escaped') return;
    this.stand(p); p.life = 'dead'; p.hp = 0; p.hidden = null; p.hold = null; p.climb = null; p.bleedEnd = 0; p.battery = 100; p.queue = [];
    this.table.reclaim(p); this.sendHand(p);
    this.goals.reshareCipher();
    this.say(why, 'bad'); this.sound('toll'); this.addDread(8);
    if (!this.solo) this.after(2, () => this.say('Kabin seni bırakmadı. Kapılardan geçebilir, ışıkları ve kapıları oynatabilirsin.', 'plain', p.id));
  }

  // ---- structure -----------------------------------------------------------------------------
  /** Recompute collision and navigation, and publish rooms whose shape changed. */
  rebuild() {
    this.view.rooms = this.plan.rooms; this.view.doors = this.plan.doors; this.view.links = this.plan.links;
    this.world.rebuild(this.plan.rooms, this.plan.doors, this.plan.links);
    this.nav.rebuild(this.world, this.plan.rooms, this.plan.doors, this.plan.links);
  }
  private shape(r: RoomState) { return `${r.x},${r.z},${r.sockets.map((s) => s.id + s.door).join()},${r.windows.length},${this.plan.links.filter((l) => l.lower === r.id || l.upper === r.id).length}`; }
  publishStructure() {
    this.rebuild();
    for (const r of this.plan.rooms) {
      const s = this.shape(r);
      if (this.known.get(r.id) !== s) { this.known.set(r.id, s); (this.delta.rooms ??= []).push(r); }
    }
    this.mark('links');
  }
  /** Portraits earlier nights have earned, waiting for a wall. */
  private get gallery() { return (this.frames ??= UNLOCKS.flatMap((u) => (u.kind === 'portrait' && this.unlocked.has(u.id) ? [u.v] : []))); }
  private frames?: number[];
  private furnished = new Set<number>();
  furnish(r: RoomState) {
    if (this.furnished.has(r.id)) return;
    this.furnished.add(r.id);
    this.loot.stock(r); this.goals.onRoom(r);
    if (!['living', 'hall', 'corridor'].includes(r.type)) for (const p of r.props) if (p.kind === 'painting' && this.gallery.length && this.rng.chance(0.7)) p.v = this.gallery.pop()!;
    for (const d of this.plan.doors) if (d.b === r.id && !d.lock && !['hall', 'kitchen'].includes(r.type) && this.rng.chance(0.16)) d.lock = 'swollen';
  }
  /** After the plan grows: stock everything new (including any connecting passage) and tell everyone. */
  roomsGrew(doors: DoorState[] = this.plan.doors) {
    for (const r of this.plan.rooms) this.furnish(r);
    this.publishStructure();
    for (const d of doors) this.doorChanged(d);
  }
  dropDoors(ids: string[]) { (this.delta.dropDoors ??= []).push(...ids); }
  /** Shift the group's belongings out of the way when a room moves. */
  removeRoomDoors(ids: string[]) { this.delta.doors = this.delta.doors?.filter((d) => !ids.includes(d.id)); this.dropDoors(ids); }

  // ---- input ---------------------------------------------------------------------------------
  commands(pid: string, cmds: Cmd[]) {
    const p = this.players.get(pid);
    if (!p || this.ending) return;
    for (const c of cmds) if (p.queue.length < 90 && c.q > (p.queue.at(-1)?.q ?? p.ack)) p.queue.push(c);
  }

  // ---- simulation ----------------------------------------------------------------------------
  tick() {
    if (this.ending) return;
    const env = this.view.env;
    env.time += DT; this.tickNo++;
    if (this.timers.length) { const due = this.timers.filter((t) => t.at <= env.time); if (due.length) { this.timers = this.timers.filter((t) => t.at > env.time); for (const t of due) t.run(); } }
    for (const p of this.players.values()) this.tickPlayer(p);
    this.acts.tick(); this.table.tick(); this.goals.tick(); this.threats.tick(); this.director.tick();
    for (const e of [...this.enemies]) e.tick(DT);
    this.enemies = this.enemies.filter((e) => !e.gone);
    if (this.now < this.track && this.tickNo % 15 === 0) { for (const e of this.enemies) { const k = this.view.markers.find((q) => q.id === `seen${e.id}`); if (k) { k.x = e.x; k.z = e.z; k.level = e.level; } } this.mark('markers'); }
    const m = this.view.markers.length; this.view.markers = this.view.markers.filter((k) => k.until > env.time); if (m !== this.view.markers.length) this.mark('markers');
    this.checkEnd();
    if (this.tickNo % (TICK_RATE / SNAP_RATE) === 0) this.snapshot();
    this.flush();
  }

  private tickPlayer(p: PlayerSim) {
    if (!p.connected) {
      if (p.life !== 'dead' && p.life !== 'escaped' && this.now - p.goneAt > RECONNECT_GRACE) this.kill(p, `${p.name} bir daha dönmedi.`);
      return;
    }
    if (p.life === 'dead' && !this.solo) return this.tickGhost(p);
    if (p.life === 'down' && this.now > p.bleedEnd) this.kill(p, `${p.name} artık kabinin.`);
    p.budget = Math.min(9, p.budget + 1);
    const down = p.life === 'down', x0 = p.move.x, z0 = p.move.z;
    while (p.queue.length && p.budget >= 1) {
      const c = p.queue.shift()!; p.budget--; p.ack = c.q; p.yaw = c.yaw; p.pitch = clamp(c.pitch, -1.55, 1.55); p.buttons = c.b;
      if (p.free || down) stepMove(p.move, c, { world: this.world, rooms: this.view.rooms, down, cold: this.view.rule === 'cold' });
      else { p.move.vx = p.move.vz = 0; }
    }
    p.speed += (Math.hypot(p.move.x - x0, p.move.z - z0) / DT - p.speed) * 0.3;
    p.sprinting = p.speed > 3.2;
    if (p.climb) this.tickClimb(p);
    if (p.light) p.battery = Math.max(0, p.battery - DT * (100 / (this.view.rule === 'dim' ? 450 : 900)));
    p.hunted = p.present && this.enemies.some((e) => !e.banished && e.hunting && e.level === p.move.level && (e.target === p || (dist2(e.x, e.z, p.move.x, p.move.z) < 5 && this.roomOf(e.pos) === this.roomOf(p.pos))));
    if (p.hunted && p.seated) { this.stand(p); this.say('Sandalyeden fırladın. Peşindeki gitmeden oturamazsın.', 'bad', p.id); }
    if (p.free && p.speed > 0.5) {
      p.stepAt -= DT * p.speed;
      if (p.stepAt <= 0) { p.stepAt = p.sprinting ? 1.7 : 1.3; this.noise(p.pos, p.move.crouch ? 0.9 : p.sprinting ? 9 : 3.6, p); }
    }
    const room = this.roomOf(p.pos);
    if (room && !room.visited) { room.visited = true; (this.delta.rooms ??= []).push(room); this.goals.entered(room, p); }
  }
  private tickGhost(p: PlayerSim) {
    p.budget = Math.min(9, p.budget + 1); p.battery = Math.min(100, p.battery + DT * 5);
    while (p.queue.length && p.budget >= 1) {
      const c = p.queue.shift()!; p.budget--; p.ack = c.q; p.yaw = c.yaw; p.pitch = clamp(c.pitch, -1.55, 1.55); p.buttons = c.b;
      if (!p.climb) stepMove(p.move, c, { world: this.world, rooms: this.view.rooms, down: false, ghost: true });
    }
    if (p.climb) this.tickClimb(p);
  }
  startClimb(p: PlayerSim, linkId: string, silent = false) {
    const l = this.view.links.find((q) => q.id === linkId); if (!l) return;
    const up = p.move.level === l.level, dir = dirVec(up ? l.dirUpper : l.dirLower);
    p.climb = { link: l.id, up, t: 0, x0: p.move.x, z0: p.move.z, sx: l.x, sz: l.z, x1: l.x + dir.x * 0.95, z1: l.z + dir.z * 0.95 };
    p.move.vx = p.move.vz = 0;
    if (silent) return;
    this.sound('ladder', { x: l.x, z: l.z, level: p.move.level }); this.noise(p.pos, 5, p);
  }
  private tickClimb(p: PlayerSim) {
    const c = p.climb!; c.t += DT / 1.4;
    if (c.t < 1) return;
    p.move.x = c.x1; p.move.z = c.z1; p.move.level += c.up ? 1 : -1; p.climb = null;
  }
  private renderPos(p: PlayerSim): [number, number, number] {
    const base = p.move.level * LEVEL_H, c = p.climb;
    if (!c) return [p.move.x, base, p.move.z];
    const a = clamp(c.t / 0.25, 0, 1), b = clamp((c.t - 0.75) / 0.25, 0, 1), up = clamp((c.t - 0.15) / 0.7, 0, 1);
    const mix = (s: number, m: number, e: number) => s + (m - s) * a * 0.75 + (e - (s + (m - s) * 0.75)) * b;
    return [mix(c.x0, c.sx, c.x1), base + (c.up ? 1 : -1) * LEVEL_H * up, mix(c.z0, c.sz, c.z1)];
  }

  // ---- output --------------------------------------------------------------------------------
  private metas() { return this.everyone.map((p) => p.meta()); }
  private snapshot() {
    const r = (n: number) => Math.round(n * 1000) / 1000;
    const p = this.everyone.filter((q) => (q.life !== 'dead' || !this.solo) && q.life !== 'escaped' && q.connected).map((q): Snap['p'][number] => {
      const [x, y, z] = this.renderPos(q);
      const f = (q.move.crouch ? PF.crouch : 0) | (q.sprinting ? PF.sprint : 0) | (q.light ? PF.light : 0) | (q.hidden ? PF.hidden : 0) | (q.life === 'down' ? PF.down : 0)
        | (q.life === 'dead' ? PF.ghost : 0) | (q.climb ? PF.climb : 0) | (q.seated ? PF.seated : 0) | (q.speed > 0.3 ? PF.moving : 0) | (q.hold ? PF.busy : 0);
      return [q.id, r(x), r(y), r(z), r(q.seated ? Math.atan2(-(5 - q.move.x), -(4.2 - q.move.z)) : q.yaw), r(q.pitch), f, q.move.level];
    });
    const e = this.enemies.map((q) => q.snap());
    for (const q of this.players.values()) if (q.connected)
      this.bus.to(q.id, 'snap', { t: r(this.now), ack: q.ack, you: { ...q.move }, hold: q.hold && q.hold.need > 0 ? clamp(q.hold.t / q.hold.need, 0, 1) : 0, p, e });
  }
  private flush() {
    const env = this.view.env;
    if (this.tickNo % 8 === 0) {
      const metas = this.metas(), s = JSON.stringify(metas);
      if (s !== this.lastMetas) { this.lastMetas = s; this.view.players = metas; this.delta.players = metas; }
      const e = JSON.stringify({ ...env, time: 0, dread: Math.round(env.dread) });
      if (e !== this.lastEnv) { this.lastEnv = e; this.dirty.add('env'); }
    }
    for (const s of this.dirty) (this.delta as Record<string, unknown>)[s] = this.view[s];
    this.dirty.clear();
    if (Object.keys(this.delta).length) { this.bus.all('delta', this.delta); this.delta = {}; }
    if (this.fxQueue.length) { this.bus.all('fx', this.fxQueue); this.fxQueue = []; }
    if (this.fxTo.size) { for (const [id, f] of this.fxTo) this.bus.to(id, 'fx', f); this.fxTo.clear(); }
  }
  full(p: PlayerSim) {
    this.view.players = this.metas();
    this.bus.to(p.id, 'full', { view: this.view, hand: p.hand, docs: this.docs.map((d) => this.goals.docFor(d, p)), you: p.id, now: this.now, role: this.role(p) });
  }

  // ---- connection ----------------------------------------------------------------------------
  drop(pid: string) {
    const p = this.players.get(pid); if (!p || !p.connected) return;
    p.connected = false; p.goneAt = this.now; p.queue = []; p.hold = null; this.table.forfeit(p); this.stand(p);
    if (p.alive) this.say(`${p.name} hareketsiz kaldı.`, 'dread');
  }
  rejoin(pid: string): boolean {
    const p = this.players.get(pid); if (!p) return false;
    p.connected = true; p.queue = []; p.ack = 0; p.budget = 0;
    this.full(p); this.say(`${p.name} gözünü kırptı ve geri döndü.`);
    return true;
  }
  /** Someone chose to leave for good. */
  leave(pid: string) { const p = this.players.get(pid); if (p) { p.connected = false; this.kill(p, `${p.name} masadan kalktı.`); } }

  // ---- the house's friend --------------------------------------------------------------------
  role(p: PlayerSim) { return this.traitor?.id === p.id ? { exposed: this.traitor.exposed, readyAt: this.traitor.readyAt } : null; }
  /** Somebody is turned, or nobody is. The table is told only that the offer was made. */
  recruit() {
    if (this.traitor || this.solo) return; const pool = this.present, nobody = this.rng.chance(pool.length < 3 ? 0.4 : 0.15);
    this.view.table.pact = true; this.view.table.accuseAt = this.now + 30; this.mark('table');
    if (nobody || !pool.length) return;
    const p = this.rng.pick(pool); this.traitor = { id: p.id, exposed: false, readyAt: this.now + 25 }; this.bus.to(p.id, 'role', this.role(p));
  }
  /** Its one power: point the house at somebody. */
  betray(pid: string) {
    const t = this.traitor, p = this.players.get(pid); if (!t || t.id !== pid || t.exposed || !p?.present || this.now < t.readyAt || this.ending) return;
    const near = this.present.filter((q) => q !== p).sort((a, b) => dist2(a.move.x, a.move.z, p.move.x, p.move.z) - dist2(b.move.x, b.move.z, p.move.x, p.move.z))[0]; if (!near) return;
    t.readyAt = this.now + 45; this.bus.to(pid, 'role', this.role(p)); this.sound('whisper', undefined, { to: pid, vol: 0.7 });
    const hunters = this.enemies.filter((e) => !e.banished && ['guest', 'crawler', 'imitator'].includes(e.kind)); if (hunters.length) { for (const e of hunters) e.hear(near.pos, 0.1, near); this.say(`Ev, ${near.name} nerede öğrendi.`, 'plain', pid); return; }
    const r = this.roomOf(near.pos); if (r?.lit && this.view.env.power) { this.setLit(r, false); this.sound('switch', { x: near.move.x, z: near.move.z, level: r.level }); }
    for (const d of this.view.doors) if (r && !d.lock && (d.a === r.id || d.b === r.id) && d.open) this.setDoor(d, false);
    this.addDread(4); this.say(`${near.name} için ışıklar söndü.`, 'plain', pid);
  }
  accuse(by: PlayerSim, id: string) {
    const o = this.players.get(id), t = this.traitor; if (!o) return;
    if (t && t.id === id && !t.exposed) { t.exposed = true; this.bus.to(id, 'role', this.role(o)); this.addDread(-20); this.table.free(null); this.say(`${o.name} evle anlaşmıştı. Artık herkes biliyor.`, 'good'); this.sound('seal'); return; }
    this.addDread(12); this.sound('stinger'); this.say(`${o.name} suçsuzdu. Ev buna güldü.`, 'bad'); this.hurt(by, 25, 'cabin');
  }

  // ---- enemies -------------------------------------------------------------------------------
  spawn(kind: EnemyKind, opts: { x?: number; z?: number; level?: number } = {}): Enemy | null {
    const same = this.enemies.find((e) => e.kind === kind);
    if (same) { same.empower(); return same; }
    const e = spawnEnemy(this, kind, this.enemies.length + this.tickNo, opts);
    if (e) this.enemies.push(e);
    return e;
  }

  // ---- endings -------------------------------------------------------------------------------
  private checkEnd() {
    const all = this.everyone, env = this.view.env;
    if (!all.some((p) => p.connected)) return; // empty table: the lobby decides what to do
    const escaped = all.filter((p) => p.life === 'escaped'), left = all.filter((p) => p.life === 'alive' || p.life === 'down');
    if (env.exitOpen && env.finaleEnd && env.time > env.finaleEnd) return this.end(escaped.length ? 'left' : 'consumed');
    if (!left.length) return this.end(!escaped.length ? 'consumed' : escaped.length === all.length ? 'dawn' : 'left');
    const standing = left.some((p) => p.life === 'alive');
    const secondWind = this.solo && left[0].secondWinds > 0 && left[0].bleedEnd - this.now > BLEED_TIME - 6;
    if (!standing && !secondWind) this.end(escaped.length ? 'left' : 'consumed');
  }
  end(id: EndingId) {
    if (this.ending) return;
    const { title, text } = ENDINGS[id], all = this.everyone;
    const fate = (p: PlayerSim) => id === 'chair' ? (p.life === 'dead' ? 'Hatırlanıyor' : 'Bağışlandı') : id === 'collapse' ? 'Bir odaya dönüştü' : p.life === 'escaped' ? 'Yürüyüp çıktı' : p.life === 'dead' ? 'Holde asılı' : 'Masada kaldı';
    const t = this.traitor, them = t && this.players.get(t.id), won = !!t && !t.exposed && id !== 'chair' && all.some((p) => p.id !== t.id && p.life !== 'escaped');
    this.ending = {
      ...(t && them ? { traitor: { id: t.id, name: them.name, won, exposed: t.exposed } } : {}),
      id, title, text, night: `${this.seed}-${this.tickNo}`,
      stats: { time: Math.round(this.now), rooms: this.view.rooms.length, cards: this.stats.cards, truths: this.view.goals.truths, seals: this.goals.seals, revives: this.stats.revives },
      fates: this.everyone.map((p) => ({ id: p.id, name: p.name, color: p.color, fate: fate(p), out: p.life === 'escaped' })),
    };
    this.flush();
    this.bus.all('over', this.ending);
  }

  inReach(p: PlayerSim, x: number, z: number, level: number, reach = REACH) { return p.move.level === level && dist2(p.move.x, p.move.z, x, z) <= reach + 0.35; }
  card(id: string): CardInst { return { uid: this.nextId++, id: cardDef(id).id, smudged: false }; }
}
