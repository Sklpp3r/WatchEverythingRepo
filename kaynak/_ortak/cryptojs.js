// ---- CryptoJS uyumlu AES çözme ({"ct","iv","s"} JSON'u, OpenSSL EVP_BytesToKey/MD5) ------------
const hexBayt = h => { let o = ''; for (let i = 0; i + 1 < h.length; i += 2) o += String.fromCharCode(parseInt(h.substr(i, 2), 16)); return o; };
/** Parola (UTF-8) ve tuzdan 32 bayt anahtar + 16 bayt IV türetir. */
function evpAnahtar(parola, tuz) {
  const p = unescape(encodeURIComponent(parola));
  let sonuc = '', onceki = '';
  while (sonuc.length < 48) { onceki = md5Bayt(onceki + p + tuz); sonuc += onceki; }
  return { anahtar: sonuc.slice(0, 32), iv: sonuc.slice(32, 48) };
}
/** CryptoJS.AES.decrypt(JSON.stringify({ct, iv, s}), parola) karşılığı. */
async function cryptoJsCoz(veri, parola) {
  const v = typeof veri === 'string' ? JSON.parse(veri) : veri;
  const { anahtar, iv } = evpAnahtar(parola, hexBayt(v.s || ''));
  const ivB = v.iv && /^[0-9a-f]{32}$/i.test(v.iv) ? hexBayt(v.iv) : iv;
  return host.aesCbcDecryptRaw({ payload: v.ct, key: btoa(anahtar), iv: btoa(ivB) });
}
