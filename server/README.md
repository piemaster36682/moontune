# Moontune

A Moonfin-style music web app for the home server. It plays your library from Navidrome
(Subsonic API) and has a Request page that sends albums and artists to Lidarr.

## What's in it
- Home: rotating hero of new albums, then Jump back in, Recently added, Most played, Artists, Playlists, Rediscover
- Albums (sortable, endless scroll), Artists, artist pages (popular songs, albums, similar artists), playlists, favorites
- Frosted-glass album pages, full-screen now playing with synced lyrics and Up next, mini player
- Queue: play next, add to queue, shuffle, repeat, instant mix; queue survives reloads
- Request: search MusicBrainz through Lidarr, request an album or follow an artist
- Import a playlist: paste a public Spotify playlist/album link (or "Artist - Title" lines, or an Exportify CSV). Songs you have are matched; for the rest it finds the album on MusicBrainz and requests it in Lidarr, then keeps a matching Navidrome playlist up to date as downloads land (checks every 20 minutes)
- Works on phones (bottom tab bar, add to home screen), media keys and lock-screen controls
- Keyboard: Space play/pause, Shift+arrows next/previous, / search

## Settings (environment variables)
| Variable | Default | What it does |
|---|---|---|
| PORT | 4545 | Web port |
| NAVIDROME_URL | http://localhost:4533 | Navidrome address |
| LIDARR_URL | (off) | Lidarr address; requests are hidden without it |
| LIDARR_API_KEY | | Lidarr API key, or leave empty and mount Lidarr's config.xml |
| LIDARR_CONFIG | /lidarr/config.xml | Where to read the API key from |
| LIDARR_ROOT_FOLDER / LIDARR_QUALITY_PROFILE / LIDARR_METADATA_PROFILE | first one in Lidarr | Defaults for new requests (name, path or id) |
| DATA_DIR | ./data | Where sign-in sessions and playlist imports are kept |

Sign in with your Navidrome username and password. The server keeps only Navidrome's
salted token, never the password, and the Lidarr key never reaches the browser.

## Install on ZimaOS
1. Copy `app/` to `/DATA/AppData/moontune/app` and create `/DATA/AppData/moontune/data`.
2. Import `server-rebuild/moontune-zimaos-import.yml` as a custom app.
3. Open http://YOUR-SERVER-IP:4545
