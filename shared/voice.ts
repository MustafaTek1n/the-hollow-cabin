/** Lines that are only ever heard, never printed as a message. The server picks one; every client plays the same take. */
export const SPOKEN = {
  guest_knock: ['Açar mısın? Dışarısı çok soğuk.', 'Orada olduğunu biliyorum. Nefesini duyuyorum.', 'Beni siz davet ettiniz. Unuttunuz mu?'],
  guest_arrive: ['İyi akşamlar. Yerim hâlâ boş mu?', 'Rahatsız olmayın. Ben yolu bilirim.'],
  guest_stare: ['Bana öyle bakma.', 'Çok uzun baktın.'],
  guest_search: ['Saklanmak mı? Ne kadar ayıp.', 'Neredesin, güzel misafirim?'],
  guest_leave: ['Yine gelirim.'],
  guest_wrong: ['Benim adım bu değil.'],
  guest_named: ['Evet. Adım buydu. Teşekkür ederim.'],
  mimic_call: ['Buraya gelsene. Bir şey buldum.', 'Neredesiniz? Fenerim bitti.', 'Beni bekleyin, tek kaldım.', 'Buradayım. Kapıyı açar mısın?', 'Gelin, çıkışı buldum galiba.', 'Hey, bir saniye bakar mısın?'],
  mimic_doubt: ['Neden öyle bakıyorsun? Benim işte.', 'Işığı yüzüme tutmasana.'],
} as const;
/** The first thing the house says, as a night begins. */
export const OPENING = 'Dış kapı yerinde yok. Masada dört sandalye var… biri seni bekliyordu.';
export type SpokenId = keyof typeof SPOKEN;
/** Sound ids of this shape are voice lines: "voice:guest_knock:1". */
export const VOICE = 'voice:';
export const spokenText = (id: string): string | undefined => { const [, k, n] = id.split(':'); return SPOKEN[k as SpokenId]?.[Number(n)]; };
