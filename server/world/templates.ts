/**
 * Hand-authored room templates. Coordinates are local: x in [0,w], z in [0,d], north wall at z = 0.
 * Sockets sit at half-integers so any two rooms can line up on the integer grid.
 * To add a room: add a RoomType, a template here, a look in client/src/render/roomStyle.ts, and a card.
 */
import { CEIL_H, WALL } from '../../shared/constants';
import { PROPS, type PropKind } from '../../shared/props';
import type { Rng } from '../../shared/rng';
import type { Dir, LightState, RoomType } from '../../shared/types';

export type Side = 'n' | 's' | 'e' | 'w';
export interface LProp { kind: PropKind; x: number; y: number; z: number; rot: number; v: number; s: number; data?: string }
export interface LLight { kind: LightState['kind']; x: number; y: number; z: number; electric: boolean }
export interface LSpot { x: number; y: number; z: number; rot: number }

export class Layout {
  props: LProp[] = []; lights: LLight[] = []; docs: LSpot[] = []; windows: { side: Side; at: number; w: number }[] = [];
  hatch: { x: number; z: number; dir: Dir } | null = null;
  constructor(readonly w: number, readonly d: number, readonly rng: Rng) {}

  at(kind: PropKind, x: number, z: number, rot = 0, y = 0, s = 0): LProp {
    const p: LProp = { kind, x, y, z, rot, v: this.rng.int(0, 999), s };
    this.props.push(p);
    return p;
  }
  /** Place a prop with its back against a wall. */
  against(side: Side, kind: PropKind, at: number, y = 0, s = 0): LProp {
    const off = WALL + PROPS[kind].d / 2 + 0.005;
    switch (side) {
      case 'n': return this.at(kind, at, off, 0, y, s);
      case 's': return this.at(kind, at, this.d - off, 2, y, s);
      case 'w': return this.at(kind, off, at, 1, y, s);
      case 'e': return this.at(kind, this.w - off, at, 3, y, s);
    }
  }
  light(kind: LLight['kind'], x: number, z: number, y: number, electric = kind === 'ceiling' || kind === 'lamp'): void {
    this.lights.push({ kind, x, y, z, electric });
  }
  ceiling(x: number, z: number): void { this.light('ceiling', x, z, CEIL_H - 0.55); }
  lamp(x: number, z: number, y: number): void { this.at('table_lamp', x, z, 0, y); this.light('lamp', x, z, y + 0.42); }
  candle(x: number, z: number, y: number): void { this.at('candles', x, z, this.rng.range(0, 4), y); this.light('candle', x, z, y + 0.26); }
  doc(x: number, z: number, y: number): void { this.docs.push({ x, y, z, rot: this.rng.range(-0.3, 0.3) }); }
  window(side: Side, at: number, w = 1.1): void { this.windows.push({ side, at, w }); }
}

export interface Template {
  w: number; d: number; sockets: [Side, number][]; levels: number[];
  /** Lock applied to the first door that opens onto this room. */
  lock?: 'key'; build: (L: Layout) => void;
}

export const TEMPLATES: Record<RoomType, Template> = {
  living: {
    w: 9, d: 8, levels: [0], sockets: [['s', 2.5], ['s', 6.5], ['e', 2.5], ['e', 5.5]],
    build(L) {
      L.against('n', 'exit_door', 4.5);
      L.window('n', 1.9); L.window('n', 7.1);
      L.against('w', 'fireplace', 4); L.light('fire', 0.85, 4, 0.55);
      L.against('w', 'trunk', 1.5);
      L.against('w', 'bookshelf', 6.75);
      L.at('sofa', 2.25, 4, 3); L.at('armchair', 2.1, 5.8, 2.6);
      L.at('rug', 5, 4.2, 0);
      L.at('card_table', 5, 4.2); L.candle(5.44, 3.72, 0.78);
      L.at('chair', 5, 2.95, 0); L.at('chair', 5, 5.45, 2); L.at('chair', 6.25, 4.2, 3); L.at('chair', 3.75, 4.2, 1);
      L.ceiling(5, 4.2);
      L.against('e', 'cabinet', 4); L.against('e', 'clock', 7.35);
      L.at('gramophone', 8.4, 0.65, 3.6); L.at('coat_rack', 3.1, 0.5);
      L.against('w', 'painting', 2.45, 1.35); L.against('s', 'painting', 4.5, 1.35); L.against('e', 'painting', 6.5, 1.35);
      L.against('s', 'switch', 3.35, 1.2); L.against('s', 'vent', 7.7, 0.12);
      L.at('papers', 7.4, 6.6, 0.4); L.candle(0.32, 6.3, 2.12);
      L.doc(0.45, 1.5, 0.57); L.doc(8.6, 4.1, 1.76);
    },
  },
  hall: {
    w: 3, d: 9, levels: [0], sockets: [['w', 1.5], ['w', 6.5], ['e', 2.5], ['e', 6.5], ['n', 1.5], ['s', 1.5]],
    build(L) {
      L.against('w', 'dresser', 4.1); L.lamp(0.4, 3.8, 0.92);
      L.against('w', 'clock', 2.9); L.against('e', 'fusebox', 4.2, 1.15);
      L.against('e', 'wardrobe', 8.05);
      L.at('rug', 1.5, 4.5, 1); L.ceiling(1.5, 2.4); L.ceiling(1.5, 6.6);
      L.against('w', 'painting', 5.2, 1.35); L.against('e', 'painting', 5.3, 1.35); L.against('e', 'painting', 1.2, 1.35);
      L.against('w', 'switch', 0.7, 1.2); L.against('w', 'vent', 8.5, 0.12);
      L.hatch = { x: 0.5, z: 7.5, dir: 1 };
      L.doc(0.4, 4.35, 0.93);
    },
  },
  kitchen: {
    w: 6, d: 6, levels: [0], sockets: [['w', 2.5], ['s', 3.5], ['e', 4.5]],
    build(L) {
      L.against('n', 'counter', 1.0); L.against('n', 'sink_counter', 2.45); L.against('n', 'stove', 3.55);
      L.against('n', 'flue_lever', 4.45, 1.1); L.against('n', 'icebox', 5.35);
      L.window('n', 2.45); L.against('n', 'pots', 0.95, 1.62);
      L.at('dishes', 1.1, 0.42, 0, 0.92); L.at('bottles', 0.45, 0.4, 0.2, 0.92);
      L.at('dining_table', 2.9, 3.3); L.at('chair', 2.6, 2.6, 0.1); L.at('chair', 3.1, 4.05, 1.85); L.at('dishes', 2.7, 3.3, 0.6, 0.76);
      L.candle(3.3, 3.35, 0.76);
      L.against('e', 'cabinet', 2.2); L.against('w', 'shelf_rack', 4.75); L.at('barrel', 5.45, 5.5);
      L.ceiling(2.9, 3.1); L.against('w', 'switch', 3.4, 1.2); L.against('s', 'vent', 1.6, 0.12);
      L.at('stain', 4.4, 4.2, 0.7); L.doc(3.25, 3.05, 0.77); L.hatch = { x: 4.5, z: 2.5, dir: 0 };
    },
  },
  bedroom: {
    w: 6, d: 6, levels: [0], sockets: [['s', 1.5], ['e', 4.5], ['w', 4.5]],
    build(L) {
      L.against('n', 'bed', 3); L.against('n', 'nightstand', 1.9); L.against('n', 'nightstand', 4.1); L.lamp(1.9, 0.35, 0.6);
      L.window('n', 0.95); L.window('n', 5.05);
      L.against('w', 'wardrobe', 2.4); L.against('e', 'dresser', 2.6); L.candle(5.6, 2.3, 0.92);
      L.at('trunk', 3, 2.62); L.against('s', 'mirror', 5.2); L.at('rocking_chair', 5.15, 1.15, 3.6);
      L.at('rug', 3, 3.7); L.ceiling(3, 3.4);
      L.against('s', 'painting', 3.4, 1.35); L.against('w', 'painting', 3.4, 1.35); L.against('s', 'switch', 2.4, 1.2);
      L.against('w', 'vent', 5.5, 0.12); L.hatch = { x: 2.5, z: 4.5, dir: 1 };
      L.doc(4.1, 0.38, 0.61); L.doc(5.6, 2.85, 0.93);
    },
  },
  bathroom: {
    w: 4, d: 5, levels: [0], sockets: [['s', 1.5], ['e', 3.5]],
    build(L) {
      L.against('n', 'bathtub', 1.05); L.against('n', 'washbasin', 2.75); L.against('n', 'medcabinet', 2.75, 1.25);
      L.against('w', 'toilet', 2.3); L.against('e', 'cabinet', 1.75); L.window('w', 3.5, 0.7);
      L.ceiling(2, 2.4); L.at('stain', 1.6, 1.9, 0.3); L.at('stain', 2.6, 3.4, 1.4); L.candle(1.7, 0.25, 0.6);
      L.against('s', 'switch', 2.4, 1.2); L.against('s', 'vent', 3.2, 0.12); L.doc(3.7, 1.7, 1.76);
    },
  },
  basement: {
    w: 9, d: 7, levels: [-1], sockets: [['w', 3.5], ['s', 6.5], ['e', 4.5]],
    build(L) {
      L.against('n', 'boiler', 2); L.light('ember', 2, 1.75, 0.6);
      L.against('n', 'workbench', 5.1); L.candle(4.6, 0.4, 0.92); L.against('n', 'shelf_rack', 7.3);
      L.at('barrel', 8.45, 1.7); L.at('barrel', 8.4, 2.45); L.at('crate', 1, 6.3, 2); L.at('crate', 1.85, 6.35, 2);
      L.at('crate_stack', 3.3, 6.3, 2); L.against('s', 'wardrobe', 4.85); L.against('s', 'trunk', 8);
      L.at('pillar', 3, 3.5); L.at('pillar', 6.2, 3.5);
      L.ceiling(4.5, 5); L.against('s', 'switch', 5.6, 1.2); L.against('n', 'vent', 3.7, 0.2);
      L.at('debris', 7.6, 3.4, 0.8); L.at('debris', 1, 4.8, 2.1); L.at('stain', 5.4, 2.2, 0.4);
      L.hatch = { x: 4.5, z: 3.5, dir: 0 }; L.doc(5.4, 0.45, 0.93);
    },
  },
  attic: {
    w: 10, d: 6, levels: [1], sockets: [],
    build(L) {
      L.against('n', 'trunk', 1.2); L.against('n', 'trunk', 2.5); L.against('n', 'dresser', 6.6); L.candle(6.3, 0.35, 0.92);
      L.against('n', 'dollhouse', 8.3); L.against('s', 'wardrobe', 2.2); L.against('s', 'bookshelf', 6.6);
      L.at('rocking_chair', 8.2, 2.7, 3); L.at('crate', 8.7, 5, 2); L.at('crate_stack', 4.4, 5.35, 2); L.at('mirror', 0.6, 4.7, 1.3);
      L.window('w', 3, 0.9); L.window('e', 3, 0.9);
      L.ceiling(5, 3.4); L.against('s', 'switch', 5.6, 1.2); L.against('s', 'vent', 3.4, 0.12);
      L.at('toys', 7.2, 3.5, 0.5); L.at('papers', 2.4, 3.4, 0.8); L.at('book_pile', 7.7, 4.8, 0.3); L.at('plant', 9.4, 0.6);
      L.hatch = { x: 4.5, z: 2.5, dir: 0 }; L.doc(6.95, 0.4, 0.93); L.doc(1.2, 0.4, 0.57);
    },
  },
  storage: {
    w: 5, d: 5, levels: [0, -1], sockets: [['s', 2.5], ['w', 3.5]],
    build(L) {
      L.against('n', 'shelf_rack', 1.05); L.against('n', 'shelf_rack', 2.6); L.at('crate_stack', 4.2, 0.65);
      L.against('w', 'trunk', 2); L.at('crate', 4.4, 1.85, 3); L.at('barrel', 4.5, 2.75); L.at('barrel', 4.45, 3.5); L.at('crate', 4.4, 4.4, 3);
      L.at('lantern', 4.4, 1.85, 0.5, 0.66); L.light('lantern', 4.4, 1.85, 0.95);
      L.ceiling(3.6, 3.9); L.against('w', 'switch', 2.75, 1.2); L.against('s', 'vent', 0.9, 0.12);
      L.at('debris', 1, 4.4, 0.7); L.at('book_pile', 0.45, 4.6, 0.2);
      L.hatch = { x: 2.5, z: 2.5, dir: 0 }; L.doc(0.45, 2, 0.57);
    },
  },
  library: {
    w: 8, d: 7, levels: [0], sockets: [['w', 3.5], ['s', 5.5], ['e', 2.5]],
    build(L) {
      [0.8, 2.05, 3.3, 4.55, 5.8, 7.05].forEach((x, i) => L.against('n', 'bookshelf', x, 0, i % 2 ? -1 : 0));
      L.at('bookstack', 3.1, 3.1); L.at('bookstack', 3.1, 4.9, 0, 0, -1);
      L.at('rug', 5.6, 3.6, 1); L.at('lockbox', 5.4, 3.3);
      L.against('w', 'desk', 5.9); L.lamp(0.42, 6.3, 0.78); L.at('chair', 1.1, 5.8, 2.8);
      L.at('armchair', 7.2, 5.9, 2.5); L.window('s', 2.4); L.window('e', 5.4);
      L.ceiling(5.4, 3.3); L.ceiling(2.6, 2); L.candle(5.05, 0.3, 2.12);
      L.against('w', 'switch', 2.6, 1.2); L.against('e', 'vent', 4.1, 0.12);
      L.at('book_pile', 1.6, 1.4, 0.6); L.at('book_pile', 4.6, 6.4, 1.7); L.at('papers', 2, 6.1, 0.3); L.at('papers', 6.7, 1.3, 1.2);
      L.hatch = { x: 6.5, z: 4.5, dir: 3 }; L.doc(0.45, 5.6, 0.79); L.doc(5.4, 3.42, 1.06);
    },
  },
  children: {
    w: 6, d: 6, levels: [0], sockets: [['w', 4.5], ['s', 3.5]],
    build(L) {
      L.against('n', 'bed_small', 0.95); L.against('n', 'nightstand', 1.95); L.lamp(1.95, 0.35, 0.6);
      L.against('n', 'dollhouse', 3.4); L.window('n', 4.9);
      L.against('e', 'toychest', 2); L.against('e', 'dresser', 4.1); L.at('music_box', 5.6, 3.8, 3, 0.92);
      L.at('rug_round', 3.2, 3); L.at('tea_table', 3.2, 3);
      L.at('stool', 3.2, 2.25); L.at('stool', 3.2, 3.75); L.at('stool', 3.95, 3); L.at('stool', 2.45, 3);
      L.at('rocking_horse', 0.8, 2.85, 0.3); L.at('toys', 1.8, 5.2, 0.9); L.at('toys', 4.9, 5.3, 2.2);
      L.ceiling(3.2, 3.2); L.against('w', 'switch', 3.6, 1.2); L.against('s', 'vent', 1.3, 0.12); L.against('w', 'painting', 1.9, 1.3); L.candle(5.6, 4.4, 0.92);
      L.doc(1.95, 0.45, 0.61);
    },
  },
  ritual: {
    w: 8, d: 8, levels: [0, -1], sockets: [['s', 3.5], ['w', 2.5]],
    build(L) {
      L.at('altar', 4, 1.15); L.at('ritual_circle', 4, 4.2);
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i * Math.PI * 2) / 5, x = 4 + Math.cos(a) * 2.25, z = 4.2 + Math.sin(a) * 2.25;
        L.at('candle_stand', x, z);
        L.light('candle', x, z, 1.59);
      }
      for (const [x, z] of [[1.7, 1], [6.3, 1], [1.5, 6.6], [6.3, 6.6]]) L.at('pillar', x, z);
      L.light('ember', 4, 1.6, 0.35);
      L.against('e', 'trunk', 4); L.against('e', 'cabinet', 5.6); L.against('w', 'wardrobe', 5.1);
      L.against('n', 'painting', 2.7, 1.35); L.against('n', 'painting', 5.3, 1.35); L.against('s', 'vent', 5.3, 0.12);
      L.at('stain', 4, 4.2, 0.2); L.at('debris', 7, 7, 0.4); L.doc(3.5, 1.15, 0.89);
    },
  },
  study: {
    w: 5, d: 5, levels: [0], lock: 'key', sockets: [['w', 2.5]],
    build(L) {
      L.at('desk', 3.1, 2.3, 0); L.at('armchair', 3.1, 1.35, 0); L.lamp(3.55, 2.25, 0.78);
      L.against('n', 'cabinet', 1.1); L.against('n', 'bookshelf', 4.15);
      L.against('s', 'wardrobe', 1.1); L.against('s', 'trunk', 3.4); L.window('e', 2.6);
      L.at('rug', 2.6, 2.9); L.ceiling(2.5, 3); L.against('w', 'switch', 1.65, 1.2); L.against('s', 'painting', 2.3, 1.4); L.against('n', 'painting', 2.4, 1.4);
      L.against('e', 'vent', 4.2, 0.12); L.at('papers', 2.2, 3.6, 0.6); L.doc(2.8, 2.3, 0.79); L.doc(3.4, 4.6, 0.57);
    },
  },
  secret: {
    w: 4, d: 4, levels: [0, -1], sockets: [['s', 1.5]],
    build(L) {
      L.against('n', 'desk', 1.6); L.candle(1.2, 0.4, 0.78); L.against('e', 'trunk', 1.5); L.against('e', 'cabinet', 2.8);
      L.at('ritual_circle', 1.9, 2.2); L.against('w', 'painting', 1.6, 1.4); L.against('w', 'painting', 2.6, 1.4);
      L.at('papers', 2.6, 3.1, 0.2); L.doc(1.8, 0.45, 0.79); L.doc(3.6, 1.5, 0.57);
    },
  },
  corridor: {
    // Three identical four-metre bays let the movement code fold the corridor back on itself unseen.
    w: 3, d: 15, levels: [0], sockets: [['n', 1.5], ['s', 1.5]],
    build(L) {
      for (const z of [3.5, 7.5, 11.5]) { L.ceiling(1.5, z); const p = L.against('w', 'painting', z, 1.35); p.v = 7; }
      for (const z of [1.5, 5.5, 9.5, 13.5]) { const p = L.against('e', 'painting', z, 1.35); p.v = 13; }
      L.against('e', 'switch', 0.6, 1.2); L.against('w', 'dresser', 1.6); L.against('e', 'nightstand', 14.2); L.doc(2.6, 14.2, 0.61);
    },
  },
  passage: {
    w: 3, d: 5, levels: [0, -1], sockets: [['n', 1.5], ['s', 1.5], ['e', 2.5], ['w', 2.5]],
    build(L) {
      L.ceiling(1.5, 2.5); L.against('w', 'painting', 0.9, 1.35); L.against('e', 'switch', 1.5, 1.2);
      L.at('debris', 2.2, 4, 0.6); L.at('plant', 0.45, 4.4);
    },
  },
  guest: {
    w: 6, d: 5, levels: [0], sockets: [['s', 4.5], ['w', 3.5]],
    build(L) {
      L.against('n', 'bed', 4.4); L.against('n', 'nightstand', 3.3); L.lamp(3.3, 0.35, 0.6); L.against('n', 'wardrobe', 1.1);
      L.window('n', 2.4, 0.9); L.window('e', 1.5); L.against('e', 'dresser', 2.9); L.at('rocking_chair', 0.8, 2.2, 1.2);
      L.at('rug', 3.6, 3.2); L.ceiling(4.1, 3.2); L.against('s', 'painting', 2.2, 1.35); L.against('e', 'painting', 4.1, 1.35);
      L.against('s', 'switch', 3.6, 1.2); L.against('s', 'vent', 1.2, 0.12); L.at('plant', 5.5, 4.5); L.candle(5.6, 2.6, 0.92);
      L.hatch = { x: 2.5, z: 2.5, dir: 0 }; L.doc(5.6, 3.2, 0.93);
    },
  },
};
