// ---- "eval(function(p,a,c,k,e,d)...)" (Dean Edwards packer) açıcı ----------------------------
const PAKET_RAKAM = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
function paketAc(kaynak) {
  let metin = String(kaynak || '');
  const re = /\}\s*\(\s*'((?:\\.|[^'\\])*)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'((?:\\.|[^'\\])*)'\.split\('\|'\)/g;
  for (let tur = 0; tur < 4; tur++) {
    let degisti = false;
    metin = metin.replace(re, (butun, govde, tabanS, sayiS, anahtarS) => {
      const taban = +tabanS, adet = +sayiS, anahtar = anahtarS.split('|');
      if (taban < 2 || taban > 62 || adet > 100000) return butun;
      degisti = true;
      const g = govde.replace(/\\'/g, "'").replace(/\\\\/g, '\\');
      return '}(' + g.replace(/\b\w+\b/g, kelime => {
        let n = 0;
        for (const ch of kelime) {
          const d = PAKET_RAKAM.indexOf(ch);
          if (d < 0 || d >= taban) return kelime;
          n = n * taban + d;
        }
        return n < adet && anahtar[n] ? anahtar[n] : kelime;
      });
    });
    if (!degisti) break;
  }
  return metin;
}
/** "\x68\x74..." ya da "6874..." biçimindeki onaltılık metni UTF-8 metne çevirir. */
function hexCoz(s) {
  const temiz = String(s || '').replace(/\\x/g, '');
  if (!/^[0-9a-fA-F]*$/.test(temiz) || temiz.length % 2) return '';
  let bayt = '';
  for (let i = 0; i < temiz.length; i += 2) bayt += String.fromCharCode(parseInt(temiz.slice(i, i + 2), 16));
  try { return decodeURIComponent(escape(bayt)); } catch (_) { return bayt; }
}
