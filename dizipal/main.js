// DiziPal — Zimbabwe Player eklentisi (sürüm 1.0.0)
// Bu dosya gelistirme/derle.js ile üretildi; düzenlemeyi kaynak/dizipal.js üzerinde yapın.
(() => {
'use strict';
// ===== _ortak/temel.js =====
// ---- Ortak yardımcılar (her eklentiye derleme sırasında eklenir) ---------------------
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const TABAN = String(host.manifest.baseUrl || '').replace(/\/+$/, '');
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
  const r = await host.request({ url: hedef, method: o.method || (o.form ? 'POST' : 'GET'), headers, body, followRedirects: o.followRedirects !== false });
  // Alan adı değişikliğini yakala: aynı yol başka alan adına yönlendiyse yeni adresi kullan.
  try {
    const a = new URL(hedef), b = new URL(r.url);
    if (a.origin === new URL(SITE).origin && a.origin !== b.origin && a.pathname === b.pathname) SITE = b.origin;
  } catch (_) {}
  if ((r.status === 403 || r.status === 503) && /Just a moment|cf-chl|challenge-platform|cf_chl_opt/i.test(r.body)) {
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
  return { url: tam(url, o.base), source_name: kaynak, quality: o.quality || '', headers: h, subtitles: (o.subtitles || []).filter(s => s && s.file) };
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
const birlestir = listeler => tekil([].concat(...listeler.map(x => (x && x.status ? (x.status === 'fulfilled' ? x.value : []) : x) || [])), x => x.url);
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

// ===== dizipal.js =====
// DiziPal — WordPress tabanlı site; oynatıcı gömülü sayfadan /dl?op=get_stream ile akış adresi alır.
const DEGIL = new Set(['diziler', 'filmler', 'animeler', 'kategori', 'dizi-kategori', 'platform', 'bolum', 'sayfa', 'page',
  'iletisim', 'hakkimizda', 'giris', 'kayit', 'etiket', 'yazar', 'wp-admin', 'wp-content', 'gizlilik', 'kosullar', 'yapim', 'oyuncu']);
const SEZON = /(\d+)\.?\s*Sezon/i, BOLUM = /(\d+)\.?\s*B[öo]l[üu]m/i;

const yolu = u => { try { return new URL(tam(u)).pathname; } catch (_) { return ''; } };
const diziMi = u => /^\/(dizi|anime)\//.test(yolu(u));
function icerikMi(u) {
  const p = yolu(u);
  if (diziMi(u)) return true;
  const parca = p.split('/').filter(Boolean);
  return parca.length === 1 && !DEGIL.has(parca[0].toLowerCase());
}

function kart(el) {
  const a = ilk(el.html, 'a[href]');
  if (!a) return null;
  const href = tam(ozn(a, 'href'));
  const baslik = coz(ozn(a, 'title') || a.text).trim();
  if (!baslik || !icerikMi(href)) return null;
  return {
    id: yol(href),
    title: baslik,
    type: /^\/anime\//.test(yolu(href)) ? 'anime' : diziMi(href) ? 'series' : 'movie',
    poster: gorsel(ilk(el.html, 'img')),
  };
}
const kartlar = html => tekil(sec(html, 'div.post-item').map(kart).filter(Boolean), x => x.id);

function bolumleriEkle(html, liste, sezon) {
  for (const el of sec(html, 'div.episode-item')) {
    const a = ilk(el.html, 'h4 a[href]') || ilk(el.html, 'a[href]');
    if (!a) continue;
    const href = tam(ozn(a, 'href'));
    const h4 = sec(el.html, 'h4');
    const alt = h4[1] ? coz(h4[1].text).trim() : '';
    const ad = coz(a.text).trim();
    const etiket = coz(ozn(a, 'title')).trim();
    const kaynakMetin = etiket + ' ' + alt + ' ' + href.replace(/-/g, ' ');
    liste.push({
      id: yol(href),
      title: ad && !BOLUM.test(ad) ? ad : (etiket || ad).replace(/\s*izle$/i, ''),
      season: sezon || sayi((SEZON.exec(kaynakMetin) || [])[1]) || 1,
      episode_num: sayi((BOLUM.exec(kaynakMetin) || [])[1]),
      poster: gorsel(ilk(el.html, 'img')),
    });
  }
}

async function gomuluCoz(embed) {
  const html = await metin(embed, { referer: SITE + '/' });
  const kok = new URL(embed).origin;
  let akis = (/file\s*:\s*"([^"]+)"/.exec(html) || [])[1];
  if (!akis) {
    const yollar = [...html.matchAll(/fetch\('([^']+)'\)/g)].map(m => m[1]);
    const p = yollar.find(x => x.includes('get_stream')) || yollar[0];
    if (!p) return genelCozucu(embed, SITE + '/', AD);
    const j = await metin(tam(p, kok), {
      referer: embed,
      headers: { Origin: kok, Accept: 'application/json, text/javascript, */*; q=0.01', 'X-Requested-With': 'XMLHttpRequest' },
    });
    akis = kacisiCoz((/"url"\s*:\s*"([^"]+)"/.exec(j) || [])[1] || '');
  }
  if (!akis) return genelCozucu(embed, SITE + '/', AD);
  const altyazi = [];
  const sub = (/subtitle"?\s*:\s*"([^"]+)"/.exec(html) || [])[1] || '';
  for (const parca of sub.split(',')) {
    const dil = (/\[([^\]]*)\]/.exec(parca) || [])[1] || 'Altyazı';
    const dosya = parca.replace(/\[[^\]]*\]/g, '').trim();
    if (/^(https?:)?\/\//.test(dosya) || dosya.startsWith('/')) altyazi.push({ label: dil, file: tam(dosya, kok) });
  }
  return [baglanti(akis, AD, { referer: embed, origin: kok, subtitles: altyazi })];
}

globalThis.extension = {
  async home() {
    return vitrin([
      ['Yeni Diziler', '/diziler/page/1/'],
      ['Yeni Filmler', '/filmler/page/1/'],
      ['Animeler', '/animeler/page/1/'],
      ['Netflix', '/platform/netflix/page/1/'],
      ['Exxen', '/platform/exxen/page/1/'],
      ['Amazon Prime', '/platform/prime-video/page/1/'],
      ['Disney+', '/platform/disney/page/1/'],
      ['HBO Max', '/platform/hbomax/page/1/'],
    ], async adres => kartlar(await metin(adres)));
  },

  async search(q) {
    return kartlar(await metin('/?s=' + encodeURIComponent(q.trim())));
  },

  async details(item) {
    const html = await metin(item.id);
    const h1 = ilk(html, 'h1');
    const d = {
      title: (h1 && kendiMetni(h1.html)) || item.title,
      poster: ozn(ilk(html, "meta[property='og:image']"), 'content') || item.poster,
      description: coz(ozn(ilk(html, "meta[name='description']"), 'content')),
      year: sayi(yazi(html, "a[href*='/yapim/']")) || 0,
      genres: tekil(sec(html, "a[href*='kategori/'][rel=tag]").map(a => coz(a.text).trim()), x => x),
    };
    if (!diziMi(item.id)) return Object.assign(d, { type: 'movie', episodes: [] });

    const bolumler = [];
    const sezonlar = tekil(sec(html, '#season-options-list a[href]').map(a => tam(ozn(a, 'href'))), x => x);
    if (sezonlar.length) {
      const sayfalar = await Promise.allSettled(sezonlar.map(u => metin(u)));
      sayfalar.forEach((r, i) => {
        if (r.status === 'fulfilled') bolumleriEkle(r.value, bolumler, sayi((/[?&]sezon=(\d+)/.exec(sezonlar[i]) || [])[1]));
      });
    }
    if (!bolumler.length) bolumleriEkle(html, bolumler, 0);
    d.type = /^\/anime\//.test(yolu(item.id)) ? 'anime' : 'series';
    d.episodes = tekil(bolumler, b => b.id).sort((a, b) => a.season - b.season || a.episode_num - b.episode_num);
    return d;
  },

  async links(item, bolum) {
    const html = await metin(bolum ? bolum.id : item.id);
    const f = ilk(html, 'div.responsive-player iframe') || ilk(html, 'div.player-area iframe') ||
      ilk(html, '.series-player-container iframe') || ilk(html, 'div#vast_new iframe');
    const src = f && tam(ozn(f, 'src') || ozn(f, 'data-src'));
    if (!src) return [];
    try { return await gomuluCoz(src); } catch (_) { return genelCozucu(src, SITE + '/', AD); }
  },
};

})();
