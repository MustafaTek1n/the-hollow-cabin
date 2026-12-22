/** Teaching, in two parts: one line that always names the next useful thing to do, and first-night tips that go away once learned. */
import type { CardInst, GameView, PlayerMeta, RoomType, StakeState } from '../../../shared/types';
import { settings } from '../core/settings';
import { h, show, text } from './dom';

const has = (v: GameView, t: RoomType) => v.rooms.some((r) => r.type === t);
function stakeStep(v: GameView, s: StakeState): string {
  switch (s.id) {
    case 'boiler': return !has(v, 'basement') ? 'Bodrum kartını oyna.' : v.env.flueUntil > v.env.time ? 'Baca açık: bodrumdaki kazan vanasını çevir.' : 'Mutfaktaki baca kolunu tut, bodrumdaki vanayı çevir.';
    case 'cipher': return !has(v, 'library') ? 'Kütüphane kartını oyna.' : s.step < 2 ? `Çekmecelerde şifre yaprağı ara (${s.step}/2).` : 'Kütüphanedeki kasaya yapraklardaki sayıları gir.';
    case 'ritual': return !has(v, 'ritual') ? 'Adı Olmayan Oda kartını oyna.' : v.env.ritualActive ? 'Ayin bitene dek çemberin içinde kal.' : s.step >= 3 ? 'Çemberde toplanın ve sunaktan ayini başlatın.' : v.inv.keepsake > 0 ? 'Hatırayı sunağa bırak.' : `Çekmecelerde hatıra ara (${s.step}/3).`;
    case 'dolls': return !has(v, 'children') ? 'Çocuk Odası kartını oyna.' : v.inv.doll > 0 ? 'Bebeği çocuk odasındaki çay masasına oturt.' : `Çekmecelerde oyuncak bebek ara (${s.step}/3).`;
    case 'clock': return s.step < 3 ? `Çekmecelerde tanık ifadelerini ara (${s.step}/3).` : 'Üç ifadeyi (J) karşılaştır. Salondaki saati kur, holdekini vur.';
    case 'portraits': return !has(v, 'attic') ? 'Tavan Arası kartını oyna.' : s.step ? `Listedeki sırayla devam et (${s.step}/4).` : "Tavan arasındaki listeyi bul. Portreler salonda ve holde.";
    case 'vigil': return !has(v, 'guest') ? 'Misafir Odası kartını oyna.' : `Dört ayrı odada aynı anda mum yak, biri Misafir Odası (${s.step}/4).`;
    case 'mirror': return !has(v, 'bedroom') ? 'Yatak Odası kartını oyna.' : 'Yatak odasında ışığı ve feneri söndür, aynadan gözünü ayırma.';
    case 'walk': return !has(v, 'corridor') ? 'Uzun Koridor kartını oyna.' : 'Koridoru tek başına, arkana bakmadan yürü.';
  }
}
/** What stands above any task, if anything does. */
function urgent(v: GameView, seated: boolean): string {
  if (v.env.exitOpen) return 'Çıkış işaretini izle ve kapıdan geç.';
  if (v.env.lastCallEnd) return 'Dehşeti düşür: mum yak, iyi kart oyna ya da görev bitir.';
  if (!v.env.power) return 'Holdeki sigorta kutusunu kaldır.';
  if (v.table.offerDoor) return seated ? 'Kapı kartını oyna.' : 'Masaya otur ve Kapı kartını oyna.';
  if (!v.table.history.length) return seated ? 'Elinden bir Oda kartı seç ve oyna.' : 'Sandalyene otur ve bir Oda kartı oyna.';
  return '';
}
/** The lines the screen shows: one urgent thing, or this hand's tasks and what each needs next. */
export function tasks(v: GameView, seated = false): { title: string; step: string; live: number }[] {
  const now = urgent(v, seated); if (now) return [{ title: now, step: '', live: 0 }];
  const open = v.goals.stakes.filter((s) => !s.done);
  return open.length ? open.map((s) => ({ title: s.title, step: stakeStep(v, s), live: s.live })) : [{ title: 'Ev yeni bir el dağıtıyor.', step: '', live: 0 }];
}
/** The next useful thing, in one line. */
export function nextStep(v: GameView, seated = false): string {
  const now = urgent(v, seated); if (now) return now;
  const open = v.goals.stakes.filter((s) => !s.done).sort((a, b) => b.step / b.need - a.step / a.need);
  return open.length ? stakeStep(v, open[0]) : 'Ev yeni bir el dağıtıyor.';
}

interface Now { v: GameView; me: PlayerMeta; hand: CardInst[]; walked: number; enemies: string[]; docs: number; searched: boolean }
interface Tip { id: string; text: string; when: (n: Now) => boolean; done: (n: Now) => boolean }
const alive = (n: Now) => n.me.life === 'alive';
/** In order of urgency: the first that applies and is not yet learned is shown. */
const TIPS: Tip[] = [
  { id: 'threat', text: 'Bir kart içeri birini aldı. Sol üstteki kırmızı satır ondan nasıl kurtulacağını yazar; o iş bitmeden gitmez.', when: (n) => alive(n) && n.v.goals.threats.length > 0, done: () => false },
  { id: 'guest', text: 'Uzun Misafir burada. Ona bakmak onu öfkelendirir. Gözünü kaçır; kovalarsa kaç ya da görmeden saklan.', when: (n) => alive(n) && n.enemies.includes('guest'), done: () => false },
  { id: 'crawler', text: 'Sürünen burada. Fenerini (F) yüzüne tut, yanan mumun yanına da yaklaşamaz. Yatak altına değil, gardıroba saklan.', when: (n) => alive(n) && n.enemies.includes('crawler'), done: () => false },
  { id: 'mannequin', text: 'Manken burada. Ona bakarken kıpırdayamaz. Kapı da açamaz: onu bir odada bırak ve kapıları kapat.', when: (n) => alive(n) && n.enemies.includes('mannequin'), done: () => false },
  { id: 'shadow', text: 'Gölge burada. Karanlıkta tehlikelidir. Durduğu odanın ışığını yak; düğmelerin altında küçük bir ışık yanar.', when: (n) => alive(n) && n.enemies.includes('shadow'), done: () => false },
  { id: 'phone', text: 'Telefonun sesini izle, bul ve E tuşunu basılı tutarak aç. Çaldıkça yaratıkları çeker.', when: (n) => alive(n) && n.v.goals.threats.some((t) => t.task === 'answer'), done: () => false },
  { id: 'turn', text: 'Kart oynama sırası sende. Sandalyene dönmezsen sıra bir süre sonra kendiliğinden geçer.', when: (n) => alive(n) && n.v.players.length > 1 && !n.me.seated && n.v.table.turn.id === n.me.id && n.v.table.history.length > 0, done: () => false },
  { id: 'pact', text: 'Biriniz evle anlaşmış olabilir. Masadaki "Birini suçla" düğmesiyle oylatabilirsiniz.', when: (n) => alive(n) && n.v.table.pact, done: () => false },
  { id: 'down', text: 'Bir arkadaşın düştü. Yanına git ve E tuşunu basılı tutarak kaldır.', when: (n) => alive(n) && n.v.players.some((p) => p.id !== n.me.id && p.life === 'down'), done: (n) => !n.v.players.some((p) => p.life === 'down') },
  { id: 'walk', text: 'W A S D ile yürü, fareyle etrafa bak. F feneri açıp kapatır.', when: (n) => alive(n) && !n.me.seated, done: (n) => n.walked > 3 || n.me.seated },
  { id: 'sit', text: 'Oyun kart masasında döner. Kendi renginde minderi olan sandalyeye yaklaş ve E ile otur.', when: (n) => alive(n) && !n.me.seated, done: (n) => n.me.seated },
  { id: 'play', text: 'Elindeki bir karta tıkla, sonra Kullan de. Oda kartları kabine yeni odalar ekler.', when: (n) => n.me.seated && n.hand.length > 0, done: (n) => n.v.table.history.some((e) => e.by === n.me.name) },
  { id: 'draw', text: 'Desteye tıkla ya da Kart çek düğmesine bas. Kartlar bir süre sonra yeniden çekilebilir.', when: (n) => n.me.seated && n.hand.length < 3 && n.v.env.time >= n.me.drawAt, done: (n) => n.me.seated && n.v.env.time < n.me.drawAt },
  { id: 'search', text: 'E ile masadan kalk. Çekmecelere bak ve E tuşunu basılı tutarak ara.', when: (n) => alive(n) && n.v.table.history.length > 0, done: (n) => n.searched },
  { id: 'journal', text: 'Tab tuşunu basılı tut: eşyaların, görevlerin ve gecenin kuralı görünür. J günlüğü ve kat planını açar.', when: (n) => alive(n) && !n.me.seated && n.v.table.history.length > 0, done: () => false },
  { id: 'dread', text: 'Ekranın üstündeki çubuk Dehşet. Dolarsa 70 saniyeniz kalır. Mum yakmak (3) ve görev bitirmek onu düşürür.', when: (n) => alive(n) && n.v.env.dread > 50, done: (n) => n.v.env.dread < 30 },
  { id: 'hunger', text: 'Masa acıkıyor. Süre dolmadan kimse kart oynamazsa ev kendi kartını oynar.', when: (n) => alive(n) && n.v.table.hungerAt - n.v.env.time < 25 && !n.v.env.exitOpen, done: () => false },
];
const KEY = 'hollow-cabin.learned', READ_TIME = 9;
export class Guide {
  readonly root = h('div', { class: 'tip', aria: { live: 'polite' } }); private learned = new Set<string>(); private at = ''; private seen = 0; private quiet = 0;
  constructor() { this.root.hidden = true; try { this.learned = new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]); } catch (e) { console.warn('Öğrenilen ipuçları okunamadı; baştan gösterilecek.', e); } }
  /** Start over, for someone new at the same computer. */
  forget() { this.learned.clear(); this.save(); }
  private save() { try { localStorage.setItem(KEY, JSON.stringify([...this.learned])); } catch (e) { console.warn('Öğrenilen ipuçları kaydedilemedi.', e); } }
  update(dt: number, n: Now) {
    if (!settings.value.tips) { show(this.root, false); return; }
    let learnt = false; for (const t of TIPS) if (!this.learned.has(t.id) && t.done(n) && (t.id === this.at || ['walk', 'sit', 'play', 'draw', 'search'].includes(t.id))) { this.learned.add(t.id); learnt = true; }
    const tip = TIPS.find((t) => !this.learned.has(t.id) && t.when(n)); this.quiet -= dt;
    if (tip?.id !== this.at) { this.at = tip?.id ?? ''; this.seen = 0; this.quiet = 0.6; }
    if (tip && this.quiet <= 0) { this.seen += dt; text(this.root, tip.text); if (this.seen > READ_TIME && !['walk', 'sit', 'play', 'draw', 'search'].includes(tip.id)) { this.learned.add(tip.id); learnt = true; } }
    show(this.root, !!tip && this.quiet <= 0); if (learnt) this.save();
  }
}
