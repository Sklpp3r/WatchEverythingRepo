# Zimbabwe Türkçe Eklentiler

Zimbabwe Player için Türkçe film, dizi ve anime eklentileri. [Cloudstream-Lykia](https://github.com/JustSadY/Cloudstream-Lykia) eklentilerinden Zimbabwe'nin JS eklenti biçimine uyarlandı.

## Kurulum

Uygulamada **Eklentiler → Depo ekle** alanına bu deponun adresini yazın:

```
github.com/<kullanici>/<depo>
```

Depodaki eklentiler listelenir; istediklerinizi tek tek **İndir**'e basarak kurun.

## Eklentiler

| Eklenti | Site | İçerik | Oynatıcılar | Durum (2 Ara 2026) |
|---|---|---|---|---|
| AnimeciX | animecix.tv | Anime, anime film | TauVideo (+ genel) | ✔ Çalışıyor |
| DiziBal | dizibal.org | Dizi, film, anime | Pilavyer | ✔ Çalışıyor |
| DiziBol | dizibol.org | Dizi, film, anime | Pilavyer | ✔ Çalışıyor |
| DiziPal | dizipal3010.com | Dizi, film, anime | Kendi gömülü oynatıcısı (+ altyazı) | ✔ Çalışıyor |
| DiziGom | dizigom2.biz | Dizi, film | Pilavyer (+ altyazı) | ✔ Çalışıyor |
| DiziMom | dizidad.com | Yerli/yabancı dizi | FirePlayer (hlsmoly, hdplayersystem), HDMomPlayer, VideoSeyred, PeaceMakerst | ✔ Çalışıyor |
| SezonlukDizi | sezonlukdizi.cc | Dizi | Byse/Filemoon (AES-GCM), StreamRuby | ✔ Çalışıyor* |
| Dizilla | dizilla.la | Dizi | ContentX ailesi (pichive, hotlinger, playru) | ⚠ Liste/detay çalışıyor, oynatıcı Cloudflare engelinde |
| FullHDFilmizlesene | fullhdfilmizlesene.now | Film | RapidVid, VidMoxy, TRsTX, Sobreatsesuyp, TurboImgz | ⚠ Site Cloudflare doğrulaması istiyor |
| HDFilmCehennemi | hdfilmcehennemi.nl | Film, dizi | Kendi oynatıcısı (JS ile çözülür) | ⚠ Site Cloudflare doğrulaması istiyor |

\* SezonlukDizi'de Pixel ve VidMoly kaynakları site tarafında reCAPTCHA istiyor, atlanıyor. Site Windows-1254 kodlaması kullandığı için uygulama sayfayı UTF-8 sanıp Türkçe karakterleri bozabilir (uygulamanın `host.request`'i yanıtı karakter kümesine göre çözmeli).

Cloudflare uyarılı eklentiler kod olarak tamam; site doğrulamayı kaldırırsa ya da uygulamaya Cloudflare çerezi desteği eklenirse çalışır. Engel durumunda uygulamada "site Cloudflare doğrulaması istiyor" hatası görünür.

## Klasör düzeni

```
zimbabwe.json            depo dizini (uygulama bunu okur)
<eklenti>/manifest.json  eklenti bilgisi
<eklenti>/main.js        derlenmiş eklenti kodu (kaynak + ortak kitaplık)
kaynak/                  düzenlenecek kaynak kodlar
  eklentiler.json        eklenti listesi: ad, sürüm, alan adı, kullanılan ortak kitaplıklar
  _ortak/                ortak yardımcılar ve çözücüler (temel, pilavyer, contentx, paket, aes, md5, cryptojs)
  <eklenti>.js           eklentiye özel kod
gelistirme/
  derle.js               kaynak/ → <eklenti>/main.js + zimbabwe.json
  test.js                eklentiyi uygulamaya kurmadan dener (uygulamanın host API'sini taklit eder)
```

## Alan adı değişince

1. `kaynak/eklentiler.json` içinde eklentinin `baseUrl`'ini yeni adresle değiştirin ve `version`'ı artırın (ör. `1.0.1`).
2. `node gelistirme/derle.js`
3. Depoya yükleyin. Uygulamada eklentinin yanında **Güncelle** çıkar.

Eklentiler sitenin yönlendirmesini takip eder ve içerik kimliklerini alan adından bağımsız (yalnız yol) saklar; kütüphanedeki kayıtlar alan adı değişince bozulmaz.

## Test

Node 18+ gerekir.

```
npm i cheerio
node gelistirme/test.js dizipal                     # ana sayfa → ilk içerik → ilk bölüm → bağlantılar
node gelistirme/test.js dizipal search "breaking"   # arama
node gelistirme/test.js dizipal detay /dizi/tracker/
```

`HTTP_LOG=1` istekleri, `DEBUG=1` eklentinin hata ayıklama günlüklerini gösterir. Test aracı uygulamanın `src/core/plugin/prelude.js` dosyasını kullanır; başka bir yerdeyse `PRELUDE=<yol>` verin.
