#!/usr/bin/env node
// Eklenti sitelerinin adreslerini kontrol eder; taşınan/kapanan siteler için yeni adresi bulur ve
// ana adres listesini (alanlar.json) günceller. Kullanım: node gelistirme/alan-kontrol.js  (sonra commit + push)
const fs = require('fs');
const path = require('path');

const KOK = path.join(__dirname, '..');
const DOSYA = path.join(KOK, 'kaynak', 'eklentiler.json');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const UZANTILAR = ['com', 'net', 'org', 'tv', 'co', 'to', 'nl', 'biz', 'pro', 'life', 'cc', 'la', 'one', 'xyz', 'site', 'live', 'info', 'me', 'now', 'top'];
const PARK = /domain (?:is )?for sale|alan ad[ıi] sat[ıi]l[ıi]k|parkingcrew|sedoparking|bodis\.com|afternic|hugedomains|dan\.com\/buy|domain parking|this domain may be for sale/i;
const anahtar = u => { try { return new URL(u).hostname.replace(/^www\./, '').split('.')[0].replace(/\d+$/, '').toLowerCase(); } catch (_) { return ''; } };

async function getir(url, yonlendir = 'follow') {
  const ac = new AbortController();
  const z = setTimeout(() => ac.abort(), 15000);
  try {
    const r = await fetch(url, { redirect: yonlendir, signal: ac.signal, headers: { 'User-Agent': UA, 'Accept-Language': 'tr-TR,tr;q=0.9' } });
    return { status: r.status, url: r.url || url, location: r.headers.get('location') || '', body: yonlendir === 'manual' ? '' : await r.text() };
  } finally { clearTimeout(z); }
}
// Canlı mı? Canlıysa son (yönlendirilmiş) kökü döndürür.
async function dogrula(origin, beklenen) {
  try {
    const r = await getir(origin + '/');
    const son = new URL(r.url).origin;
    if (anahtar(son) !== beklenen) return '';
    if ((r.status === 403 || r.status === 503) && /Just a moment|cf-chl|challenge-platform|cf_chl_opt/i.test(r.body)) return son;
    if (r.status >= 400 || PARK.test(r.body)) return '';
    return new RegExp(beklenen, 'i').test(r.body) ? son : '';
  } catch (_) { return ''; }
}
async function kesfet(e) {
  const simdi = new URL(e.baseUrl);
  const k = anahtar(e.baseUrl);
  const adaylar = [];
  for (const g of (e.kesif && e.kesif.giris) || []) {
    try {
      const r = await getir(g, 'manual');
      let ham = r.location;
      try { ham = decodeURIComponent(r.location); } catch (_) {}
      for (const m of ham.matchAll(/https?:\/\/((?:www\.)?[a-z0-9-]+\.[a-z]{2,10})\b/gi)) if (anahtar('https://' + m[1]) === k) adaylar.push('https://' + m[1]);
      const no = (new RegExp(k + '[\\s+%20]*(\\d{2,5})', 'i').exec(ham) || [])[1];
      if (no && /\d(?=\.[^.]+$)/.test(simdi.hostname)) adaylar.push(simdi.protocol + '//' + simdi.hostname.replace(/\d+(?=\.[^.]+$)/, no));
    } catch (_) {}
  }
  const nm = /^(.*?)(\d+)(\.[^.]+)$/.exec(simdi.hostname);
  if (nm) for (let i = 1; i <= 8; i++) adaylar.push(simdi.protocol + '//' + nm[1] + (+nm[2] + i) + nm[3]);
  const govde = simdi.hostname.replace(/\.[^.]+$/, '');
  for (const u of (e.kesif && e.kesif.uzantilar) || UZANTILAR) adaylar.push(simdi.protocol + '//' + govde + '.' + u);
  for (const a of [...new Set(adaylar)].filter(x => x !== simdi.origin)) {
    const s = await dogrula(a, k);
    if (s) return s;
  }
  return '';
}

(async () => {
  const ayar = JSON.parse(fs.readFileSync(DOSYA, 'utf8'));
  let degisti = false;
  const ALANLAR = path.join(KOK, 'alanlar.json');
  const alanlar = JSON.parse(fs.readFileSync(ALANLAR, 'utf8'));
  for (const e of ayar.plugins) {
    e.baseUrl = (alanlar.domains && alanlar.domains[e.id]) || e.baseUrl;
    const k = anahtar(e.baseUrl);
    let yeni = await dogrula(e.baseUrl.replace(/\/+$/, ''), k);
    if (!yeni) yeni = await kesfet(e);
    if (!yeni) { console.log(`✘ ${e.id}: ${e.baseUrl} açılmıyor, yeni adres bulunamadı`); continue; }
    if (yeni !== e.baseUrl.replace(/\/+$/, '')) {
      console.log(`↻ ${e.id}: ${e.baseUrl} → ${yeni}`);
      alanlar.domains[e.id] = yeni;
      degisti = true;
    } else console.log(`✔ ${e.id}: ${e.baseUrl}`);
  }
  if (!degisti) return console.log('Değişiklik yok.');
  alanlar.updated = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(ALANLAR, JSON.stringify(alanlar, null, 2) + '\n');
  console.log('✔ alanlar.json güncellendi; commit + push yapın.');
})();
