# Kurallar

[← Giriş sayfası](../README.md)

**Amaç:** üç mührü kır, Kapı kartını oyna, süre bitmeden kaç.

1. Masada senin rengindeki minderli **sandalyene** otur, kart çek ve oyna. Kartlar yalnızca otururken elindedir. Biri kart oynayınca **sıra** diğerine geçer; sırası gelen 45 saniye oynamazsa sıra ilerler. Biri peşindeyken oturamazsın. **Oda** kartları tahtalı bir kapıyı açar; hangisi olduğunu kat planından sen seçersin.
2. Odalarda çekmeceleri ara ve kâğıtları oku. Gece **üç elden** oluşur: ilk iki elde ikişer, son elde üç görev çıkar. Eldeki görevler bitince bir mühür kırılır ve yeni el dağıtılır. Dokuz görevden her gece yedisi gelir:
   - **Kazanı uyandır:** mutfaktaki kolu ve bodrumdaki vanayı aynı anda tutun.
   - **Kasayı aç:** dört işareti çözün. Birden fazla oyuncu varsa herkes şifrenin başka satırlarını görür.
   - **Hatıraları geri ver:** üç hatırayı bulup sunağa bırakın; çoğunuz çemberin içinde kalmalı.
   - **Bebekleri oturt:** üç bebeği bulun. Taşırken kıkırdarlar.
   - **Saati kur:** üç tanığın ifadesinden son elin saatini çıkarın. Salondaki saati ona getirip holdekini vurun.
   - **Portreleri duvara çevir:** tavan arasındaki listeyi bulun, dört aile portresini o sırayla çevirin. Şaşırırsanız hepsi geri döner.
   - **Nöbeti tut:** biri Misafir Odası olmak üzere dört odada aynı anda mum yansın.
   - **Aynaya bak:** yatak odasında ışığı ve fenerleri söndürün, 40 saniye aynadan gözünüzü ayırmayın.
   - **Arkana bakmadan yürü:** Uzun Koridor'u tek başına, arkana bakmadan yürü.
3. Üçüncü mühürden sonra masada **Kapı** belirir. Oylamayla oynanır, sonra kaçmak için 95 saniyeniz vardır.

## Masada neler olur

- **Bedel kartları** güçlüdür ama bedelini hemen alır: canının yarısı, fenerinin pili ya da bir arkadaşının kartı.
- **On Üç:** eve karşı tek el. On üçe evden çok yaklaş ama geçme; beraberlik evindir. Kazanırsan bir görev bir adım ilerler, kaybedersen içeri bir yaratık gelir. Dikkatli oynayan yaklaşık %43 kazanır.
- **Gizli Anlaşma** (en az iki kişi): ev birinizi gizlice kendi tarafına çeker, bazen de hiç kimseyi. O kişi G ile en yakındakini eve gösterir ve içeride başka biri kalırsa kazanır. Masada **Birini suçla** ile oylarsınız: doğruysa anlaşma bozulur, yanlışsa suçlayan yaralanır.
- **Gecenin kuralı:** her gece yedi kuraldan biri geçerlidir (Yorgun Fenerler, Huzursuz Kapılar, İnce Duvarlar, Sabırsız Masa, Kırılgan Gece, Kararsız Ampuller, Nefes Kesen Soğuk). Tab'a basınca görünür.

**Ölünce** oyundan çıkmazsın. Hayalet olursun: kapılardan geçer, kapıları ve ışıkları oynatır, F ile duvara vurup yaratıkları kendine çekersin. Yaşayanlar seni görmez ve duymaz.

**Koleksiyon:** biten her gece bir şey açar, kazanılan gece iki: yeni kart, portre ya da hikâye sayfası (11 tane). Bu tarayıcıda saklanır.

## Yaratıklar

Hiçbir yaratık kendiliğinden gelmez. Onu bir kart, masanın sorduğu soruya verilen yanlış cevap ya da biten bir görev çağırır. Her görevden sonra (sonuncusu hariç) ev bir yaratık kartı oynar ve bunu önceden söyler. Gelen yaratık, şartı yerine gelene kadar gitmez; şart ekranın sol üstünde kırmızı yazar.

| Kart | Gelen | Nasıl gider |
| --- | --- | --- |
| Ziyaretçi | Uzun Misafir | Evdeki bütün ışıkları söndür |
| Unutulan Misafir | Unutulan Misafir | Gramofonu çal, şarkı bitene dek (20 sn) odada kal |
| Yukarıda Bir Şey | Sürünen | Fenerini yüzüne tut: 3 kez, tek başınaysan 2 |
| Ev Aç | Aç Sürünen | Masada kart yak: 3 kart, tek başınaysan 2 |
| Manken | Manken | Bakarken kıpırdamaz, kapı açamaz: bir odada bırak, çık ve o odanın bütün kapılarını kapat |
| Gölge | Gölge | Işıkları söndürür. Durduğu odanın ışığını yak ya da yanında mum yak: 3 kez, tek başınaysan 2 |
| Çalan Telefon | (bedeni yok) | Çalan telefonu bul ve aç: 3 kez, tek başınaysan 2. Sizin sesinizle konuşur, duyduğu olmadıysa kendi repliklerini söyler |
| Davetsiz | Taklitçi | İki kişi birden yüzüne bakın; tek başınaysan fenerini yüzünde tut |

**Dehşet** zamanla, gürültüyle ve kötü kartlarla artar. 100'e varınca son çağrı başlar: 70 saniyede düşüremezseniz ev kazanır. Herkes düşerse de ev kazanır. Kimse kart oynamazsa ev kendi kartını oynar.

Beş son var. Sonuncusu beş gerçeği ve doğru ismi ister.

**Süre:** bir gece kabaca 30-60 dakika sürecek şekilde ayarlandı. Ayarlar: `shared/constants.ts` içinde `HANDS` (elde kaç görev), `server/game/cardplay.ts` içinde kart çekme ve `hungerSpan` süreleri.

**Ekran:** yalnızca değişen ya da dikkat isteyen şey görünür. Gerisi için Tab'ı basılı tut.

**Tuşlar:** WASD yürü, Shift koş, Ctrl ya da C çömel, E kullan (basılı tut: ara, yardım et), F fener, 1-4 pil / ilk yardım / mum / çivi, Q işaret, V mikrofon, Tab (basılı tut) eşyalar, görevler ve gecenin kuralı, J günlük ve kat planı, T yaz, Y / N oy, Esc durakla.
