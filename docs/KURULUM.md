# Kurulum

[← Giriş sayfası](../README.md)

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

## Arkadaşlarla oynamak

- **Aynı ağda:** sunucuyu başlat ve ekrana yazdığı "Aynı ağdaki arkadaşların için" adresini ver. Güvenlik duvarı Node için izin isteyebilir.
- **İnternet üzerinden:** Node çalıştıran ve WebSocket'e izin veren herhangi bir servise koy. Derleme komutu `npm install && npm run build`, başlatma komutu `npm start`. Kendi bilgisayarına tünel açmak da olur.

Masayı kuran kişi dört harfli kodu paylaşır ya da koda tıklayıp davet bağlantısını kopyalar.

## Sesli sohbet

Lobideki **Mikrofonu aç** düğmesi ya da oyunda V. Sesler oyuncular arasında doğrudan gider (WebRTC), sunucuya uğramaz ve kaydedilmez. Arkadaşını durduğu yerden duyarsın; uzaklaşınca kısılır, duvar arkasında boğulur. Yaratıklar da duyar: konuşmak birkaç adım, bağırmak evin yarısına ulaşır.

Tarayıcılar mikrofonu yalnızca `https` adreslerde ve `localhost`ta açar. Sunucu bu yüzden ikinci bir adres daha açar ve ekrana yazar: `https://<bilgisayarının adresi>:3443`. Sertifikayı kendisi ürettiği için tarayıcı bir kez uyarır; "Gelişmiş" deyip devam edin. İnternet üzerinden oynarken https veren bir servis ya da tünel (ör. Cloudflare Tunnel) kullan. Ev ağları doğrudan bağlantıya izin vermezse ses kurulamayabilir; oyunda TURN sunucusu yok. `SECURE_PORT` bu portu değiştirir, `0` kapatır.

## Seslendirme

Anlatıcı, yaratıklar ve belgeler ElevenLabs (elevenlabs.io) ile seslendirildi. Kayıtlar `client/public/voice` klasöründedir. Yeni üretilenler `tools/voice-links.json` içindeki bağlantılardan derlemede iner (kişisel bağlantılar olduğu için bu dosya depoya girmez); bu bağlantılar iki günde geçersiz olur, bir kez inen dosya klasörde kalır. Kaydı olmayan replikler yalnızca yazıyla görünür.

- Kim ne söylüyor: `tools/voice-script.ts` (`npx tsx tools/voice-script.ts` metinleri ve karakter sayısını yazar).
- Yeni kayıt eklemek: metni ElevenLabs'te üret, kelime zamanlı yanıtı `npx tsx tools/voice-import.ts yanit.json` ile içeri al, `npm run build` ile indir, sonra `npx tsx tools/voice-cut.ts` ile kesimleri sessizliğe oturt (`ffmpeg` gerekir).
- Henüz kaydı olmayanlar: `aldous` (3 belge).
- **Lisans:** ElevenLabs'in ücretsiz planında üretilen sesler ticari amaçla kullanılamaz ve paylaşırken ElevenLabs'i belirtmek gerekir. Oyunu satacaksan bu kayıtları ücretli bir planda yeniden üret.
