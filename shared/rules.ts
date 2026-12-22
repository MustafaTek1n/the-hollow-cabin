/** One rule bends every night. It is dealt with the first hand and holds until the end. */
export interface NightRule { name: string; text: string }
export const RULES: Record<string, NightRule> = {
  dim: { name: 'Yorgun Fenerler', text: 'Fenerlerin pili iki kat hızlı biter.' },
  doors: { name: 'Huzursuz Kapılar', text: 'Açık kalan kapılar bir süre sonra kendiliğinden kapanır.' },
  thin: { name: 'İnce Duvarlar', text: 'Yaratıklar her sesi çok daha uzaktan duyar.' },
  hungry: { name: 'Sabırsız Masa', text: 'Ev, kimse oynamazsa kendi kartını daha çabuk oynar.' },
  brittle: { name: 'Kırılgan Gece', text: 'İlk yardım çantası yarısı kadar iyileştirir.' },
  bulbs: { name: 'Kararsız Ampuller', text: 'Işıklar arada bir kendiliğinden söner.' },
  cold: { name: 'Nefes Kesen Soğuk', text: 'Koşarken nefesin çok daha çabuk tükenir.' },
};
export const RULE_IDS = Object.keys(RULES);
