// Dizilla — yabancı diziler; bölüm bilgileri JSON-LD'den, kaynaklar sayfa içi "sources" dizisinden
function slugBaslik(slug) {
  return slug.replace(/-/g, ' ').split(' ').map(w => w ? w[0].toLocaleUpperCase('tr') + w.slice(1) : w).join(' ');
}
function diziKart(a) {
  const ham = ozn(a, 'href');
  if (!ham.includes('dizi/')) return null;
  const img = ilk(a.html, 'img');
  const etiket = ozn(a, 'aria-label').split(',')[0].trim();
  const baslik = yazi(a.html, 'span.mvk-t') || etiket || ozn(img, 'alt').replace(/\s+izle$/i, '').trim() || slugBaslik(ham.split('/').filter(Boolean).pop() || '');
  return baslik ? { id: yol(ham), title: baslik, type: 'series', poster: gorsel(img) } : null;
}
function sonBolumKart(a) {
  const ham = ozn(a, 'href');
  const yolu = yol(ham).replace(/^\/+/, '');
  const m = /^(.*?)-\d+-sezon-\d+-bolum/.exec(yolu);
  if (!m) return null;
  const slug = m[1].split('/').pop();
  const etiket = ozn(a, 'aria-label').split(',')[0].trim();
  return { id: '/dizi/' + slug, title: etiket || slugBaslik(slug), type: 'series', poster: gorsel(ilk(a.html, 'img')) };
}

/** text[start] '[' ile başlayan JSON dizisini dengeli parantezle keser. */
function jsonDizisi(text, start) {
  let derinlik = 0, dizgede = false, kacis = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (dizgede) {
      if (kacis) kacis = false;
      else if (c === '\\') kacis = true;
      else if (c === '"') dizgede = false;
    } else if (c === '"') dizgede = true;
    else if (c === '[') derinlik++;
    else if (c === ']' && --derinlik === 0) return text.slice(start, i + 1);
  }
  return null;
}
const dizi_ = x => Array.isArray(x) ? x : x ? [x] : [];
const ldMetin = (n, k) => (n && typeof n[k] === 'string' && n[k].trim()) || '';
const ldGorsel = n => !n ? '' : typeof n === 'string' ? n : Array.isArray(n) ? ldGorsel(n[0]) : n.url || '';

async function kaynakCoz(src, etiket) {
  const ref = SITE + '/';
  if (contentxMi(src)) {
    const l = await contentx(src, ref, etiket).catch(() => []);
    if (l.length) return l;
  }
  const g = await genelCozucu(src, ref, etiket);
  if (g.length) return g;
  return contentxMi(src) ? [] : contentx(src, ref, etiket).catch(() => []);
}

globalThis.extension = {
  async home() {
    return vitrin([
      ['Son Bölümler', '/tum-bolumler'],
      ['Yabancı Diziler', '/yabanci-dizi-izle'],
      ['Aksiyon', '/dizi-turu/aksiyon'],
      ['Bilim Kurgu', '/dizi-turu/bilim-kurgu'],
      ['Komedi', '/dizi-turu/komedi'],
      ['Romantik', '/dizi-turu/romantik'],
      ['Aile', '/dizi-turu/aile'],
    ], async adres => {
      const html = await metin(adres);
      if (adres === '/tum-bolumler') return sec(html, "a[href*='-bolum']").map(sonBolumKart).filter(Boolean);
      return sec(html, "a[href*='dizi/']").map(diziKart).filter(Boolean);
    });
  },

  async search(q) {
    const aranan = q.trim().toLocaleLowerCase('tr');
    const slugAranan = aranan.replace(/\s+/g, '-');
    const sayfalar = await Promise.allSettled(['/yabanci-dizi-izle', '/arsiv', '/'].map(u => metin(u)));
    const out = [];
    for (const r of sayfalar) {
      if (r.status !== 'fulfilled') continue;
      for (const a of sec(r.value, "a[href*='dizi/']")) {
        const k = diziKart(a);
        if (!k) continue;
        const ad = k.title.toLocaleLowerCase('tr');
        if (!aranan || ad.includes(aranan) || k.id.toLowerCase().includes(slugAranan)) out.push(k);
      }
    }
    return tekil(out, x => x.id);
  },

  async details(item) {
    const html = await metin(item.id);
    const ld = jsonLd(html);
    const diziler = ld.filter(x => x['@type'] === 'TVSeries');
    const dizi = diziler.find(n => dizi_(n.containsSeason).some(s => dizi_(s.episode).length)) || diziler[0] || {};
    const bolumNode = ld.find(x => x['@type'] === 'TVEpisode') || {};
    const afis = tam(ldGorsel(dizi.image) || ldGorsel(bolumNode.image) || ozn(ilk(html, "meta[property='og:image']"), 'content')) || item.poster;
    const turler = tekil([].concat(...diziler.map(n => Array.isArray(n.genre) ? n.genre : n.genre ? [n.genre] : [])).map(String), x => x);
    const bolumler = [];
    for (const s of dizi_(dizi.containsSeason)) {
      for (const e of dizi_(s.episode)) {
        const u = ldMetin(e, 'url');
        if (!u) continue;
        bolumler.push({
          id: yol(u), title: ldMetin(e, 'name'), season: +s.seasonNumber || 1, episode_num: +e.episodeNumber || 0,
          description: ldMetin(e, 'description'), poster: afis,
        });
      }
    }
    if (!bolumler.length) {
      for (const a of sec(html, "a[href*='-sezon-'][href*='-bolum']")) {
        const m = /-(\d+)-sezon-(\d+)-bolum/.exec(ozn(a, 'href'));
        if (m) bolumler.push({ id: yol(ozn(a, 'href')), title: m[2] + '. Bölüm', season: +m[1], episode_num: +m[2] });
      }
    }
    const notu = dizi.aggregateRating && dizi.aggregateRating.ratingValue;
    return {
      title: ldMetin(dizi, 'name') || ldMetin(bolumNode, 'name') || yazi(html, 'h1').replace(/\s+izle$/i, '') || item.title,
      type: 'series',
      poster: afis,
      description: ldMetin(dizi, 'description') || ldMetin(bolumNode, 'description') || ozn(ilk(html, 'meta[name=description]'), 'content'),
      year: yil(ldMetin(dizi, 'datePublished') || ldMetin(bolumNode, 'datePublished')),
      rating: puan(notu),
      genres: turler.length ? turler : tekil(sec(html, "a[href*='dizi-turu']").map(a => coz(a.text).trim()).filter(Boolean), x => x),
      episodes: tekil(bolumler, b => b.id).sort((a, b) => a.season - b.season || a.episode_num - b.episode_num),
    };
  },

  async links(item, bolum) {
    const html = await metin(bolum ? bolum.id : item.id);
    const veri = betikler(html).join('\n').replace(/\\"/g, '"');
    const i = veri.indexOf('"sources"');
    const dizi = i >= 0 && veri.indexOf('[', i) >= 0 ? jsonDene(jsonDizisi(veri, veri.indexOf('[', i)) || '') : null;
    if (Array.isArray(dizi)) {
      const isler = dizi.filter(s => s && s.src && !s.trailer).map(s => {
        const dil = s.langLabel || '';
        const kal = s.quality && s.quality !== 'Unknown' ? s.quality : '';
        const etiket = AD + (dil ? ' - ' + dil : '') + (kal ? ' ' + kal : '');
        return kaynakCoz(tam(s.src), etiket).then(l => l.map(x => Object.assign(x, { quality: x.quality || kalite(kal) })));
      });
      const sonuc = birlestir(await Promise.allSettled(isler));
      if (sonuc.length) return sonuc;
    }
    const iframes = sec(html, 'iframe[src]').map(f => tam(ozn(f, 'src'))).filter(u => u && !/youtube/.test(u));
    return birlestir(await Promise.allSettled(iframes.map(u => kaynakCoz(u, AD))));
  },
};
