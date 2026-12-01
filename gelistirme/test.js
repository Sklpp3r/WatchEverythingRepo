#!/usr/bin/env node
// Zimbabwe eklenti test aracı. Uygulamadaki QuickJS motorunun host API'sini (prelude.js +
// __native_* işlevleri) Node üzerinde taklit eder; eklentiyi uygulamaya kurmadan dener.
//
// Kullanım:
//   node gelistirme/test.js <eklenti-klasörü> [home | search <sorgu> | zincir [sorgu]]
//   zincir: home (ya da arama) → ilk içeriğin details'i → ilk bölüm/filmin links'i
//
// Gerekenler: Node 18+, `npm i cheerio` (HTML seçici için).

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
let cheerio;
try { cheerio = require('cheerio'); } catch (_) { cheerio = require(process.env.CHEERIO || 'cheerio'); }

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const PRELUDE = process.env.PRELUDE || path.join(__dirname, '..', '..', 'src', 'core', 'plugin', 'prelude.js');

function headerPairs(o) { return Object.entries(o || {}).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]); }
function merge(a, b) { const out = [...a]; for (const [k, v] of b) { for (let i = out.length - 1; i >= 0; i--) if (out[i][0].toLowerCase() === k.toLowerCase()) out.splice(i, 1); out.push([k, v]); } return out; }

class Jar {
  constructor() { this.c = new Map(); }
  store(url, setCookies) {
    const host = new URL(url).hostname;
    for (const sc of setCookies) {
      const [pair, ...attrs] = sc.split(';');
      const i = pair.indexOf('=');
      if (i < 0) continue;
      let domain = host;
      for (const a of attrs) { const m = /^\s*domain=\.?(.+)$/i.exec(a); if (m) domain = m[1].toLowerCase(); }
      this.c.set(domain + '|' + pair.slice(0, i).trim(), { domain, name: pair.slice(0, i).trim(), value: pair.slice(i + 1).trim() });
    }
  }
  header(url) {
    const host = new URL(url).hostname;
    const v = [...this.c.values()].filter(c => host === c.domain || host.endsWith('.' + c.domain)).map(c => c.name + '=' + c.value);
    return v.length ? v.join('; ') : null;
  }
}

async function doRequest(manifest, jar, args) {
  const raw = String(args.url || '').trim();
  if (!raw) throw new Error('request: url boş');
  let url = new URL(raw, manifest.baseUrl || undefined).href;
  let method = String(args.method || 'GET').toUpperCase();
  const follow = args.followRedirects !== false;
  const useCookies = args.cookies !== false;
  const headers = merge(merge([['User-Agent', UA]], headerPairs(manifest.headers)), headerPairs(args.headers));
  let body = args.body == null ? undefined : (typeof args.body === 'string' ? args.body : JSON.stringify(args.body));
  const t0 = Date.now();
  for (let hop = 0; hop < 25; hop++) {
    const h = {};
    for (const [k, v] of headers) if (!/^(content-length|host)$/i.test(k)) h[k] = v;
    const ck = useCookies && jar.header(url);
    if (ck) h.Cookie = ck;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 25000);
    let res;
    try { res = await fetch(url, { method, headers: h, body, redirect: 'manual', signal: ctl.signal }); }
    catch (e) { clearTimeout(timer); throw new Error('İstek başarısız: ' + (e.cause && e.cause.message || e.message)); }
    if (useCookies) jar.store(url, res.headers.getSetCookie ? res.headers.getSetCookie() : []);
    const loc = res.headers.get('location');
    if (follow && res.status >= 300 && res.status < 400 && loc) {
      clearTimeout(timer);
      url = new URL(loc, url).href;
      if ([301, 302, 303].includes(res.status) && method !== 'GET' && method !== 'HEAD') { method = 'GET'; body = undefined; }
      continue;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    clearTimeout(timer);
    const hdrs = {};
    res.headers.forEach((v, k) => { hdrs[k] = v; });
    if (res.headers.getSetCookie) { const sc = res.headers.getSetCookie(); if (sc.length) hdrs['set-cookie'] = sc.join('\n'); }
    if (process.env.HTTP_LOG) console.error(`  [HTTP] ${method} ${url} → ${res.status} (${Date.now() - t0} ms, ${buf.length} B)`);
    return { status: res.status, body: buf.toString('utf8'), headers: hdrs, url };
  }
  throw new Error('Çok fazla yönlendirme');
}

function b64(s) { return Buffer.from(String(s).replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/'), 'base64'); }
function aesRaw(payload, key, iv) {
  const k = b64(key), v = b64(iv), d = b64(payload);
  if (v.length !== 16) throw new Error('Geçersiz AES IV');
  if (!d.length || d.length % 16) throw new Error('Geçersiz AES şifreli metni');
  const alg = { 16: 'aes-128-cbc', 24: 'aes-192-cbc', 32: 'aes-256-cbc' }[k.length];
  if (!alg) throw new Error('Geçersiz AES anahtarı');
  const dc = crypto.createDecipheriv(alg, k, v); dc.setAutoPadding(false);
  const out = Buffer.concat([dc.update(d), dc.final()]);
  const pad = out[out.length - 1];
  if (!pad || pad > 16 || pad > out.length || !out.subarray(out.length - pad).every(b => b === pad)) throw new Error('Geçersiz AES dolgusu');
  return out.subarray(0, out.length - pad).toString('utf8');
}
function callSync(method, a) {
  switch (method) {
    case 'aesCbcDecryptRaw': return aesRaw(a.payload || '', a.key || '', a.iv || '');
    case 'aesCbcDecrypt': {
      const key = Buffer.alloc(16); Buffer.from(String(a.key || '')).copy(key, 0, 0, 16);
      const [data, iv] = String(a.payload || '').trim().split(/:(.*)/s);
      return aesRaw(data, key.toString('base64'), (iv && iv.trim()) || key.toString('base64'));
    }
    case 'pbkdf2': {
      const salt = a.saltEncoding === 'base64' ? b64(a.salt) : a.saltEncoding === 'hex' ? Buffer.from(a.salt, 'hex') : Buffer.from(a.salt || '');
      const hash = String(a.hash || 'SHA512').toUpperCase().replace('-', '') === 'SHA256' ? 'sha256' : 'sha512';
      return crypto.pbkdf2Sync(a.password || '', salt, a.iterations || 1000, a.keyLength || 32, hash).toString('base64');
    }
    case 'randomToken': { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'; let s = ''; for (let i = 0; i < (a.length || 16); i++) s += A[crypto.randomInt(A.length)]; return s; }
  }
  return undefined;
}

function select(html, css) {
  let $;
  try { $ = cheerio.load(html); } catch (_) { return '[]'; }
  let els;
  try { els = $(css); } catch (_) { return '[]'; }
  const out = [];
  els.slice(0, 2000).each((_, el) => {
    out.push({ text: $(el).text().split(/\s+/).filter(Boolean).join(' '), html: $(el).html() || '', attrs: Object.assign({}, el.attribs || {}) });
  });
  return JSON.stringify(out);
}

function urlParse(input, base) {
  try {
    const u = base == null ? new URL(input) : new URL(input, base);
    return JSON.stringify({ href: u.href, protocol: u.protocol, host: u.host, hostname: u.hostname, port: u.port, origin: u.origin, pathname: u.pathname, search: u.search, hash: u.hash, username: u.username, password: u.password });
  } catch (_) { return '{"error":true}'; }
}

function load(dir) {
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8').replace(/^﻿/, ''));
  const script = fs.readFileSync(path.join(dir, 'main.js'), 'utf8');
  const jar = new Jar();
  const pending = new Map();
  let callSeq = 0;
  const ctx = vm.createContext({});
  Object.assign(ctx, {
    __manifest_json: JSON.stringify(manifest),
    __native_log: (lv, t) => { if (lv !== 'DEBUG' || process.env.DEBUG) console.error(`  [${lv}] ${t}`); },
    __url_parse: urlParse,
    __native_select: select,
    __native_timer: (id, ms) => setTimeout(() => ctx.__fire_timer(id), ms),
    __native_done: (id, ok, payload) => { const p = pending.get(id); if (!p) return; pending.delete(id); ok ? p[0](JSON.parse(payload)) : p[1](new Error(payload)); },
    __native_call: (id, method, argsJson) => {
      const args = JSON.parse(argsJson);
      setImmediate(async () => {
        try {
          if (method === 'request') return ctx.__resolve(id, true, JSON.stringify(await doRequest(manifest, jar, args)));
          if (method === 'clearCookies') { jar.c.clear(); return ctx.__resolve(id, true, 'null'); }
          const r = callSync(method, args);
          if (r === undefined) throw new Error('Bilinmeyen host yöntemi: ' + method);
          ctx.__resolve(id, true, JSON.stringify(r));
        } catch (e) { ctx.__resolve(id, false, e.message); }
      });
    },
  });
  vm.runInContext(fs.readFileSync(PRELUDE, 'utf8'), ctx, { filename: 'prelude.js' });
  vm.runInContext(script, ctx, { filename: path.join(dir, 'main.js') });
  const ok = vm.runInContext("(() => { const e = globalThis.extension; return !!e && ['home','search','details','links'].every(k => typeof e[k] === 'function'); })()", ctx);
  if (!ok) throw new Error('Eklenti home/search/details/links tanımlamıyor');
  const call = (method, args) => new Promise((res, rej) => {
    const id = ++callSeq;
    const t = setTimeout(() => { pending.delete(id); rej(new Error('zaman aşımı (60 sn)')); }, 60000);
    pending.set(id, [v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); }]);
    ctx.__invoke(id, method, JSON.stringify(args));
  });
  return { manifest, call };
}

const kisa = (v, n = 300) => { const s = JSON.stringify(v); return s.length > n ? s.slice(0, n) + '…' : s; };

async function main() {
  const [dir, cmd = 'zincir', ...rest] = process.argv.slice(2);
  if (!dir) { console.log('Kullanım: node test.js <eklenti-klasörü> [home | search <sorgu> | zincir [sorgu] | detay <id> [tür]]'); process.exit(1); }
  const p = load(path.resolve(dir));
  const t = Date.now();
  const zaman = () => `${Date.now() - t} ms`;
  let fail = false;
  const step = async (name, fn) => {
    const t0 = Date.now();
    try { const r = await fn(); console.log(`✔ ${name} (${Date.now() - t0} ms)`); return r; }
    catch (e) { fail = true; console.log(`✘ ${name}: ${String(e.message).split('\n')[0]}`); return null; }
  };
  console.log(`== ${p.manifest.name} (${p.manifest.id}) ${p.manifest.baseUrl}`);
  let items = [];
  if (cmd === 'home' || (cmd === 'zincir' && !rest.length)) {
    const h = await step('home', () => p.call('home', []));
    if (h) {
      const secs = Array.isArray(h) && h.length && h[0].items ? h : [{ title: '(düz liste)', items: h }];
      for (const s of secs) console.log(`   • ${s.title}: ${s.items.length} içerik  örn: ${kisa(s.items[0], 220)}`);
      items = secs.flatMap(s => s.items);
    }
  }
  if (cmd === 'search' || (cmd === 'zincir' && rest.length)) {
    const q = rest.join(' ');
    const r = await step(`search "${q}"`, () => p.call('search', [q]));
    if (r) { console.log(`   ${r.length} sonuç  örn: ${kisa(r[0], 220)}`); items = r; }
  }
  if (cmd === 'detay') { items = [{ id: rest[0], title: rest[0], type: rest[1] || '' }]; }
  if ((cmd === 'zincir' || cmd === 'detay') && items.length) {
    const it = items[Number(process.env.SIRA || 0)] || items[0];
    const d = await step(`details "${it.title}"`, () => p.call('details', [it]));
    if (d) {
      console.log(`   başlık=${d.title} tür=${d.type} yıl=${d.year || ''} puan=${d.rating || ''} türler=${kisa(d.genres, 80)} afiş=${(d.poster || '').slice(0, 80)}`);
      console.log(`   açıklama=${String(d.description || '').slice(0, 100)}`);
      const eps = d.episodes || [];
      console.log(`   bölüm sayısı=${eps.length}${eps.length ? '  ilk=' + kisa(eps[0], 200) + '  son=' + kisa(eps[eps.length - 1], 160) : ''}`);
      const ep = eps.length ? eps[Number(process.env.BOLUM || 0)] || eps[0] : null;
      const l = await step(`links${ep ? ' (' + (ep.title || ep.id) + ')' : ''}`, () => p.call('links', [Object.assign({}, it, d), ep]));
      if (l) { console.log(`   ${l.length} bağlantı`); for (const x of l.slice(0, 8)) console.log(`   → [${x.source_name}] ${x.quality || ''} ${x.url.slice(0, 140)} ${x.subtitles && x.subtitles.length ? '(+' + x.subtitles.length + ' altyazı)' : ''}`); if (!l.length) fail = true; }
      if (l && l.length && process.env.PROBE !== '0') {
        const x = l[0];
        try {
          const r = await doRequest({ baseUrl: '' }, new Jar(), { url: x.url, headers: Object.assign({ Range: 'bytes=0-2047' }, x.headers) });
          console.log(`   akış yoklaması: HTTP ${r.status} ${r.body.slice(0, 40).replace(/\s+/g, ' ')}`);
        } catch (e) { console.log('   akış yoklaması başarısız: ' + e.message); }
      }
    }
  }
  console.log(`toplam ${zaman()}`);
  process.exit(fail ? 2 : 0);
}

if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
module.exports = { load };
