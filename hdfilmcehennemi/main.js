// HDFilmCehennemi — Zimbabwe Player eklentisi (sürüm 1.0.0)
// Bu dosya gelistirme/derle.js ile üretildi; düzenlemeyi kaynak/hdfilmcehennemi.js üzerinde yapın.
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

// ===== hdfilmcehennemi.js =====
// HDFilmCehennemi — film ve dizi; oynatıcı sayfası akış adresini bir JS değişkeninde hesaplıyor
function kart(a) {
  const baslik = yazi(a.html, 'strong.poster-title');
  if (!baslik) return null;
  return { id: yol(ozn(a, 'href')), title: baslik, type: 'movie', poster: gorsel(ilk(a.html, 'img')) };
}
const kartlar = html => tekil(sec(html, 'div.section-content a.poster').map(kart).filter(Boolean), x => x.id);

// Oynatıcı betiğini tarayıcı benzeri küçük bir ortamda çalıştırıp akış değişkenini okur.
function oynaticiCoz(html, hostAdi) {
  const kodlar = betikler(html);
  let degisken = null;
  for (const b of kodlar) {
    const temiz = b.split('\n').filter(l => !l.trimStart().startsWith('//')).join('\n');
    const m = /sources:\s*\[\{\s*file:\s*([A-Za-z_$][\w$]*)\s*[,}]/.exec(temiz);
    if (m) { degisken = m[1]; break; }
  }
  if (!degisken) return null;
  const tanim = new RegExp('var\\s+' + degisken.replace(/\$/g, '\\$') + '\\s*=');
  let kod = kodlar.find(b => tanim.test(b));
  if (!kod) {
    for (const b of kodlar) {
      for (const m of b.matchAll(/eval\(function\(p,a,c,k,e,d\)[\s\S]*?\.split\('\|'\),0,\{\}\)\)/g)) {
        const acik = paketAc(m[0]);
        if (tanim.test(acik)) { kod = acik; break; }
      }
      if (kod) break;
    }
  }
  if (!kod) return null;
  try {
    const konum = { hostname: hostAdi, host: hostAdi, href: 'https://' + hostAdi + '/', protocol: 'https:' };
    const pencere = { location: konum, atob, btoa };
    pencere.self = pencere.window = pencere;
    const f = new Function('window', 'self', 'location', 'atob', 'btoa', 'host', 'document', 'navigator',
      kod + '\n;return typeof ' + degisken + " !== 'undefined' ? String(" + degisken + ') : null;');
    const v = f(pencere, pencere, konum, atob, btoa, undefined, undefined, { userAgent: UA });
    return v && /^https?:/.test(v) ? v : null;
  } catch (_) {
    return null;
  }
}

async function yerelKaynak(kaynak, url) {
  const html = await metin(url, { referer: SITE + '/' });
  const betik = betikler(html).find(b => b.includes('sources:')) || '';
  let adres = oynaticiCoz(html, sadeHost(url) ? new URL(url).hostname : '');
  if (!adres) {
    const link = (/file_link="([^"]+)"/.exec(paketAc(betik)) || [])[1];
    if (link) { try { adres = atob(link); } catch (_) {} }
  }
  if (!adres) return [];
  const altyazi = [];
  const iz = betik.includes('tracks: [') ? betik.split('tracks: [')[1].split(']')[0] : '';
  for (const m of iz.matchAll(/\{[^}]*\}/g)) {
    const o = m[0];
    const al = k => ((new RegExp('["\']?' + k + '["\']?\\s*:\\s*["\']([^"\']+)["\']').exec(o)) || [])[1] || '';
    if (al('kind') === 'captions' && al('file')) altyazi.push({ label: al('label') || 'Altyazı', file: tam(al('file').replace(/\\\//g, '/'), url) });
  }
  return [baglanti(adres, kaynak, { referer: SITE + '/', subtitles: altyazi })];
}

globalThis.extension = {
  async home() {
    return vitrin([
      ['Yeni Eklenen Filmler', '/'],
      ['Yeni Eklenen Diziler', '/yabancidiziizle-2'],
      ['Tavsiye Filmler', '/category/tavsiye-filmler-izle2'],
      ['IMDB 7+ Filmler', '/imdb-7-puan-uzeri-filmler'],
      ['En Çok Beğenilenler', '/en-cok-begenilen-filmleri-izle'],
      ['Aksiyon Filmleri', '/tur/aksiyon-filmleri-izleyin-3'],
      ['Komedi Filmleri', '/tur/komedi-filmlerini-izleyin-1'],
      ['Korku Filmleri', '/tur/korku-filmlerini-izle-2/'],
      ['Bilim Kurgu Filmleri', '/tur/bilim-kurgu-filmlerini-izleyin-2'],
    ], async adres => kartlar(await metin(adres)));
  },

  async search(q) {
    const j = jsonDene(await metin('/search?q=' + encodeURIComponent(q), { headers: { 'X-Requested-With': 'fetch' } })) || {};
    return tekil((j.results || []).map(parca => {
      const baslik = yazi(parca, 'h4.title');
      const a = ilk(parca, 'a[href]');
      if (!baslik || !a) return null;
      const img = ilk(parca, 'img');
      return { id: yol(ozn(a, 'href')), title: baslik, type: 'movie', poster: (tam(ozn(img, 'src')) || gorsel(img)).replace('/thumb/', '/list/') };
    }).filter(Boolean), x => x.id);
  },

  async details(item) {
    const html = await metin(item.id);
    const afisler = sec(html, 'aside.post-info-poster img.lazyload');
    const dizi = !!ilk(html, 'div.seasons');
    const d = {
      title: yazi(html, 'h1.section-title').replace(/\s+izle.*$/i, '') || item.title,
      type: dizi ? 'series' : 'movie',
      poster: gorsel(afisler[afisler.length - 1]) || item.poster,
      genres: sec(html, 'div.post-info-genres a').map(a => coz(a.text).trim()).filter(Boolean),
      year: sayi(yazi(html, 'div.post-info-year-country a')) || 0,
      description: yazi(html, 'article.post-info-content > p'),
      rating: puan(yazi(html, 'div.post-info-imdb-rating span').split('(')[0]),
      episodes: [],
    };
    if (dizi) {
      d.episodes = tekil(sec(html, 'div.seasons-tab-content a[href]').map(a => {
        const ad = yazi(a.html, 'h4');
        if (!ad) return null;
        return {
          id: yol(ozn(a, 'href')), title: ad,
          season: sayi((/(\d+)\. ?Sezon/.exec(ad) || [])[1]) || 1,
          episode_num: sayi((/(\d+)\. ?Bölüm/.exec(ad) || [])[1]),
        };
      }).filter(Boolean), b => b.id).sort((a, b) => a.season - b.season || a.episode_num - b.episode_num);
    }
    return d;
  },

  async links(item, bolum) {
    const sayfa = tam(bolum ? bolum.id : item.id);
    const html = await metin(sayfa);
    const isler = [];
    for (const grup of sec(html, 'div.alternative-links')) {
      const dil = ozn(grup, 'data-lang').toUpperCase();
      for (const b of sec(grup.html, 'button.alternative-link')) {
        const kaynak = (coz(b.text).replace('(HDrip Xbet)', '').trim() + ' ' + dil).trim();
        const vid = ozn(b, 'data-video');
        if (!vid) continue;
        isler.push((async () => {
          const api = await metin('/video/' + vid + '/', { referer: sayfa, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' } });
          let iframe = ((/data-src=\\"([^"]+)/.exec(api) || /data-src="([^"]+)/.exec(api) || [])[1] || '').replace(/\\/g, '');
          if (!iframe) return [];
          if (iframe.includes('?rapidrame_id=')) iframe = SITE + '/playerr/' + iframe.split('?rapidrame_id=')[1];
          iframe = tam(iframe);
          const yerel = await yerelKaynak(kaynak, iframe).catch(() => []);
          return yerel.length ? yerel : genelCozucu(iframe, SITE + '/', kaynak);
        })());
      }
    }
    return birlestir(await Promise.allSettled(isler));
  },
};

})();
