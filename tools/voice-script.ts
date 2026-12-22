/**
 * What is spoken, by whom, and in which recording. Many short lines share a recording; ElevenLabs reports when each word
 * starts, so tools/voice-import.ts can cut them apart, and tools/voice-cut.ts then moves the cuts into the pauses. Run "npx tsx tools/voice-script.ts" to print the prompts and their cost.
 */
import { pathToFileURL } from 'node:url';
import { CARDS, cardDef } from '../shared/cards';
import { OPENING, SPOKEN, type SpokenId } from '../shared/voice';
import { PORTRAITS } from '../server/game/director';
import { allClues, ENDINGS, LORE, PHOTO_TEXT, STAKE_LORE, storyTruths } from '../server/game/lore';

export interface Line { text: string; cue?: string; /** The words as sent, when tags sit inside the line. */ said?: string }
export interface Take { file: string; who: string; voice: string; lines: Line[] }
export const CAST = {
  house: 'k8jGgBJdwuz3ndWOZtfP', // Göktuğ
  guest: 'V6jwrhELTameIoMZ1qOx', // Dede Hasan
  aldous: '45M6CgQ0eKKZEDpnHz4o', // Erkan Demirel
  iris: 'EVZ9Mv5NEajeG0B2GSD5', // Perihan
  wren: 'xpL1ZDXV5e2JlFDz6T6P', // Ece
  worker: 'X8kg9aHZlrCXqYAgvBfx', // Samet Keleş
  he: 'VJgfVWvBheZFaAKdee6O', // Furkan
  she: 'yLicw52DLpAN2Snhr13z', // Bade
};
const say = (cue: string, ...t: string[]): Line[] => t.map((text, i) => (i ? { text } : { text, cue }));
const spoken = (cue: string, ...k: SpokenId[]) => say(cue, ...k.flatMap((q) => [...SPOKEN[q]]));
/** Cards that came after the first recordings; they have a take of their own. */
const NEW = ['mannequin', 'shadow', 'ringing', 'blood', 'lantern', 'tithe', 'pact', 'guestbook', 'lasttea', 'keyhole', 'silverbell'];
const whispers = (cat: string[]) => Object.keys(CARDS).filter((k) => cat.includes(cardDef(k).cat) && !NEW.includes(k)).map((k) => cardDef(k).whisper);
const lore = (id: string) => LORE.find((d) => d.id === id)!.body;

export const TAKES: Take[] = [
  { file: 'house-opening', who: 'Ev', voice: CAST.house, lines: [{ text: OPENING, cue: '[deep voice] [slowly]', said: OPENING.replace('Masada', '[pause] Masada').replace('biri', '[whispers] biri') }] },
  { file: 'house-night', who: 'Ev', voice: CAST.house, lines: say('[deep voice] [calm, ominous]',
    'Bütün ampuller söndü. Sigorta kutusu holde.', 'Saat vuruyor. Artık daha geç.', 'Kapının eskiden durduğu yerden üç kibar vuruş.', 'Havalandırma borusuna bir şey düşüyor ve düşmeye devam ediyor.', 'Kabindeki bütün portreler gözlerini açıyor.', 'Boş sandalye boş değil.', 'İçeri biri giriyor. Oysa hepiniz zaten buradasınız.', 'Kendini içeri girerken duyuyorsun.', 'Döşemeler esniyor. Ev aç.', 'Şarkı bitti. Artık uyanık.', 'Hiçbir şey. Bir dakikalığına, gerçekten hiçbir şey.', 'Masa bekliyor. Beklemeyi de hiç sevmiyor.', 'Kimse oynamadı. Senin yerine ev oynuyor.', 'Vuruşlar kesildi. Ama çalan gitmedi.', 'Bir şey, yüzünü kapının öbür tarafına dayamış.', 'Az öncekinden daha uzun.') },
  { file: 'house-seals', who: 'Ev', voice: CAST.house, lines: [...say('[deep voice] [solemn]',
    'Dört kadran yerine oturdu. İçinde pirinç bir mühür var, hâlâ sıcak.', 'Kazan gürlüyor. Sıcaklık döşemelerden yukarı tırmanıyor.', 'Bütün mumlar aynı anda söndü. Borç ödendi.', 'Üç davetli de yerine oturdu. İçlerinden biri teşekkür ediyor.', 'Üçüncü mühür de kırıldı. Masanın sana bir kartı daha var.', 'Kapı kartının yanında ikinci bir kart var. Boş ve bir isim bekliyor.', 'Çember bozuldu. Baştan yapılması gerekecek.', 'Kabin nefesini bıraktı. Daha değil.'),
    ...say('[urgent]', 'Son çağrı. Duvarlar kapanıyor. Mum yak, bir şeyi geri kazan, iyi bir kart oyna.', 'Kapı açık. KOŞ.')] },
  { file: 'house-endings', who: 'Ev', voice: CAST.house, lines: say('[deep voice] [slowly]', ...Object.values(ENDINGS).map((e) => e.text)) },
  { file: 'cards-rooms', who: 'Ev', voice: CAST.house, lines: say('[deep voice] [quietly]', ...whispers(['room', 'resource'])) },
  { file: 'cards-omens', who: 'Ev', voice: CAST.house, lines: say('[deep voice] [whispers]', ...whispers(['event', 'danger', 'mystery']), cardDef('door').whisper, cardDef('name').whisper) },
  { file: 'cards-new', who: 'Ev', voice: CAST.house, lines: say('[deep voice] [whispers]', ...NEW.map((k) => cardDef(k).whisper)) },
  { file: 'guest', who: 'Uzun Misafir', voice: CAST.guest, lines: [...spoken('[elderly voice] [polite, unsettling]', 'guest_knock', 'guest_arrive'), ...spoken('[coldly]', 'guest_stare', 'guest_search', 'guest_leave', 'guest_wrong'), ...spoken('[relieved] [softly]', 'guest_named')] },
  { file: 'aldous', who: 'Aldous', voice: CAST.aldous, lines: say('[tired] [quietly]', STAKE_LORE.cipher.doc.body, lore('lore_d'), lore('lore_b')) },
  { file: 'iris', who: 'Iris', voice: CAST.iris, lines: say('[sad] [softly]', lore('lore_a'), STAKE_LORE.ritual.doc.body) },
  { file: 'house-past', who: 'Ev', voice: CAST.house, lines: say('[deep voice] [quietly]', ...storyTruths, ...PHOTO_TEXT, ...PORTRAITS) },
  { file: 'house-clues', who: 'Ev', voice: CAST.house, lines: say('[deep voice] [quietly]', ...allClues()) },
  { file: 'wren', who: 'Wren', voice: CAST.wren, lines: [...say('[childlike voice] [cheerful]', STAKE_LORE.dolls.doc.body), ...say('[whispers]', lore('lore_c'))] },
  { file: 'worker', who: 'Bekçi', voice: CAST.worker, lines: say('[nervous]', STAKE_LORE.boiler.doc.body, lore('lore_e')) },
  { file: 'mimic-he', who: 'Taklitçi', voice: CAST.he, lines: say('[calling out from another room]', ...SPOKEN.mimic_call.filter((_, i) => i % 2 === 0), SPOKEN.mimic_doubt[0]) },
  { file: 'mimic-she', who: 'Taklitçi', voice: CAST.she, lines: say('[calling out from another room]', ...SPOKEN.mimic_call.filter((_, i) => i % 2 === 1), SPOKEN.mimic_doubt[1]) },
];
export const promptOf = (t: Take) => t.lines.map((l) => (l.cue ? `${l.cue} ` : '') + (l.said ?? l.text)).join('\n\n');
if (import.meta.url === pathToFileURL(process.argv[1]).href) { let sum = 0; for (const t of TAKES) { const p = promptOf(t); sum += p.length; console.log(`\n=== ${t.file} (${t.who}, ${t.voice}) ${p.length}\n${p}`); } console.log(`\n${sum} characters`); }
