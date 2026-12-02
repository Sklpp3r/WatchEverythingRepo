# Vanta Eklenti API 2 — uygulama tarafı sözleşmesi

Eklentiler (sürüm ≥ x.x.1) bu özellikleri destekliyor. Hepsi geriye uyumlu: uygulama bir özelliği desteklemiyorsa eklenti eski gibi çalışır.

## 1. Manifest alanları
```json
"api": 2,
"streamLinks": true,
"cache": { "home": 900, "search": 600, "details": 21600 }
```
- `cache` saniye cinsinden önerilen önbellek süreleri. Uygulama `home`, `search`, `details` sonuçlarını diske yazar (anahtar: eklenti id + sürüm + yöntem + argümanların JSON'u).
- **Stale-while-revalidate:** kayıt varsa hemen gösterilir; süresi geçmişse arka planda yeniden istenir, sonuç farklıysa arayüz güncellenir. Süresi geçmiş kayıt da hata durumunda gösterilir.
- `links` hiçbir zaman önbelleğe alınmaz (imzalı/süreli adresler).

## 2. Akışlı bağlantılar
`links(item, episode, ctx)` — üçüncü argüman olarak `{ emit(link) }` verilirse eklenti her çalışan bağlantıyı bulduğu anda `emit` ile gönderir; aynı adres iki kez gönderilmez. Fonksiyon yine sonunda tüm bağlantıların dizisini döndürür.
- Alternatif: `host.emitLink(link)` tanımlanırsa o da kullanılır.
- Uygulama ilk gelen bağlantıyla oynatmayı başlatabilir; kaynak menüsü diğerleri geldikçe dolar.
- Not: bir runtime'da aynı anda tek `links` çağrısı çalışmalı (ya da çağrı başına ayrı context), çünkü yayın kanalı runtime başına tek.

## 3. Alan adı listesi (`alanlar.json`)
Repo kökünde `{ "updated": "YYYY-MM-DD", "domains": { "<eklenti id>": "https://…" } }`.
- Uygulama repo listesini çekerken bu dosyayı da çeker ve eklentiyi çalıştırırken `host.manifest.baseUrl`'i buradaki değerle ezer.
- Site taşındığında eklenti sürümü çıkmadan yalnız bu dosya güncellenir.

## 4. `host.reportBaseUrl(url)` (isteğe bağlı)
Eklenti, sitenin yeni alan adına yönlendirdiğini fark edince çağırır. Uygulama bunu eklenti başına saklar ve sonraki açılışlarda `host.manifest.baseUrl` olarak verir (alanlar.json'dan daha yeniyse).

## 5. `host.request` yanıtına önerilen alanlar
- `via`: `"direct"` | `"webview"` — eklenti yavaş istekleri günlüğe yazarken kullanır.
- Eklenti 2,5 sn'den uzun süren istekleri `log()` ile bildirir: `[DiziPal] yavaş istek 4120 ms: dizipal1600.com (webview)`.

## 6. Uygulama tarafı genel hız önerileri
1. İstekler önce doğrudan (reqwest); yalnız Cloudflare challenge görülünce WebView. "WebView gerekli" kararı alan adı başına TTL'li (ör. 30 dk).
2. Eklenti çağrıları paralel (çağrı başına context ya da runtime havuzu).
3. Detay açılınca kalınan/ilk bölümün `links()`'i arka planda başlar; oynatma sırasında sıradaki bölümünki alınır.

## Eklenti tarafında zaten yapılanlar
- Aynı anda yapılan aynı GET istekleri birleştirilir, sonuç 5 sn bellekte tutulur.
- Ortak kod: `kaynak/_ortak/temel.js` (istek katmanı), `kaynak/_ortak/cekirdek.js` (links sarmalayıcı), `gelistirme/derle.js` (manifest alanları, alanlar.json).
