// SezonlukDizi — dizi arşivi; alternatif kaynaklar AJAX ile, Byse (AES-GCM) ve StreamRuby oynatıcıları
const XHR = { 'X-Requested-With': 'XMLHttpRequest' };
const YIL_SONU = /\s*\((?:19|20)\d{2}\)\s*$/;
const RUBY = ['rubyvidhub.com', 'streamruby.net', 'streamruby.com', 'mrluz.com'];

function kart(a) {
  const baslik = yazi(a.html, 'div.description') || coz(ozn(a, 'title'));
  if (!baslik) return null;
  return { id: yol(ozn(a, 'href')), title: baslik, type: 'series', poster: gorsel(ilk(a.html, 'img')) };
}
const kartlar = html => tekil(sec(html, "div.afis a[href*='/diziler/']").map(kart).filter(Boolean), x => x.id);

// ---- Oynatıcılar --------------------------------------------------------------------------
async function byse(iframe, ad) {
  const kod = (iframe.split('/e/')[1] || '').split(/[?#]/)[0].replace(/\/+$/, '');
  const taban = iframe.split('/e/')[0];
  if (!kod || !taban) return [];
  const meta = await jsonAl(taban + '/api/videos/' + kod, { referer: iframe });
  const pb = meta.playback;
  if (!pb) return [];
  const surum = parseInt(pb.version, 10);
  const parca = pb.key_parts || [];
  if (!(surum >= 1 && surum <= 20) || surum > parca.length || 31 - surum > parca.length) return [];
  const a1 = b64Bayt(parca[surum - 1]), a2 = b64Bayt(parca[30 - surum]);
  const anahtar = new Uint8Array(a1.length + a2.length);
  anahtar.set(a1); anahtar.set(a2, a1.length);
  const acik = jsonDene(utf8Coz(aesGcmCoz(anahtar, b64Bayt(pb.iv), b64Bayt(pb.payload))));
  const kaynaklar = ((acik && acik.sources) || []).filter(s => /mpegurl/i.test(s.mime_type || '') || /\.m3u8/.test(s.url || ''));
  kaynaklar.sort((x, y) => (y.height || 0) - (x.height || 0));
  const en = kaynaklar[0];
  return en && en.url ? [baglanti(en.url, ad, { referer: iframe, quality: en.height ? en.height + 'p' : '', headers: { Accept: '*/*' } })] : [];
}

async function streamRuby(url, ad) {
  const h = RUBY.find(x => url.includes(x));
  const html = await metin(url, { referer: SITE + '/' });
  const acik = paketAc(html);
  const akis = (/sources\s*:\s*\[\s*\{\s*file\s*:\s*["']([^"']+)["']/.exec(acik) || /(https?:\/\/[^"'\s]+streamruby[^"'\s]*?\.m3u8[^"'\s]*)/.exec(acik) || [])[1];
  if (!akis) return [];
  const altyazi = [...html.matchAll(/["']?file["']?\s*:\s*["'](https?:\/\/[^"']+\.vtt)["']/g)].map(m => ({ label: 'Türkçe', file: m[1].replace(/\\\//g, '/') }));
  return [baglanti(akis, ad, { referer: 'https://' + h + '/', subtitles: altyazi })];
}

const bekle = ms => new Promise(r => setTimeout(r, ms));

// Site hızlı ardışık isteklerde 429 döndürüyor: embed adreslerini sırayla, kısa aralıkla al; çözmeyi paralel yap.
async function alternatifler(bid, dil, etiket) {
  const j = jsonDene((await istek('/ajax/dataAlternatif22.asp', { form: { bid, dil }, headers: XHR })).body);
  if (!j || j.status !== 'success' || !Array.isArray(j.data)) return [];
  const isler = [];
  for (const v of j.data) {
    const ad = etiket + ' - ' + (v.baslik || 'Kaynak');
    let govde = '';
    for (let deneme = 0; deneme < 2; deneme++) {
      const r = await istek('/ajax/dataEmbed22.asp', { form: { id: String(v.id) }, headers: XHR }).catch(() => null);
      if (r && r.status === 200) { govde = r.body; break; }
      await bekle(900);
    }
    await bekle(250);
    const src = ozn(ilk(govde, 'iframe'), 'src');
    if (!src || /recaptcha/i.test(src)) continue; // site bu kaynak için doğrulama istiyor
    const iframe = tam(src);
    console.debug('kaynak', ad, iframe);
    isler.push((async () => {
      if (iframe.includes('/e/')) {
        const b = await byse(iframe, ad).catch(() => []);
        if (b.length) return b;
      }
      if (RUBY.some(x => iframe.includes(x))) {
        const r = await streamRuby(iframe, ad).catch(() => []);
        if (r.length) return r;
      }
      return genelCozucu(iframe, SITE + '/', ad);
    })());
  }
  return birlestir(await Promise.allSettled(isler));
}

globalThis.extension = {
  async home() {
    return vitrin([
      ['Son Eklenenler', '/diziler.asp?siralama_tipi=id&s='],
      ['Yerli Diziler', '/diziler.asp?kat=2&s='],
      ['Yabancı Diziler', '/diziler.asp?kat=1&s='],
      ['Mini Diziler', '/diziler.asp?siralama_tipi=id&tur=mini&s='],
      ['Asya Dizileri', '/diziler.asp?kat=3&s='],
      ['Animasyonlar', '/diziler.asp?kat=4&s='],
      ['Animeler', '/diziler.asp?kat=5&s='],
      ['Belgeseller', '/diziler.asp?kat=6&s='],
    ], async adres => kartlar(await metin(adres + '1')));
  },

  async search(q) {
    try {
      const j = jsonDene((await istek('/ajax/arama.asp', { form: { q }, headers: XHR })).body);
      const sonuc = [];
      for (const g of Object.values((j && j.results) || {})) {
        for (const s of (g && g.results) || []) {
          if (!s.url || !s.url.includes('/diziler/')) continue;
          const ad = String(s.title || '').replace(YIL_SONU, '').trim();
          if (ad) sonuc.push({ id: yol(s.url), title: ad, type: 'series', poster: tam(s.image) });
        }
      }
      if (sonuc.length) return tekil(sonuc, x => x.id);
    } catch (_) { /* sayfa aramasına düş */ }
    return kartlar(await metin('/diziler.asp?adi=' + encodeURIComponent(q)));
  },

  async details(item) {
    const html = await metin(item.id);
    const uc = item.id.split('?')[0].split('/').filter(Boolean).pop();
    const bolumHtml = await metin('/bolumler/' + uc).catch(() => '');
    const bolumler = [];
    // Satırlar tablo dışına çıkınca HTML ayrıştırıcısı <td>'leri atar; bu yüzden her satırı tabloya sarıyoruz.
    for (const tr of sec(bolumHtml, 'table.unstackable tbody tr')) {
      const satir = '<table><tbody><tr>' + tr.html + '</tr></tbody></table>';
      const a = ilk(satir, 'td:nth-of-type(4) a') || ilk(satir, 'td:nth-of-type(3) a');
      const ad = yazi(satir, 'td:nth-of-type(4) a');
      if (!a || !ad) continue;
      bolumler.push({
        id: yol(ozn(a, 'href')), title: ad,
        season: sayi(yazi(satir, 'td:nth-of-type(2)')) || 1,
        episode_num: sayi(yazi(satir, 'td:nth-of-type(3)')),
      });
    }
    const resim = ilk(html, 'div.image img');
    return {
      title: yazi(html, 'div.header') || yazi(html, 'h1') || ozn(ilk(html, "[property='og:title']"), 'content') || item.title,
      type: 'series',
      poster: gorsel(resim) || tam(ozn(ilk(html, "[property='og:image']"), 'content')) || item.poster,
      year: sayi(yazi(html, 'div.extra span').split('-')[0]) || yil(yazi(html, 'div.extra.content')),
      description: yazi(html, 'span#tartismayorum-konu'),
      genres: sec(html, "div.labels a[href*='tur']").map(a => coz(a.text).trim()).filter(Boolean),
      episodes: tekil(bolumler, b => b.id).sort((a, b) => a.season - b.season || a.episode_num - b.episode_num),
    };
  },

  async links(item, bolum) {
    const html = await metin(bolum ? bolum.id : item.id);
    const bid = ozn(ilk(html, 'div#dilsec'), 'data-id');
    if (!bid) return [];
    const altyazi = await alternatifler(bid, '1', 'Altyazı').catch(() => []);
    const dublaj = await alternatifler(bid, '0', 'Dublaj').catch(() => []);
    return birlestir([altyazi, dublaj]);
  },
};
