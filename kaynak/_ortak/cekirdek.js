// ---- Çekirdek sarmalayıcı (API 2): her eklentinin sonuna eklenir --------------------------------
// links(item, bolum, ctx): uygulama ctx.emit (ya da host.emitLink) verirse bağlantılar bulundukça
// tek tek gönderilir; ilk çalışan kaynak, en yavaş çözücü beklenmeden oynatılabilir.
// Eski uygulamalarda (emit yok) davranış aynıdır: tüm bağlantılar sonunda dizi olarak döner.
(() => {
  const e = globalThis.extension;
  if (!e || e.__api) return;
  // API 3: her çağrının ctx'ini (iptal sinyali, günlük) ortak koda ver. ctx'in yeri: home 0, search/details/suggest 1, links 2, catalog 3.
  const ctxSar = (ad, yer) => {
    const f = e[ad];
    if (typeof f !== 'function') return;
    e[ad] = async function (...args) {
      const c = args[yer];
      const onceki = AKTIF_CTX;
      if (c && typeof c === 'object' && (c.signal || c.log || c.emit)) AKTIF_CTX = c;
      try { return await f.apply(this, args); } finally { AKTIF_CTX = onceki; }
    };
  };
  const asilLinks = e.links;
  e.links = async function (item, bolum, ctx) {
    const emit = ctx && typeof ctx.emit === 'function' ? ctx.emit : typeof host.emitLink === 'function' ? l => host.emitLink(l) : null;
    const gonderilen = new Set();
    const onceki = YAYIN;
    YAYIN = emit ? l => { if (!l || !l.url || gonderilen.has(l.url)) return; gonderilen.add(l.url); try { emit(l); } catch (_) {} } : null;
    try { return await asilLinks.call(this, item, bolum, ctx); } finally { YAYIN = onceki; }
  };
  // details() banner vermediyse, detay sayfasının (bellekteki) HTML'inden geniş arka plan görselini bul.
  const asilDetails = e.details;
  e.details = async function (item) {
    const d = await asilDetails.apply(this, arguments);
    try {
      if (d && !d.banner && item && item.id) {
        const hedef = tam(item.id) + '\n';
        for (const [k, v] of UCUSTA) {
          if (!k.startsWith(hedef)) continue;
          const r = await v.p;
          const b = r && r.status < 400 ? bannerBul(r.body, d.poster || item.poster) : '';
          if (b) d.banner = b;
          break;
        }
      }
    } catch (_) {}
    return d;
  };
  // Ana sayfa boş ya da hatalıysa (alan adı park edilmiş / site taşınmış olabilir) yeni adresi arayıp bir kez daha dene.
  const asilHome = e.home;
  e.home = async function () {
    let sonuc, hata;
    try { sonuc = await asilHome.apply(this, arguments); } catch (x) { hata = x; }
    const bos = !hata && (!sonuc || !sonuc.length);
    if ((bos || (hata && !(hata instanceof CloudflareHatasi) && !iptalMi(hata))) && await alanKesfet()) return asilHome.apply(this, arguments);
    if (hata) throw hata;
    return sonuc;
  };
  // details: API 3 bölüm alanı "episode" (eski eklentiler episode_num yazar); ikisi de doldurulur.
  const asilDetails2 = e.details;
  e.details = async function () {
    const d = await asilDetails2.apply(this, arguments);
    if (d && Array.isArray(d.episodes)) {
      for (const b of d.episodes) {
        if (b.episode == null && b.episode_num != null) b.episode = b.episode_num;
        if (b.episode_num == null && b.episode != null) b.episode_num = b.episode;
      }
    }
    return d;
  };
  ctxSar('home', 0); ctxSar('search', 1); ctxSar('details', 1); ctxSar('links', 2); ctxSar('catalog', 3); ctxSar('suggest', 1);
  e.__api = 3;
})();
