// Playlist import: Spotify link or pasted "Artist - Title" lines -> match songs -> request albums in Lidarr
// -> mirror as a Navidrome playlist. Lidarr works in albums, so each song becomes a request for the album it's on.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SPOTIFY_EMBED = process.env.SPOTIFY_EMBED_BASE || 'https://open.spotify.com/embed';
const MB = process.env.MUSICBRAINZ_URL || 'https://musicbrainz.org/ws/2';
const UA = 'Moontune/1.0 (self-hosted music app)';

module.exports = function makeImporter({ DATA, subsonic, requestAlbum, lidarrOn }) {
  const FILE = path.join(DATA, 'imports.json');
  let imports = {};
  try { imports = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { imports = {}; }
  for (const im of Object.values(imports)) if (im.state === 'matching' || im.state === 'requesting') im.state = 'paused';
  let saveT; const save = () => { clearTimeout(saveT); saveT = setTimeout(() => fs.writeFile(FILE, JSON.stringify(imports), () => {}), 300); };

  // ---------- text helpers ----------
  const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();
  const cleanTitle = t => String(t || '')
    .replace(/\s+-\s+(\d{4}\s+)?(remaster(ed)?|re-?master|live|mono|stereo|single|radio|edit|version|deluxe|bonus|from|feat|with).*$/i, '')
    .replace(/\s*[([](feat\.?|ft\.?|with|from|remaster(ed)?|\d{4} remaster|single|radio edit|explicit|clean)[^)\]]*[)\]]/gi, '')
    .trim();
  const sameish = (a, b) => { a = norm(a); b = norm(b); return !!a && !!b && (a === b || a.startsWith(b) || b.startsWith(a)); };

  // ---------- sources ----------
  function spotifyRef(input) {
    const m = String(input).match(/(?:open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?|spotify:)(playlist|album)[/:]([A-Za-z0-9]{10,40})/);
    return m ? { kind: m[1], id: m[2] } : null;
  }
  function findTrackList(o, depth = 0) {
    if (!o || typeof o !== 'object' || depth > 12) return null;
    if (Array.isArray(o.trackList) && o.trackList.length) return o;
    for (const v of Object.values(o)) { const r = findTrackList(v, depth + 1); if (r) return r; }
    return null;
  }
  async function fromSpotify(ref) {
    const r = await fetch(`${SPOTIFY_EMBED}/${ref.kind}/${ref.id}`, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36', 'Accept-Language': 'en' } });
    if (r.status === 404) throw new Error("Spotify says that playlist doesn't exist. Is it public?");
    if (!r.ok) throw new Error(`Spotify answered ${r.status}.`);
    const html = await r.text();
    const m = html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (!m) throw new Error("Couldn't read that Spotify page. Try pasting the track list instead.");
    const ent = findTrackList(JSON.parse(m[1]));
    if (!ent) throw new Error("That Spotify playlist looks empty or private.");
    const img = ent.coverArt?.sources?.slice(-1)[0]?.url || ent.visualIdentity?.image?.slice(-1)[0]?.url || '';
    const tracks = ent.trackList.map(t => {
      const artists = Array.isArray(t.artists) ? t.artists.map(a => a.name || a).filter(Boolean) : String(t.subtitle || '').split(/,\s*/).filter(Boolean);
      return { title: t.title || t.name || '', artist: artists[0] || '', artists, duration: Math.round((t.duration || 0) / 1000) };
    }).filter(t => t.title);
    return { name: ent.name || ent.title || 'Spotify playlist', owner: ent.subtitle || '', image: img, source: `https://open.spotify.com/${ref.kind}/${ref.id}`, tracks };
  }
  function fromText(text) {
    const tracks = [];
    for (let line of String(text).split(/\r?\n/)) {
      line = line.trim(); if (!line || /^(track|title|artist)\s*(name)?\s*[,\t]/i.test(line)) continue;
      let artist = '', title = '';
      const csv = line.match(/^"?([^",\t]+)"?\s*[,\t]\s*"?([^",\t]+)"?/);
      const dash = line.split(/\s+[-–—]\s+/);
      if (dash.length >= 2) { artist = dash[0]; title = dash.slice(1).join(' - '); }
      else if (csv) { title = csv[1]; artist = csv[2]; } // Exportify-style CSV: Track Name, Artist Name(s)
      else { title = line; }
      title = title.replace(/^\d+[.)]\s*/, '').trim(); artist = artist.replace(/^\d+[.)]\s*/, '').trim();
      if (title) tracks.push({ title, artist, artists: artist ? [artist] : [], duration: 0 });
    }
    return { name: 'Pasted list', owner: '', image: '', source: '', tracks: tracks.slice(0, 1000) };
  }

  // ---------- matching ----------
  let mbLast = 0;
  async function mbGet(p) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const wait = mbLast + 1100 - Date.now(); if (wait > 0) await new Promise(r => setTimeout(r, wait));
      mbLast = Date.now();
      const r = await fetch(`${MB}${p}`, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
      if (r.status === 503 || r.status === 429) { await new Promise(r => setTimeout(r, 2000 * (attempt + 1))); continue; }
      if (!r.ok) throw new Error(`MusicBrainz ${r.status}`);
      return r.json();
    }
    throw new Error('MusicBrainz is busy');
  }
  const BAD = ['Compilation', 'Live', 'Remix', 'DJ-mix', 'Mixtape/Street', 'Demo', 'Interview', 'Spokenword', 'Audiobook'];
  const TYPE_RANK = { Album: 0, EP: 1, Single: 2 };
  async function mbAlbumFor(t) {
    const q = `recording:"${cleanTitle(t.title).replace(/"/g, '')}"` + (t.artist ? ` AND artist:"${t.artist.replace(/"/g, '')}"` : '');
    const j = await mbGet(`/recording?fmt=json&limit=15&query=${encodeURIComponent(q)}`);
    let best = null;
    for (const rec of j.recordings || []) {
      if ((rec.score || 0) < 80 || rec.video) continue;
      if (!sameish(cleanTitle(rec.title), cleanTitle(t.title))) continue;
      const recArtist = (rec['artist-credit'] || []).map(c => c.name).join(' ');
      if (t.artist && !norm(recArtist).includes(norm(t.artist)) && !norm(t.artist).includes(norm((rec['artist-credit'] || [])[0]?.name))) continue;
      for (const rel of rec.releases || []) {
        const rg = rel['release-group'] || {}; if (!rg.id) continue;
        const sec = rg['secondary-types'] || [];
        if (sec.some(s => BAD.includes(s))) continue;
        const va = (rel['artist-credit'] || []).some(c => c.name === 'Various Artists');
        const score = (TYPE_RANK[rg['primary-type']] ?? 3) * 10 + (sec.length ? 5 : 0) + (rel.status && rel.status !== 'Official' ? 4 : 0) + (va ? 8 : 0)
          + (rel.date ? (parseInt(rel.date, 10) || 3000) / 10000 : .9);
        if (!best || score < best.score) best = { score, id: rg.id, title: rg.title || rel.title, type: rg['primary-type'] || '', year: parseInt(rel.date, 10) || null, artist: (rec['artist-credit'] || [])[0]?.name || t.artist };
      }
    }
    return best;
  }
  async function inLibrary(s, t) {
    const q = `${cleanTitle(t.title)} ${t.artist}`.trim();
    const r = await subsonic(s, 'search3', { query: q, songCount: 20, albumCount: 0, artistCount: 0 }).catch(() => null);
    let songs = r?.searchResult3?.song || [];
    if (!songs.length) { const r2 = await subsonic(s, 'search3', { query: cleanTitle(t.title), songCount: 30, albumCount: 0, artistCount: 0 }).catch(() => null); songs = r2?.searchResult3?.song || []; }
    return songs.find(x => sameish(cleanTitle(x.title), cleanTitle(t.title)) && (!t.artist || norm(x.artist).includes(norm(t.artist)) || norm(t.artist).includes(norm(x.artist)))) || null;
  }

  // ---------- jobs ----------
  const pub = im => ({ hasLidarr: lidarrOn(), id: im.id, name: im.name, owner: im.owner, image: im.image, source: im.source, state: im.state, error: im.error, created: im.created,
    autoRequest: im.autoRequest, playlistId: im.playlistId, tracks: im.tracks, counts: counts(im) });
  const counts = im => { const c = { total: im.tracks.length, have: 0, requested: 0, ready: 0, notfound: 0, pending: 0 };
    for (const t of im.tracks) c[{ have: 'have', requested: 'requested', ready: 'ready', notfound: 'notfound', error: 'notfound' }[t.status] || 'pending']++; return c; };

  async function runMatch(im, s) {
    im.state = 'matching'; save();
    for (const t of im.tracks) {
      if (im.cancel) break;
      if (t.status && t.status !== 'pending' && t.status !== 'error') continue;
      try {
        const song = await inLibrary(s, t);
        if (song) { Object.assign(t, { status: 'have', songId: song.id }); save(); continue; }
        const al = await mbAlbumFor(t);
        if (!al) { t.status = 'notfound'; save(); continue; }
        Object.assign(t, { status: 'ready', album: al });
      } catch (e) { t.status = 'error'; t.error = e.message; }
      save();
    }
    if (im.autoRequest && lidarrOn() && !im.cancel) await runRequest(im);
    im.state = im.cancel ? 'paused' : 'done'; im.cancel = false; save();
    if (im.playlistId || im.makePlaylist) await syncPlaylist(im, s).catch(() => {});
  }
  async function runRequest(im) {
    if (!lidarrOn()) throw new Error('Requests are off: Lidarr is not set up.');
    im.state = 'requesting'; save();
    const done = {};
    for (const t of im.tracks) {
      if (t.status !== 'ready' || !t.album) continue;
      const id = t.album.id;
      if (!(id in done)) {
        try { await requestAlbum(id); done[id] = 'requested'; }
        catch (e) { done[id] = /already|exists/i.test(e.message) ? 'requested' : 'error:' + e.message; }
      }
      if (done[id] === 'requested') { t.status = 'requested'; delete t.error; } else { t.error = done[id].slice(6); }
      save();
    }
  }
  async function recheck(im, s) {
    for (const t of im.tracks) {
      if (t.status === 'have') continue;
      const song = await inLibrary(s, t); if (song) Object.assign(t, { status: 'have', songId: song.id });
    }
    save();
  }
  async function syncPlaylist(im, s) {
    const ids = im.tracks.filter(t => t.status === 'have' && t.songId).map(t => t.songId);
    if (!ids.length) return 0;
    const q = new URLSearchParams(); if (im.playlistId) q.set('playlistId', im.playlistId); else q.set('name', im.name);
    const params = Object.fromEntries(q); const extra = ids.map(id => ['songId', id]);
    const r = await subsonic(s, 'createPlaylist', params, extra);
    const pid = r?.playlist?.id; if (r?.status !== 'ok') throw new Error(r?.error?.message || 'Navidrome refused the playlist');
    if (pid) im.playlistId = pid; im.makePlaylist = true; save();
    return ids.length;
  }

  return {
    // every so often, look for requested songs that have landed in the library and add them to the playlist
    async refreshAll() {
      const month = Date.now() - 30 * 864e5;
      for (const im of Object.values(imports)) {
        if (!im.auth || im.created < month || im.state === 'matching' || im.state === 'requesting') continue;
        if (!im.tracks.some(t => t.status === 'requested')) continue;
        await recheck(im, im.auth); if (im.makePlaylist || im.playlistId) await syncPlaylist(im, im.auth).catch(() => {});
      }
    },
    async create(user, s, { input, autoRequest = true, makePlaylist = true }) {
      input = String(input || '').trim(); if (!input) throw Object.assign(new Error('Paste a Spotify playlist link or a list of songs.'), { status: 400 });
      const ref = spotifyRef(input);
      const src = ref ? await fromSpotify(ref) : /^https?:\/\//i.test(input) ? (() => { throw Object.assign(new Error("That link isn't a Spotify playlist or album."), { status: 400 }); })() : fromText(input);
      if (!src.tracks.length) throw Object.assign(new Error('No songs found in that.'), { status: 400 });
      const id = crypto.randomBytes(6).toString('hex');
      const im = imports[id] = { id, user, auth: { u: s.u, t: s.t, s: s.s }, ...src, created: Date.now(), state: 'queued', autoRequest: !!autoRequest, makePlaylist: !!makePlaylist, playlistId: null,
        tracks: src.tracks.map(t => ({ ...t, status: 'pending' })) };
      save(); runMatch(im, s).catch(e => { im.state = 'error'; im.error = e.message; save(); });
      return pub(im);
    },
    list(user) { return Object.values(imports).filter(i => i.user === user).sort((a, b) => b.created - a.created).map(i => ({ ...pub(i), tracks: undefined })); },
    get(user, id) { const im = imports[id]; if (!im || im.user !== user) throw Object.assign(new Error('Not found'), { status: 404 }); return pub(im); },
    async action(user, s, id, what) {
      const im = imports[id]; if (im) im.auth = { u: s.u, t: s.t, s: s.s }; if (!im || im.user !== user) throw Object.assign(new Error('Not found'), { status: 404 });
      const busy = im.state === 'matching' || im.state === 'requesting';
      if (what === 'request') { if (busy) throw new Error('Still working, give it a moment.'); await runRequest(im); im.state = 'done'; save(); }
      else if (what === 'resume') { if (!busy) runMatch(im, s).catch(e => { im.state = 'error'; im.error = e.message; save(); }); }
      else if (what === 'stop') { im.cancel = true; }
      else if (what === 'recheck') { await recheck(im, s); if (im.playlistId || im.makePlaylist) await syncPlaylist(im, s); }
      else if (what === 'playlist') { const n = await syncPlaylist(im, s); if (!n) throw new Error("None of these songs are in your library yet, so there's nothing to put in a playlist."); }
      else if (what === 'delete') { im.cancel = true; delete imports[id]; save(); return { ok: true }; }
      return pub(im);
    },
  };
};
