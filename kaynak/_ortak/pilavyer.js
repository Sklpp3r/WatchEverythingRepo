// ---- Pilavyer oynatıcısı (pilavyerplay.top) ------------------------------------------------
async function pilavyer(sayfa, referer, kaynak) {
  const html = await metin(sayfa, { referer });
  const kok = new URL(sayfa).origin + '/';
  const m = /window\.__PLAYER__\s*=\s*(\{[\s\S]*?\})\s*;\s*<\/script>/.exec(html);
  const v = m && jsonDene(m[1]);
  if (v && v.stream) {
    const altyazi = (v.subs || []).filter(s => s && s.src).map(s => ({ label: s.label || s.lang || 'Türkçe', file: tam(s.src, sayfa) }));
    return [baglanti(v.stream, kaynak || 'Pilavyer', { referer: kok, subtitles: altyazi })];
  }
  const s = /https?:\/\/(?:[\w.-]+\.)?pilavyerplay\.[a-z]+\/api\/stream\.php\?[^"'\s<]+/.exec(html);
  if (s) return [baglanti(kacisiCoz(s[0]).replace(/&amp;/g, '&'), kaynak || 'Pilavyer', { referer: kok })];
  return [];
}
