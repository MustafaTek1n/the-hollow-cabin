<p align="center">
  <img src="docs/media/banner.jpg" alt="The Hollow Cabin: kart masasının arkasında bekleyen Uzun Misafir" width="100%">
</p>

<p align="center">
  <img alt="Three.js 0.188" src="https://img.shields.io/badge/Three.js-0.188-7a3b1e?style=flat-square&logo=threedotjs&logoColor=e9dcb8&labelColor=1a110b">
  <img alt="TypeScript strict" src="https://img.shields.io/badge/TypeScript-strict-7a3b1e?style=flat-square&logo=typescript&logoColor=e9dcb8&labelColor=1a110b">
  <img alt="Node.js 20.19+" src="https://img.shields.io/badge/Node.js-20.19+-7a3b1e?style=flat-square&logo=nodedotjs&logoColor=e9dcb8&labelColor=1a110b">
  <img alt="Socket.IO 4.8" src="https://img.shields.io/badge/Socket.IO-4.8-7a3b1e?style=flat-square&logo=socketdotio&logoColor=e9dcb8&labelColor=1a110b">
  <img alt="oyuncu 1-4" src="https://img.shields.io/badge/oyuncu-1--4-5c1f1a?style=flat-square&labelColor=1a110b">
  <img alt="dil Türkçe" src="https://img.shields.io/badge/dil-Türkçe-5c1f1a?style=flat-square&labelColor=1a110b">
</p>

<p align="center">
  <b>Bir ile dört kişinin tarayıcıda birlikte oynadığı psikolojik korku oyunu.</b><br>
  Marrow ailesi dış kapısını kumarda kaybetti. Şimdi onların masasındasın.
</p>

<p align="center">
  <a href="#hemen-oyna">Hemen oyna</a> ·
  <a href="#nasıl-oynanır">Nasıl oynanır</a> ·
  <a href="#eve-gelenler">Eve gelenler</a> ·
  <a href="docs/KURALLAR.md">Bütün kurallar</a> ·
  <a href="#teknik">Teknik</a>
</p>

<table>
  <tr>
    <td width="50%"><img src="docs/media/masa.jpg" alt="Masada, elinde kartlarla oturan oyuncunun gözünden oyun"></td>
    <td width="50%"><img src="docs/media/kart.jpg" alt="Yakından Ziyaretçi kartı, yanında Yak ve Kullan seçenekleri"></td>
  </tr>
</table>

## Hemen oyna

[Node.js](https://nodejs.org) 20.19 veya üstü ve bir masaüstü tarayıcısı yeter.

**Windows:** depoyu indir, `Baslat.bat` dosyasına çift tıkla. Kurar, derler ve oyunu açar.

**Diğerleri:**

```bash
npm install
npm run build
npm start          # http://localhost:3000
```

Arkadaşlarınla oynamak, sesli sohbet ve geliştirme için: [docs/KURULUM.md](docs/KURULUM.md)

## Nasıl oynanır

1. **Sandalyene otur, kart oyna.** Oda kartları kabini büyütür, diğerleri evi değiştirir. Sıra herkese gelir.
2. **Odaları ara.** Çekmeceler, belgeler ve ipuçları, dağıtılan görevleri çözer.
3. **Üç mührü kır.** Biten her el bir mühür kırar ve evi biraz daha kızdırır.
4. **Kapı kartını oyna ve kaç.** 95 saniyen var.

<table>
  <tr>
    <td width="33%"><img src="docs/media/mutfak.jpg" alt="Mutfak"></td>
    <td width="33%"><img src="docs/media/cocuk-odasi.jpg" alt="Çocuk odası"></td>
    <td width="33%"><img src="docs/media/ayin-odasi.jpg" alt="Ayin odası"></td>
  </tr>
  <tr>
    <td><img src="docs/media/kutuphane.jpg" alt="Kütüphane"></td>
    <td><img src="docs/media/tavan-arasi.jpg" alt="Tavan arası"></td>
    <td><img src="docs/media/on-uc.jpg" alt="Eve karşı oynanan On Üç"></td>
  </tr>
</table>

## Eve gelenler

Hiçbiri kendiliğinden gelmez: onları bir kart, yanlış bir cevap ya da biten bir görev çağırır. Her birinin gitmek için bir şartı vardır.

<table>
  <tr>
    <td width="20%"><img src="docs/media/uzun-misafir.jpg" alt="Uzun Misafir"></td>
    <td width="20%"><img src="docs/media/surunen.jpg" alt="Sürünen"></td>
    <td width="20%"><img src="docs/media/taklitci.jpg" alt="Taklitçi"></td>
    <td width="20%"><img src="docs/media/manken.jpg" alt="Manken"></td>
    <td width="20%"><img src="docs/media/golge.jpg" alt="Gölge"></td>
  </tr>
  <tr>
    <td align="center" valign="top"><b>Uzun Misafir</b><br><sub>Evdeki bütün ışıkları söndür.</sub></td>
    <td align="center" valign="top"><b>Sürünen</b><br><sub>Fenerini yüzüne tut.</sub></td>
    <td align="center" valign="top"><b>Taklitçi</b><br><sub>İki kişi birden yüzüne bakın.</sub></td>
    <td align="center" valign="top"><b>Manken</b><br><sub>Bakarken kıpırdamaz. Bir odaya kapat.</sub></td>
    <td align="center" valign="top"><b>Gölge</b><br><sub>Durduğu yerde bir ışık yak.</sub></td>
  </tr>
</table>

Bir de çalan bir telefon var. Açana kadar susmaz, açınca sizin sesinizle konuşur.

## Neler var

| | |
| --- | --- |
| **49 kart, 16 oda, 9 görev, 5 son** | Her gece kabin başka kurulur, dokuz görevden yedisi gelir |
| **Yakınlık sesli sohbeti** | Arkadaşını durduğu yerden duyarsın. Yaratıklar da duyar |
| **Gizli Anlaşma** | Ev birinizi kendi tarafına çekebilir. Masada suçla, ama yanılma |
| **On Üç** | Eve karşı tek el kumar. Kaybedersen içeri biri girer |
| **Gecenin kuralı** | Yedi kuraldan biri her gece oyunu değiştirir |
| **Hayaletler** | Ölünce oyundan çıkmazsın: kapıları oynatır, duvarlara vurursun |
| **Koleksiyon** | Biten geceler yeni kart, portre ve hikâye sayfası açar |

## Teknik

Hazır oyun motoru yok. İstemci Three.js, sunucu Node.js ve Socket.IO; ikisi de katı TypeScript. Oyunun bütün kuralları sunucuda işler, istemci yalnızca hareketi önceden tahmin eder. Doku, model ve ses efektleri depodaki kodla üretildi.

```
client/   Three.js istemcisi: çizim, ses, arayüz
server/   maç, kartlar, görevler, yaratıkların yapay zekâsı, kabin üretimi
shared/   iki tarafın ortak kuralları: çarpışma, hareket, kart ve oda tanımları
tests/    birim ve simülasyon testleri, iki gerçek tarayıcıyla oynanan oyun
tools/    doku, model, ses ve seslendirme araçları
```

```bash
npm test           # birim, özellik ve bot testleri
npm run test:e2e   # iki tarayıcı birlikte oynar
npm run typecheck
```

| Belge | İçinde ne var |
| --- | --- |
| [Kurallar](docs/KURALLAR.md) | Görevler, kartlar, yaratıklar, tuşlar |
| [Kurulum](docs/KURULUM.md) | Arkadaşlarla oynamak, sesli sohbet, komutlar, seslendirme |
| [Architecture](docs/ARCHITECTURE.md) | Nasıl çalıştığı; oda, kart ya da yaratık eklemek (İngilizce) |
| [Status](docs/STATUS.md) | Ne sınandı, ne sınanmadı, bilinen sınırlar (İngilizce) |
| [Assets](docs/ASSETS.md) | Her varlığın kaynağı ve lisansı (İngilizce) |

## Yapım

**Mustafa Tekin** · [@MustafaTek1n](https://github.com/MustafaTek1n)

Oynanan kartlarla kurulan kabin fikri, Twisted Corridor'un "the cabin game" oyunundan esinlendi. O oyundan hiçbir kod, görsel, ses ya da isim kullanılmadı.

Seslendirme [ElevenLabs](https://elevenlabs.io) ile üretildi. Kayıtlar ücretsiz planla yapıldığı için **ticari amaçla kullanılamaz** ve paylaşırken ElevenLabs belirtilmelidir. Yazı tiplerinin lisansı `client/src/fonts/OFL.txt` dosyasındadır.
