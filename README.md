# The Hollow Cabin

Bir ile dört kişinin tarayıcıda birlikte oynadığı, birinci şahıs bakışlı korku oyunu. Marrow ailesi dış kapısını kumarda kaybetti. Şimdi onların masasındasın: kartlarla kabini oda oda büyüt, kapıyı kapalı tutan üç mührü kır ve kaç.

Three.js istemci, Node.js + Socket.IO sunucu. Oyunun bütün kuralları sunucuda işler. Hazır oyun motoru kullanılmadı.

## Çalıştırma

Node.js 20.19 veya üstü ve WebGL 2 destekleyen bir masaüstü tarayıcısı gerekir.

**Windows'ta kısa yol:** `Baslat.bat` dosyasına çift tıkla. Kurar, derler, başlatır ve oyunu tarayıcıda açar.

```bash
npm install
npm run build      # ses kayıtlarını da indirir
npm start          # http://localhost:3000
```

Geliştirirken: `npm run dev` (http://localhost:5173, kod değişince kendini yeniler).

| Komut | Ne yapar |
| --- | --- |
| `npm run voices` | Eksik ses kayıtlarını indirir (`build` ve `dev` bunu kendiliğinden yapar) |
| `npm test` | Birim, özellik ve simülasyon testleri; gerçek soketlerle gerçek sunucu |
| `npm run test:e2e` | İki gerçek tarayıcı birlikte oynar (önce `npx playwright install chromium` ve `npm run build`) |
| `npm run typecheck` | Katı TypeScript denetimi |
| `npm run bake` | Doku, model ve ses efektlerini yeniden üretir (`ffmpeg` gerekir; üretilmiş halleri zaten içinde) |

`PORT` portu değiştirir. `HOLLOW_SEED` kabini ve desteyi, `HOLLOW_RULE` gecenin kuralını sabitler; denemeler için kullanışlıdır.

### Arkadaşlarla oynamak

- **Aynı ağda:** sunucuyu başlat ve ekrana yazdığı "Aynı ağdaki arkadaşların için" adresini ver. Güvenlik duvarı Node için izin isteyebilir.
- **İnternet üzerinden:** Node çalıştıran ve WebSocket'e izin veren herhangi bir servise koy. Derleme komutu `npm install && npm run build`, başlatma komutu `npm start`. Kendi bilgisayarına tünel açmak da olur.

Masayı kuran kişi dört harfli kodu paylaşır ya da koda tıklayıp davet bağlantısını kopyalar.

### Sesli sohbet

Lobideki **Mikrofonu aç** düğmesi ya da oyunda V. Sesler oyuncular arasında doğrudan gider (WebRTC), sunucuya uğramaz ve kaydedilmez. Arkadaşını durduğu yerden duyarsın; uzaklaşınca kısılır, duvar arkasında boğulur. Yaratıklar da duyar: konuşmak birkaç adım, bağırmak evin yarısına ulaşır.

Tarayıcılar mikrofonu yalnızca `https` adreslerde ve `localhost`ta açar. Sunucu bu yüzden ikinci bir adres daha açar ve ekrana yazar: `https://<bilgisayarının adresi>:3443`. Sertifikayı kendisi ürettiği için tarayıcı bir kez uyarır; "Gelişmiş" deyip devam edin. İnternet üzerinden oynarken https veren bir servis ya da tünel (ör. Cloudflare Tunnel) kullan. Ev ağları doğrudan bağlantıya izin vermezse ses kurulamayabilir; oyunda TURN sunucusu yok. `SECURE_PORT` bu portu değiştirir, `0` kapatır.

## Kurallar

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

### Masada neler olur

- **Bedel kartları** güçlüdür ama bedelini hemen alır: canının yarısı, fenerinin pili ya da bir arkadaşının kartı.
- **On Üç:** eve karşı tek el. On üçe evden çok yaklaş ama geçme; beraberlik evindir. Kazanırsan bir görev bir adım ilerler, kaybedersen içeri bir yaratık gelir. Dikkatli oynayan yaklaşık %43 kazanır.
- **Gizli Anlaşma** (en az iki kişi): ev birinizi gizlice kendi tarafına çeker, bazen de hiç kimseyi. O kişi G ile en yakındakini eve gösterir ve içeride başka biri kalırsa kazanır. Masada **Birini suçla** ile oylarsınız: doğruysa anlaşma bozulur, yanlışsa suçlayan yaralanır.
- **Gecenin kuralı:** her gece yedi kuraldan biri geçerlidir (Yorgun Fenerler, Huzursuz Kapılar, İnce Duvarlar, Sabırsız Masa, Kırılgan Gece, Kararsız Ampuller, Nefes Kesen Soğuk). Tab'a basınca görünür.

**Ölünce** oyundan çıkmazsın. Hayalet olursun: kapılardan geçer, kapıları ve ışıkları oynatır, F ile duvara vurup yaratıkları kendine çekersin. Yaşayanlar seni görmez ve duymaz.

**Koleksiyon:** biten her gece bir şey açar, kazanılan gece iki: yeni kart, portre ya da hikâye sayfası (11 tane). Bu tarayıcıda saklanır.

### Yaratıklar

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

## Seslendirme

Anlatıcı, yaratıklar ve belgeler ElevenLabs (elevenlabs.io) ile seslendirildi. Kayıtlar `client/public/voice` klasöründedir. Yeni üretilenler `tools/voice-links.json` içindeki bağlantılardan derlemede iner (kişisel bağlantılar olduğu için bu dosya depoya girmez); bu bağlantılar iki günde geçersiz olur, bir kez inen dosya klasörde kalır. Kaydı olmayan replikler yalnızca yazıyla görünür.

- Kim ne söylüyor: `tools/voice-script.ts` (`npx tsx tools/voice-script.ts` metinleri ve karakter sayısını yazar).
- Yeni kayıt eklemek: metni ElevenLabs'te üret, kelime zamanlı yanıtı `npx tsx tools/voice-import.ts yanit.json` ile içeri al, `npm run build` ile indir, sonra `npx tsx tools/voice-cut.ts` ile kesimleri sessizliğe oturt (`ffmpeg` gerekir).
- Henüz kaydı olmayanlar: `aldous` (3 belge).
- **Lisans:** ElevenLabs'in ücretsiz planında üretilen sesler ticari amaçla kullanılamaz ve paylaşırken ElevenLabs'i belirtmek gerekir. Oyunu satacaksan bu kayıtları ücretli bir planda yeniden üret.

## Belgeler (İngilizce)

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): nasıl çalıştığı; oda, kart, eşya ya da yaratık eklemek
- [docs/STATUS.md](docs/STATUS.md): neyin yapıldığı, nasıl sınandığı, neyin neden sadeleştirildiği
- [docs/ASSETS.md](docs/ASSETS.md): her varlığın kaynağı ve lisansı
