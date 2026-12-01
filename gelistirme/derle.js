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
  };
  const parcalar = ['temel', ...(e.libs || [])].map(l => `// ===== _ortak/${l}.js =====\n` + ortak(l));
  const kod = [
    `// ${e.name} — Zimbabwe Player eklentisi (sürüm ${e.version})`,
    `// Bu dosya gelistirme/derle.js ile üretildi; düzenlemeyi kaynak/${kaynakAdi}.js üzerinde yapın.`,
    `(() => {`,
    `'use strict';`,
    ...parcalar,
    `// ===== ${kaynakAdi}.js =====`,
    fs.readFileSync(path.join(KAYNAK, kaynakAdi + '.js'), 'utf8'),
    `})();`,
    '',
  ].join('\n');
  const dir = path.join(KOK, e.id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'main.js'), kod);
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  depo.plugins.push(Object.assign({}, manifest, { config: { script: `${e.id}/main.js` } }));
  console.log(`✔ ${e.id}  (${(kod.length / 1024).toFixed(1)} KB)`);
}
fs.writeFileSync(path.join(KOK, 'zimbabwe.json'), JSON.stringify(depo, null, 2) + '\n');
console.log(`✔ zimbabwe.json (${depo.plugins.length} eklenti)`);
