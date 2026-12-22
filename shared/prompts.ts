/** What a player may do with the thing in front of them. The client shows it; the server enforces it. */
import { PROPS } from './props';
import type { DoorState, GameView, LinkState, PlayerMeta, PropState, RoomState, StakeId } from './types';

export interface Prompt { verb: string; label: string; hold: number; blocked?: string }
const ok = (verb: string, label: string, hold = 0): Prompt => ({ verb, label, hold });
const task = (v: GameView, id: StakeId) => v.goals.stakes.find((s) => s.id === id);
const NOT_YET = 'Henüz sırası gelmedi';
const no = (label: string, blocked: string): Prompt => ({ verb: '', label, hold: 0, blocked });

export const ITEM_LABEL: Record<string, string> = {
  key: 'Eski Anahtar', battery: 'Pil', medkit: 'İlk Yardım Çantası', candle: 'Mum', nails: 'Demir Çiviler', keepsake: 'Hatıra', doll: 'Oyuncak Bebek', cipher: 'Şifre Yaprağı',
};

export function doorPrompt(v: GameView, d: DoorState): Prompt {
  switch (d.lock) {
    case 'key': return v.inv.key > 0 ? ok('Kilidi aç', 'Kapı (anahtar harcar)', 1.2) : no('Kilitli Kapı', 'Anahtar gerekiyor');
    case 'swollen': return ok('Zorla', v.players.filter((p) => p.life === 'alive' && p.connected).length > 1 ? 'Şişmiş Kapı (iki kişi)' : 'Şişmiş Kapı', 7);
    case 'curse': return no('Kapı', 'Kıpırdamıyor');
    case 'nailed': return ok('Çivileri sök', 'Kapı', 4);
    default: return ok(d.open ? 'Kapat' : 'Aç', 'Kapı');
  }
}
export const linkPrompt = (l: LinkState, level: number): Prompt => level === l.level ? ok('Yukarı tırman', 'Merdiven') : ok('Aşağı in', 'Merdiven');

export function playerPrompt(v: GameView, other: PlayerMeta): Prompt | null {
  if (other.life === 'down') return ok('Ayağa kaldır', other.name, v.inv.medkit > 0 ? 2.5 : 5);
  if (other.life === 'alive' && other.hp < 75 && v.inv.medkit > 0) return ok('Yarasını sar', `${other.name} (ilk yardım harcar)`, 2.5);
  return null;
}

/** What the dead can still do: small things, and each costs some of what is left of them. */
export const GHOST_COST = 25, GHOST_KNOCK = 40;
export function ghostPrompt(v: GameView, room: RoomState | null, p: PropState | null, d: DoorState | null, l: LinkState | null, me: PlayerMeta): Prompt | null {
  if (l) return linkPrompt(l, room?.level ?? l.level);
  const weak = me.battery < GHOST_COST ? 'Gücün yetmiyor' : '';
  if (d) return d.lock || d.hidden ? null : weak ? no('Kapı', weak) : ok(d.open ? 'Çarp' : 'Arala', 'Kapı');
  if (!p || !room) return null;
  switch (PROPS[p.kind].act) {
    case 'switch': return !v.env.power ? null : weak ? no('Işıklar', weak) : ok(room.lit ? 'Söndür' : 'Yak', 'Işıklar');
    case 'gramophone': return weak ? no('Gramofon', weak) : ok(p.s ? 'Sustur' : 'Çal', 'Gramofon');
    case 'musicbox': return p.s ? null : weak ? no('Müzik Kutusu', weak) : ok('Kur', 'Müzik Kutusu');
    default: return null;
  }
}

export function propPrompt(v: GameView, room: RoomState, p: PropState, me: PlayerMeta): Prompt | null {
  const def = PROPS[p.kind], label = def.label ?? '';
  switch (def.act) {
    case undefined: return null;
    case 'search': return p.s === 0 ? ok('Ara', label, def.hold) : null;
    case 'hide': {
      if (me.hidden === p.id) return ok('Çık', 'Saklanma Yeri');
      return v.players.some((q) => q.hidden === p.id) ? no(label, 'İçeride zaten biri var') : ok('Saklan', label);
    }
    case 'read': return ok('Oku', p.data ?? 'Kâğıt');
    case 'take': return ok('Al', ITEM_LABEL[p.data ?? ''] ?? 'Eşya');
    case 'gift': return ok('Aç', label, def.hold);
    case 'switch': return ok(room.lit ? 'Kapat' : 'Yak', 'Işıklar');
    case 'inspect': {
      if (p.kind === 'clock' && task(v, 'clock')?.done === false) return room.type === 'hall' ? ok('Vur', label, 1.6) : ok('İleri al', `Saat ${p.s || 12}`, 0.35);
      if (p.kind === 'painting' && task(v, 'portraits')?.done === false) { if (p.s) return null; if (p.data) return ok('Duvara çevir', p.data, 1.2); }
      return p.s && p.kind === 'painting' ? null : ok('İncele', label);
    }
    case 'table': return no(label, 'Kendi sandalyene otur');
    case 'sit': {
      if (!p.data) return null; // only the chairs at the card table belong to someone
      if (p.data !== me.id) { const o = v.players.find((q) => q.id === p.data); return o ? no('Sandalye', `${o.name} oturuyor burada`) : null; }
      return me.hunted ? no('Sandalyen', 'Peşinde biri varken oturamazsın') : v.env.time < v.table.seizedUntil ? no('Sandalyen', 'Masada başka biri oturuyor') : ok('Otur', 'Sandalyen');
    }
    case 'phone': return ok('Aç', label, def.hold);
    case 'fuse': return v.env.power ? null : ok('Kaldır', label, def.hold);
    case 'lever': return v.goals.stakes.some((s) => s.id === 'boiler' && !s.done) ? ok('Basılı tut', label, def.hold) : null;
    case 'boiler': {
      const s = v.goals.stakes.find((q) => q.id === 'boiler');
      return !s ? no(label, NOT_YET) : s.done ? null : ok('Çevir', label, def.hold);
    }
    case 'dial': {
      const s = v.goals.stakes.find((q) => q.id === 'cipher');
      return !s ? no('Kasa', NOT_YET) : s.done ? null : ok('Dene', label);
    }
    case 'altar': {
      const s = v.goals.stakes.find((q) => q.id === 'ritual');
      if (!s) return no(label, NOT_YET);
      if (s.done || v.env.ritualActive) return null;
      if (s.step < 3) return v.inv.keepsake > 0 ? ok('Sunağa bırak', 'Hatıra', def.hold) : no(label, `${3 - s.step} hatıra daha eksik`);
      return ok('Başlat', 'Ayin', 2);
    }
    case 'dolls': {
      const s = v.goals.stakes.find((q) => q.id === 'dolls');
      if (!s) return no(label, NOT_YET);
      return s.done ? null : v.inv.doll > 0 ? ok('Oturt', 'Oyuncak Bebek', def.hold) : no(label, `${3 - s.step} davetli daha eksik`);
    }
    case 'gramophone': return ok(p.s ? 'Durdur' : 'Çal', label, p.s ? 0 : def.hold);
    case 'musicbox': return p.s === 0 ? ok('Kur', label, def.hold) : null;
    case 'answer': return ok('Cevap ver', 'Kapıdaki', def.hold);
    case 'exit': {
      if (v.env.exitOpen) return ok('Çık', 'Kabin', 0.8);
      return no('Kapı', p.s >= 3 ? 'Onu masada oyna' : `${3 - p.s} mühür kapalı tutuyor`);
    }
  }
}
