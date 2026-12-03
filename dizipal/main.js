// DiziPal — Vanta eklentisi (sürüm 2.3.2)
// Bu dosya gelistirme/derle.js ile üretildi; düzenlemeyi kaynak/dizipal.js üzerinde yapın.
(() => {
'use strict';
const VARSAYILAN_TABAN = "https://dizipal1600.com";
const ALAN_KESIF = {"giris":["https://t.ly/dizipalgiris"]};
const ALANLAR_ADRESI = "https://raw.githubusercontent.com/Sklpp3r/WatchEverythingRepo/main/alanlar.json";
// ===== _ortak/temel.js =====
// ---- Ortak yardımcılar (her eklentiye derleme sırasında eklenir) ---------------------
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
// Uygulamanın verdiği adres (alanlar.json / reportBaseUrl) bu eklentinin sitesine ait değilse yok sayılır:
// "dizipal1600.com" → "dizipal", "www.hdfilmcehennemi.nl" → "hdfilmcehennemi" gibi site anahtarı eşleşmeli.
const siteAnahtari = u => { try { return new URL(u).hostname.replace(/^www\./, '').split('.')[0].replace(/\d+$/, '').toLowerCase(); } catch (_) { return ''; } };
const TABAN = (() => {
  const verilen = String(host.manifest.baseUrl || '').replace(/\/+$/, '');
  const varsayilan = typeof VARSAYILAN_TABAN === 'string' ? VARSAYILAN_TABAN.replace(/\/+$/, '') : '';
  if (varsayilan && verilen && siteAnahtari(verilen) !== siteAnahtari(varsayilan)) {
    try { if (typeof log === 'function') log('[' + host.manifest.name + '] uygulamanın verdiği adres yok sayıldı: ' + verilen + ' (beklenen ' + varsayilan + ')'); } catch (_) {}
    return varsayilan;
  }
  return verilen || varsayilan;
})();
const AD = host.manifest.name;
// Sitenin şu anki adresi. Site alan adı değiştirip yönlendirirse kendiliğinden güncellenir.
let SITE = TABAN;

const sadeHost = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (_) { return ''; } };
const coz = s => String(s == null ? '' : s)
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

/** Göreli adresi mutlak yapar (varsayılan: sitenin adresine göre). */
function tam(u, base) {
  if (u == null) return '';
  u = String(u).trim().replace(/&amp;/g, '&');
  if (!u || u.startsWith('data:') || u.startsWith('javascript:')) return '';
  if (u.startsWith('//')) return 'https:' + u;
  try { return new URL(u, base || SITE + '/').href; } catch (_) { return u; }
}
function siteIci(u) {
  const h = sadeHost(u);
  return !!h && (h === sadeHost(SITE) || h === sadeHost(TABAN));
}
/** Site içi adresi alan adından bağımsız yola çevirir ("/dizi/x"); içerik kimlikleri böyle saklanır. */
function yol(u) {
  const a = tam(u);
  if (!siteIci(a)) return a;
  const x = new URL(a);
  return x.pathname + x.search;
}

class CloudflareHatasi extends Error {}
const CF_COZULEN = new Set();

// ---- Çekirdek: istek birleştirme, süre ölçümü, alan adı bildirimi (API 2) ---------------------
// API 3: o anki çağrının ctx'i (iptal sinyali, günlük). Çekirdek sarmalayıcı her çağrıda ayarlar.
let AKTIF_CTX = null;
const kayit = (...a) => {
  try {
    if (AKTIF_CTX && typeof AKTIF_CTX.log === 'function') return AKTIF_CTX.log(a.join(' '));
    if (typeof log === 'function') log(a.join(' ')); else if (typeof console !== 'undefined') console.log(a.join(' '));
  } catch (_) {}
};
/** Site yeni alan adına taşındıysa SITE'yi günceller ve (destekleniyorsa) uygulamaya bildirir. */
function adresDegisti(yeni) {
  if (!yeni || yeni === SITE || siteAnahtari(yeni) !== siteAnahtari(TABAN)) return;
  SITE = yeni;
  try { if (typeof host.reportBaseUrl === 'function') host.reportBaseUrl(yeni); } catch (_) {}
}
// Aynı anda yapılan aynı GET istekleri tek istek olur; sonuç 5 sn bellekte tutulur (süreli imzalı adresler bayatlamasın diye kısa).
const UCUSTA = new Map();
async function istekGonder(a, saklaMs) {
  const anahtar = a.method === 'GET' && !a.body ? a.url + '\n' + JSON.stringify(a.headers) + '\n' + a.followRedirects : '';
  const eski = anahtar && UCUSTA.get(anahtar);
  if (eski && Date.now() - eski.t < Math.max(5000, eski.ms || 0, saklaMs || 0)) return eski.p;
  const t0 = Date.now();
  if (AKTIF_CTX && AKTIF_CTX.signal && !a.signal) a = Object.assign({}, a, { signal: AKTIF_CTX.signal });
  const p = host.request(a).then(r => {
    const ms = Date.now() - t0;
    if (ms > 2500) kayit('[' + AD + '] yavaş istek ' + ms + ' ms: ' + sadeHost(a.url) + (r.via ? ' (' + r.via + ')' : ''));
    return r;
  });
  if (anahtar) {
    UCUSTA.set(anahtar, { t: Date.now(), p, ms: saklaMs || 0 });
    p.then(r => { if (!r || r.status >= 400) UCUSTA.delete(anahtar); }, () => UCUSTA.delete(anahtar));
    if (UCUSTA.size > 64) UCUSTA.delete(UCUSTA.keys().next().value);
  }
  return p;
}
// links() sırasında bulunan her bağlantı, uygulama destekliyorsa hemen gönderilir (akışlı sonuç).
let YAYIN = null;

const iptalMi = e => {
  if (AKTIF_CTX && AKTIF_CTX.signal && AKTIF_CTX.signal.aborted) return true;
  const m = String((e && (e.name + ' ' + e.message)) || e || '');
  return /abort|cancel|iptal|timed? ?out|timeout|zaman a[şs][ıi]m/i.test(m);
};
// Önceki hatalı bir keşif uygulamaya yanlış adres bildirmiş olabilir. Şu anki adres derlemedeki varsayılan
// değilse ve istek başarısızsa aynı yolu varsayılan adreste dene; çalışırsa ona dön (uygulamaya da bildir).
// Adres başına bir kez denenir.
const GERI_DENENEN = new Set();
async function varsayilanaDon(hedef, o) {
  const vars = typeof VARSAYILAN_TABAN === 'string' ? VARSAYILAN_TABAN.replace(/\/+$/, '') : '';
  if (!vars || o.__geri) return null;
  let simdi, v;
  try { simdi = new URL(hedef).origin; v = new URL(vars).origin; } catch (_) { return null; }
  if (simdi === v || simdi !== new URL(SITE).origin || GERI_DENENEN.has(simdi)) return null;
  GERI_DENENEN.add(simdi);
  // Uygulama kayıtlı adrese göre istekleri kendisi yönlendirebiliyor: önce doğru adresi bildir, sonra dene.
  try { if (typeof host.reportBaseUrl === 'function') await host.reportBaseUrl(v); } catch (_) {}
  try {
    const x = new URL(hedef);
    const r = await istek(v + x.pathname + x.search, Object.assign({}, o, { __geri: true, __kesif: true }));
    if (r && r.status < 400) {
      kayit('[' + AD + '] ' + simdi + ' yanlış adres; varsayılana dönüldü: ' + v);
      SITE = v;
      return r;
    }
  } catch (_) {}
  // Varsayılan da açılmadıysa eski adresi geri bildir (uygulamadaki kayıt bozulmasın).
  try { if (typeof host.reportBaseUrl === 'function') await host.reportBaseUrl(simdi); } catch (_) {}
  return null;
}

/** host.request sarmalayıcı: Referer, form gövdesi, alan adı takibi, Cloudflare uyarısı. */
async function istek(url, o) {
  o = o || {};
  const hedef = tam(url);
  const headers = Object.assign({ 'User-Agent': UA, 'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8' }, o.referer ? { Referer: o.referer } : {}, o.headers || {});
  let body = o.body;
  if (o.form) {
    body = Object.entries(o.form).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v == null ? '' : v)).join('&');
    headers['Content-Type'] = headers['Content-Type'] || 'application/x-www-form-urlencoded; charset=UTF-8';
  }
  // o.sakla (sn): başarılı GET yanıtı bu runtime'da o kadar süre yeniden kullanılır (ör. detay sayfası → links).
  let r;
  try {
    r = await istekGonder({ url: hedef, method: o.method || (o.form ? 'POST' : 'GET'), headers, body, followRedirects: o.followRedirects !== false }, (o.sakla || 0) * 1000);
  } catch (e) {
    // Kullanıcı ekrandan çıktı / çağrı iptal edildi ya da zaman aşımı: site kapanmış sayılmaz.
    if (iptalMi(e)) throw e;
    // Uygulamanın verdiği adres yanlışsa (ör. önceki hatalı keşif) derlemedeki varsayılana dön.
    const geri = await varsayilanaDon(hedef, o);
    if (geri) return geri;
    // Sitenin kendisine ulaşılamıyorsa (alan adı kapandı / DNS yok) yeni adresi ara ve bir kez tekrar dene.
    if (!o.__kesif && siteIci(hedef) && await alanKesfet(hedef) && kokDegistir(hedef) !== hedef) return istek(kokDegistir(hedef), Object.assign({}, o, { __kesif: true }));
    throw e;
  }
  // Cloudflare "kaynak sunucu kapalı" kodları: site taşınmış olabilir.
  // Site içi sayfa 404/410 ya da sunucu kapalı ve şu anki adres varsayılan değilse: varsayılan adreste dene.
  if (siteIci(hedef) && [404, 410, 502, 504, 520, 521, 522, 523, 525, 526, 530].includes(r.status)) {
    const geri = await varsayilanaDon(hedef, o);
    if (geri) return geri;
  }
  if (!o.__kesif && siteIci(hedef) && [502, 504, 520, 521, 522, 523, 525, 526, 530].includes(r.status) && await alanKesfet(hedef) && kokDegistir(hedef) !== hedef) {
    return istek(kokDegistir(hedef), Object.assign({}, o, { __kesif: true }));
  }
  // Alan adı değişikliğini yakala: aynı yol başka alan adına yönlendiyse yeni adresi kullan.
  try {
    const a = new URL(hedef), b = new URL(r.url);
    if (a.origin === new URL(SITE).origin && a.origin !== b.origin && a.pathname === b.pathname) adresDegisti(b.origin);
  } catch (_) {}
  if ((r.status === 403 || r.status === 503) && /Just a moment|cf-chl|challenge-platform|cf_chl_opt/i.test(r.body)) {
    // Uygulama Cloudflare çözücüsü sunuyorsa alan adı başına bir kez çöz ve isteği tekrarla.
    const ah = sadeHost(hedef);
    if (typeof host.solveChallenge === 'function' && !o.__cfDenendi && !CF_COZULEN.has(ah)) {
      CF_COZULEN.add(ah);
      try {
        await host.solveChallenge(hedef);
        return istek(url, Object.assign({}, o, { __cfDenendi: true }));
      } catch (_) {}
    }
    throw new CloudflareHatasi(AD + ': site Cloudflare doğrulaması istiyor, şu an açılamıyor (' + sadeHost(hedef) + ')');
  }
  return r;
}
async function metin(url, o) {
  const r = await istek(url, o);
  if (r.status >= 400 && !(o && o.hataSerbest)) throw new Error(AD + ': HTTP ' + r.status + ' (' + tam(url) + ')');
  return r.body;
}
async function jsonAl(url, o) {
  const t = await metin(url, o);
  try { return JSON.parse(t.replace(/^﻿/, '')); } catch (_) { throw new Error(AD + ': JSON okunamadı (' + tam(url) + ')'); }
}
function jsonDene(t) { try { return JSON.parse(t); } catch (_) { return null; } }

// ---- HTML -------------------------------------------------------------------------
const sec = (html, css) => host.select(html, css);
const ilk = (html, css) => host.selectFirst(html, css);
const ozn = (el, k) => (el && el.attrs && el.attrs[k] != null ? String(el.attrs[k]).trim() : '');
const yazi = (html, css) => { const e = ilk(html, css); return e ? coz(e.text).trim() : ''; };
/** Öğenin yalnızca kendi metni (alt öğelerin metni hariç). */
const kendiMetni = html => coz(String(html || '').replace(/<(\w+)[^>]*>[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
/** Bir img öğesinden (lazyload dahil) görsel adresi. */
const gorsel = (img, base) => {
  if (!img) return '';
  for (const k of ['data-src', 'data-lazy-src', 'data-original', 'src']) {
    const v = ozn(img, k);
    if (v && !v.startsWith('data:')) return tam(v, base);
  }
  return '';
};
// ---- Kalıcı küçük önbellek: uygulama host.cache sunuyorsa onu (diskte), yoksa bu runtime'ın belleğini kullanır.
const BELLEK = new Map();
async function onbellekAl(k) {
  try { if (host.cache && typeof host.cache.get === 'function') { const v = await host.cache.get(AD + ':' + k); if (v != null) return typeof v === 'string' ? jsonDene(v) || v : v; } } catch (_) {}
  const b = BELLEK.get(k);
  return b && b.son > Date.now() ? b.v : null;
}
async function onbellekYaz(k, v, sn) {
  BELLEK.set(k, { v, son: Date.now() + (sn || 3600) * 1000 });
  if (BELLEK.size > 200) BELLEK.delete(BELLEK.keys().next().value);
  try { if (host.cache && typeof host.cache.set === 'function') await host.cache.set(AD + ':' + k, JSON.stringify(v), sn || 3600); } catch (_) {}
}

/** Detay sayfasındaki geniş arka plan görselini (backdrop/banner) bulur; yoksa ''. Dikey afiş döndürmez. */
function bannerBul(html, afis) {
  html = String(html || '');
  const aday = [];
  for (const m of html.matchAll(/\\?"(?:backdrop|backdrop_?url|backdropUrl|backdrop_path|background|background_?image|banner|cover_?image|fanart|hero_?image)\\?"\s*:\s*\\?"(https?:[^"\\]+)/gi)) aday.push(m[1]);
  for (const m of html.matchAll(/background(?:-image)?\s*:\s*url\(\s*(?:&quot;|['"])?([^'")&]+)/gi)) aday.push(m[1]);
  for (const el of sec(html, 'img[class*="backdrop"], img[class*="banner"], img[class*="cover"], img[class*="hero"], img[src*="backdrop"], img[data-src*="backdrop"], [class*="backdrop"] img, [class*="hero"] img')) aday.push(gorsel(el));
  for (const m of html.matchAll(/["'(](https?:\/\/[^"'()\s]+\/(?:backdrops?|banners?|covers?|fanart|slider|w1280|w1920|original)\/[^"'()\s]+?\.(?:jpe?g|webp|png))/gi)) aday.push(m[1]);
  const og = ozn(ilk(html, "meta[property='og:image']"), 'content');
  if (og) aday.push(og);
  const afisAdi = String(afis || '').split('?')[0].split('/').pop();
  return aday.map(u => tam(coz(String(u).trim()))).find(u => /^https?:/.test(u)
    && !/poster|logo|avatar|icon|favicon|\/thumb|\/list\//i.test(u)
    && (!afisAdi || u.split('?')[0].split('/').pop() !== afisAdi)) || '';
}
/** Sayfadaki JSON-LD nesneleri (@graph açılmış). */
function jsonLd(html) {
  const out = [];
  const re = /<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    const v = jsonDene(m[1].trim());
    if (!v) continue;
    const g = v['@graph'] || v;
    (Array.isArray(g) ? g : [g]).forEach(x => x && typeof x === 'object' && out.push(x));
  }
  return out;
}
/** Sayfadaki satır içi betiklerin toplu metni. */
const betikler = html => { const out = []; const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi; let m; while ((m = re.exec(html))) out.push(m[1]); return out; };

// ---- Sayı/metin -----------------------------------------------------------------------
const sayi = s => { const m = /\d+/.exec(String(s == null ? '' : s)); return m ? parseInt(m[0], 10) : 0; };
const yil = s => { const m = /\b(19|20)\d{2}\b/.exec(String(s == null ? '' : s)); return m ? parseInt(m[0], 10) : 0; };
const puan = s => { const m = /\d+(?:[.,]\d+)?/.exec(String(s == null ? '' : s)); const v = m ? parseFloat(m[0].replace(',', '.')) : 0; return v > 0 && v <= 10 ? v : 0; };
function tekil(arr, anahtar) {
  const g = new Set();
  return arr.filter(x => { const k = anahtar(x); if (!k || g.has(k)) return false; g.add(k); return true; });
}

/** Ana sayfa şeritlerini paralel yükler; boş ya da hatalı şeritleri atlar. */
async function vitrin(liste, yukle) {
  const r = await Promise.allSettled(liste.map(([baslik, adres]) => yukle(adres, baslik).then(items => ({ title: baslik, items: tekil(items || [], x => x.id) }))));
  const out = r.filter(x => x.status === 'fulfilled' && x.value.items.length).map(x => x.value);
  if (!out.length) {
    const h = r.find(x => x.status === 'rejected');
    throw h ? h.reason : new Error(AD + ': ana sayfada içerik bulunamadı');
  }
  return out;
}

// ---- Bağlantılar ----------------------------------------------------------------------
/** Oynatıcıya giden bağlantı nesnesi. */
function baglanti(url, kaynak, o) {
  o = o || {};
  const h = Object.assign({ 'User-Agent': UA }, o.referer ? { Referer: o.referer } : {}, o.origin ? { Origin: o.origin } : {}, o.headers || {});
  const u = tam(url, o.base);
  const ad = String(kaynak || '');
  // API 3 alanları: altyazı {label, lang, url, headers}; tür, dil ve grup ipuçları.
  const altyazi = (o.subtitles || []).map(x => x && (x.url || x.file) ? {
    label: x.label || 'Altyazı', lang: x.lang || dilKodu(x.label), url: tam(x.url || x.file, o.base), file: tam(x.url || x.file, o.base),
    headers: x.headers || { Referer: h.Referer || '', 'User-Agent': h['User-Agent'] },
  } : null).filter(Boolean);
  const l = { url: u, source_name: ad, quality: o.quality || '', headers: h, subtitles: altyazi };
  const tur = o.type || (/\.m3u8(\?|$)|\/master\.(?:txt|m3u8)|\/(?:hls|hls2)\/|\.urlset\/|[?&]type=hls|\/nm\.php\?/i.test(u) ? 'hls' : /\.mpd(\?|$)/i.test(u) ? 'dash' : /\.(mp4|mkv|webm)(\?|$)/i.test(u) ? 'mp4' : '');
  if (tur) l.type = tur;
  const dil = o.lang || (/dublaj|\bdub\b|türkçe ses/i.test(ad) ? 'tr-dub' : /altyaz|\bsub\b/i.test(ad) ? 'tr-sub' : /orijinal|original|\borig\b/i.test(ad) ? 'orig' : '');
  if (dil) l.lang = dil;
  l.group = o.group || (AD + ':' + ad.replace(/\s*[-·]\s*\d{3,4}p$/i, '').trim());
  if (o.priority != null) l.priority = o.priority;
  if (o.proxy) l.proxy = o.proxy;
  if (o.filename) l.filename = o.filename;
  if (YAYIN) YAYIN(l);
  return l;
}
const dilKodu = s => (/t[üu]rk|^tr\b/i.test(s || '') ? 'tr' : /ingiliz|english|^en\b/i.test(s || '') ? 'en' : /alman|german|^de\b/i.test(s || '') ? 'de' : '');
const kalite = s => { const m = /(\d{3,4})p?/i.exec(String(s || '')); return m ? m[1] + 'p' : String(s || ''); };
/** FirePlayer altyapılı oynatıcılar (…/video/<hash>): hdplayersystem, hlsmoly, anizmplayer vb. */
async function firePlayer(url, referer, kaynak) {
  const m = /\/video\/([0-9a-zA-Z]{16,})/.exec(url) || /[?&]data=([0-9a-zA-Z]{16,})/.exec(url);
  if (!m) return [];
  const kok = new URL(url).origin;
  const r = await istek(kok + '/player/index.php?data=' + m[1] + '&do=getVideo', {
    form: { hash: m[1], r: referer || '' }, referer: url, headers: { 'X-Requested-With': 'XMLHttpRequest' },
  });
  const j = jsonDene(r.body);
  const link = j && (j.securedLink || j.videoSource);
  return link ? [baglanti(link, kaynak || sadeHost(url), { referer: url, headers: { Accept: '*/*' } })] : [];
}
/** Uygulamanın genel çözücüsüne devreder (filemoon, dood, voe, ok.ru, streamtape...); olmazsa FirePlayer dener. */
async function genelCozucu(url, referer, kaynak) {
  let l = [];
  try { l = await host.extract(url, { referer, sourceName: kaynak || sadeHost(url) }); } catch (_) {}
  if (!l.length && /\/video\/[0-9a-zA-Z]{16,}/.test(url)) l = await firePlayer(url, referer, kaynak).catch(() => []);
  // API 3 yedeği: gömülü sayfayı gizli tarayıcıda açıp oynatıcının istediği akışı yakala.
  if (!l.length && typeof host.sniff === 'function') {
    try {
      const s = await host.sniff(url, { referer, timeoutMs: 20000 });
      if (s && s.url) {
        const h = Object.assign({}, s.headers || {});
        l = [baglanti(s.url, kaynak || sadeHost(url), { referer: h.referer || h.Referer || url, origin: h.origin || h.Origin, headers: h })];
      }
    } catch (_) {}
  }
  return l;
}
/** Bağlantı listelerini birleştirir, tekrarları atar. */
/** Promise.allSettled sonuçlarını birleştirir. Hiç bağlantı çıkmadıysa ilk hatayı fırlatır (sessizce boş dönmez). */
function birlestir(listeler) {
  const out = tekil([].concat(...listeler.map(x => (x && x.status ? (x.status === 'fulfilled' ? x.value : []) : x) || [])), x => x && x.url);
  const hatalar = listeler.filter(x => x && x.status === 'rejected').map(x => x.reason);
  for (const h of hatalar) kayit('[' + AD + '] kaynak hatası: ' + String((h && h.message) || h).slice(0, 300));
  if (!out.length && hatalar.length) throw hatalar[0] instanceof Error ? hatalar[0] : new Error(String(hatalar[0]));
  return out;
}
const kacisiCoz = s => String(s || '').replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\\//g, '/').replace(/\\"/g, '"');

/** text içinde start konumundaki '[' ya da '{' ile başlayan JSON değerini dengeli parantezle keser. */
function dengeliJson(text, start) {
  const ac = text[start], kapa = ac === '[' ? ']' : '}';
  let derinlik = 0, dizgede = false, kacis = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (dizgede) {
      if (kacis) kacis = false;
      else if (c === '\\') kacis = true;
      else if (c === '"') dizgede = false;
    } else if (c === '"') dizgede = true;
    else if (c === ac) derinlik++;
    else if (c === kapa && --derinlik === 0) return text.slice(start, i + 1);
  }
  return null;
}

// ---- Alan adı keşfi: site taşınır ya da eski adres kapanırsa yeni adresi bulur ----------------------
// Sıra: (1) eklentinin "giriş" adresleri (kısa link / güncel adres sayfası), (2) numaralı alan adlarında
// sonraki numaralar (dizipal1600 → 1601…), (3) aynı adın başka uzantıları (.nl → .com/.net …).
// Aday, ana sayfası sitenin adını içeriyorsa (ya da Cloudflare doğrulaması gösteriyorsa) kabul edilir;
// park edilmiş / satılık alan adları elenir. Bulunan adres SITE olur ve uygulamaya bildirilir.
const UZANTILAR = ['com', 'net', 'org', 'tv', 'co', 'to', 'nl', 'biz', 'pro', 'life', 'cc', 'la', 'one', 'xyz', 'site', 'live', 'info', 'me', 'now', 'top'];
const PARK = /domain (?:is )?for sale|alan ad[ıi] sat[ıi]l[ıi]k|parkingcrew|sedoparking|bodis\.com|afternic|hugedomains|dan\.com\/buy|domain parking|this domain may be for sale/i;
let kesifSozu = null;
// hedef: başarısız olan istek adresi; aday alan adı bu yolu da sunmalı (aynı adlı başka siteler elensin).
const alanKesfet = hedef => (kesifSozu = kesifSozu || adresKesfi(hedef).catch(() => false).then(v => { if (!v) setTimeout(() => { kesifSozu = null; }, 60000); return v; }));
const kokDegistir = u => { try { const x = new URL(tam(u)); return SITE + x.pathname + x.search; } catch (_) { return u; } };

async function adayDogrula(origin, ornekYol) {
  try {
    // Başarısız sayfanın yolu adayda da açılmalı (aynı adı taşıyan başka bir site değil, gerçekten taşınmış site olsun).
    if (ornekYol && ornekYol !== '/') {
      const y = await host.request({ url: origin + ornekYol, method: 'GET', headers: { 'User-Agent': UA, 'Accept-Language': 'tr-TR,tr;q=0.9' }, followRedirects: true });
      if (y.status === 404 || y.status === 410 || (y.status >= 400 && !/Just a moment|cf-chl|challenge-platform|cf_chl_opt/i.test(y.body || ''))) return '';
    }
    const r = await host.request({ url: origin + '/', method: 'GET', headers: { 'User-Agent': UA, 'Accept-Language': 'tr-TR,tr;q=0.9' }, followRedirects: true });
    let son = origin;
    try { son = new URL(r.url || origin).origin; } catch (_) {}
    if (siteAnahtari(son) !== siteAnahtari(TABAN)) return '';
    if ((r.status === 403 || r.status === 503) && /Just a moment|cf-chl|challenge-platform|cf_chl_opt/i.test(r.body || '')) return son;
    if (r.status >= 400 || PARK.test(r.body || '')) return '';
    return new RegExp(siteAnahtari(TABAN), 'i').test(r.body || '') ? son : '';
  } catch (_) { return ''; }
}

async function canliMi(origin) {
  try {
    const r = await host.request({ url: origin + '/', method: 'GET', headers: { 'User-Agent': UA }, followRedirects: true });
    if ((r.status === 403 || r.status === 503) && /Just a moment|cf-chl|challenge-platform|cf_chl_opt/i.test(r.body || '')) return true;
    return r.status < 400 && !PARK.test(r.body || '');
  } catch (_) { return false; }
}

async function adresKesfi(hedef) {
  const k = (typeof ALAN_KESIF === 'object' && ALAN_KESIF) || {};
  const simdi = new URL(SITE);
  // Asıl adres hâlâ açıksa (tek bir istek düşmüş olabilir) yeni adres arama.
  if (await canliMi(SITE)) { kayit('[' + AD + '] ' + SITE + ' açık; alan adı keşfi yapılmadı'); return false; }
  let ornekYol = '';
  try { if (hedef) { const x = new URL(hedef); ornekYol = x.pathname + x.search; } } catch (_) {}
  const anahtar = siteAnahtari(SITE);
  const numarali = h => h.replace(/\d+(?=\.[^.]+$)/, '');
  const adaylar = [];
  // 0) Ana adres listesi: repodaki alanlar.json (GitHub'da, Cloudflare'siz, her zaman aynı adreste).
  //    Site taşınınca yalnız bu dosya güncellenir; tüm kullanıcılar yeni adresi buradan alır.
  if (typeof ALANLAR_ADRESI === 'string' && ALANLAR_ADRESI) {
    try {
      const r = await host.request({ url: ALANLAR_ADRESI + '?t=' + Math.floor(Date.now() / 600000), method: 'GET', headers: { 'User-Agent': UA }, followRedirects: true });
      const j = r.status < 400 ? jsonDene(r.body) : null;
      const yeni = String((j && j.domains && j.domains[host.manifest.id]) || '').replace(/\/+$/, '');
      // Bu liste bizim; site adını tamamen değiştirmiş olsa bile kabul edilir (yalnız açık ve park edilmemiş olmalı).
      if (/^https?:\/\//.test(yeni) && yeni !== SITE && await canliMi(yeni)) {
        kayit('[' + AD + '] yeni adres ana listeden alındı: ' + yeni + ' (eski: ' + SITE + ')');
        SITE = yeni;
        try { if (typeof host.reportBaseUrl === 'function') host.reportBaseUrl(yeni); } catch (_) {}
        return true;
      }
    } catch (_) {}
  }
  for (const g of k.giris || []) {
    try {
      const r = await host.request({ url: g, method: 'GET', headers: { 'User-Agent': UA }, followRedirects: false });
      const loc = (r.headers && (r.headers.location || r.headers.Location)) || '';
      let ham = loc + ' ' + (r.body || '');
      try { ham = decodeURIComponent(loc) + ' ' + (r.body || ''); } catch (_) {}
      for (const m of ham.matchAll(/https?:\/\/((?:www\.)?[a-z0-9-]+\.[a-z]{2,10})\b/gi)) {
        if (siteAnahtari('https://' + m[1]) === anahtar) adaylar.push('https://' + m[1]);
      }
      // Yönlendirme yalnız numara veriyorsa ("dizipal 1601" araması gibi)
      const no = (new RegExp(anahtar + '[\\s+%20]*(\\d{2,5})', 'i').exec(ham) || [])[1];
      if (no && /\d(?=\.[^.]+$)/.test(simdi.hostname)) adaylar.push(simdi.protocol + '//' + numarali(simdi.hostname).replace(/(?=\.[^.]+$)/, no));
    } catch (_) {}
  }
  const nm = /^(.*?)(\d+)(\.[^.]+)$/.exec(simdi.hostname);
  if (nm) for (let i = 1; i <= 8; i++) adaylar.push(simdi.protocol + '//' + nm[1] + (+nm[2] + i) + nm[3]);
  const govde = simdi.hostname.replace(/\.[^.]+$/, '');
  for (const u of k.uzantilar || UZANTILAR) adaylar.push(simdi.protocol + '//' + govde + '.' + u);
  const liste = tekil(adaylar.map(u => u.replace(/\/+$/, '')), x => x).filter(u => u !== SITE).slice(0, 40);
  for (let i = 0; i < liste.length; i += 6) {
    const bulunan = (await Promise.all(liste.slice(i, i + 6).map(u => adayDogrula(u, ornekYol)))).find(Boolean);
    if (bulunan) {
      kayit('[' + AD + '] site yeni adreste bulundu: ' + bulunan + ' (eski: ' + SITE + ')');
      adresDegisti(bulunan);
      return true;
    }
  }
  kayit('[' + AD + '] site açılmadı ve yeni adres bulunamadı (' + SITE + ')');
  return false;
}

// ===== dizipal.js =====
// DiziPal (dizipal1600 ve sonrası) — Next.js tabanlı site.
// Oynatıcı adresi sayfadaki "player" verisinde AES-CBC ile şifreli (PBKDF2-SHA512, 999 tur);
// çözülen adres dplayer82 "NP" oynatıcısıdır: window.NP_CONFIG + window.NP_GATE (SHA-256 iş kanıtı).
const PAROLA = '3hPn4uCjTVtfYWcjIcoJQ4cL1WWk1qxXI39egLYOmNv6IblA7eKJz68uU3eLzux1biZLCms0quEjTYniGv5z1JcKbNIsDQFSeIZOBZJz4is6pD7UyWDggWWzTLBQbHcQFpBQdClnuQaMNUHtLHTpzCvZy33p6I7wFBvL4fnXBYH84aUIyWGTRvM2G5cfoNf4705tO2kv';
const GIRIS = 'https://t.ly/dizipalgiris';

// ---- Alan adı: site sürekli numara değiştiriyor (dizipal1600 → 1601 …) ----------------------
// Eski numaralar yenisine yönlendiriyor; istek() bunu SITE'ye kendisi işler. Site hiç açılmazsa
// (alan adı kapanmışsa) güncel numara giriş kısaltmasından bulunur ve istek bir kez tekrarlanır.
let girisDenendi = false;
async function guncelAdres() {
  if (girisDenendi) return false;
  girisDenendi = true;
  try {
    const r = await host.request({ url: GIRIS, method: 'GET', headers: { 'User-Agent': UA }, followRedirects: false });
    const hedef = decodeURIComponent((r.headers && (r.headers.location || r.headers.Location)) || r.url || '');
    const no = (/dizipal\s*\+?(\d{3,5})/i.exec(hedef) || [])[1];
    const yeni = no ? 'https://dizipal' + no + '.com' : /^https?:\/\/(www\.)?dizipal\d+\./i.test(hedef) ? new URL(hedef).origin : '';
    if (yeni && yeni !== SITE) { SITE = yeni; return true; }
  } catch (_) {}
  return false;
}
async function sayfa(u, o) {
  // Aynı sayfa detay, ön yükleme ve oynatmada yeniden istenmesin: GET'ler aynı başlıkla, 10 dk bellekte.
  o = Object.assign({ referer: SITE + '/', sakla: 600 }, o);
  try { return await metin(u, o); } catch (e) {
    if (e instanceof CloudflareHatasi || !(await guncelAdres())) throw e;
    return metin(u, o);
  }
}

// AMP önbelleği afişleri AVIF olarak veriyor (uygulama açamıyor); asıl görsel sunucusunu kullan.
const duzAfis = u => String(u || '').replace(/^https?:\/\/[^/]+\.cdn\.ampproject\.org\/i\/s\//, 'https://').replace(/\?v=[\d.]+$/, '');

// ---- Kartlar -----------------------------------------------------------------------------
const turu = u => (/^\/movies\//.test(yol(u)) ? 'movie' : 'series');
function kart(a) {
  const href = tam(ozn(a, 'href'));
  if (!/^\/(series|movies)\//.test(yol(href))) return null;
  const baslik = coz(yazi(a.html, 'span.tt') || yazi(a.html, 'span.ft1') || ozn(a, 'aria-label').split(',')[0] || ozn(ilk(a.html, 'img'), 'alt')).trim();
  if (!baslik) return null;
  const alt = sec(a.html, 'span').map(s => coz(s.text).trim()).find(t => /\b(19|20)\d{2}\b/.test(t)) || '';
  const p = sec(a.html, 'span').map(s => coz(s.text).trim()).find(t => /^\d{1,2}[.,]\d$/.test(t));
  return { id: yol(href), title: baslik, type: turu(href), poster: gorsel(ilk(a.html, 'img')), year: yil(alt), rating: puan(p) };
}
const kartlar = html => tekil(sec(html, 'a.tc[href]').map(kart).filter(Boolean), x => x.id);

// ---- Sayfadaki Next.js verisi ------------------------------------------------------------------
const duzlestir = html => String(html || '').replace(/\\+"/g, '"');
function oynaticiVerisi(html) {
  const t = duzlestir(html);
  const i = t.indexOf('"player":{"kind"');
  if (i < 0) return null;
  return jsonDene(dengeliJson(t, i + 9) || '');
}
const hexB64 = h => btoa(String(h || '').replace(/[^0-9a-f]/gi, '').match(/../g).map(x => String.fromCharCode(parseInt(x, 16))).join(''));
async function sifreCoz(enc, parola) {
  const anahtar = await host.pbkdf2({ password: parola || PAROLA, salt: enc.salt, saltEncoding: 'hex', iterations: 999, keyLength: 32, hash: 'SHA512' });
  const duz = await host.aesCbcDecryptRaw({ payload: enc.ciphertext, key: anahtar, iv: hexB64(enc.iv) });
  return tam(kacisiCoz(String(duz || '').trim().replace(/^"|"$/g, '')).replace(/^:\/\//, 'https://'));
}
async function gomuluAdres(html) {
  const v = oynaticiVerisi(html);
  if (v && v.enc && v.enc.ciphertext) return sifreCoz(v.enc, v.k);
  const t = duzlestir(html);
  const m = /"ciphertext":"([^"]+)","iv":"([0-9a-f]+)","salt":"([0-9a-f]+)"/i.exec(t);
  if (m) return sifreCoz({ ciphertext: m[1], iv: m[2], salt: m[3] });
  const f = ilk(html, 'iframe[src]');
  return f ? tam(ozn(f, 'src')) : '';
}

// ---- NP oynatıcısı (dplayer82 / pichive) ---------------------------------------------------------
/** Saf JS SHA-256; NP_GATE'in beklediği gibi 8 adet 32-bit (big-endian) kelime döndürür. */
const SHA_K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
function sha256(msg) {
  const b = unescape(encodeURIComponent(String(msg)));
  const l = b.length, n = ((l + 8 >> 6) + 1) * 16, w = new Array(n).fill(0);
  for (let i = 0; i < l; i++) w[i >> 2] |= b.charCodeAt(i) << (24 - (i % 4) * 8);
  w[l >> 2] |= 0x80 << (24 - (l % 4) * 8);
  w[n - 1] = l * 8;
  const r = (x, c) => (x >>> c) | (x << (32 - c));
  let H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const W = new Array(64);
  for (let j = 0; j < n; j += 16) {
    for (let i = 0; i < 16; i++) W[i] = w[j + i];
    let [a, bb, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      if (i >= 16) {
        const s0 = r(W[i - 15], 7) ^ r(W[i - 15], 18) ^ (W[i - 15] >>> 3), s1 = r(W[i - 2], 17) ^ r(W[i - 2], 19) ^ (W[i - 2] >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
      }
      const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + SHA_K[i] + W[i]) | 0;
      const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
    }
    H = [H[0] + a | 0, H[1] + bb | 0, H[2] + c | 0, H[3] + d | 0, H[4] + e | 0, H[5] + f | 0, H[6] + g | 0, H[7] + h | 0];
  }
  return H.map(x => x >>> 0);
}
/** Sayfanın kendi NP_GATE fonksiyonunu çalıştırır (her sayfada sabitleri/indeksi değişiyor). */
function kapiDegeri(html, kapi) {
  if (!kapi || !kapi.n) return '';
  const kod = (/window\.NP_GATE\s*=\s*(function\s*\([^)]*\)\s*\{[\s\S]*?\})\s*;\s*window\./.exec(html) || [])[1];
  if (kod) {
    try { const f = new Function('return (' + kod + ');')(); const p = f(kapi.n, sha256); if (p) return String(p); } catch (_) {}
  }
  const b = kapi.b || 12;
  for (let i = 0; i < 1e7; i++) {
    const q = i.toString(36);
    if (sha256(kapi.n + ':' + q)[0] >>> (32 - b) === 0) return q;
  }
  return '';
}
const pEkle = (u, p) => (p ? u + (u.includes('?') ? '&' : '?') + 'p=' + encodeURIComponent(p) : u);

async function npOynatici(embed, etiket) {
  const html = await metin(embed, { referer: SITE + '/' });
  const i = html.search(/window\.NP_CONFIG\s*=/);
  if (i < 0) {
    const g = await genelCozucu(embed, SITE + '/', etiket).catch(() => []);
    if (g.length) return g;
    const baslik = ((/<title>([^<]*)/i.exec(html) || [])[1] || '').trim();
    throw new Error(AD + ': oynatıcı sayfası beklenen veriyi içermiyor (' + sadeHost(embed) + ', ' + html.length + ' bayt' + (baslik ? ', "' + baslik.slice(0, 60) + '"' : '') + ')');
  }
  const cfg = jsonDene(dengeliJson(html, html.indexOf('{', i)) || '');
  if (!cfg || !cfg.sources) throw new Error(AD + ': NP_CONFIG okunamadı (' + sadeHost(embed) + ')');
  const kok = new URL(embed).origin;
  const p = kapiDegeri(html, cfg.gate);
  // Oynatıcı açılınca sayfa track.php'ye haber veriyor (v = iframe kimliği, h = base64(site)); sunucu akışı buna göre açıyor olabilir.
  const vid = (/[?&]v=([^&#]+)/.exec(embed) || [])[1];
  if (vid) {
    await metin(kok + '/track.php?v=' + vid + '&h=' + encodeURIComponent(btoa(SITE + '/')), {
      referer: embed, headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: '*/*' }, hataSerbest: true,
    }).catch(() => '');
  }
  const altyazi = (cfg.subtitles || []).filter(s => s.url).map(s => ({ label: s.label || s.lang || 'Altyazı', file: pEkle(tam(s.url, embed), p) }));
  return cfg.sources.filter(s => s.master).map(s => {
    const ad = cfg.sources.length > 1 ? etiket + ' · ' + (s.title || s.kind) : etiket;
    return baglanti(pEkle(tam(s.master, embed), p), ad, { referer: embed, origin: kok, subtitles: altyazi, quality: '1080p' });
  });
}

// ---- Eski (dizipal3010 / WordPress) kayıtları: kitaplık ve "izlemeye devam" kimliklerini çevir ----------
function yeniKimlik(id) {
  const y = String(id || '');
  let m;
  if ((m = /^\/(?:dizi|anime)\/([^\/?#]+)\/?$/.exec(y))) return '/series/' + m[1];
  if ((m = /^\/bolum\/(.+?)-(\d+)-sezon-(\d+)-bolum(?:-izle)?\/?$/.exec(y))) return '/bolum/' + m[1] + '-' + m[2] + 'x' + m[3];
  if ((m = /^\/([^\/?#]+)\/?$/.exec(y)) && !/^(series|movies|bolum)$/.test(m[1])) return '/movies/' + m[1];
  return y;
}
/** Eski kimlik yeni sitede yoksa adla arayıp aynı türdeki ilk sonucu kullanır. */
async function kimlikBul(item) {
  const id = yeniKimlik(item.id);
  if (id === item.id) return id;
  try { await sayfa(id); return id; } catch (e) { if (e instanceof CloudflareHatasi) throw e; }
  const sonuc = await globalThis.extension.search(String(item.title || '').split(/\s+-\s+/)[0]).catch(() => []);
  const tur = /^\/movies\//.test(id) ? 'movie' : 'series';
  const ayni = sonuc.find(x => x.type === tur && coz(x.title).toLowerCase() === coz(item.title).toLowerCase()) || sonuc.find(x => x.type === tur);
  if (!ayni) throw new Error(AD + ': bu içerik sitenin yeni sürümünde yok (eski kayıt). Aramadan yeniden bulun.');
  return ayni.id;
}

globalThis.extension = {
  async home() {
    return vitrin([
      ['Trend Diziler', '/'],
      ['Diziler', '/yabanci-dizi-izle'],
      ['Filmler', '/film-izle'],
      ['Trendler', '/trendler'],
      ['Platformlar', '/platform-bolumler'],
      ['Keşfet', '/kesfet'],
    ], async adres => kartlar(await sayfa(adres)));
  },

  async search(q) {
    q = q.trim();
    try {
      const j = jsonDene(await sayfa('/api/mj', {
        method: 'POST', body: JSON.stringify({ action: 'searchContent', params: [q] }), referer: SITE + '/',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/plain, */*', Origin: SITE },
      }));
      if (j && Array.isArray(j.result)) {
        return tekil(j.result.filter(x => /^(series|movies)\//.test(x.used_slug || '')).map(x => ({
          id: '/' + x.used_slug,
          title: coz(x.object_name || '').trim(),
          type: /^movies\//.test(x.used_slug) ? 'movie' : 'series',
          poster: duzAfis(x.object_poster_url),
          year: +x.object_release_year || 0,
          rating: puan(x.object_related_imdb_point),
        })), x => x.id);
      }
    } catch (e) { if (e instanceof CloudflareHatasi) throw e; }
    return kartlar(await sayfa('/arama-yap?s=' + encodeURIComponent(q)));
  },

  async details(item) {
    item = Object.assign({}, item, { id: await kimlikBul(item) });
    const html = await sayfa(item.id);
    const ld = jsonLd(html).find(x => /^(Movie|TVSeries)$/.test(x['@type'])) || {};
    const gorselAl = x => (x && (x.url || (Array.isArray(x) ? x[0] : x))) || '';
    const d = {
      title: coz(ld.name || '') || yazi(html, 'h1') || item.title,
      poster: tam(gorselAl(ld.image)) || tam(ozn(ilk(html, "meta[property='og:image']"), 'content')) || item.poster,
      description: coz(ld.description || '') || coz(ozn(ilk(html, "meta[name='description']"), 'content')),
      year: yil(ld.datePublished) || item.year || 0,
      rating: puan(ld.aggregateRating && ld.aggregateRating.ratingValue) || item.rating || 0,
      genres: [].concat(ld.genre || []).map(String).slice(0, 8),
    };
    if (ld['@type'] === 'Movie' || turu(item.id) === 'movie') return Object.assign(d, { type: 'movie', episodes: [] });
    const bolumler = [];
    for (const sz of [].concat(ld.containsSeason || [])) {
      for (const e of [].concat(sz.episode || [])) {
        if (e && e.url) bolumler.push({ id: yol(e.url), title: coz(e.name || ''), season: +sz.seasonNumber || 1, episode_num: +e.episodeNumber || 0, description: coz(e.description || '') });
      }
    }
    if (!bolumler.length) {
      for (const a of sec(html, 'a[href*="/bolum/"]')) {
        const m = /\/bolum\/.+-(\d+)x(\d+)/.exec(ozn(a, 'href'));
        if (m) bolumler.push({ id: yol(tam(ozn(a, 'href'))), title: m[2] + '. Bölüm', season: +m[1], episode_num: +m[2] });
      }
    }
    d.type = 'series';
    d.episodes = tekil(bolumler, x => x.id).sort((x, y) => x.season - y.season || x.episode_num - y.episode_num);
    return d;
  },

  async links(item, bolum) {
    const adres = yeniKimlik(bolum ? bolum.id : item.id);
    const html = await sayfa(adres, { referer: SITE + '/' });
    const v = oynaticiVerisi(html) || {};
    // "Altyazılı" ve "Türkçe Dublaj" seçenekleri aynı oynatıcıya çıkıyor; dublaj master'daki ses izi.
    // Yine de farklı bir oynatıcıya giden seçenek olursa onu da ekle.
    const sayfalar = [Promise.resolve(html)];
    for (const s of (v.sources || []).filter(s => s && s.href && !s.on && yol(tam(s.href)) !== yol(tam(adres)))) {
      sayfalar.push(sayfa(s.href, { referer: tam(adres) }));
    }
    const sonuc = await Promise.allSettled(sayfalar.map(p => p.then(gomuluAdres)));
    const adresler = sonuc.map(r => (r.status === 'fulfilled' ? r.value : '')).filter(Boolean);
    if (!adresler.length) {
      const h = sonuc.find(r => r.status === 'rejected');
      throw h ? h.reason : new Error(AD + ': sayfada şifreli oynatıcı verisi bulunamadı (' + html.length + ' bayt)');
    }
    const gomululer = tekil(adresler, x => x);
    const isler = gomululer.map((u, i) => npOynatici(u, gomululer.length > 1 ? AD + ' ' + (i + 1) : AD));
    return birlestir(await Promise.allSettled(isler));
  },
};

// ===== _ortak/cekirdek.js =====
// ---- Çekirdek sarmalayıcı (API 2): her eklentinin sonuna eklenir --------------------------------
// links(item, bolum, ctx): uygulama ctx.emit (ya da host.emitLink) verirse bağlantılar bulundukça
// tek tek gönderilir; ilk çalışan kaynak, en yavaş çözücü beklenmeden oynatılabilir.
// Eski uygulamalarda (emit yok) davranış aynıdır: tüm bağlantılar sonunda dizi olarak döner.
(() => {
  const e = globalThis.extension;
  if (!e || e.__api) return;
  // API 3: her çağrının ctx'ini (iptal sinyali, günlük) ortak koda ver. ctx'in yeri: home 0, search/details/suggest 1, links 2, catalog 3.
  const ctxSar = (ad, yer) => {
    const f = e[ad];
    if (typeof f !== 'function') return;
    e[ad] = async function (...args) {
      const c = args[yer];
      const onceki = AKTIF_CTX;
      if (c && typeof c === 'object' && (c.signal || c.log || c.emit)) AKTIF_CTX = c;
      try { return await f.apply(this, args); } finally { AKTIF_CTX = onceki; }
    };
  };
  const asilLinks = e.links;
  e.links = async function (item, bolum, ctx) {
    const emit = ctx && typeof ctx.emit === 'function' ? ctx.emit : typeof host.emitLink === 'function' ? l => host.emitLink(l) : null;
    const gonderilen = new Set();
    const onceki = YAYIN;
    YAYIN = emit ? l => { if (!l || !l.url || gonderilen.has(l.url)) return; gonderilen.add(l.url); try { emit(l); } catch (_) {} } : null;
    try { return await asilLinks.call(this, item, bolum, ctx); } finally { YAYIN = onceki; }
  };
  // details() banner vermediyse, detay sayfasının (bellekteki) HTML'inden geniş arka plan görselini bul.
  const asilDetails = e.details;
  e.details = async function (item) {
    const d = await asilDetails.apply(this, arguments);
    try {
      if (d && !d.banner && item && item.id) {
        const hedef = tam(item.id) + '\n';
        for (const [k, v] of UCUSTA) {
          if (!k.startsWith(hedef)) continue;
          const r = await v.p;
          const b = r && r.status < 400 ? bannerBul(r.body, d.poster || item.poster) : '';
          if (b) d.banner = b;
          break;
        }
      }
    } catch (_) {}
    return d;
  };
  // Ana sayfa boş ya da hatalıysa (alan adı park edilmiş / site taşınmış olabilir) yeni adresi arayıp bir kez daha dene.
  const asilHome = e.home;
  e.home = async function () {
    let sonuc, hata;
    try { sonuc = await asilHome.apply(this, arguments); } catch (x) { hata = x; }
    const bos = !hata && (!sonuc || !sonuc.length);
    if ((bos || (hata && !(hata instanceof CloudflareHatasi) && !iptalMi(hata))) && await alanKesfet()) return asilHome.apply(this, arguments);
    if (hata) throw hata;
    return sonuc;
  };
  // details: API 3 bölüm alanı "episode" (eski eklentiler episode_num yazar); ikisi de doldurulur.
  const asilDetails2 = e.details;
  e.details = async function () {
    const d = await asilDetails2.apply(this, arguments);
    if (d && Array.isArray(d.episodes)) {
      for (const b of d.episodes) {
        if (b.episode == null && b.episode_num != null) b.episode = b.episode_num;
        if (b.episode_num == null && b.episode != null) b.episode_num = b.episode;
      }
    }
    return d;
  };
  ctxSar('home', 0); ctxSar('search', 1); ctxSar('details', 1); ctxSar('links', 2); ctxSar('catalog', 3); ctxSar('suggest', 1);
  e.__api = 3;
})();

})();
