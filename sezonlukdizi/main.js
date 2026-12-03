// SezonlukDizi — Vanta eklentisi (sürüm 1.1.2)
// Bu dosya gelistirme/derle.js ile üretildi; düzenlemeyi kaynak/sezonlukdizi.js üzerinde yapın.
(() => {
'use strict';
const VARSAYILAN_TABAN = "https://sezonlukdizi.cc";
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

// ===== _ortak/paket.js =====
// ---- "eval(function(p,a,c,k,e,d)...)" (Dean Edwards packer) açıcı ----------------------------
const PAKET_RAKAM = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
function paketAc(kaynak) {
  let metin = String(kaynak || '');
  const re = /\}\s*\(\s*'((?:\\.|[^'\\])*)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'((?:\\.|[^'\\])*)'\.split\('\|'\)/g;
  for (let tur = 0; tur < 4; tur++) {
    let degisti = false;
    metin = metin.replace(re, (butun, govde, tabanS, sayiS, anahtarS) => {
      const taban = +tabanS, adet = +sayiS, anahtar = anahtarS.split('|');
      if (taban < 2 || taban > 62 || adet > 100000) return butun;
      degisti = true;
      const g = govde.replace(/\\'/g, "'").replace(/\\\\/g, '\\');
      return '}(' + g.replace(/\b\w+\b/g, kelime => {
        let n = 0;
        for (const ch of kelime) {
          const d = PAKET_RAKAM.indexOf(ch);
          if (d < 0 || d >= taban) return kelime;
          n = n * taban + d;
        }
        return n < adet && anahtar[n] ? anahtar[n] : kelime;
      });
    });
    if (!degisti) break;
  }
  return metin;
}
/** "\x68\x74..." ya da "6874..." biçimindeki onaltılık metni UTF-8 metne çevirir. */
function hexCoz(s) {
  const temiz = String(s || '').replace(/\\x/g, '');
  if (!/^[0-9a-fA-F]*$/.test(temiz) || temiz.length % 2) return '';
  let bayt = '';
  for (let i = 0; i < temiz.length; i += 2) bayt += String.fromCharCode(parseInt(temiz.slice(i, i + 2), 16));
  try { return decodeURIComponent(escape(bayt)); } catch (_) { return bayt; }
}

// ===== _ortak/aes.js =====
// ---- Saf JS AES şifreleme bloğu + AES-GCM çözme (uygulama yalnızca AES-CBC sunuyor) ----------------
const AES_S = (() => {
  const s = new Uint8Array(256);
  let p = 1, q = 1;
  do {
    p = (p ^ (p << 1) ^ (p & 0x80 ? 0x1b : 0)) & 0xff;
    q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 0xff;
    if (q & 0x80) q ^= 0x09;
    const r = (x, n) => ((x << n) | (x >> (8 - n))) & 0xff;
    s[p] = q ^ r(q, 1) ^ r(q, 2) ^ r(q, 3) ^ r(q, 4) ^ 0x63;
  } while (p !== 1);
  s[0] = 0x63;
  return s;
})();
const aesXt = b => ((b << 1) ^ (b & 0x80 ? 0x1b : 0)) & 0xff;

function aesAnahtarGenislet(key) {
  const Nk = key.length / 4, Nr = Nk + 6, w = new Uint8Array(16 * (Nr + 1));
  w.set(key);
  let rcon = 1;
  for (let i = Nk; i < 4 * (Nr + 1); i++) {
    let t = [w[(i - 1) * 4], w[(i - 1) * 4 + 1], w[(i - 1) * 4 + 2], w[(i - 1) * 4 + 3]];
    if (i % Nk === 0) { t = [AES_S[t[1]] ^ rcon, AES_S[t[2]], AES_S[t[3]], AES_S[t[0]]]; rcon = aesXt(rcon); }
    else if (Nk > 6 && i % Nk === 4) t = t.map(b => AES_S[b]);
    for (let j = 0; j < 4; j++) w[i * 4 + j] = w[(i - Nk) * 4 + j] ^ t[j];
  }
  return { w, Nr };
}

function aesBlokSifrele(k, girdi) {
  let s = new Uint8Array(16);
  for (let i = 0; i < 16; i++) s[i] = girdi[i] ^ k.w[i];
  for (let tur = 1; tur <= k.Nr; tur++) {
    const t = new Uint8Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) t[r + 4 * c] = AES_S[s[r + 4 * ((c + r) % 4)]];
    if (tur !== k.Nr) {
      for (let c = 0; c < 4; c++) {
        const a0 = t[4 * c], a1 = t[4 * c + 1], a2 = t[4 * c + 2], a3 = t[4 * c + 3];
        t[4 * c] = aesXt(a0) ^ aesXt(a1) ^ a1 ^ a2 ^ a3;
        t[4 * c + 1] = a0 ^ aesXt(a1) ^ aesXt(a2) ^ a2 ^ a3;
        t[4 * c + 2] = a0 ^ a1 ^ aesXt(a2) ^ aesXt(a3) ^ a3;
        t[4 * c + 3] = aesXt(a0) ^ a0 ^ a1 ^ a2 ^ aesXt(a3);
      }
    }
    for (let i = 0; i < 16; i++) t[i] ^= k.w[tur * 16 + i];
    s = t;
  }
  return s;
}

const baytDizi = latin1 => { const u = new Uint8Array(latin1.length); for (let i = 0; i < latin1.length; i++) u[i] = latin1.charCodeAt(i) & 255; return u; };
const b64Bayt = s => baytDizi(atob(String(s)));
const utf8Coz = u => { let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); try { return decodeURIComponent(escape(s)); } catch (_) { return s; } };

/** AES-GCM çözme (12 baytlık IV; şifreli metnin sonundaki 16 baytlık etiket doğrulanmadan atılır). */
function aesGcmCoz(anahtar, iv, veri) {
  if (iv.length !== 12) throw new Error('AES-GCM: IV 12 bayt olmalı');
  const k = aesAnahtarGenislet(anahtar);
  const govde = veri.subarray(0, veri.length - 16);
  const sayac = new Uint8Array(16);
  sayac.set(iv);
  let n = 2; // J0 = IV||1, ilk veri bloğu inc32(J0)
  const out = new Uint8Array(govde.length);
  for (let i = 0; i < govde.length; i += 16, n++) {
    sayac[12] = (n >>> 24) & 255; sayac[13] = (n >>> 16) & 255; sayac[14] = (n >>> 8) & 255; sayac[15] = n & 255;
    const ak = aesBlokSifrele(k, sayac);
    for (let j = 0; j < 16 && i + j < govde.length; j++) out[i + j] = govde[i + j] ^ ak[j];
  }
  return out;
}

// ===== sezonlukdizi.js =====
// SezonlukDizi — dizi arşivi; alternatif kaynaklar AJAX ile, Byse (AES-GCM) ve StreamRuby oynatıcıları
const XHR = { 'X-Requested-With': 'XMLHttpRequest' };
const YIL_SONU = /\s*\((?:19|20)\d{2}\)\s*$/;
const RUBY = ['rubyvidhub.com', 'streamruby.net', 'streamruby.com', 'mrluz.com'];

function kart(a) {
  const baslik = yazi(a.html, 'div.description') || coz(ozn(a, 'title'));
  if (!baslik) return null;
  return { id: yol(ozn(a, 'href')), title: baslik, type: 'series', poster: gorsel(ilk(a.html, 'img')) };
}
const kartlar = html => tekil(sec(html, "div.afis a[href*='/diziler/']").map(kart).filter(Boolean), x => x.id);

// ---- Oynatıcılar --------------------------------------------------------------------------
async function byse(iframe, ad) {
  const kod = (iframe.split('/e/')[1] || '').split(/[?#]/)[0].replace(/\/+$/, '');
  const taban = iframe.split('/e/')[0];
  if (!kod || !taban) return [];
  const meta = await jsonAl(taban + '/api/videos/' + kod, { referer: iframe });
  const pb = meta.playback;
  if (!pb) return [];
  const surum = parseInt(pb.version, 10);
  const parca = pb.key_parts || [];
  if (!(surum >= 1 && surum <= 20) || surum > parca.length || 31 - surum > parca.length) return [];
  const a1 = b64Bayt(parca[surum - 1]), a2 = b64Bayt(parca[30 - surum]);
  const anahtar = new Uint8Array(a1.length + a2.length);
  anahtar.set(a1); anahtar.set(a2, a1.length);
  const acik = jsonDene(utf8Coz(aesGcmCoz(anahtar, b64Bayt(pb.iv), b64Bayt(pb.payload))));
  const kaynaklar = ((acik && acik.sources) || []).filter(s => /mpegurl/i.test(s.mime_type || '') || /\.m3u8/.test(s.url || ''));
  kaynaklar.sort((x, y) => (y.height || 0) - (x.height || 0));
  const en = kaynaklar[0];
  return en && en.url ? [baglanti(en.url, ad, { referer: iframe, quality: en.height ? en.height + 'p' : '', headers: { Accept: '*/*' } })] : [];
}

async function streamRuby(url, ad) {
  const h = RUBY.find(x => url.includes(x));
  const html = await metin(url, { referer: SITE + '/' });
  const acik = paketAc(html);
  const akis = (/sources\s*:\s*\[\s*\{\s*file\s*:\s*["']([^"']+)["']/.exec(acik) || /(https?:\/\/[^"'\s]+streamruby[^"'\s]*?\.m3u8[^"'\s]*)/.exec(acik) || [])[1];
  if (!akis) return [];
  const altyazi = [...html.matchAll(/["']?file["']?\s*:\s*["'](https?:\/\/[^"']+\.vtt)["']/g)].map(m => ({ label: 'Türkçe', file: m[1].replace(/\\\//g, '/') }));
  return [baglanti(akis, ad, { referer: 'https://' + h + '/', subtitles: altyazi })];
}

const bekle = ms => new Promise(r => setTimeout(r, ms));

// Site hızlı ardışık isteklerde 429 döndürüyor: embed adreslerini sırayla, kısa aralıkla al; çözmeyi paralel yap.
async function alternatifler(bid, dil, etiket) {
  const j = jsonDene((await istek('/ajax/dataAlternatif22.asp', { form: { bid, dil }, headers: XHR })).body);
  if (!j || j.status !== 'success' || !Array.isArray(j.data)) return [];
  const isler = [];
  for (const v of j.data) {
    const ad = etiket + ' - ' + (v.baslik || 'Kaynak');
    let govde = '';
    for (let deneme = 0; deneme < 2; deneme++) {
      const r = await istek('/ajax/dataEmbed22.asp', { form: { id: String(v.id) }, headers: XHR }).catch(() => null);
      if (r && r.status === 200) { govde = r.body; break; }
      await bekle(900);
    }
    await bekle(250);
    const src = ozn(ilk(govde, 'iframe'), 'src');
    if (!src || /recaptcha/i.test(src)) continue; // site bu kaynak için doğrulama istiyor
    const iframe = tam(src);
    console.debug('kaynak', ad, iframe);
    isler.push((async () => {
      if (iframe.includes('/e/')) {
        const b = await byse(iframe, ad).catch(() => []);
        if (b.length) return b;
      }
      if (RUBY.some(x => iframe.includes(x))) {
        const r = await streamRuby(iframe, ad).catch(() => []);
        if (r.length) return r;
      }
      return genelCozucu(iframe, SITE + '/', ad);
    })());
  }
  return birlestir(await Promise.allSettled(isler));
}

globalThis.extension = {
  async home() {
    return vitrin([
      ['Son Eklenenler', '/diziler.asp?siralama_tipi=id&s='],
      ['Yerli Diziler', '/diziler.asp?kat=2&s='],
      ['Yabancı Diziler', '/diziler.asp?kat=1&s='],
      ['Mini Diziler', '/diziler.asp?siralama_tipi=id&tur=mini&s='],
      ['Asya Dizileri', '/diziler.asp?kat=3&s='],
      ['Animasyonlar', '/diziler.asp?kat=4&s='],
      ['Animeler', '/diziler.asp?kat=5&s='],
      ['Belgeseller', '/diziler.asp?kat=6&s='],
    ], async adres => kartlar(await metin(adres + '1')));
  },

  async search(q) {
    try {
      const j = jsonDene((await istek('/ajax/arama.asp', { form: { q }, headers: XHR })).body);
      const sonuc = [];
      for (const g of Object.values((j && j.results) || {})) {
        for (const s of (g && g.results) || []) {
          if (!s.url || !s.url.includes('/diziler/')) continue;
          const ad = String(s.title || '').replace(YIL_SONU, '').trim();
          if (ad) sonuc.push({ id: yol(s.url), title: ad, type: 'series', poster: tam(s.image) });
        }
      }
      if (sonuc.length) return tekil(sonuc, x => x.id);
    } catch (_) { /* sayfa aramasına düş */ }
    return kartlar(await metin('/diziler.asp?adi=' + encodeURIComponent(q)));
  },

  async details(item) {
    const html = await metin(item.id);
    const uc = item.id.split('?')[0].split('/').filter(Boolean).pop();
    const bolumHtml = await metin('/bolumler/' + uc).catch(() => '');
    const bolumler = [];
    // Satırlar tablo dışına çıkınca HTML ayrıştırıcısı <td>'leri atar; bu yüzden her satırı tabloya sarıyoruz.
    for (const tr of sec(bolumHtml, 'table.unstackable tbody tr')) {
      const satir = '<table><tbody><tr>' + tr.html + '</tr></tbody></table>';
      const a = ilk(satir, 'td:nth-of-type(4) a') || ilk(satir, 'td:nth-of-type(3) a');
      const ad = yazi(satir, 'td:nth-of-type(4) a');
      if (!a || !ad) continue;
      bolumler.push({
        id: yol(ozn(a, 'href')), title: ad,
        season: sayi(yazi(satir, 'td:nth-of-type(2)')) || 1,
        episode_num: sayi(yazi(satir, 'td:nth-of-type(3)')),
      });
    }
    const resim = ilk(html, 'div.image img');
    return {
      title: yazi(html, 'div.header') || yazi(html, 'h1') || ozn(ilk(html, "[property='og:title']"), 'content') || item.title,
      type: 'series',
      poster: gorsel(resim) || tam(ozn(ilk(html, "[property='og:image']"), 'content')) || item.poster,
      year: sayi(yazi(html, 'div.extra span').split('-')[0]) || yil(yazi(html, 'div.extra.content')),
      description: yazi(html, 'span#tartismayorum-konu'),
      genres: sec(html, "div.labels a[href*='tur']").map(a => coz(a.text).trim()).filter(Boolean),
      episodes: tekil(bolumler, b => b.id).sort((a, b) => a.season - b.season || a.episode_num - b.episode_num),
    };
  },

  async links(item, bolum) {
    const html = await metin(bolum ? bolum.id : item.id);
    const bid = ozn(ilk(html, 'div#dilsec'), 'data-id');
    if (!bid) return [];
    const altyazi = await alternatifler(bid, '1', 'Altyazı').catch(() => []);
    const dublaj = await alternatifler(bid, '0', 'Dublaj').catch(() => []);
    return birlestir([altyazi, dublaj]);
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
