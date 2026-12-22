/** What finished nights earn. The list is fixed and in order: every night opens the next, a night that is won opens two. */
export type Unlock =
  | { id: string; kind: 'card'; name: string }
  | { id: string; kind: 'portrait'; name: string; text: string; v: number }
  | { id: string; kind: 'story'; name: string; text: string };

/** Portrait numbers from here on are not family. They leave a remainder of 4 to 7 when divided by 8, like every stranger. */
export const EXTRA_PORTRAIT = 1004;
export const UNLOCKS: Unlock[] = [
  { id: 's1', kind: 'story', name: 'Satış Senedi', text: 'Kabin, Aldous Marrow\'a bir kart oyununda geçti. Senette satıcının adı yok. İmza yerinde bir sandalye çizilmiş.' },
  { id: 'guestbook', kind: 'card', name: 'Misafir Defteri' },
  { id: 'p1', kind: 'portrait', name: 'Boş Çerçeve', text: 'Çerçevenin içinde yalnızca duvar kâğıdı var. Yine de sana bakıyor.', v: EXTRA_PORTRAIT },
  { id: 'lasttea', kind: 'card', name: 'Son Çay' },
  { id: 's2', kind: 'story', name: 'Marangozun Faturası', text: 'Dört sandalye, bir masa. Altına başka bir kalemle eklenmiş: beşincisini biz yapmadık, zaten oradaydı.' },
  { id: 'p2', kind: 'portrait', name: 'Pencereden Bakanlar', text: 'Dört kişi pencereden içeri bakıyor. Montlarının renkleri tanıdık.', v: EXTRA_PORTRAIT + 8 },
  { id: 'keyhole', kind: 'card', name: 'Anahtar Deliği' },
  { id: 's3', kind: 'story', name: 'Iris\'in Son Sayfası', text: 'Wren artık kart oynamıyor. Kartların onu oynadığını söylüyor. Sabah masayı yakacağım. Bunu dün sabah da yazmıştım.' },
  { id: 'p3', kind: 'portrait', name: 'Beşinci Sandalye', text: 'Masadaki dört sandalye boş. Beşincisi resmin dışında kalmış, ama gölgesi görünüyor.', v: EXTRA_PORTRAIT + 16 },
  { id: 'silverbell', kind: 'card', name: 'Gümüş Çan' },
  { id: 's4', kind: 'story', name: 'Misafirin Mektubu', text: 'Beni içeri davet ettiniz. Kalkmamı kimse söylemedi. Kapıyı da ben almadım; onu siz ortaya koydunuz, ben yalnızca kazandım.' },
];
/** What the nights so far have opened. */
export const opened = (points: number): Unlock[] => UNLOCKS.slice(0, Math.max(0, Math.min(UNLOCKS.length, points)));
/** Only names on the list count; whatever else a client claims is ignored. */
export const validUnlocks = (ids: unknown): string[] => (Array.isArray(ids) ? UNLOCKS.filter((u) => ids.includes(u.id)).map((u) => u.id) : []);
