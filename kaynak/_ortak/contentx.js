// ---- ContentX ailesi (contentx.me, hotlinger, playru, pichive ve four.* alt alan adları) -----------
const CONTENTX = /(?:^|\.)(contentx\.me|hotlinger\.com|playru\.net|pichive\.online|dplayer82\.site|four\.[a-z0-9-]+\.[a-z]+)$/i;
const contentxMi = u => CONTENTX.test(sadeHost(u));
const trKarakter = s => kacisiCoz(s);

async function contentx(url, referer, kaynak) {
  const ad = kaynak || 'ContentX';
  const html = await metin(url, { referer });
  const kok = new URL(url).origin;
  const anahtar = (/window\.openPlayer\('([^']+)'/.exec(html) || [])[1];
  if (!anahtar) return [];
  const altyazi = [];
  const gorulen = new Set();
  for (const m of html.matchAll(/"file":"([^"]+)","label":"([^"]+)"/g)) {
    if (gorulen.has(m[1])) continue;
    gorulen.add(m[1]);
    altyazi.push({ label: trKarakter(m[2]), file: tam(m[1].replace(/\\/g, ''), kok + '/') });
  }
  const kaynakAl = async (v, etiket) => {
    const t = await metin(kok + '/source2.php?v=' + v, { referer });
    const f = (/file":"([^"]+)/.exec(t) || [])[1];
    return f ? baglanti(f.replace(/\\/g, ''), etiket, { referer: url, subtitles: altyazi }) : null;
  };
  const isler = [kaynakAl(anahtar, ad)];
  const dublaj = (/,"([^']+)","Türkçe/.exec(html) || [])[1];
  if (dublaj) isler.push(kaynakAl(dublaj, ad + ' Türkçe Dublaj'));
  return (await Promise.allSettled(isler)).filter(r => r.status === 'fulfilled' && r.value).map(r => r.value);
}
