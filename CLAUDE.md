# CLAUDE.md

This file guides Claude Code when working in this repository.

## Overview

video.sala.company (live at https://video.sala.company) is a browser IPTV player for M3U/M3U8 playlists, styled as a retro TV next to a radio.sala.company-style navy/brushed-metal UI with a Finder-style channel picker. With no playlist it auto-loads iptv-org combined with Free-TV and free streaming services (about 16,400 channels). It is plain HTML/CSS/vanilla JS with no build step and no package.json; playback uses hls.js and mpegts.js from jsDelivr plus native `<video>`.

## Commands

There are no build, test or lint scripts in the repo. Serve the directory statically to run locally, e.g.:

```
python3 -m http.server 8000
```

`?m3u=<playlist-url>` on the page URL adds that playlist automatically. Previous testing (per `docs/design/IMPLEMENTATION-NOTES.md`) was done ad hoc with headless Chromium/Playwright and ESLint `no-undef`; none of that tooling is checked in.

## Architecture

- `index.html`: markup for the screen (now playing + TV picture, presets, recently watched, picker, menu) and dialogs. Loads `modern.css`, `app.js`, `modern.js`, then registers `sw.js` and the GoatCounter snippet.
- `app.js`: the engine: IndexedDB storage (`indexedDB.open('m3u-player', 2)`; presets under `kv:presets`), playlists (several space-separated URLs per playlist, merged), M3U parsing/merging, languages (`LANG_SAME` merges duplicate ISO codes), the stream tester, playback (native HLS on AirPlay-capable Safari, hls.js, mpegts.js, native), TV picture (test card, static, OSD), sleep timer, `Presets` (`PRESET_SLOTS` 27; saved lists of 18 are padded), share links (data after `#`), backup export/import, keyboard.
- `modern.js`: the screen: picker (Collections -> Languages -> Countries -> Genres -> Channels), now playing/connection panel, presets, recently watched, menu, Media Session. `LANG_HOME` maps language codes to flag countries. Redraws every 0.9 s based on a change signature; `S.rev` / `scheduleRender()` / `channelsChanged()` -> `Modern.sync()` are the hooks between the two files.
- `modern.css`: screen and dialog styles plus the retro TV effects.
- `manifest.webmanifest` + `icon-*.png`: installable app.
- `sw.js`: offline shell. Page is network-first (4 s timeout, then cache); same-origin app files stale-while-revalidate; CDN libs (hls.js, mpegts.js, flag polyfill, Google Fonts) cache-first; `lists/` and all streams/iptv-org/mirror requests are never cached.
- `lists/fast.m3u8` + `scripts/fast.mjs` (Node 22, no dependencies): free streaming services (Samsung TV Plus, Plex, Pluto TV, Xumo Play, The Roku Channel) and two community lists (Nexonic IPTV, bstillitano/free-iptv AU/UK/MT), combined with no duplicates: links iptv-org or Free-TV already have are dropped; a channel they already have (same ID, same name in the same country, or same name and language) gets the links as extra sources; the rest are grouped by name + language into one channel (`<slug>.<cc>@FAST`) with links ordered best first (tested from GitHub: CORS on every redirect hop, then highest `RESOLUTION`, then bandwidth; `--no-probe` uses name hints). A service that fails to download keeps the last build's channels (`x-src` attribute). Part of the default list (`FAST`, loaded from the same-site copy first, like Free-TV).
- `lists/free-tv.m3u8`: same-origin copy of the Free-TV playlist (works where raw.githubusercontent.com is blocked; jsDelivr can't serve it).
- `mirror/mirror.js`: Cloudflare Worker that proxies/caches iptv-org playlist and API files for 6 h. Deployed separately to Cloudflare (no wrangler config in repo); not part of the Pages site.
- iptv-org downloads race up to seven sources (iptv-org.github.io, the Worker, raw.githubusercontent.com, jsDelivr hosts, githack), staggered by 3 s; first good response wins.
- `sample.m3u`: example playlist. `docs/design/`: DECISIONS.md and IMPLEMENTATION-NOTES.md (read these before larger changes). `docs/conversations/`: request history.

All user data (playlists, presets, ratings, test results, settings) lives in the browser's IndexedDB; nothing is uploaded.

## Deployment

- GitHub Pages serves the `main` branch root (no Pages build workflow). Pushing to `main` deploys live. `.nojekyll` is present.
- Custom domain `video.sala.company` via `CNAME`.
- `.github/workflows/free-tv.yml` ("Refresh channel lists") runs daily (and on dispatch): downloads Free-TV's `playlist.m3u8`, sanity-checks it (`#EXTM3U` header, >= 500 `#EXTINF`), rebuilds `lists/fast.m3u8` with `node scripts/fast.mjs` (continue-on-error), commits either if changed, then triggers a Pages build via `gh api` (bot pushes don't start one on their own). Expect bot commits on `main`; pull before pushing.

## Conventions and gotchas

- With each release bump BOTH:
  - asset query strings in `index.html` (currently `modern.css?v=12`, `app.js?v=43`, `modern.js?v=20`) for the files that changed, and
  - `CACHE` in `sw.js` (currently `video-shell-v29`).
  Otherwise returning visitors keep stale files.
- If you add a new app file, add it to `SHELL` in `sw.js`.
- Keep the GoatCounter snippet at the end of `index.html` intact (endpoint `https://salacompany.goatcounter.com/count`, skipped on localhost, path prefixed with `location.host`).
- Don't delete or reshape user data without a one-time, additive migration (favorites -> presets is the model, flagged in `S.ui.favsToPresets`).
- Browser limits are expected, not bugs: HTTP streams on an HTTPS page, CORS-blocked servers (marked Blocked), custom User-Agent/Referer headers can't be set.
- Mobile matters: phones get a hamburger menu and the picker slides over the screen; landscape phones / short wide screens get a vertical side rail (`m-rail`); folding screens with two viewport segments get one pane per screen (`m-dual-h` / `m-dual-v`); everything sits inside `env(safe-area-inset-*)` on all four sides; touch controls are ≥ 44 px; no volume slider on touch screens. Check phone (~390px), landscape, fold and desktop layouts; see the device-testing section in `docs/design/IMPLEMENTATION-NOTES.md` for how to emulate safe areas and hinges.
- Buffering (2026-12-23, modelled on radio.sala.company): `cushion()` in `app.js` (skipped for Safari's own HLS player, `nativeHls`, which downloads nothing while paused and reads 0 buffered, so the buffer watch also skips readout, growth and rate changes there; any engine with no data after `NO_DATA_WAIT` 6 s is started anyway) starts the picture once `S.settings.bufferSec` (default 6, Settings → Buffer before playing) is buffered, or when the buffer stops growing / waited long enough; start time is measured to `s.readyAt` (first data), and `onTimeout` ignores sessions whose cushion is filling. `growBuffer()` raises `S.bufferGoal` by 5 s per trouble spell (max 45), and the 1 s buffer watch fills it by `video.playbackRate` 0.95 / 0.97 (`preservesPitch`); `teardown()` resets the rate. `reconnect()` reopens the same source (`s.idx--; nextSource()`, short cushion, `s.reconnecting`), max 3, then `switchEarly()` (backup) or no signal. hls.js network errors after the start retry `hls.startLoad()` quietly first (`s.softRetries`). Early switch only while hls.js has delivered no segment for 4 s (`s.fragAt`). Three dropouts in 10 min lower hls.js quality (`autoLevelCapping`). `S.buffered` / `S.filling` feed the panel's "n s buffered" / "n of m s buffered". Test against a local live HLS server (ffmpeg `-re` HLS, fault injection); jsDelivr may be blocked in the sandbox, so serve hls.js / mpegts.js from `npm pack` via a Playwright route (same SRI hashes).
- The picture's control bar (`#mVbar` inside `.video-wrap`, wired in `modern.js`): the `<video>` has no `controls`; one bottom bar with play/pause, LIVE or time + seek (`isLive()` asks hls.js, since it reports a finite length for live), mute, volume (mouse only), picture-in-picture, AirPlay (Safari's `webkitplaybacktargetavailabilitychanged` / `webkitShowPlaybackTargetPicker()`), full screen of the whole `.video-wrap` (`m-vfull`; iPhone falls back to `webkitEnterFullscreen`). It fades 2.8 s into playback (`m-vshow`), comes back on pointer move / tap / keyboard focus. Keys: M mute, F full screen.
- Compact screen (2026-12-23): the TV card is title row (`.m-now`, with `#mNowBadge`) → picture → presets strip (`.m-presets-strip`, 27 presets: 9 per row; 14 per row logo-only on screens ≤ 800 px tall; 7 per row on phones; 9 in the rail) → `.m-player-row` (connection + tools) → details; then Recently watched (one row). `fitTV()` in `modern.js` sets `--tvh` so the centre column fits without scrolling (measures the content, not `scrollHeight`; floor `TV_MIN` 200 px; off in rail, folds and full screen); `.m-center-scroll` must keep `flex:1 1 auto` or the measurement feeds back on itself. Wide screens: ☰ slides the menu out (`m-nav-hide` → `--navw:0`, all nav grid widths use `var(--navw,…)`; `m-nav-anim` animates only that change; remembered in `localStorage['video-nav-hidden']`).
- Auto-skip (2026-12-23, like radio): `autoSkip` defaults to on (one-time `S.ui.autoSkipDefault` migration). `onPlayFail` shows No signal with **Stay** / **Next now** and calls `autoStep()` after `AUTO_SKIP_DELAY` (3 s), at most `AUTO_SKIP_MAX` (5) in a row (`S.skipRun`, reset when a channel starts or you pick one yourself; `S.autoStepping` tells them apart); `stayOnChannel()` cancels; `noSignalScreen()` is the usual screen with Retry.
- Logos (`logo()` in `modern.js`): failed logo links are remembered in `badLogos` (global `videoLogoFailed()` onerror) and drawn as a lettered tile (`.m-initials`, 2 letters, colour from the name), as are channels without a logo; picker logos sit on a light 46×34 tile. "Recently watched" is hidden while empty. Computers also get a "« Hide menu" menu item (`data-action="hidenav"`), ☰'s title says what it will do, and the first hide shows a one-time tip (`localStorage['video-nav-tip']`).
- Channel names in the picker (`.m-st-text strong`) wrap onto a second line when needed (`-webkit-line-clamp: 2`), then end in "…"; rows keep their height.
- The picker's divider (wide screens): `#mResizer` sets `--pickcol` on `#modernApp` (remembered in `localStorage['video-picker-width']`, double-click resets); the TV keeps at least 360 px. The chosen-filters bar `#mFilters` shows language / country / genre chips with ✕.
- The pre-redesign version is kept on the remote branch `backup/pre-redesign-2026-11-09` (per README).
