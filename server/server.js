// Moontune: a Moonfin-style music web app for Navidrome (playback) and Lidarr (requests).
// Zero dependencies: needs Node 20+. Config comes from environment variables (see README.md).
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Readable } = require('stream');

const PORT = +(process.env.PORT || 4545);
const NAVIDROME = (process.env.NAVIDROME_URL || 'http://localhost:4533').replace(/\/+$/, '');
const LIDARR = (process.env.LIDARR_URL || '').replace(/\/+$/, '');
// The Lidarr API key can be given directly, or read from Lidarr's config.xml mounted into the container.
const LIDARR_CONFIG = process.env.LIDARR_CONFIG || '/lidarr/config.xml';
let LIDARR_KEY = process.env.LIDARR_API_KEY || '';
if (!LIDARR_KEY) { try { LIDARR_KEY = (fs.readFileSync(LIDARR_CONFIG, 'utf8').match(/<ApiKey>([^<]+)<\/ApiKey>/) || [])[1] || ''; } catch {} }
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const PUBLIC = path.join(__dirname, 'public');
const CLIENT = 'moontune';
const lidarrOn = () => !!(LIDARR && LIDARR_KEY);

fs.mkdirSync(DATA, { recursive: true });

// ---------- sessions (Navidrome token + salt, never the password) ----------
const SESS_FILE = path.join(DATA, 'sessions.json');
let sessions = {};
try { sessions = JSON.parse(fs.readFileSync(SESS_FILE, 'utf8')); } catch { sessions = {}; }
let saveTimer;
const saveSessions = () => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => fs.writeFile(SESS_FILE, JSON.stringify(sessions), () => {}), 200);
};
const md5 = s => crypto.createHash('md5').update(s).digest('hex');
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(p => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
const session = req => { const id = cookies(req).mt_sid; return id && sessions[id] ? sessions[id] : null; };
const authParams = s => new URLSearchParams({ u: s.u, t: s.t, s: s.s, v: '1.16.1', c: CLIENT });

// ---------- helpers ----------
const send = (res, code, body, headers = {}) => {
  const isObj = typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(code, { 'Content-Type': isObj ? 'application/json' : 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(isObj ? JSON.stringify(body) : body);
};
const readBody = req => new Promise((ok, bad) => {
  let d = ''; req.on('data', c => { d += c; if (d.length > 1e6) req.destroy(); });
  req.on('end', () => { try { ok(d ? JSON.parse(d) : {}); } catch (e) { bad(e); } }); req.on('error', bad);
});
async function subsonic(s, method, params = {}, extra = []) {
  const q = authParams(s); q.set('f', 'json');
  for (const [k, v] of Object.entries(params)) q.set(k, v);
  for (const [k, v] of extra) q.append(k, v);
  const r = await fetch(`${NAVIDROME}/rest/${method}?${q}`);
  const j = await r.json();
  return j['subsonic-response'];
}

// ---------- Lidarr ----------
async function lidarr(p, opts = {}) {
  const r = await fetch(`${LIDARR}/api/v1${p}`, {
    ...opts, headers: { 'X-Api-Key': LIDARR_KEY, 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  const text = await r.text();
  let j; try { j = text ? JSON.parse(text) : null; } catch { j = text; }
  if (!r.ok) { const msg = Array.isArray(j) ? j.map(x => x.errorMessage || x.message).join(' ') : (j && j.message) || String(j || r.statusText);
    const e = new Error(`Lidarr said: ${msg}`.slice(0, 300)); e.status = r.status; throw e; }
  return j;
}
let defaults = null;
async function lidarrDefaults() {
  if (defaults) return defaults;
  const [qp, mp, rf] = await Promise.all([lidarr('/qualityprofile'), lidarr('/metadataprofile'), lidarr('/rootfolder')]);
  const pick = (list, want, key = 'name') => (want && list.find(x => String(x.id) === want || x[key] === want)) || list[0];
  const q = pick(qp, process.env.LIDARR_QUALITY_PROFILE), m = pick(mp.filter(x => x.name !== 'None'), process.env.LIDARR_METADATA_PROFILE) || mp[0];
  const r = pick(rf, process.env.LIDARR_ROOT_FOLDER, 'path');
  if (!q || !m || !r) throw new Error('Lidarr needs a quality profile, metadata profile and root folder set up first.');
  defaults = { qualityProfileId: q.id, metadataProfileId: m.id, rootFolderPath: r.path };
  return defaults;
}
const img = (images = [], type) => { const i = images.find(x => x.coverType === type) || images[0]; return i ? (i.remoteUrl || i.url || '') : ''; };
const albumStatus = a => {
  if (!a.id) return 'available';
  const st = a.statistics || {};
  if (st.trackFileCount > 0 && st.percentOfTracks >= 100) return 'have';
  if (st.trackFileCount > 0) return 'partial';
  return a.monitored ? 'requested' : 'available';
};
const normAlbum = a => ({
  foreignAlbumId: a.foreignAlbumId, title: a.title, artist: a.artist?.artistName || '', foreignArtistId: a.artist?.foreignArtistId || '',
  year: a.releaseDate ? +a.releaseDate.slice(0, 4) : null, type: a.albumType || '', cover: img(a.images, 'cover') || img(a.remoteCover ? [{ remoteUrl: a.remoteCover }] : []),
  tracks: a.statistics?.totalTrackCount || null, status: albumStatus(a), lidarrId: a.id || null,
});
const normArtist = a => ({
  foreignArtistId: a.foreignArtistId, name: a.artistName, image: img(a.images, 'poster') || img(a.images, 'fanart') || a.remotePoster || '',
  overview: (a.overview || '').slice(0, 300), status: a.id ? (a.monitored ? 'following' : 'added') : 'available', lidarrId: a.id || null,
});
async function lidarrSearch(term) {
  const t = encodeURIComponent(term);
  const [al, ar] = await Promise.allSettled([lidarr(`/album/lookup?term=${t}`), lidarr(`/artist/lookup?term=${t}`)]);
  if (al.status === 'rejected' && ar.status === 'rejected') throw al.reason;
  const albums = al.value || [], artists = ar.value || [];
  return { albums: (albums || []).slice(0, 40).map(normAlbum), artists: (artists || []).slice(0, 12).map(normArtist) };
}
async function requestAlbum(foreignAlbumId) {
  const d = await lidarrDefaults();
  const found = await lidarr(`/album/lookup?term=${encodeURIComponent('lidarr:' + foreignAlbumId)}`);
  const al = (found || []).find(a => a.foreignAlbumId === foreignAlbumId);
  if (!al) throw new Error('Lidarr could not find that album.');
  if (al.id) { // already known to Lidarr: monitor it and search
    await lidarr('/album/monitor', { method: 'PUT', body: JSON.stringify({ albumIds: [al.id], monitored: true }) });
    await lidarr('/command', { method: 'POST', body: JSON.stringify({ name: 'AlbumSearch', albumIds: [al.id] }) });
    return { status: 'requested' };
  }
  const artist = al.artist || {};
  const existing = artist.foreignArtistId ? (await lidarr('/artist')).find(x => x.foreignArtistId === artist.foreignArtistId) : null;
  const body = {
    ...al, monitored: true, addOptions: { searchForNewAlbum: true },
    artist: existing || { ...artist, ...d, monitored: true, monitorNewItems: 'none', addOptions: { monitor: 'none', searchForMissingAlbums: false } },
  };
  if (existing) body.artistId = existing.id;
  await lidarr('/album', { method: 'POST', body: JSON.stringify(body) });
  return { status: 'requested' };
}
async function requestArtist(foreignArtistId) {
  const d = await lidarrDefaults();
  const list = await lidarr(`/artist/lookup?term=${encodeURIComponent('lidarr:' + foreignArtistId)}`);
  const ar = (list || []).find(a => a.foreignArtistId === foreignArtistId) || (list || [])[0];
  if (!ar) throw new Error('Lidarr could not find that artist.');
  if (ar.id) {
    const full = await lidarr(`/artist/${ar.id}`);
    await lidarr(`/artist/${ar.id}`, { method: 'PUT', body: JSON.stringify({ ...full, monitored: true, monitorNewItems: 'all' }) });
    return { status: 'following' };
  }
  await lidarr('/artist', { method: 'POST', body: JSON.stringify({ ...ar, ...d, monitored: true, monitorNewItems: 'all', addOptions: { monitor: 'all', searchForMissingAlbums: true } }) });
  return { status: 'following' };
}

// ---------- library stats (cached for 10 minutes per user) ----------
const statsCache = {};
async function libraryStats(s, fresh) {
  const c = statsCache[s.u];
  if (!fresh && c && Date.now() - c.at < 10 * 60 * 1000) return c.data;
  const ok = r => (r && r.status === 'ok' ? r : {});
  const [scan, artists, genres, playlists, starred] = await Promise.all([
    subsonic(s, 'getScanStatus').then(ok), subsonic(s, 'getArtists').then(ok), subsonic(s, 'getGenres').then(ok),
    subsonic(s, 'getPlaylists').then(ok), subsonic(s, 'getStarred2').then(ok)]);
  // walk every song once (empty search returns the whole library, 500 at a time)
  let songs = 0, seconds = 0, bytes = 0, plays = 0; const fmt = {}, decades = {}, albums = new Set();
  for (let off = 0; off < 200000; off += 500) {
    const r = ok(await subsonic(s, 'search3', { query: '', songCount: 500, songOffset: off, albumCount: 0, artistCount: 0 }));
    const page = r.searchResult3?.song || [];
    for (const x of page) {
      songs++; seconds += x.duration || 0; bytes += x.size || 0; plays += x.playCount || 0;
      if (x.albumId) albums.add(x.albumId);
      const f = (x.suffix || 'other').toUpperCase(); fmt[f] = (fmt[f] || 0) + 1;
      if (x.year) { const d = Math.floor(x.year / 10) * 10; decades[d] = (decades[d] || 0) + 1; }
    }
    if (page.length < 500) break;
  }
  const artistList = (artists.artists?.index || []).flatMap(i => i.artist || []);
  const data = {
    songs, albums: albums.size, artists: artistList.length, seconds, bytes, plays,
    playlists: (playlists.playlists?.playlist || []).length,
    favorites: { songs: (starred.starred2?.song || []).length, albums: (starred.starred2?.album || []).length, artists: (starred.starred2?.artist || []).length },
    genres: (genres.genres?.genre || []).filter(g => g.songCount).sort((a, b) => b.songCount - a.songCount).slice(0, 12).map(g => ({ name: g.value, songs: g.songCount, albums: g.albumCount })),
    formats: Object.entries(fmt).sort((a, b) => b[1] - a[1]).map(([name, songs]) => ({ name, songs })),
    decades: Object.entries(decades).sort((a, b) => a[0] - b[0]).map(([decade, songs]) => ({ decade: +decade, songs })),
    lastScan: scan.scanStatus?.lastScan || null, scanning: !!scan.scanStatus?.scanning,
    lidarr: null,
  };
  if (lidarrOn()) {
    const [q, m, ar] = await Promise.all([lidarr('/queue?pageSize=1').catch(() => null), lidarr('/wanted/missing?pageSize=1&monitored=true').catch(() => null), lidarr('/artist').catch(() => null)]);
    data.lidarr = { downloading: q?.totalRecords ?? null, missing: m?.totalRecords ?? null, artists: Array.isArray(ar) ? ar.length : null, following: Array.isArray(ar) ? ar.filter(a => a.monitored).length : null };
  }
  statsCache[s.u] = { at: Date.now(), data };
  return data;
}

// ---------- playlist import ----------
const importer = require('./import.js')({ DATA, subsonic, requestAlbum, lidarrOn });
setInterval(() => importer.refreshAll().catch(() => {}), 20 * 60 * 1000);

// ---------- Navidrome proxy (keeps credentials server-side, supports Range for seeking) ----------
const PASS_REQ = ['range', 'if-none-match', 'if-modified-since', 'accept'];
const PASS_RES = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified', 'cache-control', 'content-disposition'];
async function proxyRest(req, res, s, url) {
  const method = url.pathname.replace(/^\/rest\//, '').replace(/[^A-Za-z0-9.]/g, '');
  const q = new URLSearchParams(url.search);
  for (const k of ['u', 'p', 't', 's', 'c', 'v', 'apiKey']) q.delete(k);
  for (const [k, v] of authParams(s)) q.set(k, v);
  const headers = { 'accept-encoding': 'identity' }; for (const h of PASS_REQ) if (req.headers[h]) headers[h] = req.headers[h];
  const ac = new AbortController(); req.on('close', () => ac.abort());
  let r;
  try { r = await fetch(`${NAVIDROME}/rest/${method}?${q}`, { headers, signal: ac.signal }); }
  catch (e) { if (!res.headersSent) send(res, 502, { error: 'Navidrome is not reachable: ' + e.message }); return; }
  const out = {}; for (const h of PASS_RES) { const v = r.headers.get(h); if (v) out[h] = v; }
  if (/^getCoverArt/.test(method) && r.ok) out['cache-control'] = 'private, max-age=604800';
  res.writeHead(r.status, out);
  if (!r.body) return res.end();
  Readable.fromWeb(r.body).on('error', () => res.destroy()).pipe(res);
}

// ---------- static files ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/manifest+json', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
function serveStatic(res, pathname) {
  let p = path.normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '');
  if (p === '/' || p === '\\') p = '/index.html';
  const file = path.join(PUBLIC, p);
  if (!file.startsWith(PUBLIC)) return send(res, 403, 'Forbidden');
  fs.stat(file, (err, st) => {
    const f = !err && st.isFile() ? file : path.join(PUBLIC, 'index.html');
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': f.endsWith('index.html') ? 'no-cache' : 'public, max-age=3600' });
    fs.createReadStream(f).pipe(res);
  });
}

// ---------- routes ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    if (p === '/api/login' && req.method === 'POST') {
      const { username, password } = await readBody(req);
      if (!username || !password) return send(res, 400, { error: 'Enter your Navidrome username and password.' });
      const salt = crypto.randomBytes(6).toString('hex');
      const s = { u: String(username), t: md5(String(password) + salt), s: salt };
      let r; try { r = await subsonic(s, 'ping'); } catch (e) { return send(res, 502, { error: 'Navidrome is not reachable at ' + NAVIDROME }); }
      if (!r || r.status !== 'ok') return send(res, 401, { error: 'Wrong username or password.' });
      const id = crypto.randomBytes(24).toString('hex');
      sessions[id] = { ...s, created: Date.now() }; saveSessions();
      return send(res, 200, { user: s.u, lidarr: lidarrOn() }, { 'Set-Cookie': `mt_sid=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000` });
    }
    if (p === '/api/logout' && req.method === 'POST') {
      const id = cookies(req).mt_sid; if (id) { delete sessions[id]; saveSessions(); }
      return send(res, 200, { ok: true }, { 'Set-Cookie': 'mt_sid=; Path=/; Max-Age=0' });
    }
    if (p === '/api/health') return send(res, 200, { ok: true });
    if (p.startsWith('/api/') || p.startsWith('/rest/')) {
      const s = session(req);
      if (!s) return send(res, 401, { error: 'Not signed in' });
      if (p.startsWith('/rest/')) return proxyRest(req, res, s, url);
      if (p === '/api/me') return send(res, 200, { user: s.u, lidarr: lidarrOn() });
      if (p === '/api/stats') return send(res, 200, await libraryStats(s, url.searchParams.has('fresh')));
      if (p === '/api/imports') {
        if (req.method === 'POST') return send(res, 200, await importer.create(s.u, s, await readBody(req)));
        return send(res, 200, importer.list(s.u));
      }
      const im = p.match(/^\/api\/imports\/([a-f0-9]+)(?:\/([a-z]+))?$/);
      if (im) {
        if (req.method === 'POST' && im[2]) return send(res, 200, await importer.action(s.u, s, im[1], im[2]));
        return send(res, 200, importer.get(s.u, im[1]));
      }
      if (p.startsWith('/api/request')) {
        if (!lidarrOn()) return send(res, 503, { error: 'Requests are off: set LIDARR_URL and LIDARR_API_KEY.' });
        if (p === '/api/request/search') {
          const term = (url.searchParams.get('term') || '').trim();
          if (term.length < 2) return send(res, 200, { albums: [], artists: [] });
          return send(res, 200, await lidarrSearch(term));
        }
        if (req.method === 'POST' && p === '/api/request/album') { const b = await readBody(req); return send(res, 200, await requestAlbum(String(b.foreignAlbumId || ''))); }
        if (req.method === 'POST' && p === '/api/request/artist') { const b = await readBody(req); return send(res, 200, await requestArtist(String(b.foreignArtistId || ''))); }
      }
      return send(res, 404, { error: 'Not found' });
    }
    if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(res, p);
    send(res, 405, 'Method not allowed');
  } catch (e) {
    console.error(new Date().toISOString(), p, e.message);
    if (!res.headersSent) send(res, e.status && e.status < 500 ? 400 : 500, { error: e.message });
  }
});
server.listen(PORT, () => console.log(`Moontune on :${PORT}  navidrome=${NAVIDROME}  lidarr=${lidarrOn() ? LIDARR : 'off'}`));
