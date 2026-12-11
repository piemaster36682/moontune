/* Moontune front end: vanilla JS, talks to /rest (Navidrome via the server) and /api (login, Lidarr). */
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const arr = v => Array.isArray(v) ? v : v ? [v] : [];
const fmt = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const long = s => { const m = Math.round((s || 0) / 60); return m >= 60 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${m} min`; };
const store = { get(k, d) { try { const v = localStorage.getItem('mt.' + k); return v ? JSON.parse(v) : d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('mt.' + k, JSON.stringify(v)); } catch {} } };
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

const I = {
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="5.5" y="4" width="4.5" height="16" rx="1.2"/><rect x="14" y="4" width="4.5" height="16" rx="1.2"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M5 5.2v13.6a1 1 0 0 0 1.6.8l9-6.8a1 1 0 0 0 0-1.6l-9-6.8a1 1 0 0 0-1.6.8zM17 4h2.5v16H17z"/></svg>',
  prev: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 5.2v13.6a1 1 0 0 1-1.6.8l-9-6.8a1 1 0 0 1 0-1.6l9-6.8a1 1 0 0 1 1.6.8zM4.5 4H7v16H4.5z"/></svg>',
  shuf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/></svg>',
  rep: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>',
  rep1: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/><path d="M11 10h1v4"/></svg>',
  heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20.5s-8-4.9-8-11A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5c0 6.1-8 11-8 11z"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m6 9 6 6 6-6"/></svg>',
  dots: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
  list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h12M4 12h12M4 18h8M18 15v6l4-3z"/></svg>',
  mix: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 12h2l3-7 4 14 3-7h4"/></svg>',
  vol: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="m5 12 5 5 9-10"/></svg>',
};
const EQ = '<span class="eq"><i></i><i></i><i></i></span>';

// ---------- API ----------
let ME = null;
async function api(method, params = {}, extra = []) {
  const q = new URLSearchParams({ f: 'json', ...params });
  for (const [k, v] of extra) q.append(k, v);
  const r = await fetch(`/rest/${method}?${q}`, { credentials: 'same-origin' });
  if (r.status === 401) { showLogin(); throw new Error('signed out'); }
  const j = await r.json();
  const s = j['subsonic-response'];
  if (!s || s.status !== 'ok') throw new Error(s?.error?.message || 'Navidrome error');
  return s;
}
async function japi(path, body) {
  const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && !path.includes('login')) { showLogin(); throw new Error('signed out'); }
  if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
  return j;
}
const coverUrl = (id, size = 300) => id ? `/rest/getCoverArt?id=${encodeURIComponent(id)}&size=${size}` : '';
const im = (id, size = 300, alt = '', fb = null) => id ? `<img loading="lazy" decoding="async" src="${coverUrl(id, size)}" alt="${esc(alt)}"${fb !== null ? ` data-ph="1" data-fb="${esc(fb)}"` : ''}>` : '';
// Navidrome serves a grey star when it has no artist photo: spot it and use the fallback instead
function isPlaceholder(img) {
  try { const c = document.createElement('canvas'); c.width = c.height = 8; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, 8, 8);
    const d = x.getImageData(0, 0, 8, 8).data; let sat = 0, lum = 0;
    for (let i = 0; i < d.length; i += 4) { const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]); sat += mx ? (mx - mn) / mx : 0; lum += (d[i] + d[i + 1] + d[i + 2]) / 3; }
    return sat / 64 < .06 && lum / 64 > 170; } catch { return false; }
}
document.addEventListener('load', e => { const t = e.target; if (t.tagName !== 'IMG') return;
  if (t.dataset.ph) { delete t.dataset.ph; if (isPlaceholder(t)) { if (t.dataset.fb) { t.src = t.dataset.fb; return; } t.remove(); return; } }
  t.classList.add('ok'); }, true);
document.addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600); }

// ---------- accent colour from artwork ----------
const accCache = {};
function accentFrom(id) {
  if (!id) return;
  if (accCache[id]) return applyAccent(accCache[id]);
  const img = new Image();
  img.onload = () => {
    try {
      const c = document.createElement('canvas'); c.width = c.height = 24;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, 24, 24);
      const d = x.getImageData(0, 0, 24, 24).data; let best = null, bs = -1, sum = [0, 0, 0], n = 0;
      for (let i = 0; i < d.length; i += 4) {
        const [r, g, b] = [d[i], d[i + 1], d[i + 2]]; const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        const sat = mx ? (mx - mn) / mx : 0, score = sat * (mx / 255) * (mx > 60 ? 1 : .2);
        sum[0] += r; sum[1] += g; sum[2] += b; n++;
        if (score > bs) { bs = score; best = [r, g, b]; }
      }
      const avg = sum.map(v => v / n);
      let col = bs > .25 ? best : avg;
      const mx = Math.max(...col); if (mx < 150) col = col.map(v => Math.min(255, v * 150 / (mx || 1))); // keep it bright enough on dark
      accCache[id] = { acc: `rgb(${col.map(Math.round)})`, glow: `radial-gradient(circle at 20% 10%,rgb(${col.map(Math.round)}),transparent 55%),radial-gradient(circle at 90% 80%,rgb(${avg.map(Math.round)}),transparent 60%)` };
      applyAccent(accCache[id]);
    } catch {}
  };
  img.src = coverUrl(id, 64);
}
function applyAccent(a) { document.documentElement.style.setProperty('--acc', a.acc); $('#glow').style.background = a.glow; $('meta[name=theme-color]').content = '#0b0d12'; }

// ---------- cards & rows ----------
const albumCard = a => `<a class="card" href="#/album/${esc(a.id)}" data-ctx="album" data-id="${esc(a.id)}">
  <div class="cov">${im(a.coverArt, 300, a.name)}<button class="qp" data-qplay="album" data-id="${esc(a.id)}" aria-label="Play ${esc(a.name)}">${I.play}</button></div>
  <div class="t">${esc(a.name)}</div><div class="s">${esc(a.artist || '')}${a.year ? ' · ' + a.year : ''}</div></a>`;
const artistCard = a => `<a class="card art" href="#/artist/${esc(a.id)}" data-ctx="artist" data-id="${esc(a.id)}">
  <div class="cov round"><span class="ini">${esc((a.name || '?').trim().charAt(0).toUpperCase())}</span>${im(a.coverArt || 'ar-' + a.id, 300, a.name, '')}</div><div class="t">${esc(a.name)}</div><div class="s">${a.albumCount ? a.albumCount + (a.albumCount == 1 ? ' album' : ' albums') : 'Artist'}</div></a>`;
const playlistCard = p => `<a class="card" href="#/playlist/${esc(p.id)}" data-ctx="playlist" data-id="${esc(p.id)}">
  <div class="cov">${im(p.coverArt || p.id, 300, p.name)}<button class="qp" data-qplay="playlist" data-id="${esc(p.id)}" aria-label="Play ${esc(p.name)}">${I.play}</button></div>
  <div class="t">${esc(p.name)}</div><div class="s">${p.songCount || 0} song${p.songCount === 1 ? '' : 's'}</div></a>`;
const row = (title, cards, link) => cards ? `<section class="row"><div class="rowHead"><h2>${esc(title)}</h2>${link ? `<a href="${link}">See all</a>` : ''}</div><div class="rail">${cards}</div></section>` : '';
const skRow = () => `<section class="row"><div class="rowHead"><h2 class="sk" style="width:180px;height:26px;border-radius:8px"></h2></div><div class="rail">${'<div class="card"><div class="cov sk"></div></div>'.repeat(8)}</div></section>`;

let lists = {}; // id -> songs array, for track rows
function trackRows(key, songs, opt = {}) {
  lists[key] = songs;
  let disc = null, out = '';
  const multi = opt.discs && new Set(songs.map(s => s.discNumber || 1)).size > 1;
  songs.forEach((s, i) => {
    if (multi && (s.discNumber || 1) !== disc) { disc = s.discNumber || 1; out += `<div class="disc">Disc ${disc}</div>`; }
    const lead = opt.art ? `<span class="th">${im(s.coverArt, 100)}</span>` : `<span class="n">${opt.index ? i + 1 : (s.track || i + 1)}</span>`;
    out += `<div class="tr${opt.art ? ' withArt' : ''}" data-list="${key}" data-i="${i}" data-sid="${esc(s.id)}" role="button" tabindex="0">
      ${lead}<span><div class="tt">${esc(s.title)}</div><div class="ta">${esc(s.artist || '')}${opt.album ? ' · ' + esc(s.album || '') : ''}</div></span>
      <span class="d">${fmt(s.duration)}</span><button class="ic" data-tmenu="${i}" data-list="${key}" aria-label="More options">${I.dots}</button></div>`;
  });
  return `<div class="tracks">${out}</div>`;
}
function markNow() {
  const id = P.cur()?.id;
  $$('.tr').forEach(r => {
    const on = !!id && r.dataset.sid === id; r.classList.toggle('now', on);
    const n = $('.n', r); if (!n) return;
    if (on && !n.dataset.o) { n.dataset.o = n.textContent; n.innerHTML = EQ; }
    else if (!on && n.dataset.o) { n.textContent = n.dataset.o; delete n.dataset.o; }
  });
  document.body.classList.toggle('paused', A.paused);
}

// ---------- views ----------
const app = $('#app');
const V = {};
let heroTimer = null;

V.home = async () => {
  app.innerHTML = `<div class="hero sk"></div>${skRow()}${skRow()}`;
  const [newest, recent, frequent, random, artists, pls] = await Promise.all([
    api('getAlbumList2', { type: 'newest', size: 20 }), api('getAlbumList2', { type: 'recent', size: 20 }),
    api('getAlbumList2', { type: 'frequent', size: 20 }), api('getAlbumList2', { type: 'random', size: 20 }),
    api('getArtists').catch(() => null), api('getPlaylists').catch(() => null)]);
  const al = x => arr(x.albumList2?.album);
  const arts = shuffle(arr(artists?.artists?.index).flatMap(i => arr(i.artist))).slice(0, 20);
  const feat = al(newest).slice(0, 6);
  if (!feat.length) { app.innerHTML = `<div class="empty"><h1>Your library is empty</h1><p>Once Navidrome finishes scanning your music, it shows up here.</p></div>`; return; }
  app.innerHTML = `<div class="hero" id="hero"></div>
    ${row('Jump back in', al(recent).map(albumCard).join(''), '#/albums?sort=recent')}
    ${row('Recently added', al(newest).map(albumCard).join(''), '#/albums?sort=newest')}
    ${row('Most played', al(frequent).map(albumCard).join(''), '#/albums?sort=frequent')}
    ${row('Artists', arts.map(artistCard).join(''), '#/artists')}
    ${row('Playlists', arr(pls?.playlists?.playlist).map(playlistCard).join(''), '#/playlists')}
    ${row('Rediscover', al(random).map(albumCard).join(''), '#/albums?sort=random')}`;
  let hi = 0;
  const hero = () => {
    const a = feat[hi], h = $('#hero'); if (!h) return;
    h.innerHTML = `<div class="bg" style="background-image:url('${coverUrl(a.coverArt, 600)}')"></div><div class="shade"></div>
      <div class="dots">${feat.map((_, i) => `<button class="${i === hi ? 'on' : ''}" data-hero="${i}" aria-label="Featured album ${i + 1}"></button>`).join('')}</div>
      <div class="in"><div><div class="kick">New in your library</div><h1>${esc(a.name)}</h1>
      <div class="meta"><a href="#/artist/${esc(a.artistId)}">${esc(a.artist)}</a>${a.year ? `<span>${a.year}</span>` : ''}${a.genre ? `<span>${esc(a.genre)}</span>` : ''}<span>${a.songCount} songs, ${long(a.duration)}</span></div>
      <div class="acts"><button class="btn pri" data-qplay="album" data-id="${esc(a.id)}">${I.play}Play</button><button class="btn" data-qplay="album" data-shuffle="1" data-id="${esc(a.id)}">${I.shuf}Shuffle</button><a class="btn" href="#/album/${esc(a.id)}">More info</a></div></div>
      <a class="cov" href="#/album/${esc(a.id)}">${im(a.coverArt, 600, a.name)}</a></div>`;
    if (!P.cur()) accentFrom(a.coverArt);
  };
  hero();
  clearInterval(heroTimer);
  heroTimer = setInterval(() => { if (!$('#hero')) return clearInterval(heroTimer); if (document.hidden || $('#hero:hover')) return; hi = (hi + 1) % feat.length; hero(); }, 8000);
  V.home.jump = i => { hi = i; hero(); };
};

const SORTS = [['newest', 'Recently added'], ['alphabeticalByName', 'A to Z'], ['alphabeticalByArtist', 'By artist'], ['recent', 'Recently played'], ['frequent', 'Most played'], ['random', 'Random']];
V.albums = async q => {
  const sort = SORTS.some(s => s[0] === q.get('sort')) ? q.get('sort') : store.get('albumSort', 'newest');
  store.set('albumSort', sort);
  app.innerHTML = `<div class="page"><div class="pageHead"><h1>Albums</h1><div class="seg">${SORTS.map(([k, n]) => `<button data-sort="${k}" class="${k === sort ? 'on' : ''}">${n}</button>`).join('')}</div></div></div><div class="grid" id="grid"></div><div class="more" id="more"></div>`;
  let off = 0, done = false, busy = false;
  const load = async () => {
    if (busy || done) return; busy = true;
    const r = await api('getAlbumList2', { type: sort, size: 60, offset: off });
    const a = arr(r.albumList2?.album); off += a.length; if (a.length < 60 || sort === 'random') done = true;
    const g = $('#grid'); if (!g) return; g.insertAdjacentHTML('beforeend', a.map(albumCard).join(''));
    if (!off) g.outerHTML = '<div class="empty">No albums yet.</div>';
    busy = false;
  };
  await load();
  const io = new IntersectionObserver(e => { if (e[0].isIntersecting) load(); }, { rootMargin: '800px' });
  const m = $('#more'); if (m) io.observe(m);
};

V.artists = async () => {
  app.innerHTML = `<div class="page"><div class="pageHead"><h1>Artists</h1></div></div><div class="grid">${'<div class="card"><div class="cov round sk"></div></div>'.repeat(12)}</div>`;
  const r = await api('getArtists');
  const a = arr(r.artists?.index).flatMap(i => arr(i.artist));
  app.innerHTML = `<div class="page"><div class="pageHead"><h1>Artists</h1><span class="dim">${a.length} artists</span></div></div><div class="grid">${a.map(artistCard).join('') || '<div class="empty">No artists yet.</div>'}</div>`;
};

V.artist = async (q, id) => {
  app.innerHTML = `<div class="artHero sk"></div>`;
  const [r, info, top] = await Promise.all([api('getArtist', { id }), api('getArtistInfo2', { id, count: 12 }).catch(() => null), null]);
  const a = r.artist, albums = arr(a.album).sort((x, y) => (y.year || 0) - (x.year || 0));
  const inf = info?.artistInfo2 || {};
  const tops = await api('getTopSongs', { artist: a.name, count: 10 }).then(x => arr(x.topSongs?.song)).catch(() => []);
  const alCov = albums[0]?.coverArt ? coverUrl(albums[0].coverArt, 800) : '';
  const similar = arr(inf.similarArtist).filter(s => s.id);
  const bio = (inf.biography || '').replace(/<a [^>]*>.*?<\/a>/gi, '').replace(/<[^>]+>/g, '').trim();
  app.innerHTML = `<div class="artHero"><div class="bg">${im(a.coverArt || 'ar-' + id, 1200, '', alCov)}</div><div class="shade"></div>
    <div class="in"><div class="cov round"><span class="ini">${esc(a.name.charAt(0).toUpperCase())}</span>${im(a.coverArt || 'ar-' + id, 400, a.name, alCov)}</div><div><div class="kick">Artist</div><h1>${esc(a.name)}</h1>
    <div class="meta"><span>${albums.length} ${albums.length === 1 ? 'album' : 'albums'}</span></div>
    <div class="acts"><button class="btn pri" data-artplay="${esc(id)}">${I.play}Play</button><button class="btn" data-artplay="${esc(id)}" data-shuffle="1">${I.shuf}Shuffle</button>
    <button class="btn" data-artmix="${esc(id)}">${I.mix}Mix</button><button class="btn icon${a.starred ? ' on' : ''}" data-star="artistId" data-id="${esc(id)}" aria-label="Favorite">${I.heart}</button></div></div></div></div>
    ${bio ? `<div class="page"><p class="bio" data-bio>${esc(bio)}</p></div>` : ''}
    ${tops.length ? `<section class="row"><div class="rowHead"><h2>Popular</h2></div>${trackRows('top', tops.slice(0, 10), { art: true, album: true })}</section>` : ''}
    <section class="row"><div class="rowHead"><h2>Albums</h2></div><div class="grid" style="padding:0">${albums.map(albumCard).join('')}</div></section>
    ${row('Similar artists in your library', similar.map(artistCard).join(''))}`;
  accentFrom(albums[0]?.coverArt);
};

V.album = async (q, id) => {
  app.innerHTML = `<div class="det"><div class="frost"><div class="cov sk"></div><div><h1 class="sk" style="height:48px;width:60%;border-radius:10px"></h1></div></div></div>`;
  const r = await api('getAlbum', { id }); const a = r.album; const songs = arr(a.song);
  const fmtLabel = songs[0]?.suffix ? songs[0].suffix.toUpperCase() : '';
  app.innerHTML = `<div class="det"><div class="bg" style="background-image:url('${coverUrl(a.coverArt, 600)}')"></div>
    <div class="frost"><div class="cov">${im(a.coverArt, 600, a.name)}</div><div><div class="kick">${a.isCompilation ? 'Compilation' : esc((a.releaseTypes && a.releaseTypes[0]) || 'Album')}</div><h1>${esc(a.name)}</h1>
    <div class="meta"><a href="#/artist/${esc(a.artistId)}">${esc(a.artist)}</a>${a.year ? `<span>${a.year}</span>` : ''}${a.genre ? `<span>${esc(a.genre)}</span>` : ''}<span>${songs.length} songs, ${long(a.duration)}</span>${fmtLabel ? `<span>${esc(fmtLabel)}</span>` : ''}</div>
    <p class="bio" data-bio id="notes" hidden></p>
    <div class="acts"><button class="btn pri" data-playlist="alb" data-i="0">${I.play}Play</button><button class="btn" data-playlist="alb" data-shuffle="1">${I.shuf}Shuffle</button>
    <button class="btn icon${a.starred ? ' on' : ''}" data-star="albumId" data-id="${esc(id)}" aria-label="Favorite">${I.heart}</button><button class="btn icon" data-amenu="${esc(id)}" aria-label="More options">${I.dots}</button></div></div></div>
    ${trackRows('alb', songs, { discs: true })}</div>`;
  accentFrom(a.coverArt);
  api('getAlbumInfo2', { id }).then(x => { const n = (x.albumInfo?.notes || '').replace(/<a [^>]*>.*?<\/a>/gi, '').replace(/<[^>]+>/g, '').trim(); const e = $('#notes'); if (n && e) { e.textContent = n; e.hidden = false; } }).catch(() => {});
};

V.playlists = async () => {
  const r = await api('getPlaylists'); const p = arr(r.playlists?.playlist);
  app.innerHTML = `<div class="page"><div class="pageHead"><h1>Playlists</h1><button class="btn pri" data-newpl="1">${I.plus}New playlist</button></div></div><div class="grid">${p.map(playlistCard).join('') || '<div class="empty">No playlists yet. Make one here, add songs from any song\'s ⋯ menu, or import one from Spotify.</div>'}</div>`;
};
let curPl = null;
V.playlist = async (q, id) => {
  const r = await api('getPlaylist', { id }); const p = r.playlist; const songs = arr(p.entry);
  const mine = !p.owner || p.owner === ME?.user; curPl = mine ? { id, name: p.name } : null;
  app.innerHTML = `<div class="det"><div class="bg" style="background-image:url('${coverUrl(p.coverArt || id, 600)}')"></div>
    <div class="frost"><div class="cov">${im(p.coverArt || id, 600, p.name)}</div><div><div class="kick">Playlist</div><h1>${esc(p.name)}</h1>
    <div class="meta"><span>${songs.length} songs, ${long(p.duration)}</span>${p.owner ? `<span>by ${esc(p.owner)}</span>` : ''}</div>${p.comment ? `<p class="bio">${esc(p.comment)}</p>` : ''}
    <div class="acts"><button class="btn pri" data-playlist="pl" data-i="0">${I.play}Play</button><button class="btn" data-playlist="pl" data-shuffle="1">${I.shuf}Shuffle</button>${mine ? `<button class="btn" data-plrename="1">Rename</button><button class="btn" data-pldelete="1">Delete</button>` : ''}</div></div></div>
    ${songs.length ? trackRows('pl', songs, { art: true, album: true, index: true }) : `<div class="empty">This playlist is empty. Add songs from any song's ⋯ menu, or from an album's menu.</div>`}</div>`;
  accentFrom(p.coverArt || id);
};

V.favorites = async () => {
  const r = await api('getStarred2'); const s = r.starred2 || {};
  const songs = arr(s.song), albums = arr(s.album), artists = arr(s.artist);
  app.innerHTML = `<div class="page"><div class="pageHead"><h1>Favorites</h1>${songs.length ? `<div class="acts" style="margin:0"><button class="btn pri" data-playlist="fav" data-i="0">${I.play}Play songs</button><button class="btn" data-playlist="fav" data-shuffle="1">${I.shuf}Shuffle</button></div>` : ''}</div></div>
    ${row('Albums', albums.map(albumCard).join(''))}${row('Artists', artists.map(artistCard).join(''))}
    ${songs.length ? `<section class="row"><div class="rowHead"><h2>Songs</h2></div>${trackRows('fav', songs, { art: true, album: true, index: true })}</section>` : ''}
    ${!songs.length && !albums.length && !artists.length ? '<div class="empty">Tap the heart on any song, album or artist to keep it here.</div>' : ''}`;
};

V.search = async q => {
  const term = (q.get('q') || '').trim();
  app.innerHTML = `<div class="page"><div class="pageHead"><h1>Search</h1></div><form class="search" id="sForm"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="sQ" value="${esc(term)}" placeholder="Songs, albums, artists" aria-label="Search your library" autocomplete="off"></form></div><div id="sRes"></div>`;
  const input = $('#sQ'); if (!term) input.focus();
  const run = async t => {
    const out = $('#sRes'); if (!out) return;
    if (t.length < 2) { out.innerHTML = ''; return; }
    const r = await api('search3', { query: t, artistCount: 12, albumCount: 24, songCount: 30 }); const s = r.searchResult3 || {};
    const songs = arr(s.song), albums = arr(s.album), artists = arr(s.artist);
    if ($('#sQ')?.value.trim() !== t) return;
    out.innerHTML = `${row('Artists', artists.map(artistCard).join(''))}${row('Albums', albums.map(albumCard).join(''))}
      ${songs.length ? `<section class="row"><div class="rowHead"><h2>Songs</h2></div>${trackRows('srch', songs, { art: true, album: true, index: true })}</section>` : ''}
      ${ME?.lidarr ? `<div class="page" style="padding-top:30px"><a class="btn" href="#/request?q=${encodeURIComponent(t)}">${I.plus}Not here? Request “${esc(t)}”</a></div>` : ''}
      ${!songs.length && !albums.length && !artists.length ? `<div class="empty">Nothing in your library matches “${esc(t)}”.</div>` : ''}`;
  };
  let tm; input.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { history.replaceState(null, '', '#/search?q=' + encodeURIComponent(input.value)); run(input.value.trim()); }, 300); });
  $('#sForm').addEventListener('submit', e => { e.preventDefault(); run(input.value.trim()); });
  run(term);
};

const STATUS = { have: ['In your library', 'have'], partial: ['Partly downloaded', 'have'], requested: ['Requested', 'sent'], following: ['Following', 'sent'], added: ['In Lidarr', 'have'] };
const reqCache = {};
V.request = async q => {
  if (!ME?.lidarr) { app.innerHTML = `<div class="empty"><h1>Requests are off</h1><p>Add your Lidarr address and API key to the app's settings to turn them on.</p></div>`; return; }
  const term = (q.get('q') || '').trim();
  app.innerHTML = `<div class="page">${reqTabs('search')}<div class="pageHead"><div><h1>Find new music</h1><p class="dim" style="margin:0">Search for any artist or album. Request it and Lidarr finds and downloads it into your library.</p></div></div>
    <form class="search" id="rForm"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="rQ" value="${esc(term)}" placeholder="Artist or album name" aria-label="Search for music to request" autocomplete="off"></form>
    <div id="rRes"></div></div>`;
  const input = $('#rQ'); if (!term) input.focus();
  const pill = (kind, x) => { const st = STATUS[x.status]; const id = kind === 'album' ? x.foreignAlbumId : x.foreignArtistId;
    return st ? `<button class="pill ${st[1]}" disabled>${st[1] === 'sent' ? I.check : ''}${st[0]}</button>` : `<button class="pill" data-req="${kind}" data-fid="${esc(id)}">${I.plus}${kind === 'album' ? 'Request' : 'Follow artist'}</button>`; };
  const render = (r, t) => {
    const out = $('#rRes'); if (!out) return;
    const albums = r.albums.filter(a => a.foreignAlbumId);
    out.innerHTML = (r.artists.length ? `<h2 class="sub">Artists</h2><div class="res">${r.artists.map(a => `<div class="ri"><div class="cov round">${a.image ? `<img loading="lazy" src="${esc(a.image)}" alt="" referrerpolicy="no-referrer">` : ''}</div><div><div class="t">${esc(a.name)}</div><div class="s">Follow to get every album, now and future</div>${pill('artist', a)}</div></div>`).join('')}</div>` : '')
      + (albums.length ? `<h2 class="sub">Albums</h2><div class="res">${albums.map(a => `<div class="ri"><div class="cov">${a.cover ? `<img loading="lazy" src="${esc(a.cover)}" alt="" referrerpolicy="no-referrer">` : ''}</div><div><div class="t">${esc(a.title)}</div><div class="s">${esc(a.artist)}${a.year ? ' · ' + a.year : ''}${a.type && a.type !== 'Album' ? ' · ' + esc(a.type) : ''}</div>${pill('album', a)}</div></div>`).join('')}</div>` : '')
      || `<div class="empty">No matches for “${esc(t)}” on MusicBrainz.</div>`;
  };
  const run = async t => {
    const out = $('#rRes'); if (!out) return;
    if (t.length < 2) { out.innerHTML = ''; return; }
    out.innerHTML = `<div class="res">${'<div class="ri"><div class="cov sk"></div><div><div class="sk" style="height:18px;border-radius:6px;width:70%"></div></div></div>'.repeat(6)}</div>`;
    try { const r = reqCache[t] || await japi('/api/request/search?term=' + encodeURIComponent(t)); reqCache[t] = r; if ($('#rQ')?.value.trim() === t) render(r, t); }
    catch (e) { out.innerHTML = `<div class="empty">Couldn't search Lidarr: ${esc(e.message)}</div>`; }
  };
  let tm; input.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { history.replaceState(null, '', '#/request?q=' + encodeURIComponent(input.value)); run(input.value.trim()); }, 600); });
  $('#rForm').addEventListener('submit', e => { e.preventDefault(); clearTimeout(tm); run(input.value.trim()); });
  run(term);
};
const reqTabs = on => `<div class="seg" style="margin-bottom:14px"><button data-go="#/request" class="${on === 'search' ? 'on' : ''}">Search</button><button data-go="#/import" class="${on === 'import' ? 'on' : ''}">Import a playlist</button></div>`;
const IST = { have: ['In library', 'have'], requested: ['Album requested', 'sent'], ready: ['Album found', 'ready'], notfound: ['Not found', 'miss'], error: ['Not found', 'miss'], pending: ['Checking…', 'wait'] };
let importPoll = null;
V.import = async (q, id) => {
  clearTimeout(importPoll);
  if (!ME?.lidarr) { app.innerHTML = `<div class="empty"><h1>Requests are off</h1><p>Add your Lidarr address to the app's settings to turn them on.</p></div>`; return; }
  if (id) return importItem(id);
  const list = await japi('/api/imports');
  app.innerHTML = `<div class="page">${reqTabs('import')}<div class="pageHead"><div><h1>Import a playlist</h1><p class="dim" style="margin:0;max-width:70ch">Paste a public Spotify playlist or album link, or a list of songs (one “Artist - Title” per line, or an Exportify CSV). Songs you already have are matched, and the albums for the rest are requested in Lidarr.</p></div></div>
    <form id="impForm" class="impForm"><textarea id="impIn" rows="3" placeholder="https://open.spotify.com/playlist/…" aria-label="Spotify link or song list"></textarea>
    <div class="impOpts"><label><input type="checkbox" id="impAuto" checked> Request missing albums automatically</label><label><input type="checkbox" id="impPl" checked> Make a matching playlist in Navidrome</label>
    <button class="btn pri" type="submit">${I.plus}Import</button></div><p class="err" id="impErr" role="alert"></p></form>
    ${list.length ? `<h2 class="sub">Your imports</h2><div class="res">${list.map(im => `<a class="ri" href="#/import/${esc(im.id)}"><div class="cov">${im.image ? `<img loading="lazy" src="${esc(im.image)}" alt="" referrerpolicy="no-referrer">` : ''}</div><div><div class="t">${esc(im.name)}</div><div class="s">${im.counts.total} songs · ${im.counts.have} in library · ${im.counts.requested} requested</div><div class="s">${impState(im)}</div></div></a>`).join('')}</div>` : ''}</div>`;
  $('#impForm').addEventListener('submit', async e => {
    e.preventDefault(); const btn = $('button[type=submit]', e.target); btn.disabled = true; btn.textContent = 'Reading playlist…'; $('#impErr').textContent = '';
    try { const im = await japi('/api/imports', { input: $('#impIn').value, autoRequest: $('#impAuto').checked, makePlaylist: $('#impPl').checked }); location.hash = '#/import/' + im.id; }
    catch (err) { $('#impErr').textContent = err.message; btn.disabled = false; btn.innerHTML = I.plus + 'Import'; }
  });
};
const impState = im => ({ queued: 'Starting…', matching: 'Matching songs…', requesting: 'Requesting albums…', paused: 'Paused', error: 'Stopped: ' + esc(im.error || ''), done: 'Done' }[im.state] || '');
async function importItem(id) {
  const im = await japi('/api/imports/' + id);
  if (!location.hash.startsWith('#/import/' + id)) return;
  const c = im.counts, checked = c.total - c.pending, busy = im.state === 'matching' || im.state === 'requesting' || im.state === 'queued';
  const html = `<div class="page">${reqTabs('import')}<div class="frost impHead"><div class="cov">${im.image ? `<img src="${esc(im.image)}" alt="" referrerpolicy="no-referrer">` : ''}</div><div>
    <div class="kick">${im.source ? 'Spotify import' : 'Imported list'}</div><h1>${esc(im.name)}</h1>
    <div class="meta">${im.owner ? `<span>${esc(im.owner)}</span>` : ''}<span>${c.total} songs</span><b>${c.have} in library</b><span>${c.requested} requested</span>${c.ready ? `<span>${c.ready} ready to request</span>` : ''}${c.notfound ? `<span>${c.notfound} not found</span>` : ''}</div>
    <div class="impBar"><i style="width:${c.total ? checked / c.total * 100 : 0}%"></i></div><div class="dim" style="font-size:14px">${impState(im)}${busy ? ` ${checked} of ${c.total}` : ''}</div>
    <div class="acts">${c.ready && !busy ? `<button class="btn pri" data-imp="request">${I.plus}Request ${c.ready} song${c.ready === 1 ? '' : 's'}</button>` : ''}
    ${busy ? `<button class="btn" data-imp="stop">Pause</button>` : c.pending ? `<button class="btn" data-imp="resume">Resume</button>` : ''}
    ${im.playlistId ? `<a class="btn" href="#/playlist/${esc(im.playlistId)}">${I.list}Open playlist</a>` : c.have && !busy ? `<button class="btn" data-imp="playlist">${I.list}Save as playlist</button>` : ''}
    ${!busy ? `<button class="btn" data-imp="recheck">Check library again</button>` : ''}${im.source ? `<a class="btn" href="${esc(im.source)}" target="_blank" rel="noopener">Open in Spotify</a>` : ''}
    <button class="btn icon" data-imp="delete" aria-label="Delete import" title="Delete import">${I.x}</button></div></div></div>
    <p class="dim" style="font-size:14px;margin:16px 0 0">Lidarr downloads whole albums, so each missing song brings in the album it's on. Songs show up in the playlist on their own as downloads finish.</p>
    <div class="tracks">${im.tracks.map((t, i) => { const st = IST[t.status] || IST.pending; return `<div class="tr impRow" ${t.songId ? `data-impplay="${i}" role="button" tabindex="0"` : ''}><span class="n">${i + 1}</span>
      <span><div class="tt">${esc(t.title)}</div><div class="ta">${esc(t.artists?.join(', ') || t.artist)}${t.album ? ' · ' + esc(t.album.title) + (t.album.type && t.album.type !== 'Album' ? ' (' + esc(t.album.type) + ')' : '') : ''}${t.error ? ' · ' + esc(t.error) : ''}</div></span>
      <span class="chip ${st[1]}">${st[0]}</span><span></span></div>`; }).join('')}</div></div>`;
  const y = scrollY; app.innerHTML = html; scrollTo(0, y);
  lists.imp = im.tracks.filter(t => t.songId).map(t => ({ id: t.songId, title: t.title, artist: t.artist }));
  importItem.cur = im;
  clearTimeout(importPoll);
  if (busy || c.requested) importPoll = setTimeout(() => { if (location.hash.startsWith('#/import/' + id)) importItem(id); }, busy ? 2000 : 60000);
}
async function impAction(btn) {
  const what = btn.dataset.imp, id = importItem.cur?.id; if (!id) return;
  if (what === 'delete' && btn.dataset.sure !== '1') { btn.dataset.sure = '1'; btn.innerHTML = 'Delete?'; btn.classList.remove('icon'); return; }
  btn.disabled = true;
  try { await japi(`/api/imports/${id}/${what}`, {}); if (what === 'delete') { location.hash = '#/import'; return; }
    if (what === 'playlist') toast('Playlist saved in Navidrome'); if (what === 'request') toast('Requested. Lidarr is searching now.'); importItem(id); }
  catch (e) { toast(e.message); btn.disabled = false; }
}
async function doRequest(btn) {
  const kind = btn.dataset.req, fid = btn.dataset.fid;
  btn.disabled = true; btn.classList.add('busy'); btn.textContent = 'Sending…';
  try {
    const r = await japi('/api/request/' + kind, kind === 'album' ? { foreignAlbumId: fid } : { foreignArtistId: fid });
    btn.className = 'pill sent'; btn.innerHTML = I.check + (kind === 'album' ? 'Requested' : 'Following');
    for (const k in reqCache) for (const x of [...reqCache[k].albums, ...reqCache[k].artists]) if (x.foreignAlbumId === fid || x.foreignArtistId === fid) x.status = r.status;
    toast(kind === 'album' ? 'Requested. Lidarr is searching for it now.' : 'Following. Lidarr will grab their albums.');
  } catch (e) { btn.disabled = false; btn.classList.remove('busy'); btn.innerHTML = I.plus + 'Try again'; toast(e.message); }
}

// ---------- router ----------
const scrollMem = {};
let curHash = '';
async function route() {
  if (!ME) return;
  scrollMem[curHash] = scrollY;
  const h = location.hash.slice(1) || '/';
  curHash = h;
  const [p, qs] = h.split('?'); const parts = p.split('/').filter(Boolean); const q = new URLSearchParams(qs || '');
  const name = parts[0] || 'home'; const fn = V[name] || V.home;
  const nav = { album: 'albums', artist: 'artists', playlist: 'playlists', import: 'request' }[name] || name;
  $$('[data-r]').forEach(a => a.classList.toggle('on', a.dataset.r === nav || (nav === 'artists' && a.dataset.r === 'albums' && a.closest('.tabbar')) || (nav === 'playlists' && a.dataset.r === 'albums' && a.closest('.tabbar'))));
  closeCtx(); $('#userMenu').hidden = true;
  try { await fn(q, parts[1] && decodeURIComponent(parts[1])); }
  catch (e) { if (e.message !== 'signed out') app.innerHTML = `<div class="empty"><h1>Something went wrong</h1><p>${esc(e.message)}</p></div>`; }
  if (curHash !== h) return;
  scrollTo(0, scrollMem[h] || 0);
  markNow();
}
addEventListener('hashchange', route);

// ---------- player ----------
const A = $('#audio');
const P = {
  q: [], i: -1, orig: null, repeat: store.get('repeat', 'off'), shuffled: false, scrobbled: false, lyr: null,
  cur() { return this.q[this.i]; },
  play(songs, i = 0, shuf = false) {
    songs = songs.filter(Boolean); if (!songs.length) return;
    if (shuf) { this.orig = songs.slice(); songs = shuffle(songs); i = 0; this.shuffled = true; } else { this.orig = null; this.shuffled = false; }
    this.q = songs; this.load(i, true);
  },
  load(i, autoplay = true, at = 0) {
    if (i < 0 || i >= this.q.length) return;
    this.i = i; const s = this.cur(); this.scrobbled = false; this.lyr = null;
    A.src = `/rest/stream?id=${encodeURIComponent(s.id)}`;
    if (at) A.currentTime = at;
    if (autoplay) A.play().catch(() => {});
    accentFrom(s.coverArt); renderMini(); markNow(); if (!$('#np').hidden) renderNp(); this.save();
    if (autoplay) api('scrobble', { id: s.id, submission: false }).catch(() => {});
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: s.title, artist: s.artist || '', album: s.album || '',
      artwork: [256, 512].map(n => ({ src: location.origin + coverUrl(s.coverArt, n), sizes: `${n}x${n}`, type: 'image/jpeg' })) });
  },
  next(auto = false) {
    if (auto && this.repeat === 'one') { A.currentTime = 0; A.play(); return; }
    if (this.i < this.q.length - 1) this.load(this.i + 1);
    else if (this.repeat === 'all' && this.q.length) this.load(0);
    else if (auto) { A.pause(); renderMini(); }
  },
  prev() { if (A.currentTime > 4 || this.i === 0) A.currentTime = 0; else this.load(this.i - 1); },
  toggle() { if (!this.cur()) return; A.paused ? A.play().catch(() => {}) : A.pause(); },
  playNext(songs) { if (!this.cur()) return this.play(songs); this.q.splice(this.i + 1, 0, ...songs); this.save(); toast(songs.length > 1 ? `${songs.length} songs will play next` : 'Plays next'); refreshQueue(); },
  add(songs) { if (!this.cur()) return this.play(songs); this.q.push(...songs); this.save(); toast(songs.length > 1 ? `Added ${songs.length} songs to the queue` : 'Added to the queue'); refreshQueue(); },
  toggleShuffle() {
    const c = this.cur(); if (!c) return;
    if (this.shuffled && this.orig) { this.q = this.orig; this.i = Math.max(0, this.q.findIndex(s => s.id === c.id)); this.orig = null; this.shuffled = false; }
    else { this.orig = this.q.slice(); const rest = shuffle(this.q.filter((_, k) => k !== this.i)); this.q = [c, ...rest]; this.i = 0; this.shuffled = true; }
    this.save(); renderMini(); if (!$('#np').hidden) renderNp();
  },
  cycleRepeat() { this.repeat = { off: 'all', all: 'one', one: 'off' }[this.repeat]; store.set('repeat', this.repeat); renderMini(); if (!$('#np').hidden) renderNp(); toast({ off: 'Repeat off', all: 'Repeat all', one: 'Repeat this song' }[this.repeat]); },
  save() { store.set('queue', { q: this.q.slice(Math.max(0, this.i - 100), this.i + 400), i: Math.min(this.i, 100), t: A.currentTime || 0, shuffled: this.shuffled }); },
  restore() { const s = store.get('queue'); if (s && s.q?.length) { this.q = s.q; this.shuffled = !!s.shuffled; this.load(s.i || 0, false, s.t || 0); } },
};
A.volume = store.get('vol', 1);
A.addEventListener('play', () => { renderMini(); markNow(); updNpPlay(); });
A.addEventListener('pause', () => { renderMini(); markNow(); updNpPlay(); P.save(); });
A.addEventListener('ended', () => P.next(true));
A.addEventListener('error', () => { if (P.cur() && A.src) { toast("Couldn't play " + P.cur().title + ', skipping'); setTimeout(() => P.next(true), 800); } });
let lastSave = 0;
A.addEventListener('timeupdate', () => {
  const d = A.duration || P.cur()?.duration || 0, t = A.currentTime, pct = d ? t / d * 100 : 0;
  const pb = $('#mini .pb i'); if (pb) pb.style.width = pct + '%';
  const sk = $('#seek'); if (sk && !sk.dataset.drag) { sk.value = pct * 10; sk.style.setProperty('--p', pct + '%'); $('#tNow').textContent = fmt(t); $('#tDur').textContent = fmt(d); }
  if (!P.scrobbled && d && (t > d / 2 || t > 240)) { P.scrobbled = true; api('scrobble', { id: P.cur().id, submission: true }).catch(() => {}); }
  syncLyrics(t);
  if (Date.now() - lastSave > 5000) { lastSave = Date.now(); P.save(); }
  if ('mediaSession' in navigator && d && isFinite(d)) try { navigator.mediaSession.setPositionState({ duration: d, position: Math.min(t, d), playbackRate: 1 }); } catch {}
});
if ('mediaSession' in navigator) {
  const ms = navigator.mediaSession;
  ms.setActionHandler('play', () => A.play()); ms.setActionHandler('pause', () => A.pause());
  ms.setActionHandler('nexttrack', () => P.next()); ms.setActionHandler('previoustrack', () => P.prev());
  try { ms.setActionHandler('seekto', e => { A.currentTime = e.seekTime; }); } catch {}
}

function renderMini() {
  const s = P.cur(), m = $('#mini'); m.hidden = !s; if (!s) return;
  const pct = A.duration ? A.currentTime / A.duration * 100 : 0;
  m.innerHTML = `<div class="open" id="openNp" role="button" tabindex="0" aria-label="Open now playing"><div class="cov">${im(s.coverArt, 120)}</div><div><div class="t">${esc(s.title)}</div><div class="s">${esc(s.artist || '')}${s.album ? ' · ' + esc(s.album) : ''}</div></div></div>
    <div class="c"><button class="ic hideS${P.shuffled ? ' on' : ''}" data-pa="shuffle" aria-label="Shuffle">${I.shuf}</button><button class="ic hideS" data-pa="prev" aria-label="Previous">${I.prev}</button>
    <button class="ic play" data-pa="toggle" aria-label="${A.paused ? 'Play' : 'Pause'}">${A.paused ? I.play : I.pause}</button><button class="ic" data-pa="next" aria-label="Next">${I.next}</button>
    <button class="ic hideS${P.repeat !== 'off' ? ' on' : ''}" data-pa="repeat" aria-label="Repeat">${P.repeat === 'one' ? I.rep1 : I.rep}</button></div>
    <div class="r"><button class="ic" data-pa="queue" aria-label="Queue">${I.list}</button><span class="ic" style="background:none">${I.vol}</span><input class="vol" id="vol" type="range" min="0" max="100" value="${Math.round(A.volume * 100)}" aria-label="Volume" style="--p:${A.volume * 100}%"></div>
    <div class="pb"><i style="width:${pct}%"></i></div>`;
}

let npTab = store.get('npTab', 'lyr');
function renderNp() {
  const s = P.cur(), n = $('#np'); if (!s) return;
  const d = A.duration || s.duration || 0, pct = d ? A.currentTime / d * 100 : 0;
  n.innerHTML = `<div class="bg" style="background-image:url('${coverUrl(s.coverArt, 600)}')"></div>
    <div class="npTop">${P.q.length > 1 ? `Playing ${P.i + 1} of ${P.q.length}` : 'Now playing'}</div>
    <button class="ic x" data-pa="close" aria-label="Close now playing">${I.down}</button>
    <div class="in"><div class="left"><div class="cov">${im(s.coverArt, 800, s.album)}</div>
      <div><h1>${esc(s.title)}</h1><div class="meta">${s.artistId ? `<a href="#/artist/${esc(s.artistId)}" data-pa="close">${esc(s.artist)}</a>` : esc(s.artist || '')}${s.albumId ? `<a href="#/album/${esc(s.albumId)}" data-pa="close">${esc(s.album)}</a>` : ''}</div>
      <input id="seek" class="seek" type="range" min="0" max="1000" value="${pct * 10}" style="--p:${pct}%" aria-label="Seek">
      <div class="times"><span id="tNow">${fmt(A.currentTime)}</span><span id="tDur">${fmt(d)}</span></div>
      <div class="ctl"><button class="ic${P.shuffled ? ' on' : ''}" data-pa="shuffle" aria-label="Shuffle">${I.shuf}</button><button class="ic" data-pa="prev" aria-label="Previous">${I.prev}</button>
      <button class="big" id="npPlay" data-pa="toggle" aria-label="Play or pause">${A.paused ? I.play : I.pause}</button><button class="ic" data-pa="next" aria-label="Next">${I.next}</button>
      <button class="ic${P.repeat !== 'off' ? ' on' : ''}" data-pa="repeat" aria-label="Repeat">${P.repeat === 'one' ? I.rep1 : I.rep}</button></div>
      <div class="ctl"><button class="btn icon${s.starred ? ' on' : ''}" data-star="id" data-id="${esc(s.id)}" aria-label="Favorite">${I.heart}</button><button class="btn" data-pa="mix">${I.mix}Instant mix</button></div></div></div>
    <div class="right"><div class="tabs"><button class="btn${npTab === 'lyr' ? ' pri' : ''}" data-nptab="lyr">Lyrics</button><button class="btn${npTab === 'q' ? ' pri' : ''}" data-nptab="q">Up next</button></div><div id="npBody" style="flex:1;min-height:0;display:flex;flex-direction:column"></div></div></div>`;
  npBody();
}
function npBody() {
  const b = $('#npBody'); if (!b) return;
  if (npTab === 'q') { const up = P.q.slice(P.i + 1, P.i + 101); b.innerHTML = up.length ? `<div class="acts" style="margin:0 0 12px"><button class="btn" data-savequeue="1">${I.list}Save queue as playlist</button></div><div class="queue">${trackRows('queue', up, { art: true, index: true }).replace('<div class="tracks">', '<div>')}</div>` : '<div class="empty">Nothing else queued. Instant mix keeps the music going.</div>'; return; }
  const s = P.cur();
  const show = () => {
    const L = P.lyr;
    if (!L || !L.lines.length) { b.innerHTML = '<div class="empty">No lyrics for this song.<br><span style="font-size:14px">Add .lrc files next to your music, or embed lyrics in the tags, and Navidrome serves them.</span></div>'; return; }
    b.innerHTML = `<div class="lyr${L.synced ? '' : ' plain'}" id="lyr">${L.lines.map((l, i) => `<p data-li="${i}"${L.synced ? ` data-t="${l.start}"` : ''}>${esc(l.value) || '♪'}</p>`).join('')}</div>`;
    lyrIdx = -1; syncLyrics(A.currentTime);
  };
  if (P.lyr && P.lyr.id === s.id) return show();
  b.innerHTML = '<div class="empty">Loading lyrics…</div>';
  loadLyrics(s).then(() => { if (P.cur() === s && npTab === 'lyr') show(); });
}
async function loadLyrics(s) {
  let L = { id: s.id, synced: false, lines: [] };
  try {
    const r = await api('getLyricsBySongId', { id: s.id });
    const all = arr(r.lyricsList?.structuredLyrics); const pick = all.find(x => x.synced) || all[0];
    if (pick) L = { id: s.id, synced: !!pick.synced, lines: arr(pick.line).map(l => ({ start: (l.start || 0) + (pick.offset || 0), value: l.value })) };
  } catch {}
  if (!L.lines.length) try {
    const r = await api('getLyrics', { artist: s.artist || '', title: s.title || '' });
    const v = r.lyrics?.value; if (v) L.lines = v.split(/\r?\n/).map(value => ({ value }));
  } catch {}
  P.lyr = L;
}
let lyrIdx = -1;
function syncLyrics(t) {
  const box = $('#lyr'); if (!box || !P.lyr?.synced) return;
  const ms = t * 1000; const L = P.lyr.lines; let k = -1;
  for (let i = 0; i < L.length; i++) { if (L[i].start <= ms + 150) k = i; else break; }
  if (k === lyrIdx) return; lyrIdx = k;
  $$('p', box).forEach((p, i) => p.classList.toggle('cur', i === k));
  const el = box.children[Math.max(0, k)]; if (el) box.scrollTo({ top: el.offsetTop - box.clientHeight * 0.4, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
function updNpPlay() { const b = $('#npPlay'); if (b) b.innerHTML = A.paused ? I.play : I.pause; }
function refreshQueue() { if (!$('#np').hidden && npTab === 'q') npBody(); }
function openNp() { if (!P.cur()) return; renderNp(); $('#np').hidden = false; document.body.style.overflow = 'hidden'; }
function closeNp() { $('#np').hidden = true; document.body.style.overflow = ''; }

// ---------- context menu ----------
function closeCtx() { $('.ctx')?.remove(); }
function ctx(x, y, items) {
  closeCtx();
  const m = document.createElement('div'); m.className = 'ctx'; m.setAttribute('role', 'menu');
  m.innerHTML = items.map((it, i) => `<button role="menuitem" data-ci="${i}">${esc(it[0])}</button>`).join('');
  document.body.append(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px'; m.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
  m.addEventListener('click', e => { const b = e.target.closest('[data-ci]'); if (b) { closeCtx(); items[+b.dataset.ci][1](); } });
  m.querySelector('button')?.focus();
}
const albumSongs = async id => arr((await api('getAlbum', { id })).album.song);
const playlistSongs = async id => arr((await api('getPlaylist', { id })).playlist.entry);
async function artistSongs(id) {
  const a = (await api('getArtist', { id })).artist;
  const albums = arr(a.album).sort((x, y) => (x.year || 0) - (y.year || 0));
  return (await Promise.all(albums.map(al => albumSongs(al.id)))).flat();
}
async function mix(id, kind = 'song') {
  toast('Making a mix…');
  const r = await api('getSimilarSongs2', { id, count: 60 }).catch(() => null);
  let songs = arr(r?.similarSongs2?.song);
  if (kind === 'song' && P.cur()?.id === id) songs = [P.cur(), ...songs.filter(s => s.id !== id)];
  if (songs.length < 2) { const rr = await api('getRandomSongs', { size: 60 }); songs = arr(rr.randomSongs?.song); toast('Not enough info for a mix, playing random songs'); }
  P.play(songs);
}
async function star(btn) {
  const on = btn.classList.contains('on'), key = btn.dataset.star, id = btn.dataset.id;
  try { await api(on ? 'unstar' : 'star', { [key]: id }); btn.classList.toggle('on', !on); toast(on ? 'Removed from favorites' : 'Added to favorites');
    if (key === 'id') P.q.forEach(s => { if (s.id === id) s.starred = on ? undefined : new Date().toISOString(); });
  } catch (e) { toast(e.message); }
}
function songMenu(btn, s, extra = []) {
  const b = btn.getBoundingClientRect();
  ctx(b.left - 150, b.bottom + 4, [
    ['Play next', () => P.playNext([s])], ['Add to queue', () => P.add([s])], ['Add to playlist…', () => addToPlaylist([s])], ['Instant mix', () => mix(s.id)], ...extra,
    [s.starred ? 'Remove from favorites' : 'Add to favorites', async () => { await api(s.starred ? 'unstar' : 'star', { id: s.id }); s.starred = s.starred ? undefined : 1; toast(s.starred ? 'Added to favorites' : 'Removed from favorites'); }],
    ...(s.albumId ? [['Go to album', () => { closeNp(); location.hash = '#/album/' + s.albumId; }]] : []),
    ...(s.artistId ? [['Go to artist', () => { closeNp(); location.hash = '#/artist/' + s.artistId; }]] : []),
  ]);
}
function collMenu(x, y, kind, id) {
  const get = kind === 'album' ? () => albumSongs(id) : kind === 'playlist' ? () => playlistSongs(id) : () => artistSongs(id);
  ctx(x, y, [['Play', async () => P.play(await get())], ['Shuffle', async () => P.play(await get(), 0, true)], ['Play next', async () => P.playNext(await get())], ['Add to queue', async () => P.add(await get())],
    ['Add to playlist…', async () => addToPlaylist(await get())],
    ...(kind === 'artist' ? [['Artist mix', () => artistMix(id)]] : [])]);
}
async function artistMix(id) {
  toast('Making a mix…');
  const a = (await api('getArtist', { id })).artist;
  const r = await api('getSimilarSongs2', { id, count: 60 }).catch(() => null);
  let songs = arr(r?.similarSongs2?.song);
  if (songs.length < 5) songs = shuffle(await artistSongs(id)).slice(0, 60);
  P.play(songs);
  void a;
}

// ---------- modal ----------
function modal(html, onReady) {
  closeModal(); closeCtx();
  const m = document.createElement('div'); m.className = 'modalWrap'; m.id = 'modal';
  m.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
  m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-mclose]')) closeModal(); });
  document.body.append(m); onReady?.(m.firstElementChild);
  m.querySelector('input,button')?.focus();
}
function closeModal() { $('#modal')?.remove(); }

// ---------- playlist editing ----------
async function myPlaylists() { return arr((await api('getPlaylists')).playlists?.playlist).filter(p => !p.owner || p.owner === ME?.user); }
function nameForm(title, value, btn, onSave) {
  modal(`<h2>${esc(title)}</h2><form id="mForm"><input id="mName" value="${esc(value)}" placeholder="Playlist name" maxlength="120" autocomplete="off" aria-label="Playlist name">
    <p class="err" id="mErr"></p><div class="acts"><button class="btn pri" type="submit">${esc(btn)}</button><button class="btn" type="button" data-mclose="1">Cancel</button></div></form>`, el => {
    $('#mForm', el).addEventListener('submit', async e => {
      e.preventDefault(); const name = $('#mName', el).value.trim(); if (!name) { $('#mErr', el).textContent = 'Give it a name.'; return; }
      try { await onSave(name); closeModal(); } catch (err) { $('#mErr', el).textContent = err.message; }
    });
    setTimeout(() => $('#mName', el).select(), 30);
  });
}
function newPlaylist(songs = []) {
  nameForm('New playlist', '', 'Create', async name => {
    const r = await api('createPlaylist', { name }, songs.map(s => ['songId', s.id]));
    toast(songs.length ? `Made “${name}” with ${songs.length} song${songs.length === 1 ? '' : 's'}` : `Made “${name}”`);
    const id = r.playlist?.id; if (id && !songs.length) location.hash = '#/playlist/' + id; else if (location.hash.startsWith('#/playlists')) route();
  });
}
async function addToPlaylist(songs, isQueue = false) {
  if (!songs.length) return;
  const pls = await myPlaylists();
  const label = isQueue ? `the queue (${songs.length} songs)` : songs.length === 1 ? `“${songs[0].title}”` : `${songs.length} songs`;
  modal(`<h2>Add ${esc(label)} to…</h2><button class="plPick new" data-pnew="1">${I.plus}<span>New playlist</span></button>
    <div class="plList">${pls.map(p => `<button class="plPick" data-pid="${esc(p.id)}"><span class="cov">${im(p.coverArt || p.id, 100)}</span><span><b>${esc(p.name)}</b><small>${p.songCount || 0} song${p.songCount === 1 ? '' : 's'}</small></span></button>`).join('')}</div>
    <div class="acts"><button class="btn" data-mclose="1">Cancel</button></div>`, el => {
    el.addEventListener('click', async e => {
      const b = e.target.closest('.plPick'); if (!b) return;
      if (b.dataset.pnew) return newPlaylist(songs);
      b.disabled = true;
      try {
        const p = pls.find(x => x.id === b.dataset.pid);
        const have = new Set(arr((await api('getPlaylist', { id: p.id })).playlist?.entry).map(x => x.id));
        const add = songs.filter(x => !have.has(x.id));
        if (add.length) await api('updatePlaylist', { playlistId: p.id }, add.map(x => ['songIdToAdd', x.id]));
        closeModal(); toast(add.length ? `Added to “${p.name}”` : `Already in “${p.name}”`);
      } catch (err) { b.disabled = false; toast(err.message); }
    });
  });
}
async function removeFromPlaylist(i) {
  if (!curPl) return;
  await api('updatePlaylist', { playlistId: curPl.id, songIndexToRemove: i }).then(() => { toast('Removed from playlist'); route(); }, e => toast(e.message));
}
function renamePlaylist() { if (curPl) nameForm('Rename playlist', curPl.name, 'Save', async name => { await api('updatePlaylist', { playlistId: curPl.id, name }); toast('Renamed'); route(); }); }
function deletePlaylist() {
  if (!curPl) return;
  modal(`<h2>Delete “${esc(curPl.name)}”?</h2><p class="dim">The songs stay in your library. Only the playlist goes away.</p><div class="acts"><button class="btn pri danger" id="mDel">Delete playlist</button><button class="btn" data-mclose="1">Cancel</button></div>`, el => {
    $('#mDel', el).addEventListener('click', async () => { try { await api('deletePlaylist', { id: curPl.id }); closeModal(); toast('Playlist deleted'); location.hash = '#/playlists'; } catch (e) { toast(e.message); } });
  });
}

// ---------- stats ----------
const nf = n => (n ?? 0).toLocaleString();
const bytesFmt = b => { const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; b = b || 0; while (b >= 1024 && i < 4) { b /= 1024; i++; } return `${b >= 100 || i === 0 ? Math.round(b) : b.toFixed(1)} ${u[i]}`; };
const hoursFmt = s => { const h = (s || 0) / 3600; return h >= 48 ? `${Math.round(h / 24).toLocaleString()} days` : h >= 1 ? `${h.toFixed(h >= 10 ? 0 : 1)} hours` : `${Math.round((s || 0) / 60)} min`; };
const bars = (rows, key, label) => { const max = Math.max(1, ...rows.map(r => r.songs)); return `<div class="bars">${rows.map(r => `<div class="bar"><span class="bl">${esc(label(r))}</span><span class="bt"><i style="width:${(r.songs / max * 100).toFixed(1)}%"></i></span><span class="bn">${nf(r.songs)}</span></div>`).join('')}</div>`; };
V.stats = async q => {
  app.innerHTML = `<div class="page"><div class="pageHead"><h1>Your library</h1></div><div class="tiles">${'<div class="tile sk" style="height:118px"></div>'.repeat(6)}</div></div>`;
  const st = await japi('/api/stats' + (q.get('fresh') ? '?fresh=1' : ''));
  const tile = (n, l, sub = '') => `<div class="tile"><div class="tn">${n}</div><div class="tl">${esc(l)}</div>${sub ? `<div class="ts">${sub}</div>` : ''}</div>`;
  const avg = st.songs ? bytesFmt(st.bytes / st.songs) : '';
  app.innerHTML = `<div class="page"><div class="pageHead"><div><h1>Your library</h1><p class="dim" style="margin:0">${st.scanning ? 'Navidrome is scanning right now. ' : ''}${st.lastScan ? 'Last scanned ' + new Date(st.lastScan).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : ''}</p></div><a class="btn" href="#/stats?fresh=${Date.now()}">Refresh</a></div>
    <div class="tiles">${tile(nf(st.songs), 'Songs', `${nf(st.plays)} plays`)}${tile(nf(st.albums), 'Albums')}${tile(nf(st.artists), 'Artists')}${tile(hoursFmt(st.seconds), 'Of music', st.seconds >= 172800 ? `${nf(Math.round(st.seconds / 3600))} hours` : '')}${tile(bytesFmt(st.bytes), 'On disk', avg ? avg + ' per song' : '')}${tile(nf(st.playlists), 'Playlists', `${nf(st.favorites.songs)} favorite songs`)}</div>
    ${st.lidarr ? `<h2 class="sub">Requests</h2><div class="tiles">${tile(nf(st.lidarr.downloading), 'Downloading now')}${tile(nf(st.lidarr.missing), 'Wanted, not found yet')}${tile(nf(st.lidarr.following), 'Artists followed in Lidarr', `${nf(st.lidarr.artists)} in Lidarr`)}</div>` : ''}
    <div class="statCols">
      ${st.genres.length ? `<section><h2 class="sub">Top genres</h2>${bars(st.genres, 'songs', r => r.name)}</section>` : ''}
      ${st.decades.length ? `<section><h2 class="sub">By decade</h2>${bars(st.decades, 'songs', r => r.decade + 's')}</section>` : ''}
      ${st.formats.length ? `<section><h2 class="sub">Formats</h2>${bars(st.formats, 'songs', r => r.name)}</section>` : ''}
    </div></div>`;
};

// ---------- events ----------
document.addEventListener('click', async e => {
  const t = e.target;
  if (!t.closest('.ctx') && $('.ctx')) closeCtx();
  if (!t.closest('#userMenu,#userBtn')) $('#userMenu').hidden = true;
  const ip = t.closest('[data-impplay]'); if (ip) { const im = importItem.cur; const idx = im.tracks.filter(x => x.songId).indexOf(im.tracks[+ip.dataset.impplay]); P.play(lists.imp, Math.max(0, idx)); return; }
  const b = t.closest('button,[data-pa],.tr,#openNp,[data-bio]'); if (!b) return;
  const d = b.dataset;
  if (d.qplay) { e.preventDefault(); e.stopPropagation(); const songs = d.qplay === 'album' ? await albumSongs(d.id) : await playlistSongs(d.id); P.play(songs, 0, !!d.shuffle); return; }
  if (d.playlist) { const l = lists[d.playlist]; if (l) P.play(l, +(d.i || 0), !!d.shuffle); return; }
  if (d.artplay) { P.play(await artistSongs(d.artplay), 0, !!d.shuffle); return; }
  if (d.artmix) return artistMix(d.artmix);
  if (d.tmenu != null) { e.stopPropagation(); const l = lists[d.list]; if (!l) return;
    const i = +d.tmenu; const extra = d.list === 'pl' && curPl ? [['Remove from this playlist', () => removeFromPlaylist(i)]] : [];
    songMenu(b, l[i], extra); return; }
  if (d.newpl) return newPlaylist();
  if (d.plrename) return renamePlaylist();
  if (d.pldelete) return deletePlaylist();
  if (d.savequeue) return P.cur() && addToPlaylist(P.q.slice(), true);
  if (d.amenu) { const r = b.getBoundingClientRect(); return collMenu(r.left, r.bottom + 4, 'album', d.amenu); }
  if (d.star) return star(b);
  if (d.req) return doRequest(b);
  if (d.imp) return impAction(b);
  if (d.go) { location.hash = d.go; return; }
  if (d.hero != null) return V.home.jump?.(+d.hero);
  if (d.sort) { location.hash = '#/albums?sort=' + d.sort; return; }
  if (d.nptab) { npTab = d.nptab; store.set('npTab', npTab); $$('[data-nptab]').forEach(x => x.classList.toggle('pri', x.dataset.nptab === npTab)); npBody(); return; }
  if (d.bio != null) { b.classList.toggle('open'); return; }
  if (b.id === 'openNp' || b.closest('#openNp')) return openNp();
  if (d.pa) {
    ({ toggle: () => P.toggle(), next: () => P.next(), prev: () => P.prev(), shuffle: () => P.toggleShuffle(), repeat: () => P.cycleRepeat(), close: closeNp,
       queue: () => { npTab = 'q'; store.set('npTab', 'q'); openNp(); }, mix: () => P.cur() && mix(P.cur().id) })[d.pa]?.();
    return;
  }
  if (b.classList.contains('tr')) {
    if (d.list === 'queue') { P.load(P.i + 1 + +d.i); return; }
    const l = lists[d.list]; if (l) P.play(l, +d.i);
  }
});
document.addEventListener('contextmenu', e => {
  const c = e.target.closest('[data-ctx]'); const tr = e.target.closest('.tr');
  if (c) { e.preventDefault(); collMenu(e.clientX, e.clientY, c.dataset.ctx, c.dataset.id); }
  else if (tr && lists[tr.dataset.list]) { e.preventDefault(); const s = lists[tr.dataset.list][+tr.dataset.i]; ctx(e.clientX, e.clientY, [['Play next', () => P.playNext([s])], ['Add to queue', () => P.add([s])], ['Instant mix', () => mix(s.id)]]); }
});
// long-press = context menu on touch
let lp; document.addEventListener('touchstart', e => { const c = e.target.closest('[data-ctx]'); if (!c) return; const t0 = e.touches[0]; lp = setTimeout(() => { lp = 'fired'; collMenu(t0.clientX, t0.clientY, c.dataset.ctx, c.dataset.id); }, 550); }, { passive: true });
document.addEventListener('touchend', e => { if (lp === 'fired') { e.preventDefault(); } clearTimeout(lp); lp = null; });
document.addEventListener('touchmove', () => { clearTimeout(lp); lp = null; }, { passive: true });
document.addEventListener('input', e => {
  if (e.target.id === 'vol') { A.volume = e.target.value / 100; e.target.style.setProperty('--p', e.target.value + '%'); store.set('vol', A.volume); }
  if (e.target.id === 'seek') { const s = e.target; s.dataset.drag = 1; s.style.setProperty('--p', s.value / 10 + '%'); $('#tNow').textContent = fmt((A.duration || 0) * s.value / 1000); }
});
document.addEventListener('change', e => { if (e.target.id === 'seek') { const s = e.target; if (A.duration) A.currentTime = A.duration * s.value / 1000; delete s.dataset.drag; } });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if ($('#modal')) return closeModal(); if ($('.ctx')) return closeCtx(); if (!$('#np').hidden) return closeNp(); }
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
  if ((e.key === 'Enter') && document.activeElement?.matches('.tr,#openNp')) { document.activeElement.click(); return; }
  if (e.key === ' ' && !document.activeElement?.matches('button,a')) { e.preventDefault(); P.toggle(); }
  else if (e.key === 'ArrowRight' && e.shiftKey) P.next(); else if (e.key === 'ArrowLeft' && e.shiftKey) P.prev();
  else if (e.key === '/') { e.preventDefault(); location.hash = '#/search'; }
});
$('#topSearch').addEventListener('submit', e => { e.preventDefault(); const v = $('#topQ').value.trim(); location.hash = '#/search?q=' + encodeURIComponent(v); $('#topQ').value = ''; });
$('#userBtn').addEventListener('click', () => { $('#userMenu').hidden = !$('#userMenu').hidden; });
$('#logout').addEventListener('click', async () => { A.pause(); await japi('/api/logout', {}).catch(() => {}); location.hash = ''; location.reload(); });
addEventListener('beforeunload', () => P.save());

// ---------- auth ----------
function showLogin() { ME = null; $('#shell').hidden = true; $('#mini').hidden = true; closeNp(); $('#login').hidden = false; setTimeout(() => $('#loginForm input')?.focus(), 50); }
function start(me) {
  ME = me; $('#login').hidden = true; $('#shell').hidden = false; $('#userName').textContent = 'Signed in as ' + me.user;
  $$('#navReq,.reqLink').forEach(a => { a.hidden = !me.lidarr; });
  P.restore(); route();
}
$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault(); const f = new FormData(e.target); $('#loginErr').textContent = '';
  const btn = $('button', e.target); btn.disabled = true; btn.textContent = 'Signing in…';
  try { start(await japi('/api/login', { username: f.get('username'), password: f.get('password') })); }
  catch (err) { $('#loginErr').textContent = err.message; }
  btn.disabled = false; btn.textContent = 'Sign in';
});
fetch('/api/me').then(r => r.ok ? r.json() : null).then(me => me ? start(me) : showLogin()).catch(showLogin);
})();
