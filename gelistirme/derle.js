#!/usr/bin/env node
// Eklentileri derler: kaynak/_ortak/*.js + kaynak/<id>.js → <id>/main.js, <id>/manifest.json
// ve depo kökündeki zimbabwe.json. Kullanım: node gelistirme/derle.js
const fs = require('fs');
const path = require('path');

const KOK = path.join(__dirname, '..');
const KAYNAK = path.join(KOK, 'kaynak');
const ayar = JSON.parse(fs.readFileSync(path.join(KAYNAK, 'eklentiler.json'), 'utf8'));

const ortak = ad => fs.readFileSync(path.join(KAYNAK, '_ortak', ad + '.js'), 'utf8');
const depo = { name: ayar.name, description: ayar.description, plugins: [] };

for (const e of ayar.plugins) {
  const kaynakAdi = e.source || e.id;
  if (!fs.existsSync(path.join(KAYNAK, kaynakAdi + '.js'))) { console.log(`- ${e.id} atlandı (kaynak yok)`); continue; }
  const manifest = {
    id: e.id,
    name: e.name,
    version: e.version,
    description: e.description,
    author: ayar.author,
    language: 'tr',
    iconUrl: e.iconUrl || `https://www.google.com/s2/favicons?domain=${new URL(e.baseUrl).hostname}&sz=128`,
    baseUrl: e.baseUrl,
    supportedTypes: e.supportedTypes,
    config: { script: 'main.js' },
    apiVersion: 3,
    streamLinks: true,
    posterShape: e.posterShape || 'poster',
    test: e.test || { search: e.testArama || 'a' },
    cache: Object.assign({ home: 900, search: 600, details: 21600 }, e.cache || {}),
  };
  const parcalar = ['temel', ...(e.libs || [])].map(l => `// ===== _ortak/${l}.js =====\n` + ortak(l));
  const kod = [
    `// ${e.name} — Vanta eklentisi (sürüm ${e.version})`,
    `// Bu dosya gelistirme/derle.js ile üretildi; düzenlemeyi kaynak/${kaynakAdi}.js üzerinde yapın.`,
    `(() => {`,
    `'use strict';`,
    `const VARSAYILAN_TABAN = ${JSON.stringify(e.baseUrl)};`,
    `const ALAN_KESIF = ${JSON.stringify(e.kesif || {})};`,
    `const ALANLAR_ADRESI = ${JSON.stringify(ayar.domainsUrl || '')};`,
    ...parcalar,
    `// ===== ${kaynakAdi}.js =====`,
    fs.readFileSync(path.join(KAYNAK, kaynakAdi + '.js'), 'utf8'),
    `// ===== _ortak/cekirdek.js =====`,
    ortak('cekirdek'),
    `})();`,
    '',
  ].join('\n');
  const dir = path.join(KOK, e.id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'main.js'), kod);
  manifest.sha256 = require('crypto').createHash('sha256').update(fs.readFileSync(path.join(dir, 'main.js'))).digest('hex');
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  depo.plugins.push(Object.assign({}, manifest, { config: { script: `${e.id}/main.js` } }));
  console.log(`✔ ${e.id}  (${(kod.length / 1024).toFixed(1)} KB)`);
}
fs.writeFileSync(path.join(KOK, 'zimbabwe.json'), JSON.stringify(depo, null, 2) + '\n');
// Alan adı listesi: uygulama bunu okuyup manifest.baseUrl'i ezer; site taşınınca yalnız bu dosya güncellenir.
// alanlar.json elle (ya da otomatik kontrolle) güncellenen ana adres listesidir: mevcut kayıtlar korunur,
// yalnız yeni eklentiler eklenir. Bir sitenin adresi değişince sadece bu dosyadaki satırı değiştirmek yeter.
let eskiAlanlar = {};
try { eskiAlanlar = JSON.parse(fs.readFileSync(path.join(KOK, 'alanlar.json'), 'utf8')).domains || {}; } catch (_) {}
const alanlar = { updated: new Date().toISOString().slice(0, 10), domains: Object.fromEntries(depo.plugins.map(p => [p.id, eskiAlanlar[p.id] || p.baseUrl])) };
fs.writeFileSync(path.join(KOK, 'alanlar.json'), JSON.stringify(alanlar, null, 2) + '\n');
console.log('✔ alanlar.json');
console.log(`✔ zimbabwe.json (${depo.plugins.length} eklenti)`);
