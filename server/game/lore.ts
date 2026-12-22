/** Original fiction for The Hollow Cabin. Truths narrow down the Guest's real name; lore points at the stakes. */
import type { Rng } from '../../shared/rng';
import type { DocView, EndingId, StakeId } from '../../shared/types';

export const NAMES = ['Ansel', 'Osric', 'Tamsin', 'Corwin', 'Isolde', 'Bram', 'Edmund', 'Wilhelmina'];
const vowels = 'AEIOU';

/** The true name plus three decoys, and seven truths; the first five together single out the true one. */
export function buildMystery(rng: Rng): { name: string; choices: string[]; truths: DocView[] } {
  for (;;) {
    const pool = rng.shuffle([...NAMES]), name = pool[0], choices = rng.shuffle(pool.slice(0, 4)), facts = clues(name);
    if (choices.some((n) => n !== name && facts.every((f) => f.test(n)))) continue; // clues must be decisive
    const left = (f: Clue) => choices.filter((n) => f.test(n)).length;
    facts.sort((a, b) => left(a) - left(b));
    return {
      name, choices,
      truths: [...facts.map((f) => f.text), ...storyTruths].map((body, i) => ({ id: `truth${i}`, kind: 'truth', title: TITLES[i], body })),
    };
  }
}

interface Clue { text: string; test: (n: string) => boolean }
const TITLES = ['Palto Yakası', "Wren'in Defteri", 'Karyola Direği', "Tobias'ın Dersi", 'Aile İncili', 'Portrenin Arkası', 'Günlükten Yırtılmış Sayfa'];
/** Every clue the game can give, for whatever name is drawn. */
export const allClues = () => [...new Set(NAMES.flatMap((n) => clues(n).map((c) => c.text)))];
function clues(name: string): Clue[] {
  return [
    { text: `Iris bu adı bir palto yakasına işledi: ${name.length} harf, her birine bir akşam.`, test: (n) => n.length === name.length },
    { text: vowels.includes(name[0]) ? 'Wren diyor ki, adını söylemeye başlarken ağzını kocaman açman gerekiyormuş. Sesli harfle başlıyor.' : 'Wren diyor ki, adını söylemeye başlarken ağzın neredeyse kapanıyormuş. Sessiz harfle başlıyor.', test: (n) => vowels.includes(n[0]) === vowels.includes(name[0]) },
    { text: `Karyola direğine kazınan son harf ${name.at(-1)!.toUpperCase()}. Gerisi zımparalanmış.`, test: (n) => n.at(-1) === name.at(-1) },
    { text: name.toLowerCase().includes('n') ? 'Tobias, içindeki N harfini bir türlü söyleyemezdi.' : 'N harfini söyleyemeyen Tobias, bu adı kusursuz söylerdi. İçinde N yok.', test: (n) => n.toLowerCase().includes('n') === name.toLowerCase().includes('n') },
    { text: name < 'I' ? "Aile İncili'nde Iris'in üstünde yazılı. Alfabe sırasıyla." : "Aile İncili'nde Iris'in altında yazılı. Alfabe sırasıyla.", test: (n) => (n < 'I') === (name < 'I') },
  ];
}

export const STAKE_LORE: Record<StakeId, { title: string; hint: string; unknown: string; doc: DocView }> = {
  boiler: {
    title: 'Kazanı uyandır', unknown: 'Döşemenin altında bir şey soğumuş.',
    hint: 'Mutfaktaki baca kolunu ve bodrumdaki kazan vanasını aynı anda tutun. Tek başınaysan kolu çek ve koş: bir süre aşağıda kalır.',
    doc: { id: 'lore_boiler', kind: 'lore', title: 'Bekçinin Notu', body: 'Mutfaktaki baca açık tutulmadıkça kazan vanası dönmez. İki kişi gerekir, ya da koşabilen bir kişi. Aldous, evin sıcağını oynadığı ilk elde kaybetti.' },
  },
  cipher: {
    title: 'Kasayı aç', unknown: 'Tek bir kişi okuyamasın diye bir şey yazılmış.',
    hint: 'Kütüphanedeki kasanın dört işaretine bakın, sonra iki şifre yaprağını da bulun. Her biriniz yaprakta farklı satırları görür, o yüzden sesli okuyun.',
    doc: { id: 'lore_cipher', kind: 'lore', title: 'Kitap Etiketi', body: 'Dört kadran, dört işaret. Anahtarı iki ayrı yaprakta ve mürekkep her okuyana yalnızca bir kısmını gösteriyor. Iris bunun yeterince güvenli olduğunu sandı. Ailelerin konuştuğunu unuttu.' },
  },
  ritual: {
    title: 'Hatıraları geri ver', unknown: 'Birine, ona ait olanlar borçlu.',
    hint: 'Sunağa üç hatıra bırakın, sonra bitene dek çemberin içinde birlikte durun. Bunu duyacaklar.',
    doc: { id: 'lore_ritual', kind: 'lore', title: 'Yanık İlahi Kitabı', body: 'Bir madalyon, bir pipo, bir yüksük. Onları bırak, çemberi yak ve bitmeden dışına adım atma. Çoğunuz ayakta durmalı. Bu, birinin diğerleri adına yapabileceği bir şey değil.' },
  },
  dolls: {
    title: 'Bebekleri oturt', unknown: 'Bir parti, başlamak için uzun zamandır bekliyor.',
    hint: 'Kabinde üç oyuncak bebek saklı. Onları çocuk odasındaki çay masasına götür. Yolda uslu durmazlar.',
    doc: { id: 'lore_dolls', kind: 'lore', title: "Wren'in Davetiyesi", body: "ÇAYA davetlisin. Düğme'yi, Yosun'u ve İhtiyar Bey'i de getir. Küsünce saklanırlar. Gülerlerse O duyuyo demektir, çabuk ol." },
  },
  clock: {
    title: 'Saati kur', unknown: 'Evin saati yanlış bir gecede takılı kalmış.',
    hint: 'Son elin saatini bilen üç tanığın ifadesini bulun. Salondaki saati o saate getirin, sonra holdeki saati bir kez vurun.',
    doc: { id: 'lore_clock', kind: 'lore', title: 'Saatçinin Notu', body: 'İki saat, tek mekanizma. Salondaki kurulur, holdeki vurur. Aile onu son elin saatinde durdurmuş ve hangi saat olduğunu kimseye söylememiş. Üç kişi görmüş ama.' },
  },
  portraits: {
    title: 'Portreleri duvara çevir', unknown: 'Birileri fazla uzun zamandır izliyor.',
    hint: "Tavan arasındaki listeyi bulun. Salon ve holdeki portrelerden Aldous, Iris, Wren ve Tobias'ı inceleyip tanıyın, sonra listedeki sırayla yüzlerini duvara çevirin.",
    doc: { id: 'lore_portraits', kind: 'lore', title: 'Ressamın Mektubu', body: "Dördünün de gözlerini ben boyamadım, bitirdiğimde oradaydılar. Iris bir liste yapmış, tavan arasında saklıyor. Sırayı şaşırmayın. Şaşırırsanız hepsi geri döner." },
  },
  vigil: {
    title: 'Nöbeti tut', unknown: 'Kimse onlar için mum yakmamış.',
    hint: 'Dört ayrı odada aynı anda birer mum yansın, biri Misafir Odası olsun. Mumlar dört dakikada söner. (3 ile mum yak.)',
    doc: { id: 'lore_vigil', kind: 'lore', title: 'Cenaze Defteri', body: 'Misafir odasında yatırıldılar. Âdet şudur: dört odada dört mum, hepsi aynı anda yanar. Mumlar yetmeyince vazgeçildi. O geceden beri evin içinde ayak sesi var.' },
  },
  mirror: {
    title: 'Aynaya bak', unknown: 'Bir yansıma sahibini bekliyor.',
    hint: 'Yatak Odası\'nın ışığını ve fenerlerinizi söndürün. Aynanın karşısında durup ona bakın ve kırk saniye boyunca gözünüzü ayırmayın.',
    doc: { id: 'lore_mirror', kind: 'lore', title: "Iris'in Günlüğünden", body: 'Aynada bir şey bıraktım. Işıkta görünmüyor. Karanlıkta karşısına geçince önce kendimi gördüm, sonra kendimi biraz geç gördüm. Gözümü ayırmasaydım geri verecekti.' },
  },
  walk: {
    title: 'Arkana bakmadan yürü', unknown: 'Bir koridor sonuna varılmasını istiyor.',
    hint: 'Uzun Koridor\'a tek başına gir ve bir ucundan öbür ucuna yürü. Ne duyarsan duy arkana bakma.',
    doc: { id: 'lore_walk', kind: 'lore', title: 'Koridordaki Yazı', body: 'Sonu var. Ben gördüm. Yalnız gideceksin ve arkandaki ayak sesleri seninkilerle aynı anda duracak. Dönüp bakarsan koridor baştan başlar. Bende hep baştan başladı.' },
  },
};

/** The two family lists that new nights are built from. `order` holds indices into FAMILY; the paintings use the same numbers. */
export const FAMILY = ['Aldous', 'Iris', 'Wren', 'Tobias'];
export const PORTRAIT_OF = ["Aldous'un portresi", "Iris'in portresi", "Wren'in portresi", "Tobias'ın portresi"];
export function orderDoc(order: number[]): DocView {
  const who = order.map((i) => (i === 1 ? 'ben' : FAMILY[i]));
  return { id: 'order', kind: 'lore', title: "Iris'in Listesi", body: `Yüzlerimizi duvara dönün ki bizi masaya çağıramasın. Sırası önemli, sonraki öncekini görmemeli. İlk ${who[0]}. Ardından ${who[1]}. Sonra ${who[2]}. En son ${who[3]}. Iris.` };
}

const FROM = ['', 'birden', 'ikiden', 'üçten', 'dörtten', 'beşten', 'altıdan', 'yediden', 'sekizden', 'dokuzdan', 'ondan', 'on birden', 'on ikiden'];
interface HourClue { text: string; test: (h: number) => boolean }
const HOURS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
/** Three testimonies that only name the hour when all three are read. */
export function hourClues(hour: number, rng: Rng): string[] {
  const all: HourClue[] = [
    hour % 2 ? { text: 'Saat tek bir sayıyı gösteriyordu.', test: (h) => h % 2 === 1 } : { text: 'Saat çift bir sayıyı gösteriyordu.', test: (h) => h % 2 === 0 },
    hour % 3 ? { text: 'Kaç kez vurduğunu saydım. Üçe bölünmüyordu.', test: (h) => h % 3 !== 0 } : { text: 'Kaç kez vurduğunu saydım. Üçe tam bölünüyordu.', test: (h) => h % 3 === 0 },
    hour > 6 ? { text: 'Akrep altıyı geçmişti.', test: (h) => h > 6 } : { text: 'Akrep altıyı henüz geçmemişti.', test: (h) => h <= 6 },
  ];
  for (let a = 1; a < hour; a++) for (let b = hour + 1; b <= 12; b++) if (b - a >= 4 && b - a <= 8) all.push({ text: `Saat ${FROM[a]} sonraydı, ${FROM[b]} önceydi.`, test: (h) => h > a && h < b });
  for (let a = 1; a < 12; a++) if (Math.abs(a - hour) >= 1 && Math.abs(a - hour) <= 7) all.push(hour > a ? { text: `Saat ${FROM[a]} sonraydı, ondan eminim.`, test: (h) => h > a } : { text: `Saat ${FROM[a]} önceydi, ondan eminim.`, test: (h) => h < a });
  const left = (...c: HourClue[]) => HOURS.filter((h) => c.every((q) => q.test(h))).length, sets: HourClue[][] = [];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) for (let k = j + 1; k < all.length; k++) { const [a, b, c] = [all[i], all[j], all[k]]; if (left(a, b, c) === 1 && left(a, b) > 1 && left(a, c) > 1 && left(b, c) > 1) sets.push([a, b, c]); }
  if (!sets.length) throw new Error(`No testimony fits hour ${hour}`);
  return rng.shuffle([...rng.pick(sets)]).map((c) => c.text);
}
export const WITNESS: [title: string, before: string][] = [
  ["Hizmetçinin İfadesi", 'Son el dağıtılırken tepsiyle kapıda duruyordum. Kimse bana bakmadı.'],
  ["Doktorun İfadesi", 'Beni çağırdıklarında oyun bitmişti. Yalnızca salondaki sarkacın sesi vardı.'],
  ["Komşunun İfadesi", 'Pencerelerinde ışık gördüm, sonra hepsi birden söndü. O an saatime baktım.'],
];

export const LORE: DocView[] = [
  { id: 'lore_a', kind: 'lore', title: 'Ev Defteri', body: 'Kasım. Kaybedilen: gümüş takımlar. Kaybedilen: yol. Kaybedilen: salı günü. Kazanılan: istemediğimiz bir oyuncak bebek. Aldous sıradaki elin garanti olduğunu söylüyor.' },
  { id: 'lore_b', kind: 'lore', title: 'Ev Kuralları', body: 'Ona kart verilmedikçe masaya oturamaz. Kendisine dik dik bakılmasından hoşlanmaz. Ev acıkırsa kendi kartını oynar, üstelik bilerek kötü oynar.' },
  { id: 'lore_c', kind: 'lore', title: 'Duvar Kâğıdı Parçası', body: 'Borularda yaşıyor ve ateşten nefret ediyor. Işığı doğrudan üstüne tut ve soğukkanlılığını koru. Yatakların altına bakar. Gardıroplara bakmak hiç aklına gelmez.' },
  { id: 'lore_d', kind: 'lore', title: 'Gönderilmemiş Kartpostal', body: "Tobias'ın su içmeye indiğini sandık. Aynı palto, aynı yürüyüş. Iris, ona bakın dedi, ikiniz de dikkatle bakın. İkimiz birden bakınca, Tobias olmayı bıraktı." },
  { id: 'lore_e', kind: 'lore', title: 'Marangozun Faturası', body: 'Bir yatak odası (taşındı). Bir yatak odası (geri taşındı). Dış kapının sökülmesi: ücretsiz, geldiğimde zaten yoktu. Artık eve gitmek istiyorum.' },
];
export const PHOTO_TEXT = [
  'Aile verandada. Karda beş gölge var, ama dört kişi. Biri arka plana küçük bir çarpı çizmiş.',
  'Iris kart masasında, sırtı kameraya dönük. Karşısındaki sandalye çekilmiş. Kenara kurşun kalemle bir çarpı konmuş.',
];
export const storyTruths = [
  'Marrow kabininde iki değil, üç çocuk vardı. En büyükleri, ilk kıştan sonra çekilen hiçbir fotoğrafta yok.',
  'En büyükleri aile adına oynamak için masaya oturdu ve bir daha kalkmadı. Birinin o sandalyede kalması gerekiyordu.',
];

export const ENDINGS: Record<EndingId, { title: string; text: string }> = {
  dawn: { title: 'Şafak', text: 'Kapı kara ve sıradan, gri bir sabaha açılıyor. Yola varana dek kimse konuşmuyor. Arkanızda kabinin önce pencereleri kayboluyor, sonra duvarları. En sonunda ağaçların arasında yalnızca bir masa kalıyor.' },
  left: { title: 'Geride Kalanlar', text: 'Dallar uzanmayı bırakana dek koşuyorsunuz. Saydığınızda sayı tutmuyor. Ağaçların arasından bir pencerede ışık yanıyor ve içeride biri kart dağıtmaya başlıyor.' },
  consumed: { title: 'Oyuna Dahil', text: 'Sabaha kabin derli toplu. Sandalyeler düzgün. Holde yeni portreler asılı. Hepsi de aslına çok benziyor.' },
  collapse: { title: 'Ev Kazandı', text: 'Duvarlar, kapanan bir el gibi daralıyor. Acı yok. Yalnızca çok uzun zamandır bir odaymışsın hissi var.' },
  chair: { title: 'Boş Sandalye', text: 'İsim yüksek sesle söylenince bütün evin yükü kalkıyor. Kartlarını açıyor: hiçbir şey. Elinde hiçbir şey yokmuş. Sonra sandalye boşalıyor, gerçekten boşalıyor. Dış kapı da meğer hep oradaymış.' },
};
