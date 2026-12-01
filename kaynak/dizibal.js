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
