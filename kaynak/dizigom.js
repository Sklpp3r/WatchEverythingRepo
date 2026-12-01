// DiziGom — DiziBal ile aynı altyapı; adresler /diziler/<ad>/, /film/<ad>, bölümler /<ad>-N-sezon-M-bolum/
const BOLUM_RE = /-(\d+)-sezon-(\d+)-bolum/;

function kart(el) {
  const href = tam(ozn(el, 'href'));
  if (!/\/(film|diziler)\//.test(href)) return null;
  const img = ilk(el.html, 'img');
  const baslik = yazi(el.html, 'h3') || ozn(img, 'alt').replace(/\s+izle.*$/i, '').replace(/\s+Dizi$/i, '').trim();
  if (!baslik) return null;
  return {
    id: yol(href),
    title: baslik,
    type: /\/diziler\//.test(href) ? 'series' : 'movie',
    poster: gorsel(img),
    year: yil(yazi(el.html, 'p')),
    rating: puan(yazi(el.html, 'span.badge-rating')),
  };
}
const kartlar = html => tekil(sec(html, 'a.group.block').map(kart).filter(Boolean), x => x.id);

function bolumleriTopla(html, liste) {
  for (const a of sec(html, "a[href*='-sezon-'][href*='-bolum']")) {
    const href = tam(ozn(a, 'href'));
    const m = BOLUM_RE.exec(href);
    const p = sec(a.html, 'p');
    if (!m || !p.length) continue; // "İlk Bölüm İzle" düğmesini atla
    liste.push({
      id: yol(href),
      title: coz(p[0].text).trim() || ozn(ilk(a.html, 'img'), 'alt') || m[2] + '. Bölüm',
      season: +m[1],
      episode_num: +m[2],
      poster: gorsel(ilk(a.html, 'img')),
    });
  }
}

globalThis.extension = {
  async home() {
    return vitrin([
      ['Yeni Bölümler', '/'],
      ['Diziler', '/dizi-izle/'],
      ['Filmler', '/filmler'],
      ['Netflix', '/platform/netflix'],
      ['Disney+', '/platform/disney'],
      ['Prime Video', '/platform/amazon-prime'],
      ['HBO Max', '/platform/hbo-max'],
      ['Exxen', '/platform/exxen'],
    ], async adres => kartlar(await metin(adres)));
  },

  async search(q) {
    return kartlar(await metin('/ara?q=' + encodeURIComponent(q)));
  },

  async details(item) {
    const html = await metin(item.id);
    const ld = jsonLd(html).find(x => x['@type'] === 'Movie' || x['@type'] === 'TVSeries') || {};
    const dizi = ld['@type'] === 'TVSeries' || /\/diziler\//.test(item.id);
    const tur = Array.isArray(ld.genre) ? ld.genre : ld.genre ? [ld.genre] : [];
    const d = {
      title: coz(ld.name || '') || yazi(html, 'h1') || item.title,
      poster: tam(ld.image && (ld.image.url || ld.image)) || item.poster,
      banner: tam(sec(html, 'img').map(i => ozn(i, 'src')).find(s => s.includes('/backdrops/')) || ''),
      description: coz(ld.description || '') || yazi(html, 'p.mt-5'),
      year: yil(ld.datePublished) || item.year || 0,
      rating: puan(ld.aggregateRating && ld.aggregateRating.ratingValue) || item.rating || 0,
      genres: tur.map(String),
    };
    if (!dizi) return Object.assign(d, { type: 'movie', episodes: [] });
    const bolumler = [];
    const sezonlar = tekil(sec(html, "a[href*='?sezon=']").map(a => tam(ozn(a, 'href')).split('#')[0]), x => x);
    const sayfalar = await Promise.all(sezonlar.filter(u => !/sezon=1$/.test(u)).map(u => metin(u, { referer: tam(item.id) }).catch(() => '')));
    for (const s of [html, ...sayfalar]) bolumleriTopla(s, bolumler);
    return Object.assign(d, {
      type: 'series',
      episodes: tekil(bolumler, b => b.id).sort((a, b) => a.season - b.season || a.episode_num - b.episode_num),
    });
  },

  async links(item, bolum) {
    const sayfa = tam(bolum ? bolum.id : item.id);
    let html = await metin(sayfa, { referer: SITE + '/' });
    if (!bolum && !/data-pv=/.test(html)) {
      const izle = await metin(sayfa.replace(/\/+$/, '') + '/izle', { referer: sayfa, hataSerbest: true }).catch(() => '');
      if (/data-pv=/.test(izle)) html = izle;
    }
    const cekirdek = sec(html, 'script[src]').map(s => ozn(s, 'src')).find(s => /pilavyer/.test(s));
    const oynatici = cekirdek ? new URL(tam(cekirdek)).origin : 'https://play2.pilavyerplay.top';
    const isler = sec(html, '[data-pv]').map(el => ozn(el, 'data-pv')).filter(Boolean)
      .map(slug => pilavyer(oynatici + '/assets/js/s.php?s=' + encodeURIComponent(slug), sayfa, AD));
    for (const f of sec(html, 'iframe[src], iframe[data-src]')) {
      const src = tam(ozn(f, 'src') || ozn(f, 'data-src'));
      if (src && !/youtube|googletag|recaptcha/.test(src)) isler.push(genelCozucu(src, SITE + '/', AD));
    }
    return birlestir(await Promise.allSettled(isler));
  },
};
