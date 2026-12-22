/** What is hidden where. Contents never leave the server until someone opens the drawer. */
import { ITEM_LABEL } from '../../shared/prompts';
import { PROPS } from '../../shared/props';
import type { DocView, ItemId, PropState, RoomState, RoomType } from '../../shared/types';
import { LORE } from './lore';
import type { Match } from './match';
import type { PlayerSim } from './player';

type Entry = { item: ItemId; n?: number } | { doc: DocView } | { truth: true } | { card: true } | null;
interface Slot { room: RoomState; prop: PropState }

const TABLE: { w: number; e: () => Entry }[] = [
  { w: 34, e: () => null }, { w: 13, e: () => ({ item: 'candle' }) }, { w: 13, e: () => ({ item: 'battery' }) }, { w: 8, e: () => ({ item: 'medkit' }) },
  { w: 6, e: () => ({ item: 'key' }) }, { w: 6, e: () => ({ item: 'nails' }) }, { w: 12, e: () => ({ card: true }) },
];
const EXTRA: Partial<Record<RoomType, Entry[]>> = {
  bathroom: [{ item: 'medkit' }], storage: [{ item: 'battery', n: 2 }, { item: 'key' }, { item: 'candle', n: 2 }], guest: [{ item: 'medkit' }, { item: 'candle' }, { truth: true }],
  study: [{ item: 'medkit' }, { card: true }, { truth: true }], secret: [{ truth: true }, { item: 'medkit' }, { item: 'nails', n: 2 }], attic: [{ truth: true }, { item: 'key' }],
  basement: [{ item: 'battery' }, { item: 'nails', n: 2 }], bedroom: [{ item: 'candle' }], library: [{ truth: true }], children: [{ item: 'battery' }], kitchen: [{ item: 'candle' }, { item: 'battery' }],
};

export class Loot {
  private slots = new Map<string, Entry>();
  private docs = new Map<string, DocView>();
  private lore: DocView[];
  constructor(private m: Match) { this.lore = m.rng.shuffle([...LORE]); }

  docOn(prop: string) { return this.docs.get(prop); }
  hasNeeded(prop: string) { const e = this.slots.get(prop); return !!e && (('item' in e && ['keepsake', 'doll', 'cipher'].includes(e.item)) || ('doc' in e && /^(hour|order)/.test(e.doc.id))); }
  /** Unopened containers, optionally only those that still hold something. */
  closed(full = false): Slot[] {
    return this.m.view.rooms.flatMap((room) => room.props.filter((p) => PROPS[p.kind].act === 'search' && p.s === 0 && (!full || this.slots.get(p.id))).map((prop) => ({ room, prop })));
  }

  stock(room: RoomState) {
    const rng = this.m.rng, boxes = rng.shuffle(room.props.filter((p) => PROPS[p.kind].act === 'search' && p.s === 0));
    const sure = [...(EXTRA[room.type] ?? [])];
    for (const b of boxes) this.slots.set(b.id, sure.length ? sure.shift()! : rng.weighted(TABLE, (t) => t.w).e());
    if (room.type !== 'living' && this.lore.length && rng.chance(0.6)) this.paper(room, this.lore.pop()!);
  }
  /** Lay a readable page on one of the room's surfaces. */
  paper(room: RoomState, doc: DocView): boolean {
    const spots = this.m.plan.docSpots.get(room.id) ?? [];
    const s = spots.shift(); if (!s) return false;
    const p = this.m.addProp(room, { kind: 'doc', x: s.x, y: s.y, z: s.z, rot: s.rot, v: this.m.rng.int(0, 99), s: 0, data: doc.kind === 'cipher' ? 'Şifre Yaprağı' : doc.title });
    this.docs.set(p.id, doc);
    return true;
  }

  /** Hide something the group needs. Always succeeds: a searched drawer closes again if it must. */
  hide(what: ItemId | { doc: DocView } | { item: ItemId; n: number }, avoid: Set<number> = new Set()): Slot {
    const usable = (s: Slot) => !this.hasNeeded(s.prop.id) && s.room.type !== 'study' && s.room.type !== 'secret';
    let pool = this.closed().filter(usable);
    const fresh = pool.filter((s) => !avoid.has(s.room.id));
    if (fresh.length) pool = fresh;
    if (!pool.length) {
      const reopened = this.m.view.rooms.flatMap((room) => room.props.filter((p) => PROPS[p.kind].act === 'search' && p.s === 1).map((prop) => ({ room, prop }))).filter(usable);
      const pick = this.m.rng.pick(reopened); this.m.patch(pick.room, pick.prop, { s: 0 }); pool = [pick];
    }
    const s = this.m.rng.pick(pool);
    this.slots.set(s.prop.id, typeof what === 'string' ? { item: what } : what); avoid.add(s.room.id);
    return s;
  }
  /** A new hand: some drawers that were emptied have something in them again. */
  restock(n: number) {
    const used = this.m.view.rooms.flatMap((room) => room.props.filter((p) => PROPS[p.kind].act === 'search' && p.s === 1).map((prop) => ({ room, prop })));
    for (const { room, prop } of this.m.rng.shuffle(used).slice(0, n)) { this.m.patch(room, prop, { s: 0 }); this.slots.set(prop.id, this.m.rng.weighted(TABLE.slice(1), (t) => t.w).e()); }
  }
  refill(room: RoomState) {
    const used = room.props.filter((p) => PROPS[p.kind].act === 'search' && p.s === 1);
    if (!used.length) return;
    const p = this.m.rng.pick(used); this.m.patch(room, p, { s: 0 });
    this.slots.set(p.id, this.m.rng.pick<Entry>([{ item: 'medkit' }, { item: 'battery', n: 2 }, { card: true }]));
  }

  open(p: PlayerSim, room: RoomState, prop: PropState) {
    const e = this.slots.get(prop.id) ?? null; this.slots.delete(prop.id);
    if (!e) { this.m.say(this.m.rng.pick(['Tozdan başka bir şey yok.', 'Boş.', 'Düğmeler. Ölü bir güve.', 'Biri burayı çoktan karıştırmış.']), 'plain', p.id); return; }
    if ('item' in e) this.gain(p, e.item, e.n ?? 1);
    else if ('doc' in e) this.m.goals.foundDoc(e.doc, p);
    else if ('truth' in e) this.m.goals.truth(p);
    else this.m.table.found(p);
    void room;
  }
  gain(p: PlayerSim, item: ItemId, n = 1) {
    if (item === 'cipher') { this.m.goals.foundCipher(p); return; }
    this.m.give(item, n);
    this.m.say(`${p.name} buldu: ${n > 1 ? `${ITEM_LABEL[item]} x${n}` : ITEM_LABEL[item]}.`, 'good');
    if (item === 'doll') { this.m.say('Ilık. Sen bakmazken kıkırdıyor.', 'dread', p.id); this.m.sound('giggle', { ...p.pos }); }
  }
  parcel(p: PlayerSim) {
    for (const i of ['battery', 'medkit', 'candle', 'nails', 'key'] as ItemId[]) this.m.give(i);
    this.m.say(`${p.name} paketi açtı: pil, ilk yardım çantası, mum, çivi ve bir anahtar.`, 'good');
  }

  /** A place that holds something the group needs, nearest first. */
  needed(from: { x: number; z: number; level: number }): Slot | null {
    return this.closed(true).filter((s) => this.hasNeeded(s.prop.id))
      .sort((a, b) => this.far(a, from) - this.far(b, from))[0] ?? null;
  }
  private far(s: Slot, o: { x: number; z: number; level: number }) { return Math.hypot(s.prop.x - o.x, s.prop.z - o.z) + Math.abs(s.room.level - o.level) * 5; }
  /** A page that has reached the group some other way is no longer in its drawer. */
  forget(doc: string) { for (const [k, e] of this.slots) if (e && 'doc' in e && e.doc.id === doc) this.slots.set(k, null); }
  /** Pull a needed item straight out of its hiding place. */
  conjure(): ItemId | null {
    const s = this.m.rng.shuffle(this.closed(true).filter((q) => this.hasNeeded(q.prop.id) && 'item' in this.slots.get(q.prop.id)!))[0]; if (!s) return null;
    const e = this.slots.get(s.prop.id) as { item: ItemId }; this.slots.set(s.prop.id, null);
    return e.item;
  }
}
