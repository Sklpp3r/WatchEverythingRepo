// ---- MD5 (bayt dizgesi → bayt dizgesi) ----------------------------------------------------
function md5Bayt(girdi) {
  const s = String(girdi);
  const K = [], S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0;
  const n = s.length;
  const blokSayisi = ((n + 8) >>> 6) + 1;
  const M = new Array(blokSayisi * 16).fill(0);
  for (let i = 0; i < n; i++) M[i >> 2] |= (s.charCodeAt(i) & 255) << ((i % 4) * 8);
  M[n >> 2] |= 0x80 << ((n % 4) * 8);
  M[blokSayisi * 16 - 2] = (n * 8) >>> 0;
  M[blokSayisi * 16 - 1] = Math.floor(n / 536870912) >>> 0;
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  for (let b = 0; b < blokSayisi; b++) {
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      const tmp = D;
      D = C; C = B;
      const x = (A + F + K[i] + M[b * 16 + g]) | 0;
      B = (B + ((x << S[i]) | (x >>> (32 - S[i])))) | 0;
      A = tmp;
    }
    a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
  }
  let out = '';
  for (const v of [a0, b0, c0, d0]) for (let i = 0; i < 4; i++) out += String.fromCharCode((v >>> (i * 8)) & 255);
  return out;
}
