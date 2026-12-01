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
