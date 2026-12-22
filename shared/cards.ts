import type { CardCat, RoomType } from './types';

export interface CardDef {
  id: string; name: string; cat: CardCat;
  /** What the card promises, in plain terms. */
  text: string;
  /** What the table mutters under it. */
  whisper: string;
  /** 0 harmless to 3 dreadful. */
  risk: 0 | 1 | 2 | 3;
  copies: number;
  /** Dread added the moment it resolves. */
  dread: number;
  room?: RoomType;
  /** Needs a majority of the living. */
  vote?: boolean;
  /** What the one who plays it gives up. */
  cost?: string;
  /** Only dealt when at least this many sit down. */
  min?: number;
  /** Not in the deck until a night has earned it. */
  locked?: boolean;
}
const C = (id: string, name: string, cat: CardCat, risk: CardDef['risk'], dread: number, copies: number, text: string, whisper: string, extra: Partial<CardDef> = {}): CardDef =>
  ({ id, name, cat, risk, dread, copies, text, whisper, ...extra });

export const CARDS: Record<string, CardDef> = Object.fromEntries([
  // Rooms: each opens a boarded doorway of the group's choosing.
  C('bedroom', 'Yatak Odası', 'room', 1, 4, 1, "Yatak Odası'nı açar. İki saklanma yeri, bolca çekmece.", 'Yatağın iki yanı da hâlâ sıcak.', { room: 'bedroom' }),
  C('bathroom', 'Banyo', 'room', 1, 3, 1, "Banyo'yu açar. Kimse boşaltmadıysa bir ecza dolabı var.", 'Dinlemeyi bıraktığın an su akmaya başlar.', { room: 'bathroom' }),
  C('basement', 'Bodrum', 'room', 2, 8, 1, "Bodrum'a inen kapağı açar. Kazan aşağıda.", 'Burası, kabin yapılmadan önce kazıldı.', { room: 'basement' }),
  C('attic', 'Tavan Arası', 'room', 2, 6, 1, "Tavan Arası'ndan merdiven iner. Tek çıkış, tek iniş.", 'Eşyalarını sakladılar. Hep yerlerini değiştirerek.', { room: 'attic' }),
  C('library', 'Kütüphane', 'room', 1, 5, 1, "Kütüphane'yi ve dört kadranlı kasayı açar.", 'Buradaki her kitap bir misafir defteri.', { room: 'library' }),
  C('guest', 'Misafir Odası', 'room', 2, 6, 1, "Misafir Odası'nı açar. Malzemesi bol, yatağı hep yapılı.", 'İçinde bir kez bile uyumadı.', { room: 'guest' }),
  C('children', 'Çocuk Odası', 'room', 2, 6, 1, "Çocuk Odası'nı açar. Çay partisinin davetlileri eksik.", 'Dört sandalye. Bir daha say.', { room: 'children' }),
  C('storage', 'Kiler', 'room', 1, 3, 1, "Kiler'i açar. Çoğunlukla malzeme.", 'Bir kışlık yiyecek. Kış daha uzun sürdü.', { room: 'storage' }),
  C('ritual', 'Adı Olmayan Oda', 'room', 3, 10, 1, 'Sunağın bulunduğu odayı açar.', 'Aile burayı en son yaptı. Hem de içeriden.', { room: 'ritual' }),
  C('corridor', 'Uzun Koridor', 'room', 1, 5, 1, 'Kabinin kendisinden daha uzun bir koridor açar.', 'Yürümeye devam et. Senden önce o pes eder.', { room: 'corridor' }),
  C('study', 'Kilitli Çalışma Odası', 'room', 1, 4, 1, 'Kilitli bir çalışma odasına yol açar. Anahtar gerekecek.', 'Kâğıtlar dışarı çıkmasın diye kilitledi.', { room: 'study' }),
  // Events
  C('blackout', 'Karartma', 'event', 2, 5, 1, 'Holdeki sigorta kutusu açılana dek elektrik kesilir. Karanlıkta, önemli bir şey saklayan yerler parlar.', 'Işıklar sönükken onu daha iyi görürsün. O da seni.'),
  C('rain', 'Sağanak', 'event', 0, 0, 2, 'Yağmur iki dakika boyunca sesini örter. Geri kalan her sesi de.', 'Dinleyebilirsen, yağmurun ardını dinle.'),
  C('whispers', 'Fısıldayan Duvarlar', 'event', 2, 7, 1, 'Duvarlar, ihtiyacın olan en yakın şeyi fısıldar. Başka biri de dinliyor.', 'Yalnızca kimin konuştuğu konusunda yalan söyler.'),
  C('knocking', 'Kapı Çalıyor', 'event', 2, 3, 2, 'Tahtalarla kapalı bir kapı çalınır. 35 saniye içinde aç: ya bir hediye bulursun, ya da çalanı.', 'Üç kez çalmak nezakettir. Dördüncüsü, saymaktır.'),
  C('missing', 'Kayıp Oyuncu', 'event', 3, 6, 1, 'Biriniz kabinin öbür ucuna götürülür ve karanlıkta bırakılır.', 'Kartı oynayanı asla almaz. Neredeyse asla.'),
  C('lockdown', 'Kilitli Kapılar', 'event', 2, 4, 1, 'Bütün kapılar çarpar ve 35 saniye açılmaz.', 'Yanında kim varsa, artık onunlasın.'),
  C('shifting', 'Kayan Koridorlar', 'event', 1, 5, 1, 'Bir oda yerinden kopar, taşınır ve bir gözü yeniden dolar.', 'Kabin, onu dizme şeklini beğenmedi.', { vote: true }),
  C('still', 'Durgun Hava', 'event', 0, -14, 1, 'Kabin bir dakika boyunca hiçbir şey yapmaz. Dehşet azalır.', 'Nefesini tutuyor.'),
  C('hour', 'Atlayan Saat', 'event', 1, 9, 1, 'Saat ileri atlar. Hayatta olan herkes bir kart çeker.', 'O saati hatırlamayacaksın. O hatırlayacak.'),
  // Resources
  C('key', 'Eski Anahtar', 'resource', 0, 0, 2, 'Çantaya bir anahtar ekler.', 'Olması gerekenden bir fazla kilidi açıyor.'),
  C('battery', 'Fener Pili', 'resource', 0, 0, 2, 'Çantaya iki pil ekler.', 'Hâlâ kutusunda. Kutunun tarihi gelecek yıl.'),
  C('medkit', 'İlk Yardım Çantası', 'resource', 0, 0, 2, 'Çantaya bir ilk yardım çantası ekler.', 'Biri makası çoktan kullanmış.'),
  C('candle', 'Mum', 'resource', 0, 0, 1, "Üç mum ekler. Yanan mum Sürünen'i uzak tutar ve dehşeti azaltır.", 'Balmumu. Çoğu.'),
  C('supplies', 'Acil Durum Paketi', 'resource', 1, 2, 1, 'En uzak odaya dolu bir paket düşer. Git ve al.', 'Hepinizin adına yazılmış. Tek tek.'),
  C('nails', 'Demir Çiviler', 'resource', 0, 0, 1, 'Üç çivi ekler. Kapıyı bir dakikalığına çivile; hiçbir şey geçemez.', 'Dış kapıdan sökülmüş.'),
  // Dangers: each is a bargain.
  C('visitor', 'Ziyaretçi', 'danger', 3, 6, 1, 'Uzun Misafir gelir. Bütün ışıklar sönmeden gitmez. Karşılığında: herkes bir kart çeker, bir de gerçek öğrenilir.', 'Hediye getirmiş. Geri çevirmek ayıp olur.'),
  C('upstairs', 'Yukarıda Bir Şey', 'danger', 3, 6, 1, 'Sürünen gelir. Yüzüne fener tutulmadan gitmez. Karşılığında: bir ilk yardım çantası ve iki pil.', 'Bu evin üst katı yok.'),
  C('watcher', 'Gözcü', 'danger', 2, 4, 1, 'Portreler 75 saniye izler; göz göze gelmek dehşeti besler. Karşılığında: aramaya değer her yer işaretlenir.', 'Annem hep, gözünü dikip bakma derdi.'),
  C('forgotten', 'Unutulan Misafir', 'danger', 2, 5, 1, 'Biri 40 saniye masaya oturur. Gramofonda şarkısı çalınmadan gitmez. Geride bir gerçek kalır.', 'Ona da kart ver. Uzun zamandır bekliyor.'),
  C('uninvited', 'Davetsiz', 'danger', 3, 6, 1, 'Yüzünüzden birini takmış bir şey girer. Yüzüne bakılıp çözülmeden gitmez. Karşılığında: iki kart çek.', 'Kendinizi sayın. Şimdi bir daha sayın.'),
  C('hungry', 'Ev Aç', 'danger', 3, 10, 1, 'Aç bir Sürünen gelir. Masada kart yakılıp ev doymadan gitmez. Karşılığında: ihtiyacın olan bir şey çantaya konur.', 'Akşam yemeğine kalasın diye ikram ediyor.'),
  C('mannequin', 'Manken', 'danger', 3, 5, 1, 'Bir manken gelir. Yalnızca bakılmadığında yürür, kapı açamaz. Bir odaya kapatılmadan gitmez. Karşılığında: bir ilk yardım çantası ve iki mum.', 'Vitrini boşalttılar. Biri kendi yürüyüp çıkmıştı.'),
  C('shadow', 'Gölge', 'danger', 3, 6, 1, 'Işıkları tek tek söndüren bir gölge gelir. Üstüne ışık yakılmadan gitmez. Karşılığında: iki pil ve bir kart.', 'Işık sönünce gölge gitmez. Yer bulur.'),
  C('ringing', 'Çalan Telefon', 'danger', 2, 5, 1, 'Bir telefon çalmaya başlar ve sizin sesinizle konuşur. Açılmadan susmaz. Karşılığında: bir gerçek öğrenilir.', 'Bu eve hiç hat çekilmedi.'),
  // Bargains: strong, and paid for on the spot.
  C('blood', 'Kan Bedeli', 'bargain', 2, 2, 1, 'İçerideki bir yaratık hemen gider. Kimse yoksa dehşet iyice azalır.', 'Masa, tahtanın neden koyu olduğunu hatırlıyor.', { cost: 'Canının yarısı' }),
  C('lantern', 'Işığın Bedeli', 'bargain', 1, 2, 1, 'İhtiyacınız olan iki şey çantaya konur.', 'Feneri uzat. Karanlıkta da görebilenler var.', { cost: 'Fenerinin bütün pili' }),
  C('tithe', 'Başkasının Kartı', 'bargain', 2, 4, 1, 'Eldeki görevlerden biri bir adım ilerler.', 'Senin olmayan bir şeyi vermek ne kadar kolay.', { cost: 'Bir arkadaşının kartı. Yalnızsan kendi iki kartın' }),
  // Mysteries
  C('pact', 'Gizli Anlaşma', 'mystery', 2, 4, 1, "Ev birinizi gizlice kendi tarafına çeker. Belki de hiç kimseyi. Masada birini suçlayabilirsiniz.", 'Biri çoktan evet dedi. Yüzünden belli olmuyor.', { min: 2 }),
  C('photograph', 'Fotoğraf', 'mystery', 0, 2, 2, 'İhtiyacın olan bir şeyin nerede saklandığını gösterir.', 'Fotoğrafta beş kişi var. Ailede dört.'),
  C('letter', 'Eski Mektup', 'mystery', 0, 2, 2, 'Misafir hakkında bir gerçeği açığa çıkarır.', 'Hiç gönderilmedi. Çok okundu.'),
  C('secret', 'Aile Sırrı', 'mystery', 2, 12, 1, 'İki gerçeği açığa çıkarır. Kabin de bildiğini bilir.', 'Kapıyı kaybetmediler. Onu masaya koydular.', { vote: true }),
  C('symbol', 'Gizli Sembol', 'mystery', 1, 4, 1, 'Hiçbir planda olmayan bir oda açar.', 'Ancak bir çocuğun seçeceği yükseklikte çizilmiş.'),
  C('chair', 'Boş Sandalye', 'mystery', 1, 3, 1, "Misafir'in olası adlarından iki yanlışı siler.", 'Burada her kim oturduysa, sevilmişti.'),
  C('lullaby', 'Ninni', 'mystery', 1, 3, 1, 'Kabindeki hiçbir şey 40 saniye boyunca sana zarar vermez. Sonra uyanır.', 'Iris bunu iki çocuğuna da söylerdi. Üçüncü bir kıta daha vardı.'),
  // Earned: each joins the deck once a night has unlocked it.
  C('guestbook', 'Misafir Defteri', 'mystery', 0, 1, 1, 'İçerideki her yaratığın yeri 45 saniye görünür.', 'Son satır bu geceye ait. Mürekkebi yaş.', { locked: true }),
  C('lasttea', 'Son Çay', 'resource', 0, -4, 1, 'Herkesin canı 40 artar.', 'Demlik hâlâ sıcak. Ocak yıllardır yanmadı.', { locked: true }),
  C('keyhole', 'Anahtar Deliği', 'event', 1, 3, 1, 'Kabindeki bütün kilitli ve şişmiş kapılar açılır.', 'Eğilip bakma. Öbür tarafta da biri eğilmiş.', { locked: true }),
  C('silverbell', 'Gümüş Çan', 'event', 1, 4, 1, 'Bütün yaratıklar 20 saniye olduğu yerde kalır. Sonra çanı duyduğu yere gelirler.', 'Yemek hazır, demektir.', { locked: true }),
].map((c) => [c.id, c]));

/** The last card. It is never in the deck: the table offers it once the door has been won back. */
export const DOOR_CARD: CardDef = C('door', 'Kapı', 'mystery', 3, 0, 0, 'Çıkışı açar. Kapı doksan saniye açık kalır ve kabindeki her şey seni uğurlamaya gelir.', 'Masadan kalkmakta her zaman özgürdün.');
export const NAME_CARD: CardDef = C('name', 'Bir İsim', 'mystery', 3, 0, 0, "Misafir'in, Misafir olmadan önceki adını söyle. Doğru bilsen iyi edersin.", 'Birinin sormasını bekliyordu.');
export const cardDef = (id: string): CardDef => {
  const c = id === 'door' ? DOOR_CARD : id === 'name' ? NAME_CARD : CARDS[id];
  if (!c) throw new Error(`Unknown card ${id}`);
  return c;
};
export const CAT_LABEL: Record<CardCat, string> = { room: 'Oda', event: 'Olay', resource: 'Malzeme', danger: 'Tehlike', mystery: 'Gizem', bargain: 'Bedel' };
export const RISK_LABEL = ['Zararsız', 'Tekinsiz', 'Tehlikeli', 'Dehşetli'];
