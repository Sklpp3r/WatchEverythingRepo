// DiziMom (dizidad.com) — yerli/yabancı dizi arşivi; birden çok gömülü oynatıcı
const duzMetin = html => coz(String(html || '').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
const izleSil = s => String(s || '').replace(/\s+izle.*$/i, '').trim();
const kucuk = s => String(s || '').toLocaleLowerCase('tr');

function sonBolumKart(el) {
  const linkler = sec(el.html, 'a[href]');
  const a = linkler.find(x => !ozn(x, 'href').includes('/diziler/')) || linkler[0];
  if (!a) return null;
  const img = ilk(el.html, 'div.img img') || ilk(el.html, 'img');
  const baslik = izleSil(ozn(img, 'alt')) || izleSil(yazi(el.html, 'div.episode-name')) || izleSil(coz(a.text));
  if (!baslik) return null;
  return { id: yol(ozn(a, 'href')), title: baslik, type: 'series', poster: gorsel(img) };
}
function diziKart(a) {
  const href = ozn(a, 'href');
  if (!href.includes('/diziler/')) return null;
  const img = ilk(a.html, 'img');
  const baslik = izleSil(ozn(img, 'alt')) || izleSil(coz(a.text));
  if (!baslik) return null;
  return { id: yol(href), title: baslik, type: 'series', poster: gorsel(img) };
}

// ---- Oynatıcılar --------------------------------------------------------------------------
async function hdMomPlayer(url, referer) {
  const html = await metin(url, { referer });
  const kok = new URL(url).origin;
  const be = /bePlayer\('([^']+)',\s*'(\{[^}]+\})'\);/.exec(html);
  if (be) {
    const acik = (await cryptoJsCoz(be[2], be[1])).replace(/\\/g, '');
    const m3u = (/video_location":"([^"]+)/.exec(acik) || [])[1];
    return m3u ? [baglanti(m3u, 'HDMomPlayer', { referer: url })] : [];
  }
  const m3u = (/file:"([^"]+)/.exec(html) || [])[1];
  if (!m3u) return [];
  const altyazi = [];
  const iz = (/tracks:\[([^\]]+)/.exec(html) || [])[1];
  const liste = iz && jsonDene('[' + iz + ']');
  for (const t of liste || []) {
    if (t && t.file && t.label && !/Forced/.test(t.label)) altyazi.push({ label: t.label, file: tam(t.file, kok + '/') });
  }
  return [baglanti(m3u, 'HDMomPlayer', { referer: url, subtitles: altyazi })];
}

async function hdPlayerSystem(url, referer) {
  const hash = url.includes('video/') ? url.split('video/')[1].split(/[?#]/)[0] : (url.split('?data=')[1] || url.split('/').pop());
  if (!hash) return [];
  const kok = (/https?:\/\/[^/]*hdplayersystem\.[a-z]+/.exec(url) || [])[0] || 'https://hdplayersystem.com';
  const r = await istek(kok + '/player/index.php?data=' + hash + '&do=getVideo', {
    form: { hash, r: referer }, referer: url, headers: { 'X-Requested-With': 'XMLHttpRequest' },
  });
  const govde = r.body;
  const link = kacisiCoz((/securedLink"\s*:\s*"([^"]+)"/.exec(govde) || /videoSource"\s*:\s*"([^"]+)"/.exec(govde) || [])[1] || '');
  return link ? [baglanti(link, 'HDPlayerSystem', { referer: url, headers: { Accept: '*/*' } })] : [];
}

async function videoSeyred(url) {
  const kok = new URL(url).origin;
  const id = url.split('embed/')[1].split(/[?#]/)[0];
  const liste = await jsonAl(kok + '/playlist/' + id + '.json', { referer: url });
  const v = Array.isArray(liste) ? liste[0] : liste;
  if (!v) return [];
  const altyazi = (v.tracks || []).filter(t => t.kind === 'captions' && t.label).map(t => ({ label: t.label, file: tam(t.file, kok + '/') }));
  return (v.sources || []).filter(s => s.file).map(s => baglanti(s.file, 'VideoSeyred', { referer: kok + '/', quality: kalite(s.label), subtitles: altyazi }));
}

async function peaceMakerst(url, referer, ad) {
  const r = await istek(url.split('?')[0] + '?do=getVideo', {
    form: { hash: url.split('video/')[1] || '', r: referer, s: '' }, referer, headers: { 'X-Requested-With': 'XMLHttpRequest' },
  });
  const govde = r.body;
  if (govde.includes('teve2.com.tr\\/embed\\/')) {
    const id = govde.split('teve2.com.tr\\/embed\\/')[1].split('"')[0];
    const t = await jsonAl('https://www.teve2.com.tr/action/media/' + id, { referer: 'https://www.teve2.com.tr/embed/' + id });
    const l = t.Media && t.Media.Link;
    return l ? [baglanti(l.ServiceUrl + '//' + l.SecurePath, ad, { referer })] : [];
  }
  const j = jsonDene(govde);
  const kaynaklar = (j && j.videoSources) || [];
  const son = kaynaklar[kaynaklar.length - 1];
  return son && son.file ? [baglanti(son.file, ad, { referer })] : [];
}

async function oynaticiCoz(iframe) {
  const ref = SITE + '/';
  try {
    if (/hdplayersystem\./.test(iframe)) return await hdPlayerSystem(iframe, ref);
    if (/\/video\/[0-9a-zA-Z]{16,}/.test(iframe)) { const f = await firePlayer(iframe, ref, sadeHost(iframe)); if (f.length) return f; }
    if (/hdmomplayer\./.test(iframe)) return await hdMomPlayer(iframe, ref);
    if (/videoseyred\./.test(iframe)) return await videoSeyred(iframe);
    if (/peacemakerst\./.test(iframe)) return await peaceMakerst(iframe, ref, 'PeaceMakerst');
    if (/hdstreamable\./.test(iframe)) return await peaceMakerst(iframe, ref, 'HDStreamAble');
  } catch (_) { /* genel çözücüye düş */ }
  return genelCozucu(iframe, ref, AD);
}

globalThis.extension = {
  async home() {
    return vitrin([
      ['Son Bölümler', '/tum-bolumler/page/1/'],
      ['Yerli Diziler', '/yerli-dizi-izle/page/1/'],
      ['Yabancı Diziler', '/yabanci-dizi-izle/page/1/'],
      ['TV Programları', '/tv-programlari-izle/page/1/'],
    ], async adres => {
      const html = await metin(adres);
      if (adres.includes('/tum-bolumler/')) return sec(html, 'div.episode-box').map(sonBolumKart).filter(Boolean);
      return sec(html, "a[href*='/diziler/']").map(diziKart).filter(Boolean);
    });
  },

  async search(q) {
    const html = await metin('/?s=' + encodeURIComponent(q));
    const aranan = kucuk(q);
    return tekil(sec(html, 'div.single-item').map(el => {
      const a = ilk(el.html, 'div.categorytitle a[href]');
      if (!a) return null;
      const baslik = izleSil(coz(a.text));
      if (!baslik || !kucuk(baslik).includes(aranan)) return null;
      return { id: yol(ozn(a, 'href')), title: baslik, type: 'series', poster: gorsel(ilk(el.html, 'div.cat-img img')) };
    }).filter(Boolean), x => x.id);
  },

  async details(item) {
    let html = await metin(item.id);
    if (!ilk(html, 'div.category_image')) {
      // Son bölümler şeridinden gelen bölüm sayfası: dizinin sayfasına geç
      const d = ilk(html, "a[href*='/diziler/']");
      if (d) html = await metin(ozn(d, 'href'));
    }
    const baslik = izleSil(yazi(html, 'div.title h1')) || item.title;
    const duz = duzMetin(html);
    const bolumler = sec(html, 'div.bolumust').map(el => {
      const ad = yazi(el.html, 'div.baslik');
      const a = ilk(el.html, 'a[href]');
      if (!ad || !a) return null;
      return {
        id: yol(ozn(a, 'href')),
        title: izleSil(ad).replace(baslik, '').trim() || ad,
        season: sayi((/(\d+)\.\s*Sezon/i.exec(ad) || [])[1]) || 1,
        episode_num: sayi((/(\d+)\.\s*Bölüm/i.exec(ad) || [])[1]),
      };
    }).filter(Boolean);
    return {
      title: baslik,
      type: 'series',
      poster: gorsel(ilk(html, 'div.category_image img')) || item.poster,
      description: yazi(html, 'div.category_desc'),
      year: yil((/Yapım Yılı\s*:?\s*(\d{4})/i.exec(duz) || [])[1]),
      rating: puan((/IMDB\s*:?\s*([\d.,]+)/i.exec(duz) || [])[1]),
      genres: sec(html, 'div.genres a').map(a => coz(a.text).trim()).filter(Boolean),
      episodes: tekil(bolumler, b => b.id).sort((a, b) => a.season - b.season || a.episode_num - b.episode_num),
    };
  },

  async links(item, bolum) {
    const html = await metin(bolum ? bolum.id : item.id);
    const topla = h => sec(h, 'div.video p iframe, div.video iframe').map(f => {
      const d = ozn(f, 'data-src'), s = ozn(f, 'src');
      return /^https?:/.test(d) ? d : /^(https?:)?\/\//.test(s) ? tam(s) : '';
    }).filter(Boolean);
    const iframes = topla(html);
    const alt = await Promise.allSettled(sec(html, 'div.sources a[href]').map(a => metin(ozn(a, 'href'))));
    for (const r of alt) if (r.status === 'fulfilled') iframes.push(...topla(r.value));
    return birlestir(await Promise.allSettled(tekil(iframes, x => x).map(oynaticiCoz)));
  },
};
