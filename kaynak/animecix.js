// AnimeciX — animecix.tv JSON API'si
const XEH = { 'x-e-h': '7Y2ozlO+QysR5w9Q6Tupmtvl9jJp7ThFH8SB+Lo7NvZjgjqRSqOgcT2v4ISM9sP10LmnlYI8WQ==.xrlyOBFS5BHjQ2Lk' };

const kart = a => ({
  id: String(a.id),
  title: a.name || a.name_english || a.name_romanji,
  type: a.title_type === 'movie' || a.type === 'movie' ? 'movie' : 'anime',
  poster: a.poster || '',
  banner: a.backdrop || '',
  year: a.year || 0,
  rating: puan(a.mal_vote_average) || puan(a.tmdb_vote_average),
});

// TauVideo: /embed/<anahtar> → /api/video/<anahtar> → farklı kalitelerde MP4
async function tauVideo(embed, kaynak) {
  const u = new URL(embed);
  const anahtar = u.pathname.split('/').filter(Boolean).pop();
  const api = await jsonAl(u.origin + '/api/video/' + anahtar, { referer: SITE + '/' });
  return (api.urls || []).filter(x => x.url).reverse().map(x => baglanti(x.url, kaynak || 'TauVideo', { referer: SITE + '/', quality: kalite(x.label) }));
}

async function videoCoz(adres, kaynak) {
  let embed = tam(adres);
  // secure/best-video?... gibi site içi adresler embed sayfasına yönlenir
  if (siteIci(embed)) embed = (await istek(embed, { referer: SITE + '/' })).url;
  if (/tau-video/.test(embed)) return tauVideo(embed, kaynak);
  return genelCozucu(embed, SITE + '/', kaynak);
}

globalThis.extension = {
  async home() {
    return vitrin([
      ['Seriler', '/secure/titles?type=series&onlyStreamable=true'],
      ['Filmler', '/secure/titles?type=movie&onlyStreamable=true'],
    ], async adres => {
      const j = await jsonAl(adres + '&page=1&perPage=30', { headers: XEH });
      return ((j.pagination && j.pagination.data) || []).map(kart);
    });
  },

  async search(q) {
    const j = await jsonAl('/secure/search/' + encodeURIComponent(q) + '?limit=30');
    return (j.results || []).map(kart);
  },

  async details(item) {
    const j = await jsonAl('/secure/titles/' + item.id + '?titleId=' + item.id, { headers: XEH });
    const t = j.title || {};
    const d = Object.assign({}, kart(t), {
      description: t.description || '',
      genres: (t.genres || []).map(g => g.display_name || g.name).filter(Boolean),
      imdb_id: t.imdb_id || undefined,
    });
    if (t.title_type === 'movie' || t.type === 'movie') {
      d.type = 'movie';
      d.episodes = [];
      d._videolar = (t.videos || []).filter(v => v.url && !/youtube/.test(v.url) && v.category !== 'trailer').map(v => ({ url: v.url, ad: v.name || 'Video' }));
      return d;
    }
    const sezonlar = (t.seasons || []).map(s => s.number).filter(n => n != null);
    if (!sezonlar.length) sezonlar.push(1);
    const sonuc = await Promise.allSettled(sezonlar.map(s =>
      jsonAl('/secure/related-videos?episode=1&season=' + s + '&videoId=0&titleId=' + item.id)));
    const bolumler = [];
    for (const r of sonuc) {
      if (r.status !== 'fulfilled') continue;
      for (const v of r.value.videos || []) {
        bolumler.push({
          id: v.url,
          title: (v.season_num || 1) + '. Sezon ' + v.episode_num + '. Bölüm',
          season: v.season_num || 1,
          episode_num: v.episode_num,
          poster: v.thumbnail || '',
          description: v.extra || '',
        });
      }
    }
    d.episodes = tekil(bolumler, b => b.id).sort((a, b) => a.season - b.season || a.episode_num - b.episode_num);
    return d;
  },

  async links(item, bolum) {
    if (bolum) return videoCoz(bolum.id, 'AnimeciX');
    let videolar = item._videolar;
    if (!videolar) videolar = (await this.details(item))._videolar || [];
    const r = await Promise.allSettled(videolar.map(v => videoCoz(v.url, v.ad)));
    return birlestir(r);
  },
};
