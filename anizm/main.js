// Anizm — Vanta eklentisi (sürüm 1.2.7)
// Bu dosya gelistirme/derle.js ile üretildi; düzenlemeyi kaynak/anizm.js üzerinde yapın.
(() => {
'use strict';
const VARSAYILAN_TABAN = "https://anizm.net";
const ALAN_KESIF = {};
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

// ===== anizm.js =====
// Anizm — anizm.net (Türkçe altyazılı anime). Site Cloudflare korumalı.
// Oynatıcı: bölüm sayfasında çevirmen düğmeleri [data-sources] → /bolum/<b>/cevirmen/<c> JSON (videos[]) → /player/<id>.
// (Kaynak düğmeleri ve iframe JS ile çiziliyor; ham HTML'de yok.)
// /player/<vid> → pl.puffytr.tr/watch/<hash> (Beta Player / Aincrad) ya da başka gömülü oynatıcı (ok.ru, filemoon, vidmoly…).
// puffytr akışı: /stream/<hash>/master.txt (HLS; parçalar .xml/.json/.html uzantılı gizli TS).

const BOLUM_SONU = /-\d+-bolum(?:-final)?-izle\/?$/i;
const seriYolu = u => yol(tam(u)).replace(BOLUM_SONU, '').replace(/\/+$/, '') || '/';
const bolumMu = u => BOLUM_SONU.test(yol(tam(u)));

function kart(el) {
  const a = ilk(el.html, 'a[href]');
  if (!a) return null;
  const href = tam(ozn(a, 'href'));
  if (!siteIci(href)) return null;
  const img = ilk(el.html, 'img');
  const baslik = coz(yazi(el.html, 'h3') || ozn(img, 'alt').replace(/\s*posteri$/i, '') || ozn(a, 'title')).trim();
  if (!baslik) return null;
  return {
    id: seriYolu(href),
    title: baslik,
    type: 'anime',
    poster: gorsel(img),
    rating: puan(yazi(el.html, 'span.v3-card-rating')),
  };
}
const kartlar = (html, secici) => tekil(sec(html, secici).map(kart).filter(Boolean), x => x.id);

// ---- Oynatıcılar ----------------------------------------------------------------------------------
async function puffy(watch, ad) {
  const kok = new URL(watch).origin.replace(/^(https?:\/\/)st\./, '$1pl.');
  const hash = (/\/(?:watch|stream)\/([0-9a-f]{16,})/i.exec(watch) || [])[1];
  let master = hash ? kok + '/stream/' + hash + '/master.txt' : '';
  // Hash adresten okunamazsa oynatıcı sayfasından bul (ek istek).
  if (!master) {
    try {
      const h = await metin(watch, { referer: SITE + '/' });
      const m = /MasterUrl\s*=\s*["']([^"']+)["']/.exec(h) || /["']((?:https?:\/\/[^"']+)?\/stream\/[0-9a-f]+\/[^"']+\.(?:m3u8|txt))["']/i.exec(h);
      if (m) master = tam(m[1], kok + '/');
    } catch (_) {}
  }
  if (!master) return [];
  return [baglanti(master, ad, { referer: kok + '/', origin: kok, lang: 'tr-sub', type: 'hls' })];
}

/** /player/<vid> adresinin gittiği gömülü oynatıcıyı bulur. */
async function oynaticiHedefi(playerUrl, referer) {
  // Önce yönlendirmeyi izlemeden Location başlığını oku (tek istek, karşı sitenin sayfasını indirmez).
  const r = await istek(playerUrl, { referer, followRedirects: false }).catch(() => null);
  let hedef = (r && r.headers && (r.headers.location || r.headers.Location)) || '';
  // Cloudflare'li sitelerde istek uygulamanın tarayıcısından gidebilir; orada yönlendirme izlenmiş olur → r.url
  if (!hedef && r && r.url && !/\/player\/\d+/.test(r.url) && r.url !== playerUrl) hedef = r.url;
  if (!hedef && r && r.status < 300 && r.body) {
    // Reklam/izleme iframe'lerini değil, oynatıcı iframe'ini al
    const f = sec(r.body, 'iframe[src]').map(x => ozn(x, 'src')).find(u => u && !/google|doubleclick|facebook|youtube|counter|analytics|ads?\./i.test(u));
    hedef = f || (/location(?:\.href)?\s*=\s*["']([^"']+)["']/.exec(r.body) || [])[1] || '';
    // Yanıt doğrudan puffytr oynatıcısıysa (izlenmiş yönlendirme, r.url bilinmiyor)
    if (!hedef) { const m = /https?:\/\/[a-z0-9.-]*puffytr\.[a-z]+\/(?:watch|stream)\/[0-9a-f]{16,}/i.exec(r.body); if (m) hedef = m[0]; }
  }
  if (!hedef) {
    const r2 = await istek(playerUrl, { referer }).catch(() => null);
    if (r2 && r2.url && r2.url !== playerUrl) hedef = r2.url;
  }
  return hedef ? tam(hedef, playerUrl) : '';
}

// Cloudflare yüzünden anizm.net istekleri uygulamanın tarayıcısından gider; orada /player/<id>'nin başka siteye
// (puffytr, ok.ru …) yönlendirmesi CORS'a takılır ("Failed to fetch"). Bir kez olunca /player'lar doğrudan
// host.sniff ile (sayfa gizli tarayıcıda gerçekten açılır) çözülür.
let YONLENDIRME_OKUNMUYOR = false;
const SNIFF_DESENI = 'puffytr\\.[a-z]+/(?:watch|stream)/[0-9a-f]{16,}|anizmplayer\\.[a-z]+/video/[0-9a-zA-Z]{16,}|\\.m3u8|\\.mpd|\\.mp4|ok\\.ru/videoembed|vidmoly\\.[a-z]+/|filemoon|byse|voe\\.|uqload|abyss|short\\.icu|streamtape|dood|vids\\.st/e/|upbolt|streamcash|drive\\.google';
let SNIFF_DURUM = '';
async function sniffHedef(playerUrl, referer, desen) {
  if (typeof host.sniff !== 'function') { SNIFF_DURUM = 'host.sniff yok'; return null; }
  const t0 = Date.now();
  try {
    const s = await host.sniff(playerUrl, { pattern: desen || SNIFF_DESENI, referer, timeoutMs: 15000 });
    SNIFF_DURUM = s && s.url ? 'sniff ' + (Date.now() - t0) + ' ms → ' + s.url.slice(0, 80) : 'sniff boş döndü (' + (Date.now() - t0) + ' ms)';
    kayit('[' + AD + '] ' + playerUrl.replace(/^https?:\/\//, '') + ': ' + SNIFF_DURUM);
    return s && s.url ? s : null;
  } catch (e) {
    SNIFF_DURUM = 'sniff hatası: ' + (e && e.message || e) + ' (' + (Date.now() - t0) + ' ms)';
    kayit('[' + AD + '] ' + playerUrl.replace(/^https?:\/\//, '') + ': ' + SNIFF_DURUM);
    return null;
  }
}
async function kaynakCoz(playerUrl, ad, referer) {
  let hedef = '';
  if (!YONLENDIRME_OKUNMUYOR) {
    hedef = await oynaticiHedefi(playerUrl, referer).catch(() => '');
    if (!hedef) { YONLENDIRME_OKUNMUYOR = true; kayit('[' + AD + '] /player yönlendirmesi okunamadı; sniff ile çözülüyor'); }
  }
  if (!hedef) {
    const s = await sniffHedef(playerUrl, referer);
    if (!s) throw new Error(AD + ': oynatıcı adresi alınamadı (' + playerUrl + '; ' + SNIFF_DURUM + ')');
    if (!/puffytr\./i.test(s.url) && /\.(m3u8|mpd|mp4)(\?|$)/i.test(s.url)) {
      const h = s.headers || {};
      return [baglanti(s.url, ad, { headers: h, referer: h.Referer || h.referer || referer })];
    }
    hedef = s.url;
  }
  if (/puffytr\./i.test(hedef)) return puffy(hedef, ad);
  return genelCozucu(hedef, SITE + '/', ad);
}

// ---- Bölümler -------------------------------------------------------------------------------------
function bolumleriTopla(html) {
  const out = [];
  for (const a of sec(html, '.v3-anime-episode-grid a[href], div.v3-episode-list > a[href], a[data-episode-number]')) {
    const href = tam(ozn(a, 'href'));
    if (!bolumMu(href)) continue;
    const no = sayi(ozn(a, 'data-episode-number')) || sayi((/-(\d+)-bolum/i.exec(href) || [])[1]);
    const ad = coz(ozn(a, 'data-episode-title') || yazi(a.html, 'span.v3-episode-title') || '').trim();
    out.push({
      id: yol(href),
      title: ad && !/^\d+\.?\s*B[öo]l[üu]m$/i.test(ad) ? no + '. Bölüm - ' + ad : no + '. Bölüm',
      season: 1,
      episode_num: no,
      poster: gorsel(ilk(a.html, 'img')),
    });
  }
  return tekil(out, x => x.id).sort((x, y) => x.episode_num - y.episode_num);
}

globalThis.extension = {
  async home() {
    const ana = await metin('/', { sakla: 300 });
    const seritler = [
      ['Popüler', kartlar(ana, '#populer article.v3-series-card')],
      ['Yeni Seriler', kartlar(ana, '#yeni-seriler article.v3-series-card')],
    ];
    if (!seritler.some(([, l]) => l.length)) seritler.push(['Animeler', kartlar(ana, 'article.v3-series-card')]);
    try {
      const yeni = await metin('/yeniler', { sakla: 300 });
      seritler.push(['Son Bölümler', kartlar(yeni, 'article.v3-episode-card, .v3-episode-card')]);
    } catch (e) { if (e instanceof CloudflareHatasi) throw e; }
    const out = seritler.filter(([, l]) => l.length).map(([title, items]) => ({ title, items }));
    if (!out.length) throw new Error(AD + ': ana sayfada içerik bulunamadı');
    return out;
  },

  async search(q) {
    const html = await metin('/arama?q=' + encodeURIComponent(q.trim()));
    return kartlar(html, 'article.v3-catalog-card, article.v3-series-card');
  },

  async details(item) {
    const id = seriYolu(item.id);
    const html = await metin(id, { sakla: 600 });
    const ld = jsonLd(html).find(x => /^(TVSeries|Movie|TVSeason)$/.test(x['@type'])) || {};
    const gorselAl = x => (x && (x.url || (Array.isArray(x) ? x[0] : x))) || '';
    const yatay = (sec(html, 'img').map(i => gorsel(i)).find(s => /landscape_/i.test(s))) || '';
    const d = {
      title: coz(ld.name || '') || coz(yazi(html, 'h1')).trim() || item.title,
      poster: tam(gorselAl(ld.image)) || tam(ozn(ilk(html, "meta[property='og:image']"), 'content')) || item.poster,
      banner: yatay || undefined,
      description: coz(ld.description || '') || coz(ozn(ilk(html, "meta[name='description']"), 'content')),
      year: yil(ld.datePublished || ld.startDate) || item.year || 0,
      rating: puan(ld.aggregateRating && ld.aggregateRating.ratingValue) || item.rating || 0,
      genres: [].concat(ld.genre || []).map(String).slice(0, 8),
      type: 'anime',
    };
    d.episodes = bolumleriTopla(html);
    return d;
  },

  async links(item, bolum) {
    let sayfa = tam(bolum ? bolum.id : item.id);
    if (!bolumMu(sayfa)) {
      // Film ya da tek bölümlü içerik: detaydaki ilk bölümü aç
      const d = await this.details(item);
      if (d.episodes.length) sayfa = tam(d.episodes[0].id);
    }
    const html = await metin(sayfa, { sakla: 600 });
    const XHR = { referer: sayfa, headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json, text/javascript, */*; q=0.01' } };
    // 0) En hızlı yol: bölüm sayfasını gizli tarayıcıda aç; sayfanın kendiliğinden yüklediği varsayılan oynatıcıyı
    //    (Beta Player → puffytr) yakala. /player yönlendirmesi ve CORS sorunu yok.
    const varsayilanIs = (async () => {
      // Varsayılan oynatıcı: yeni bölümlerde puffytr (Beta Player), eskilerde anizmplayer.com (FirePlayer).
      const s = await sniffHedef(sayfa, SITE + '/', 'puffytr\\.[a-z]+/(?:watch|stream)/[0-9a-f]{16,}|anizmplayer\\.[a-z]+/video/[0-9a-zA-Z]{16,}|\\.m3u8|master\\.txt');
      if (!s) return [];
      if (/puffytr\./i.test(s.url)) return puffy(s.url, AD + ' - Beta Player');
      // anizmplayer: master.txt Cloudflare çerezi ister; imzalı adresi FirePlayer getVideo'dan al (host.request CF'yi çözer)
      const ap = /https?:\/\/[^/]*anizmplayer\.[a-z]+\/(?:video\/|cdn\/hls\/)/i.exec(s.url);
      if (ap && /\/video\//.test(s.url)) return genelCozucu(s.url, SITE + '/', AD + ' - AnizmPlayer');
      const h = s.headers || {};
      return [baglanti(s.url, AD, { headers: h, referer: h.Referer || h.referer || sayfa })];
    })().catch(() => []);

    // 1) Çevirmenler (fansub): ham HTML'de yalnız bunlar var → button.v3-translator-button[data-sources="…/bolum/<b>/cevirmen/<c>"]
    const cevirmenler = [];
    for (const b of sec(html, '[data-sources]')) cevirmenler.push({ url: tam(ozn(b, 'data-sources')), ad: coz(ozn(b, 'title') || b.text).replace(/\s+/g, ' ').replace(/^TR\s+/, '').trim() });
    for (const m of html.matchAll(/data-sources=["']([^"']*\/cevirmen\/\d+[^"']*)["']/gi)) cevirmenler.push({ url: tam(coz(m[1])), ad: '' });
    const ceviriler = tekil(cevirmenler.filter(c => c.url), c => c.url);

    // 2) Her çevirmenin video listesi: {"videos":[{"id":1895940,"name":"Beta Player"}, …]}
    const videolar = [];
    const listeler = await Promise.allSettled(ceviriler.map(c => jsonAl(c.url, XHR).then(j => ({ c, j }))));
    for (const r of listeler) {
      if (r.status !== 'fulfilled' || !r.value.j || !Array.isArray(r.value.j.videos)) continue;
      const { c, j } = r.value;
      for (const v of j.videos) {
        if (!v || !/^[1-9]\d*$/.test(String(v.id))) continue;
        const kaynak = coz(String(v.name || '')).trim();
        videolar.push({ vid: String(v.id), ad: AD + ' - ' + (ceviriler.length > 1 && c.ad ? c.ad + ' · ' : '') + (kaynak || v.id), apiUrl: c.url.replace(/\/cevirmen\/\d+.*$/, '/video/' + v.id) });
      }
    }
    // Eski yapı (düğmeler ham HTML'de gelirse): [data-video] ve /player/<id> iframe'i
    for (const b of sec(html, '[data-video]')) {
      const vid = ozn(b, 'data-video');
      if (/^[1-9]\d*$/.test(vid)) videolar.push({ vid, ad: AD + ' - ' + coz(b.text).replace(/\s+/g, ' ').trim(), apiUrl: tam(ozn(b, 'data-url')) });
    }
    const ifr = (/["'](?:https?:\/\/[^"']*)?\/player\/([1-9]\d*)["']/.exec(html) || [])[1];
    if (ifr) videolar.unshift({ vid: ifr, ad: AD, apiUrl: '' });
    const tekVideo = tekil(videolar, x => x.vid);
    if (!tekVideo.length) {
      const v = await varsayilanIs;
      if (v.length) return v;
      const neden = ceviriler.length ? ceviriler.length + ' çevirmen bulundu ama video listesi alınamadı (' + (listeler.find(r => r.status === 'rejected') || { reason: { message: 'boş liste' } }).reason.message + ')' : 'çevirmen düğmesi (data-sources) yok';
      throw new Error(AD + ': sayfada oynatıcı bulunamadı — ' + neden + ' (' + html.length + ' bayt)');
    }

    // 3) /player/<id> → puffytr (Beta Player / Aincrad) ya da dış oynatıcı. Açılmazsa /bolum/<b>/video/<id> JSON'undaki url.
    const coz1 = v => kaynakCoz(SITE + '/player/' + v.vid, v.ad, sayfa);
    // Aynı anda en fazla 4 kaynak (sniff ağır)
    const sirali = async (liste, n, f) => {
      const out = []; let i = 0;
      await Promise.all(Array.from({ length: Math.min(n, liste.length) }, async () => {
        while (i < liste.length) { const j = i++; try { out[j] = { status: 'fulfilled', value: await f(liste[j]) }; } catch (e) { out[j] = { status: 'rejected', reason: e }; } }
      }));
      return out;
    };
    // Ilk kaynak (genelde Beta Player) once; diğerleri onun ardından (ilk bağlantı beklemesin).
    const sinirli = (p, sn, ad) => Promise.race([p, new Promise((_, red) => setTimeout(() => red(new Error(ad + ': ' + sn + ' sn içinde çözülemedi')), sn * 1000))]);
    const [ilk, ...kalan] = tekVideo;
    const ilkIs = varsayilanIs.then(v => v.length ? v : sinirli(coz1(ilk), 25, ilk.ad)).catch(e => { kayit('[' + AD + '] ' + e.message); return []; });
    // Puffytr tabanlı kaynaklar (Beta Player/Aincrad) varsayılanla aynı akışı verir; diğerleri sonra, 2'şer 2'şer.
    const digerleri = ilkIs.then(ilkL => sirali(ilkL.length ? tekVideo.filter(v => !/beta player/i.test(v.ad)) : kalan, 2, v => sinirli(coz1(v), 18, v.ad)));
    const ilkSonuc = await ilkIs;
    if (!YAYIN && ilkSonuc.length) {
      const diger = await Promise.race([digerleri, new Promise(r => setTimeout(() => r(null), 2000))]);
      return birlestir([{ status: 'fulfilled', value: ilkSonuc }].concat(diger || []));
    }
    return birlestir([{ status: 'fulfilled', value: ilkSonuc }].concat(await digerleri));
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
