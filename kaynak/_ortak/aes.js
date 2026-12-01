// ---- Saf JS AES şifreleme bloğu + AES-GCM çözme (uygulama yalnızca AES-CBC sunuyor) ----------------
const AES_S = (() => {
  const s = new Uint8Array(256);
  let p = 1, q = 1;
  do {
    p = (p ^ (p << 1) ^ (p & 0x80 ? 0x1b : 0)) & 0xff;
    q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 0xff;
    if (q & 0x80) q ^= 0x09;
    const r = (x, n) => ((x << n) | (x >> (8 - n))) & 0xff;
    s[p] = q ^ r(q, 1) ^ r(q, 2) ^ r(q, 3) ^ r(q, 4) ^ 0x63;
  } while (p !== 1);
  s[0] = 0x63;
  return s;
})();
const aesXt = b => ((b << 1) ^ (b & 0x80 ? 0x1b : 0)) & 0xff;

function aesAnahtarGenislet(key) {
  const Nk = key.length / 4, Nr = Nk + 6, w = new Uint8Array(16 * (Nr + 1));
  w.set(key);
  let rcon = 1;
  for (let i = Nk; i < 4 * (Nr + 1); i++) {
    let t = [w[(i - 1) * 4], w[(i - 1) * 4 + 1], w[(i - 1) * 4 + 2], w[(i - 1) * 4 + 3]];
    if (i % Nk === 0) { t = [AES_S[t[1]] ^ rcon, AES_S[t[2]], AES_S[t[3]], AES_S[t[0]]]; rcon = aesXt(rcon); }
    else if (Nk > 6 && i % Nk === 4) t = t.map(b => AES_S[b]);
    for (let j = 0; j < 4; j++) w[i * 4 + j] = w[(i - Nk) * 4 + j] ^ t[j];
  }
  return { w, Nr };
}

function aesBlokSifrele(k, girdi) {
  let s = new Uint8Array(16);
  for (let i = 0; i < 16; i++) s[i] = girdi[i] ^ k.w[i];
  for (let tur = 1; tur <= k.Nr; tur++) {
    const t = new Uint8Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) t[r + 4 * c] = AES_S[s[r + 4 * ((c + r) % 4)]];
    if (tur !== k.Nr) {
      for (let c = 0; c < 4; c++) {
        const a0 = t[4 * c], a1 = t[4 * c + 1], a2 = t[4 * c + 2], a3 = t[4 * c + 3];
        t[4 * c] = aesXt(a0) ^ aesXt(a1) ^ a1 ^ a2 ^ a3;
        t[4 * c + 1] = a0 ^ aesXt(a1) ^ aesXt(a2) ^ a2 ^ a3;
        t[4 * c + 2] = a0 ^ a1 ^ aesXt(a2) ^ aesXt(a3) ^ a3;
        t[4 * c + 3] = aesXt(a0) ^ a0 ^ a1 ^ a2 ^ aesXt(a3);
      }
    }
    for (let i = 0; i < 16; i++) t[i] ^= k.w[tur * 16 + i];
    s = t;
  }
  return s;
}

const baytDizi = latin1 => { const u = new Uint8Array(latin1.length); for (let i = 0; i < latin1.length; i++) u[i] = latin1.charCodeAt(i) & 255; return u; };
const b64Bayt = s => baytDizi(atob(String(s)));
const utf8Coz = u => { let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); try { return decodeURIComponent(escape(s)); } catch (_) { return s; } };

/** AES-GCM çözme (12 baytlık IV; şifreli metnin sonundaki 16 baytlık etiket doğrulanmadan atılır). */
function aesGcmCoz(anahtar, iv, veri) {
  if (iv.length !== 12) throw new Error('AES-GCM: IV 12 bayt olmalı');
  const k = aesAnahtarGenislet(anahtar);
  const govde = veri.subarray(0, veri.length - 16);
  const sayac = new Uint8Array(16);
  sayac.set(iv);
  let n = 2; // J0 = IV||1, ilk veri bloğu inc32(J0)
  const out = new Uint8Array(govde.length);
  for (let i = 0; i < govde.length; i += 16, n++) {
    sayac[12] = (n >>> 24) & 255; sayac[13] = (n >>> 16) & 255; sayac[14] = (n >>> 8) & 255; sayac[15] = n & 255;
    const ak = aesBlokSifrele(k, sayac);
    for (let j = 0; j < 16 && i + j < govde.length; j++) out[i + j] = govde[i + j] ^ ak[j];
  }
  return out;
}
