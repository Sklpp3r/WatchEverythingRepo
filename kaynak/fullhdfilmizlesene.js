// FullHDFilmizlesene — film sitesi; kaynaklar sayfadaki "scx" nesnesinde rot13+base64 ile saklı
const ANAHTARLAR = ['atom', 'advid', 'advidprox', 'proton', 'fast', 'fastly', 'tr', 'en'];
const rot13 = s => String(s).replace(/[a-zA-Z]/g, c => {
  const b = c <= 'Z' ? 65 : 97;
  return String.fromCharCode((c.charCodeAt(0) - b + 13) % 26 + b);
});
const scxCoz = s => { try { return atob(rot13(s)); } catch (_) { return ''; } };

function kart(el) {
  const baslik = yazi(el.html, 'span.film-title');
  const a = ilk(el.html, 'a[href]');
  if (!baslik || !a) return null;
  return { id: yol(ozn(a, 'href')), title: baslik, type: 'movie', poster: gorsel(ilk(el.html, 'img')) };
}
const kartlar = html => tekil(sec(html, 'li.film').map(kart).filter(Boolean), x => x.id);

// ---- Oynatıcılar --------------------------------------------------------------------------
function altyazilar(html, kok) {
  const out = [], g = new Set();
  for (const m of html.matchAll(/captions","file":"([^"]+)","label":"([^"]+)"/g)) {
    if (g.has(m[1])) continue;
    g.add(m[1]);
    out.push({ label: kacisiCoz(m[2]), file: tam(m[1].replace(/\\/g, ''), kok + '/') });
  }
  return out;
}

// RapidVid / VidMoxy: adres ya "h264" alanında, ya \x kodlu "file" alanında, ya da paketlenmiş betikte.
async function rapidVid(url, referer, ad) {
  const html = await metin(url, { referer });
  const kok = new URL(url).origin;
  const subs = altyazilar(html, kok);
  const h264 = (/"h264":"([^"]+)"/.exec(html) || [])[1];
  if (h264) return [baglanti(kacisiCoz(h264), ad, { referer: kok + '/', subtitles: subs })];
  let adres = '';
  const duz = (/file": "(.*)",/.exec(html) || [])[1];
  if (duz) adres = hexCoz(duz);
  if (!adres) {
    const acik = paketAc(paketAc(html)).replace(/\\\\/g, '\\');
    const m = /file":"(.*?)","label/.exec(acik) || /file\s*:\s*"([^"]+)"/.exec(acik);
    if (m) adres = /^https?:/.test(m[1]) ? m[1] : hexCoz(m[1].replace(/\\\\x/g, '').replace(/\\x/g, ''));
  }
  if (!/^https?:/.test(adres)) return genelCozucu(url, referer, ad);
  return [baglanti(adres, ad, { referer, subtitles: subs })];
}

// TRsTX / Sobreatsesuyp: "file" yolu POST edilir → başlıklı liste → her öğe için playlist/<x>.txt
async function trstx(url, referer, ad) {
  const html = await metin(url, { referer });
  const kok = new URL(url).origin;
  const dosya = (/file":"([^"]+)/.exec(html) || [])[1];
  if (!dosya) return [];
  const liste = jsonDene((await istek(kok + '/' + dosya.replace(/\\/g, ''), { method: 'POST', referer })).body);
  if (!Array.isArray(liste)) return [];
  const isler = liste.slice(1).filter(x => x && x.file && x.title).map(async x => {
    const adres = (await istek(kok + '/playlist/' + x.file.slice(1) + '.txt', { method: 'POST', referer })).body.trim();
    return /^https?:/.test(adres) ? baglanti(adres, ad + ' - ' + x.title, { referer }) : null;
  });
  return tekil((await Promise.allSettled(isler)).filter(r => r.status === 'fulfilled' && r.value).map(r => r.value), x => x.url);
}

async function turboImgz(url, referer, anahtar) {
  const html = await metin(url, { referer });
  const adres = (/file: "(.*)",/.exec(html) || [])[1];
  return adres ? [baglanti(adres, 'TurboImgz - ' + anahtar.toUpperCase(), { referer })] : [];
}

async function oynatici(anahtar, url) {
  const ref = SITE + '/';
  const h = sadeHost(url);
  try {
    if (/turbo\.imgz\.me/.test(h)) return await turboImgz(url, ref, anahtar);
    if (/rapidvid\./.test(h)) return await rapidVid(url, ref, 'RapidVid');
    if (/vidmoxy\./.test(h)) return await rapidVid(url, ref, 'VidMoxy');
    if (/trstx\./.test(h)) return await trstx(url, ref, 'TRsTX');
    if (/sobreatsesuyp\./.test(h)) return await trstx(url, ref, 'Sobreatsesuyp');
  } catch (_) { /* genel çözücüye düş */ }
  return genelCozucu(url, ref, anahtar.toUpperCase());
}

globalThis.extension = {
  async home() {
    return vitrin([
      ['En Çok İzlenen Filmler', '/en-cok-izlenen-filmler/'],
      ['IMDB Puanı Yüksek', '/filmizle/imdb-puani-yuksek-filmler/'],
      ['Türkçe Dublaj', '/filmizle/turkce-dublaj-filmler-1/'],
      ['Türkçe Altyazılı', '/filmizle/turkce-altyazili-filmler-1/'],
      ['Aksiyon', '/filmizle/aksiyon-filmleri/'],
      ['Komedi', '/filmizle/komedi-filmleri/'],
      ['Korku', '/filmizle/korku-filmleri/'],
      ['Bilim Kurgu', '/filmizle/bilim-kurgu-filmleri/'],
      ['Animasyon', '/filmizle/animasyon-filmleri-izle/'],
      ['Yerli Filmler', '/filmizle/yerli-filmler/'],
    ], async adres => kartlar(await metin(adres + '1')));
  },

  async search(q) {
    return kartlar(await metin('/arama/' + encodeURIComponent(q)));
  },

  async details(item) {
    const html = await metin(item.id);
    const puanMetni = yazi(html, 'div.puanx-puan').split(' ').pop();
    const fragman = (/embedUrl": "(.*?)"/.exec(html) || [])[1];
    return {
      title: yazi(html, "div[class='izle-titles']") || item.title,
      type: 'movie',
      poster: gorsel(ilk(html, 'div img[data-src]')) || item.poster,
      year: sayi(yazi(html, 'div.dd a.category').split(' ')[0]) || 0,
      description: yazi(html, 'div.ozet-ic > p'),
      genres: sec(html, "a[rel='category tag']").map(a => coz(a.text).trim()).filter(Boolean),
      rating: puan(puanMetni),
      trailer: fragman || undefined,
      episodes: [],
    };
  },

  async links(item) {
    const html = await metin(item.id);
    const betik = betikler(html).find(b => /scx\s*=/.test(b)) || '';
    const i = betik.search(/scx\s*=\s*\{/);
    const scx = i >= 0 ? jsonDene(dengeliJson(betik, betik.indexOf('{', i)) || '') : null;
    if (!scx) return [];
    const isler = [];
    for (const k of ANAHTARLAR) {
      const t = scx[k] && scx[k].sx && scx[k].sx.t;
      if (!t) continue;
      const adresler = Array.isArray(t) ? t.map(x => [k, scxCoz(x)]) : Object.entries(t).map(([alt, x]) => [alt, scxCoz(x)]);
      for (const [ad, u] of adresler) if (/^(https?:)?\/\//.test(u)) isler.push(oynatici(ad || k, tam(u)));
    }
    return birlestir(await Promise.allSettled(isler));
  },
};
