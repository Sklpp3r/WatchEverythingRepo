// DiziBal — Vanta eklentisi (sürüm 1.0.6)
// Bu dosya gelistirme/derle.js ile üretildi; düzenlemeyi kaynak/dizibal.js üzerinde yapın.
(() => {
'use strict';
const VARSAYILAN_TABAN = "https://dizibal.org";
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
const kayit = (...a) => { try { if (typeof log === 'function') log(a.join(' ')); } catch (_) {} };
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
  const r = await istekGonder({ url: hedef, method: o.method || (o.form ? 'POST' : 'GET'), headers, body, followRedirects: o.followRedirects !== false }, (o.sakla || 0) * 1000);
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
  const l = { url: tam(url, o.base), source_name: kaynak, quality: o.quality || '', headers: h, subtitles: (o.subtitles || []).filter(s => s && s.file) };
  if (YAYIN) YAYIN(l);
  return l;
}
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

// ===== _ortak/pilavyer.js =====
// ---- Pilavyer oynatıcısı (pilavyerplay.top) ------------------------------------------------
async function pilavyer(sayfa, referer, kaynak) {
  const html = await metin(sayfa, { referer });
  const kok = new URL(sayfa).origin + '/';
  const m = /window\.__PLAYER__\s*=\s*(\{[\s\S]*?\})\s*;\s*<\/script>/.exec(html);
  const v = m && jsonDene(m[1]);
  if (v && v.stream) {
    const altyazi = (v.subs || []).filter(s => s && s.src).map(s => ({ label: s.label || s.lang || 'Türkçe', file: tam(s.src, sayfa) }));
    return [baglanti(v.stream, kaynak || 'Pilavyer', { referer: kok, subtitles: altyazi })];
  }
  const s = /https?:\/\/(?:[\w.-]+\.)?pilavyerplay\.[a-z]+\/api\/stream\.php\?[^"'\s<]+/.exec(html);
  if (s) return [baglanti(kacisiCoz(s[0]).replace(/&amp;/g, '&'), kaynak || 'Pilavyer', { referer: kok })];
  return [];
}

// ===== dizibal.js =====
// DiziBal / DiziBol — aynı site altyapısı (Pilavyer oynatıcısı). Alan adı manifestten gelir.
const KART = "a.group.block[href*='/movie/'], a.group.block[href*='/series/'], a.group.block[href*='/anime/']";

function kart(el) {
  const href = ozn(el, 'href');
  if (!/\/(movie|series|anime)\//.test(href)) return null;
  const img = ilk(el.html, 'img');
  const baslik = yazi(el.html, 'h3') || ozn(img, 'alt').replace(/\s+(izle|Film|Dizi)$/i, '').replace(/\s+(Film|Dizi)$/i, '').trim();
  if (!baslik) return null;
  const rozet = sec(el.html, 'span.badge').map(b => b.text).join(' ');
  return {
    id: yol(href),
    title: baslik,
    type: /\/series\//.test(href) ? 'series' : /\/anime\//.test(href) ? 'anime' : 'movie',
    poster: gorsel(img),
    year: yil(yazi(el.html, 'h3 + p')),
    rating: puan(yazi(el.html, 'span.badge-rating')) || puan((/\b\d\.\d\b/.exec(rozet) || [])[0]),
  };
}
const kartlar = html => tekil(sec(html, KART).map(kart).filter(Boolean), x => x.id);

globalThis.extension = {
  async home() {
    return vitrin([
      ['Son Diziler', '/diziler'],
      ['Son Filmler', '/filmler'],
      ['Animeler', '/animes'],
      ['Netflix', '/platform/netflix'],
      ['Disney+', '/platform/disney'],
      ['Amazon Prime', '/platform/amazon-prime'],
      ['HBO Max', '/platform/hbo-max'],
      ['Exxen', '/platform/exxen'],
    ], async adres => kartlar(await metin(adres, { referer: SITE + '/' })));
  },

  async search(q) {
    return kartlar(await metin('/ara?q=' + encodeURIComponent(q), { referer: SITE + '/' }));
  },

  async details(item) {
    const html = await metin(item.id, { referer: SITE + '/' });
    const h1 = ilk(html, 'h1');
    const baslik = (h1 && (kendiMetni(h1.html) || coz(h1.text))) || item.title;
    const resimler = sec(html, 'img').map(i => ozn(i, 'src'));
    // Türler başlık bloğunda (h1 ile açıklama arasında) duruyor; menüdeki tür bağlantılarını alma.
    const bas = html.indexOf('<h1'), son = html.indexOf('mt-5', bas);
    const blok = bas >= 0 ? html.slice(bas, son > bas ? son : bas + 6000) : '';
    const d = {
      title: baslik,
      poster: tam(resimler.find(s => s.includes('/posters/')) || '') || item.poster,
      banner: tam(resimler.find(s => s.includes('/backdrops/')) || ''),
      description: yazi(html, 'p.mt-5') || ozn(ilk(html, 'meta[name=description]'), 'content'),
      genres: tekil(sec(blok, "a[href*='/tur/']").map(a => coz(a.text).trim()), x => x).slice(0, 6),
    };
    if (!/\/(series|anime)\//.test(item.id)) return Object.assign(d, { type: 'movie', episodes: [] });

    const sezonlar = tekil(sec(html, "a[href*='?sezon=']").map(a => tam(ozn(a, 'href')).split('#')[0]), x => x);
    const sayfalar = await Promise.all((sezonlar.length ? sezonlar : ['']).map(u =>
      !u || /sezon=1$/.test(u) ? html : metin(u, { referer: tam(item.id) }).catch(() => '')));
    const bolumler = [];
    for (const sayfa of sayfalar) {
      for (const a of sec(sayfa, "a[href*='/episode/']")) {
        const p = sec(a.html, 'p');
        if (!p.length) continue;
        const href = tam(ozn(a, 'href'));
        bolumler.push({
          id: yol(href),
          title: coz(p[0].text).trim(),
          season: sayi((/\/season\/(\d+)/.exec(href) || [])[1]) || 1,
          episode_num: sayi((/\/episode\/(\d+)/.exec(href) || [])[1]),
          poster: gorsel(ilk(a.html, 'img')),
        });
      }
    }
    d.type = /\/anime\//.test(item.id) ? 'anime' : 'series';
    d.episodes = tekil(bolumler, b => b.id).sort((a, b) => a.season - b.season || a.episode_num - b.episode_num);
    return d;
  },

  async links(item, bolum) {
    const sayfa = tam(bolum ? bolum.id : item.id);
    const html = await metin(sayfa, { referer: SITE + '/' });
    const cekirdek = sec(html, 'script[src]').map(s => ozn(s, 'src')).find(s => /\/assets\/js\/core\.js|\/e\/c\.js/.test(s));
    const oynatici = cekirdek ? tam(cekirdek).replace(/\/(?:e\/c|assets\/js\/core)\.js.*$/, '') : 'https://play2.pilavyerplay.top';
    const isler = [];
    for (const el of sec(html, '[data-pv]')) {
      const slug = ozn(el, 'data-pv');
      if (slug) isler.push(pilavyer(oynatici + '/assets/js/s.php?s=' + encodeURIComponent(slug), SITE + '/', AD));
    }
    for (const f of sec(html, 'div[data-player] iframe[src], iframe[data-src]')) {
      const src = tam(ozn(f, 'src') || ozn(f, 'data-src'));
      if (src && !/youtube/.test(src)) isler.push(genelCozucu(src, SITE + '/', AD));
    }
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
  e.__api = 2;
})();

})();
