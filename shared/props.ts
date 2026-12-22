/**
 * Every physical thing that can stand in a room. Dimensions are the collision footprint at rotation 0,
 * where the front of the prop faces +z. The client owns how each looks; the server only needs this table.
 */
export type Act =
  | 'search' | 'hide' | 'read' | 'take' | 'switch' | 'inspect' | 'table' | 'exit' | 'fuse' | 'lever'
  | 'boiler' | 'dial' | 'altar' | 'dolls' | 'gramophone' | 'musicbox' | 'answer' | 'gift' | 'sit' | 'phone';

export interface PropDef {
  w: number; d: number; h: number;
  solid?: boolean;
  /** Height that blocks sight; defaults to h for solids. */
  sight?: number;
  act?: Act;
  label?: string;
  hold?: number;
  /** For hiding places: which searcher will look here. */
  checkedBy?: 'guest' | 'crawler';
}
const define = <K extends string>(t: Record<K, PropDef>) => t;

export const PROPS = define({
  // living
  card_table: { w: 1.6, d: 1.6, h: 0.78, solid: true, act: 'table', label: 'Kart Masası' },
  chair: { w: 0.44, d: 0.44, h: 0.95, solid: true, sight: 0.46, act: 'sit', label: 'Sandalye' },
  armchair: { w: 0.86, d: 0.82, h: 0.98, solid: true },
  sofa: { w: 1.9, d: 0.84, h: 0.85, solid: true },
  fireplace: { w: 1.9, d: 0.5, h: 2.75, solid: true },
  clock: { w: 0.5, d: 0.34, h: 2.1, solid: true, act: 'inspect', label: 'Sarkaçlı Saat' },
  exit_door: { w: 1.3, d: 0.16, h: 2.3, act: 'exit', label: 'Kapı' },
  coat_rack: { w: 0.4, d: 0.4, h: 1.75, solid: true, sight: 0 },
  gramophone: { w: 0.5, d: 0.5, h: 1.25, solid: true, sight: 0.8, act: 'gramophone', label: 'Gramofon', hold: 0.8 },
  // storage furniture
  bookshelf: { w: 1.2, d: 0.34, h: 2.1, solid: true, act: 'search', label: 'Kitaplık', hold: 1.6 },
  bookstack: { w: 2.0, d: 0.5, h: 2.15, solid: true, act: 'search', label: 'Kütüphane Rafı', hold: 1.6 },
  dresser: { w: 1.1, d: 0.48, h: 0.92, solid: true, act: 'search', label: 'Çekmeceler', hold: 1.3 },
  nightstand: { w: 0.48, d: 0.4, h: 0.6, solid: true, act: 'search', label: 'Komodin', hold: 1.0 },
  desk: { w: 1.3, d: 0.65, h: 0.78, solid: true, act: 'search', label: 'Yazı Masası', hold: 1.4 },
  cabinet: { w: 0.9, d: 0.42, h: 1.75, solid: true, act: 'search', label: 'Dolap', hold: 1.4 },
  trunk: { w: 0.95, d: 0.5, h: 0.55, solid: true, act: 'search', label: 'Yolculuk Sandığı', hold: 1.8 },
  toychest: { w: 0.82, d: 0.46, h: 0.5, solid: true, act: 'search', label: 'Oyuncak Sandığı', hold: 1.4 },
  crate: { w: 0.7, d: 0.7, h: 0.66, solid: true, act: 'search', label: 'Kasa', hold: 1.6 },
  shelf_rack: { w: 1.4, d: 0.45, h: 1.9, solid: true, act: 'search', label: 'Raflar', hold: 1.6 },
  medcabinet: { w: 0.5, d: 0.14, h: 0.6, act: 'search', label: 'Ecza Dolabı', hold: 1.0 },
  workbench: { w: 1.6, d: 0.62, h: 0.92, solid: true, act: 'search', label: 'Tezgâh', hold: 1.5 },
  // hiding
  wardrobe: { w: 1.15, d: 0.6, h: 2.05, solid: true, act: 'hide', label: 'Gardırop', checkedBy: 'guest' },
  bed: { w: 1.5, d: 2.05, h: 0.62, solid: true, act: 'hide', label: 'Yatağın Altı', checkedBy: 'crawler' },
  bed_small: { w: 0.95, d: 1.8, h: 0.55, solid: true, act: 'hide', label: 'Yatağın Altı', checkedBy: 'crawler' },
  // kitchen & bath
  counter: { w: 1.6, d: 0.6, h: 0.92, solid: true, act: 'search', label: 'Dolap', hold: 1.2 },
  sink_counter: { w: 1.2, d: 0.6, h: 0.92, solid: true },
  stove: { w: 0.9, d: 0.65, h: 1.0, solid: true },
  icebox: { w: 0.8, d: 0.62, h: 1.6, solid: true, act: 'search', label: 'Buz Dolabı', hold: 1.2 },
  dining_table: { w: 1.5, d: 0.85, h: 0.76, solid: true, sight: 0 },
  stool: { w: 0.34, d: 0.34, h: 0.5, solid: true },
  bathtub: { w: 1.65, d: 0.76, h: 0.6, solid: true },
  toilet: { w: 0.42, d: 0.66, h: 0.8, solid: true },
  washbasin: { w: 0.6, d: 0.45, h: 0.85, solid: true, sight: 0 },
  // utility
  barrel: { w: 0.6, d: 0.6, h: 0.88, solid: true },
  crate_stack: { w: 1.1, d: 0.8, h: 1.35, solid: true },
  boiler: { w: 1.3, d: 1.2, h: 2.3, solid: true, act: 'boiler', label: 'Kazan Vanası', hold: 5 },
  pillar: { w: 0.42, d: 0.42, h: 2.75, solid: true },
  // ritual, children, special
  altar: { w: 1.5, d: 0.8, h: 0.88, solid: true, act: 'altar', label: 'Sunak', hold: 1.2 },
  candle_stand: { w: 0.28, d: 0.28, h: 1.35, solid: true, sight: 0 },
  tea_table: { w: 0.9, d: 0.9, h: 0.48, solid: true, act: 'dolls', label: 'Çay Partisi', hold: 1.0 },
  rocking_horse: { w: 0.36, d: 0.9, h: 0.8, solid: true, sight: 0.4 },
  dollhouse: { w: 0.85, d: 0.45, h: 0.95, solid: true, act: 'search', label: 'Bebek Evi', hold: 1.4 },
  music_box: { w: 0.3, d: 0.3, h: 0.25, act: 'musicbox', label: 'Müzik Kutusu', hold: 2 },
  lockbox: { w: 0.5, d: 0.5, h: 1.05, solid: true, act: 'dial', label: 'Dört Kadranlı Kasa' },
  mirror: { w: 0.7, d: 0.3, h: 1.75, solid: true, act: 'inspect', label: 'Boy Aynası' },
  rocking_chair: { w: 0.6, d: 0.85, h: 1.05, solid: true, sight: 0.5 },
  plant: { w: 0.36, d: 0.36, h: 0.95, solid: true, sight: 0 },
  // wall mounted, no collision
  painting: { w: 0.62, d: 0.05, h: 0.8, act: 'inspect', label: 'Portre' },
  switch: { w: 0.15, d: 0.05, h: 0.22, act: 'switch', label: 'Işık Düğmesi' },
  fusebox: { w: 0.42, d: 0.14, h: 0.6, act: 'fuse', label: 'Sigorta Kutusu', hold: 3 },
  flue_lever: { w: 0.24, d: 0.2, h: 0.6, act: 'lever', label: 'Baca Kolu', hold: 5 },
  vent: { w: 0.62, d: 0.06, h: 0.42 },
  // floor dressing, no collision
  rug: { w: 2.6, d: 1.8, h: 0.01 },
  rug_round: { w: 2.4, d: 2.4, h: 0.01 },
  ritual_circle: { w: 3.6, d: 3.6, h: 0.01 },
  papers: { w: 0.6, d: 0.5, h: 0.01 },
  book_pile: { w: 0.4, d: 0.34, h: 0.3 },
  bottles: { w: 0.4, d: 0.24, h: 0.3 },
  dishes: { w: 0.5, d: 0.35, h: 0.14 },
  pots: { w: 0.8, d: 0.2, h: 0.4 },
  debris: { w: 0.8, d: 0.7, h: 0.08 },
  stain: { w: 1.2, d: 1.2, h: 0.01 },
  toys: { w: 0.7, d: 0.6, h: 0.16 },
  // emissive dressing
  candles: { w: 0.24, d: 0.2, h: 0.2 },
  lantern: { w: 0.2, d: 0.2, h: 0.34 },
  table_lamp: { w: 0.26, d: 0.26, h: 0.5 },
  // spawned during play
  placed_candle: { w: 0.14, d: 0.14, h: 0.22 },
  doc: { w: 0.24, d: 0.32, h: 0.02, act: 'read', label: 'Kâğıt' },
  item: { w: 0.22, d: 0.22, h: 0.12, act: 'take', label: 'Eşya' },
  telephone: { w: 0.36, d: 0.36, h: 1.02, solid: true, sight: 0, act: 'phone', label: 'Telefon', hold: 2.5 },
  supply_box: { w: 0.5, d: 0.4, h: 0.35, act: 'gift', label: 'Malzeme Paketi', hold: 1.5 },
  knock: { w: 0.9, d: 0.1, h: 1.9, act: 'answer', label: 'Tahtalı Kapı', hold: 1.2 },
});

export type PropKind = keyof typeof PROPS;
export const propDef = (k: PropKind): PropDef => PROPS[k];
