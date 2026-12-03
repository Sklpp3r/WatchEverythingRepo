// Anizm — anizm.net (Türkçe altyazılı anime). Site Cloudflare korumalı.
// Oynatıcı: bölüm sayfasında /player/<vid> (varsayılan iframe) ve kaynak düğmeleri button[data-video][data-url].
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
  const kok = new URL(watch).origin;
  const hash = (/\/(?:watch|stream)\/([0-9a-f]{16,})/i.exec(watch) || [])[1];
  let master = '';
  try {
    const h = await metin(watch, { referer: SITE + '/' });
    const m = new RegExp('["\'](/stream/' + (hash || '[0-9a-f]+') + '/master\\.(?:txt|m3u8))["\']', 'i').exec(h)
      || /MasterUrl\s*=\s*["']([^"']+)["']/.exec(h)
      || /["']((?:https?:\/\/[^"']+)?\/stream\/[0-9a-f]+\/[^"']+\.(?:m3u8|txt))["']/i.exec(h);
    if (m) master = tam(m[1], kok + '/');
  } catch (_) {}
  if (!master && hash) master = kok + '/stream/' + hash + '/master.txt';
  if (!master) return [];
  return [baglanti(master, ad, { referer: kok + '/', origin: kok, lang: 'tr-sub', type: 'hls' })];
}

/** /player/<vid> adresinin gittiği gömülü oynatıcıyı bulur. */
async function oynaticiHedefi(playerUrl, referer) {
  // Önce yönlendirmeyi izlemeden Location başlığını oku (tek istek, karşı sitenin sayfasını indirmez).
  const r = await istek(playerUrl, { referer, followRedirects: false }).catch(() => null);
  let hedef = (r && r.headers && (r.headers.location || r.headers.Location)) || '';
  if (!hedef && r && r.status < 300 && r.body) {
    const f = ilk(r.body, 'iframe[src]');
    hedef = (f && ozn(f, 'src')) || (/location(?:\.href)?\s*=\s*["']([^"']+)["']/.exec(r.body) || [])[1] || '';
  }
  if (!hedef) {
    const r2 = await istek(playerUrl, { referer }).catch(() => null);
    if (r2 && r2.url && r2.url !== playerUrl) hedef = r2.url;
  }
  return hedef ? tam(hedef, playerUrl) : '';
}

async function kaynakCoz(playerUrl, ad, referer) {
  const hedef = await oynaticiHedefi(playerUrl, referer);
  if (!hedef) throw new Error(AD + ': oynatıcı adresi alınamadı (' + playerUrl + ')');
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
    // Kaynak düğmeleri: önce CSS ile, olmazsa ham HTML'den (düğmeler farklı etiket/öznitelik sırasıyla gelebilir).
    const dugmeler = [];
    for (const b of sec(html, '[data-video]')) {
      const vid = ozn(b, 'data-video');
      if (/^\d+$/.test(vid)) dugmeler.push({ vid, url: ozn(b, 'data-url'), ad: coz(b.text).replace(/\s+/g, ' ').trim() });
    }
    for (const m of html.matchAll(/<(?:button|a|div|li|span)\b[^>]*\bdata-video=["'](\d+)["'][^>]*>([\s\S]{0,200}?)<\/(?:button|a|div|li|span)>/gi)) {
      const url = (/data-url=["']([^"']+)["']/.exec(m[0]) || [])[1] || '';
      dugmeler.push({ vid: m[1], url, ad: coz(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim() });
    }
    for (const m of html.matchAll(/\/bolum\/\d+\/video\/(\d+)/g)) dugmeler.push({ vid: m[1], url: tam(m[0]), ad: '' });
    const tekDugme = tekil(dugmeler, x => x.vid);
    // Varsayılan oynatıcı: iframe (src/data-src) ya da sayfadaki ilk /player/<id> adresi.
    const ifr = ilk(html, 'iframe[src*="/player/"], iframe[data-src*="/player/"]');
    let varsayilanUrl = ifr ? tam(ozn(ifr, 'src') || ozn(ifr, 'data-src')) : '';
    if (!varsayilanUrl) { const m = /["'](https?:\/\/[^"']*\/player\/\d+|\/player\/\d+)["']/.exec(html); if (m) varsayilanUrl = tam(m[1]); }
    const varsayilanVid = (/\/player\/(\d+)/.exec(varsayilanUrl) || [])[1];
    if (!varsayilanVid && !tekDugme.length) {
      throw new Error(AD + ': sayfada oynatıcı bulunamadı (' + html.length + ' bayt, iframe:' + sec(html, 'iframe').length + ', data-video:' + (html.match(/data-video=/g) || []).length + ', /player/:' + (html.match(/\/player\//g) || []).length + ')');
    }
    const adi = vid => { const b = tekDugme.find(x => x.vid === vid && x.ad); return b ? AD + ' - ' + b.ad : AD; };

    const gorulen = new Set();
    const coz1 = (vid, playerUrl) => {
      if (gorulen.has(vid)) return Promise.resolve([]);
      gorulen.add(vid);
      return kaynakCoz(playerUrl, adi(vid), sayfa).catch(async e => {
        // /player adresi açılmazsa sitenin kendi API'sinden iste: data-url → {"url": "…/player/<vid>"}
        const b = tekDugme.find(x => x.vid === vid && x.url);
        if (!b) throw e;
        const j = await jsonAl(tam(b.url), { referer: sayfa, headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json, text/javascript, */*; q=0.01' } });
        if (!j || !j.url) throw e;
        return kaynakCoz(tam(j.url), adi(vid), sayfa);
      });
    };
    // 1) Varsayılan oynatıcı önce; 2) diğer kaynaklar onun ardından (ilk bağlantı beklemesin).
    const ilkIs = varsayilanVid ? coz1(varsayilanVid, varsayilanUrl).catch(() => []) : Promise.resolve([]);
    const digerleri = ilkIs.then(() => Promise.allSettled(tekDugme.map(b => coz1(b.vid, SITE + '/player/' + b.vid))));
    const ilkSonuc = await ilkIs;
    if (!YAYIN && ilkSonuc.length) {
      const diger = await Promise.race([digerleri, new Promise(r => setTimeout(() => r(null), 2000))]);
      return birlestir([{ status: 'fulfilled', value: ilkSonuc }].concat(diger || []));
    }
    return birlestir([{ status: 'fulfilled', value: ilkSonuc }].concat(await digerleri));
  },
};
