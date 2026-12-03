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
