import type { RoomType } from '../../../shared/types';
import type { MatKey } from './materials';
type Coat = [MatKey, number];
export interface RoomStyle { floor: Coat; low: Coat | null; high: Coat; ceil: Coat; trim: number; beams: boolean; step: 'wood' | 'stone' | 'tile'; ambience: string; moan?: number }
const S = (floor: Coat, low: Coat | null, high: Coat, ceil: Coat, trim: number, beams: boolean, step: RoomStyle['step'] = 'wood', ambience = 'amb_house'): RoomStyle => ({ floor, low, high, ceil, trim, beams, step, ambience });
const BOARD: Coat = ['boards', 0xffffff], CEIL: Coat = ['boards', 0xb8a894];
export const ROOM_STYLE: Record<RoomType, RoomStyle> = {
  living: S(['floor', 0xffffff], ['boards', 0xe8d8c4], ['paper', 0xd8d4b8], CEIL, 0x5e3f2c, true),
  hall: S(['floor', 0xe0d4c8], ['boards', 0xd8c8b4], ['paper', 0xb9b49a], CEIL, 0x5e3f2c, false),
  kitchen: S(['tile', 0xe4dcc8], ['boards', 0xb9c4ac], ['plaster', 0xd8cfb8], CEIL, 0x74836d, true, 'tile'),
  bedroom: S(['floor', 0xe8dccc], null, ['paper', 0xd4b8a8], ['plaster', 0xc4bba8], 0x5e3f2c, false),
  bathroom: S(['tile', 0xffffff], ['tile', 0xc4d0c8], ['plaster', 0xb8c0b0], ['plaster', 0xb0b0a0], 0xb0a890, false, 'tile'),
  basement: S(['earth', 0xffffff], null, ['stone', 0xe0d8cc], ['boards', 0x8a7a68], 0x4a3a2c, true, 'stone', 'amb_basement'),
  attic: S(['floor', 0xb8a890], null, BOARD, ['boards', 0xc8b8a4], 0x5e4a38, true, 'wood', 'amb_wind'),
  storage: S(['floor', 0xb4a490], null, ['boards', 0xe0d0bc], CEIL, 0x5e4a38, false),
  library: S(['floor', 0xd8c4b0], ['boards', 0xc4a48c], ['paper', 0x9cab94], CEIL, 0x4a3022, true),
  children: S(['floor', 0xf0e0cc], ['boards', 0xb8c4c4], ['paper', 0xd8c49a], ['plaster', 0xc8c0a8], 0x8a9a94, false),
  ritual: S(['stone', 0xb0a8a0], null, ['stone', 0xc0b6ae], ['stone', 0x8a8078], 0x3a3430, false, 'stone', 'amb_ritual'),
  study: S(['floor', 0xc4a890], ['boards', 0xb08c74], ['paper', 0xa88a74], CEIL, 0x4a3022, true),
  secret: S(['earth', 0xe0d8cc], null, ['boards', 0x9a8874], ['boards', 0x7a6a58], 0x3a2c20, false, 'stone', 'amb_whisper'),
  corridor: S(['floor', 0xc8b8a8], ['boards', 0xb8a48c], ['paper', 0xa8745c], ['plaster', 0x988c78], 0x4a3022, false),
  guest: S(['floor', 0xdccab4], null, ['paper', 0xb0bcae], ['plaster', 0xc0b8a4], 0x5e3f2c, false),
  passage: S(['floor', 0xb0a090], null, ['boards', 0xc8b8a4], CEIL, 0x5e4a38, false),
};
export const ROOM_NAME: Record<RoomType, string> = { living: 'Oturma Odası', hall: 'Hol', kitchen: 'Mutfak', bedroom: 'Yatak Odası', bathroom: 'Banyo', basement: 'Bodrum', attic: 'Tavan Arası', storage: 'Kiler', library: 'Kütüphane', children: 'Çocuk Odası', ritual: 'Adı Olmayan Oda', study: 'Çalışma Odası', secret: 'Planda Olmayan Oda', corridor: 'Uzun Koridor', guest: 'Misafir Odası', passage: 'Geçit' };
