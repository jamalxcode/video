# video.sala.company: design decisions

**Updated:** 2026-12-23 (buffering, divider, filter bar, Safari fixes, control bar, streaming services, name wrapping, compact screen)
**Live:** https://video.sala.company (GitHub Pages, deployed from `main`)
**Pre-redesign rollback:** branch `backup/pre-redesign-2026-11-09` at `6a6b585` (the wood-cabinet TV and cable guide). Don't overwrite it.
**Related:** [implementation and testing notes](IMPLEMENTATION-NOTES.md) · [conversation record](../conversations/2026-11-02_to_2026-12-23.md) · the radio this design follows: [jamalxcode/radio](https://github.com/jamalxcode/radio) and its `docs/design/DECISIONS-2026-11-09.md`

This file records what the owner decided and why, newest decisions folded in. The code on `main` is the source of truth for what shipped; update this file with each new decision.

## The site today, at a glance
- **Channels:** iptv-org + Free-TV combined by default (about 12,400 channels, duplicates merged into backup sources); your own playlists by URL, file or pasted text. Free-TV loads from this site's copy (§2, §3).
- **Screen:** radio.sala.company's navy design with the retro TV picture kept (§4). Now playing: picture, channel, Play/Pause, real connection status with Retry, sleep selector, ◀ CH / CH ▶, details (sources, rating, Test, Copy link). 18 presets (no favorites, §5), Recently watched.
- **Picker:** Collections → Languages → Countries → Genres → Channels, all A–Z (§6, §7). Languages each on their own row with the flag of the country they started in; small countries and genres merged into groups of 6+. Countries are where a channel is registered, not its language. Silver ✓ for channels a test or play showed working. Picking a channel plays it; on computers and folds the picker stays open for channel surfing, on phones it closes and returns to the TV; sideways swipes move through the columns on phones and folds (§10).
- **Apple TV:** AirPlay from Safari, the Apple TV fetching the stream itself (§1).
- **Devices:** safe areas on all four sides, a side rail on landscape phones and narrow outer displays, one pane per screen on folding screens with nothing under the hinge, playback never interrupted by folding or rotating, dialogs above the keyboard, 44 px touch targets, installable (§9).
- **Data:** everything stays in the browser (IndexedDB); backup export / import and share links for presets and playlists.

## 1. Watching on Apple TV (2026-11-02)
- The owner has no Apple developer account and wanted the easiest way to watch on an Apple TV. A native tvOS app was ruled out: a free Apple ID install expires every 7 days, needs a Mac, and tvOS has no web view to wrap the site.
- **Decision: AirPlay from Safari.** hls.js plays video through Media Source Extensions, which AirPlay can't hand off. On browsers with Safari's AirPlay API (`WebKitPlaybackTargetAvailabilityEvent`), HLS channels now use Safari's own player, so the AirPlay button sends the stream itself to the Apple TV (the phone can be locked). Other browsers keep hls.js. `x-webkit-airplay="allow"` is on the `<video>`.
- Raw MPEG-TS / FLV channels (mpegts.js) still can't be AirPlayed; Screen Mirroring covers them.
- Owner confirmed it works on their Apple TV.

## 2. More channels (2026-11-05)
- The owner asked for more public channel lists from GitHub and elsewhere.
- **Decision: add Free-TV** ([Free-TV/IPTV](https://github.com/Free-TV/IPTV)), a curated list of channels that are free to watch, combined with iptv-org into the automatic default list ("All channels (iptv-org + Free-TV)", about 12,400 channels at the time). A channel in both becomes one channel with backup sources.
- A playlist URL can hold several lists separated by spaces; they're fetched together and merged.
- Free-TV groups by country name; those groups become the channel's country instead of cluttering Genres. YouTube page links (not streams) are skipped.
- Existing users' iptv-org-only default list is upgraded automatically.
- **Not added:** i.mjh.nz (Pluto / Samsung TV Plus / Plex / Roku) couldn't be verified from the build environment; random GitHub lists were avoided because many carry pirated channels.

## 3. Free-TV served from this site (2026-11-05)
- The owner's network blocks or stalls raw.githubusercontent.com, and jsDelivr refuses Free-TV because its repo is over jsDelivr's 50 MB limit, so the Free-TV quick add failed with "not found".
- **Decision:** keep a copy at `lists/free-tv.m3u8`, tried first (same site as the player, so it loads wherever the player does), with GitHub and githack as fallbacks. The *Refresh Free-TV copy* GitHub Action (`.github/workflows/free-tv.yml`) updates it daily and only accepts a download that looks like the real list. The service worker never caches `lists/`.

## 4. New screen modelled on radio.sala.company (2026-11-09)
The owner asked for the radio's new layout and station picker, **keeping the video screen**.
- **Kept from the TV:** the picture itself: test card when idle, static between channels, the green on-screen channel number, the cable-guide style messages (No signal, Still loading…) with their buttons, scanlines (switchable in Settings).
- **Taken from the radio:** navy brushed-metal panels; a menu (sidebar on wide screens, ☰ drawer on phones); a **Channels** button (TV icon) with the red Knight Rider scanner light; a Finder-style picker; a connection panel that reports the real player state; one sleep selector with a live countdown and **Sleep Off**; 18 presets (long-press 650 ms or Shift+Enter saves, one highlighted slot); Recently watched.
- **Picking a channel plays it and closes the picker** (returns to the TV), as on the radio. A large **← Back to TV** button closes it without picking. *Changed 2026-12-23 (§12): on computers and folds the picker now stays open.*
- **Video-specific choices:** ◀ CH / CH ▶ buttons stay (channel changing matters more on a TV than on the radio); a *Channel details, sources and rating* section keeps source choice, ratings, Test and Copy link; volume slider hidden on touch screens (§9).
- **Removed with the redesign:** the wood cabinet and dial, the amber VCR info panel (source, type and resolution moved to the connection line), the old guide's sort / "working only" filters. Search matches names, languages, countries and genres.
- The old design is kept on `backup/pre-redesign-2026-11-09`.

## 5. Presets only, no favorites (2026-11-09)
- **Decision:** favorites removed (☆ button, menu item, picker collection, F key). Favorites were moved once into empty preset slots; favorites in old backups and old share links go into empty slots too, and whatever doesn't fit is added as a playlist. Saved favorites are left in browser storage, unused, rather than deleted.
- Settings → Share favorites became **Share presets** (fills the receiver's empty preset slots).
- Presets are saved copies; when a playlist loads they pick up their channel's latest stream links.

## 6. Picker sorting and countries (2026-11-09)
- The owner saw channels that seemed misplaced (4Kurd under France, High Vision TV and MBC America under United States). Checked: filtering and A–Z sorting are correct across all 905 country / genre combinations. **The country is where iptv-org registers a channel**, not its language (4Kurd is run from France; High Vision TV and MBC America from Los Angeles). Kept as is; the owner agreed.
- To make this readable, each channel row shows its language code (ENG, FAS, KOR…).
- Fixed: 4-digit counts no longer break across two lines.

## 7. Languages column (2026-11-09 / 10)
- **Decision:** a **Languages** column right after Collections: Collections → Languages → Countries → Genres → Channels. Picking a language narrows countries and genres. A channel with several languages is under each; ones with none are under **Unknown** (last).
- **Every language stands on its own row** (owner: no grouping for languages). Countries and genres still merge entries with only 1–2 channels into groups of 6+; a merged row counts each channel once.
- **Each language shows the flag of the country it started in** (owner's rule, e.g. English → 🇬🇧). Choices worth noting: Urdu → 🇵🇰 (national language, though it developed in what's now India), Latin → 🇮🇹, Cantonese → 🇨🇳. Kurdish, Romani, Tibetan, Uyghur and Serbo-Croatian have no country of their own and show no flag.
- Languages listed under two codes are one language: older bibliographic codes (`dut`/`nld`, `fre`/`fra`, `cze`/`ces`, `arm`/`hye`…) and two slips in iptv-org's data (`jap` on anime channels = Japanese, `far` on an Iranian channel = Persian).

## 8. Clean-up and review (2026-11-09)
- The owner asked for a review for missed bugs, then for the hidden old controls to be cleaned up. The hidden old controls (guide list, filters, cursor navigation, VCR display, dial, sleep knob, playlist menu) and the code behind them were removed (about 410 lines). `style.css` was replaced by `modern.css`.
- Review fixes: the connection panel updates the instant the player changes state; Recently watched redraws when its order changes; lock-screen / Control Center controls (Media Session: name, logo, play/pause, next/previous).

## 9. iPhone Duo and every other device (2026-11-11)
The owner set ten requirements: iPhone Duo folded and unfolded plus phones, tablets, foldables and desktops; automatic adaptation to sizes, orientations and fold transitions; the Duo's vertical Dynamic Island, side-mounted system UI and asymmetric safe areas; side navigation and vertical toolbars on the outer display; controls clear of gestures, edges and the fold; state and playback kept through folding and rotation; dialogs and keyboards fully visible; touch, mouse, keyboard and accessibility; Safari, Chrome, Android and installed apps; the same features everywhere.
- **Safe areas on every side.** The whole screen sits inside `env(safe-area-inset-*)` top, right, bottom and left independently, so a camera cutout or island on any edge, a side-mounted system bar or the home indicator never covers a control. The background still fills the display.
- **Side rail on short, wide screens** (landscape phones and a narrow outer display, `landscape` and height ≤ 560 px): the menu becomes a vertical toolbar (Home, Recently watched, Channels, Add playlist, Settings), the top bar goes away, the TV picture fills the height with the channel details beside it, and the picker slides in next to the rail.
- **Folding screens:** when the browser reports two screen segments (`window.viewport.segments`), each pane gets its own screen and nothing is placed under the hinge. Side by side: TV and controls on the first screen, the channel picker always open on the second. Top and bottom (half-folded): TV on top, picker below. The menu opens as a drawer on the first screen. Folding back returns the picker to how you left it.
- **Nothing reloads or moves on a fold, rotation or resize:** layouts are CSS only, so the channel keeps playing. The picker (collection, language, country, genre, search, scroll), the details section and the page scroll are also saved for the session, so they come back if the phone reloads the tab.
- **Dialogs and the keyboard:** dialogs are centred inside the safe area, scroll inside when tall, keep their buttons visible, and move above the on-screen keyboard (measured with `visualViewport`, since iOS doesn't shrink the page for it). Toasts too.
- **Touch:** on touch screens every control is at least 44 px; text fields use 16 px text so iOS doesn't zoom in; no double-tap zoom delay; the volume slider is hidden (the device's buttons work). Mouse and keyboard work as before; focus outlines, `inert` behind overlays, `aria-live` toasts, reduced motion.
- **Installable app:** web app manifest with icons (including a maskable one), standalone display, iOS home-screen meta (full screen, translucent status bar the layout keeps clear of), `interactive-widget=resizes-content` so Android shrinks the page for the keyboard.
- **The iPhone Duo itself** isn't something any browser here can emulate exactly; it was modelled from the owner's description (vertical island on the side, side system UI, a hinge when unfolded). If Safari on the Duo reports its hinge the way Chrome does (screen segments), the two-screen layout applies; if it doesn't, the unfolded Duo gets the normal wide layout, still inside the safe areas.

## 10. Channel picker reachable on phones and folds (2026-11-11)
- On radio the owner found (on a Galaxy Fold) that the station picker couldn't be swiped sideways to the stations, and a refresh during the slide after a tap stopped it short. Video had the same code and was checked: it had both problems.
- **Decision (same as radio):** the five columns are wider than a phone, so a sideways swipe that starts anywhere on them, including on a column's list, must move the row (columns contain only up/down scrolling). Choosing a collection, language, country or genre slides to the next columns and finishes even if the picker redraws meanwhile. On screens up to 1049 px wide the Channels column fills the space beside Genres (228–380 px), so after choosing a country you see Genres, full channel names and the ✓ / × marks together.
- Radio's fix was confirmed by the owner on the Fold; video's was verified in the browser at 390, 476 and 700 px, not yet on the Fold.

## 11. Search that you can see working (2026-12-15)
- The owner asked whether the picker's search box works. It found the right channels, but: the results land in the Channels column, which on phones (and in the desktop picker pane) is off to the right, so typing seemed to do nothing; a search only looked inside the chosen language / country / genre with no hint when that hid every match; accents and spacing had to match exactly; Enter did nothing.
- **Decisions:** typing (or Enter) slides the picker to Genres + Channels so the results are on screen; Enter / the keyboard's Search key also puts the keyboard away. Accents and letter case are ignored ("tele" finds "Télé") and spaces / punctuation can be left out ("aljazeera" finds "Al Jazeera"). Search still narrows what's chosen, but when that hides every match the Channels column says how many channels match elsewhere, with a **Search all** button that clears the language, country and genre.

## 12. Channel surfing on computers (2026-12-23)
- The owner, on a Mac in Safari: picking a channel closed the picker and the TV jumped to full width, so trying the next channel meant reopening the picker each time.
- **Decision:** where the picker sits beside the TV (wide screens and folds), picking a channel plays it and the picker stays open, so you can keep surfing at the current TV size. The TV only gets large when you close the picker (**← Back to TV** or the Channels button), or with the player's own full-screen button. On phones and in the side rail, where the picker covers the TV, it still closes after a pick.

## 13. Buffering like the radio's (2026-12-23)
The owner asked for "video buffering similar to what was done at radio.sala.company but including the video stream" (radio's §3c, §3e and §3g).
- **A head start:** a channel starts once a few seconds of picture are buffered. Settings → **Buffer before playing**: Off / 3 / **6 (default)** / 10 / 20 / 30 s. Video defaults to 6 s rather than radio's 10 s because of channel surfing; on HLS channels the cushion usually fills in well under a second (the segments already exist), so channel changes stay quick. While it fills, the screen says "Filling the buffer… n of m s"; while watching, the connection panel says how many seconds are buffered.
- **Deeper buffers, patient retries:** hls.js sits 5 segments behind live with up to 60 s ahead and retries slow or failed downloads (up to 8 times per segment) while the buffer plays; mpegts.js keeps its buffer instead of jumping to the live edge.
- **Quiet reconnects:** a stream that drops or freezes for 8 s is reopened (picture back after a short 2 s cushion), up to 3 times, then a backup source or No signal.
- **A buffer that grows:** each stall or dropout raises the goal by 5 s (up to 45 s) for the rest of the visit, filled by playing 5 % slower (3 % when close, sound pitch kept) until the extra seconds are in hand. Trade-off: on troubled channels the picture drifts further behind live, and on live HLS the growth is gradual (a few seconds a minute) because hls.js can only buffer up to the live edge.
- **Switch early:** when the buffer keeps shrinking and the source has delivered nothing for 4 s, a backup source takes over before the picture freezes (tested: 0.2 s gap, with 10 s buffered at once). A source that has recovered is left alone.
- **Lighter picture after repeated dropouts:** three dropouts in 10 minutes on an hls.js channel lower the picture quality for now; otherwise a backup source.
- **Fix (same day):** in Safari, channels that tested fine stuck on "Still loading after 15s". Safari's own HLS player (used for AirPlay) downloads nothing while paused, so the head start waited for data that never came. Safari's player now starts at once and keeps its own buffer; any player that gets no data within 6 s while waiting is started anyway.
- **Second Safari fix (same day):** Safari's own HLS player doesn't show its buffer to the page (it reads 0), so the owner saw "0 of 45 s buffered" and the picture was being played slightly slower to fill a buffer that couldn't be measured. With Safari's player there's now no buffer readout, no growing and no slowing; it keeps its own buffer.
- **Geo-blocked channels:** Free-TV marks them with Ⓖ (e.g. Australia's 9Gem, which shows a "VPN detected" slate outside Australia, VPN or not). Ⓖ now counts like iptv-org's [Geo-blocked]: such sources are tried last.
- Not taken from the radio: its own downloader for MP3/AAC (video players already buffer themselves), the relay, the playback log and anonymous stats.

## 14. A movable divider between the TV and the picker (2026-12-23)
- The owner asked for the line between the TV and the channel picker to be resizable, moving left and right.
- **Decision:** on wide screens the picker's left edge is a handle: drag it, or focus it and use ← / → (Home / End for widest / narrowest); double-click resets. The picker is 300 px at least and the TV keeps at least 360 px. The width is remembered in this browser. Phones, the side rail and folds (where the hinge decides) have no handle.

## 15. Chosen filters always in sight (2026-12-23)
- The owner saw only Arab and Middle Eastern countries in the picker: Arabic was chosen in the Languages column, which was scrolled off screen. Nothing was wrong, but nothing showed it either.
- **Decision:** a bar under the search shows each chosen language, country and genre (with flags) as a chip with ✕, plus **Clear all** when there are several.

## 16. All the picture's controls in one bottom bar (2026-12-23)
- The owner (screenshot, Safari): "have the video controls all move to the bottom bar". Safari spreads its own controls over the picture (full screen and picture-in-picture top left, volume top right, play and AirPlay at the bottom), and a page can't rearrange them.
- **Decision:** the browser's own controls are switched off and the site draws one bar along the bottom of the picture, the same in every browser: play/pause and a red **● LIVE** (or, for a recording, time and a seek bar) on the left; mute, volume (mouse screens), picture-in-picture, AirPlay (when an Apple TV is around, in Safari) and full screen on the right. It fades a few seconds after a channel starts and comes back when the mouse moves, the picture is tapped or the keyboard is used; it stays up while paused. Full screen takes the whole picture area, so the bar and the channel messages come along (iPhone only allows the system's own full-screen player). Double-click the picture or press F for full screen; M mutes.

## 17. Free streaming services in the default list (2026-12-23)
- The owner asked for new GitHub channel sources, chose seven of ten suggestions: Samsung TV Plus, Plex, Pluto TV (all regions), Xumo Play and The Roku Channel (lists generated daily by BuddyChewChew/app-m3u-generator and xumo-playlist-generator), Nexonic IPTV (legal free channels by country) and bstillitano/free-iptv (Australia, UK, Malta); "avoid duplicates; in case of duplicates choose the best quality feed".
- **Decision:** one combined list, `lists/fast.m3u8`, built by `scripts/fast.mjs` in the daily "Refresh channel lists" job and kept on this site (works where raw.githubusercontent.com is blocked). It joins iptv-org and Free-TV in the default collection ("All channels (iptv-org + Free-TV + streaming services)"; saved default lists are upgraded on start) and is in Quick add on its own.
- **No duplicates:** a link iptv-org or Free-TV already has is dropped; a channel they already have (same ID, same name in the same country, or same name and language; "The Bob Ross Channel" = "Bob Ross", "E.R." = "ER") gets the new links as backup sources; the same channel from several services and regions becomes one channel per language (FIFA+ in English is one channel; in German, Spanish… separate).
- **Best quality first:** where a channel has several links, GitHub's job tests each: links a web page may play (CORS on every redirect) first, then the largest picture the stream offers, then bit rate; dead links last. The player tries them in that order (and, as always, prefers a source that has worked). Links joining an iptv-org/Free-TV channel come after its own sources.
- First build (no testing possible from the development sandbox): about 3,850 new channels, about 2,500 duplicate links folded, about 2,450 extra links for existing channels; 16,367 channels in all (was 12,498).
- First tested build (GitHub job, same day): 3,681 links of 1,193 multi-link channels tested in about a minute; the first link changed on 319 of them (Xumo and Pluto TV links often won on CORS or picture size).
- Caveats: these services are region-locked; from Kuwait many will show "not available" (marked Off air or Blocked after testing). The lists are unofficial (hobby projects that read each service's catalogue).

## 18. Long channel names wrap onto two lines (2026-12-23)
- The owner (screenshot): "make the text smaller in the cell if it cannot fit the given width, for that entry" ("City Eden Birm…", "City Eden Class…"). A shrink-to-fit version (down to 78 %) went live first; the owner then asked: "make it 2 lines if needed".
- **Decision:** a name too long for one line wraps onto a second line at the normal size; past two lines it ends in "…" (full name in the tooltip). Two lines fit in the existing row height, so the list doesn't jump. Pure CSS, no measuring.

## 19. A compact screen that fits without scrolling (2026-12-23)
- The owner (screenshots): "have the left most panel slide in and out; move the channel title to the top of the display; move the preset channels to the display on the bottom; and overall let each part take less space vertically, to allow everything to fit with no need to scroll up and down".
- **Decision:**
  - **Menu:** on computers the ☰ button (now shown there too) slides the left menu out and back; the screen widens into the space. Remembered in this browser. Phones keep the drawer; landscape phones keep the rail.
  - **Title on top:** logo, channel name, country/genre/language, status and the big Play button sit above the picture ("NOW PLAYING" label dropped).
  - **Presets under the picture:** 18 small buttons, 9 per row (logo, number, short name), right below the picture inside the TV card; on short screens (≤ 800 px tall, e.g. 1280×720 laptops) one row of 18 logo buttons with names on hover; phones 6 per row.
  - **Less height everywhere:** header, title, paddings and gaps reduced; connection status and controls on one row; "Recently watched" on one row.
  - **The picture fills what's left:** it's sized so the whole screen fits with no scrolling (at 1512×860, 1920×1000, 1280×720 and 1100×700, with the picker open or closed and the menu shown or hidden); it never goes below 200 px tall (then the rest scrolls). The TV frame hugs the picture. Phones scroll as before.

## 20. Slimmer title row, 27 presets (2026-12-23)
- The owner (screenshot): "make the top part over the screen less vertically, and add one more line of preset channels making it 3 lines".
- **Decision:** the title row above the picture is 45 px instead of 58: a small logo (34 px) and Play button (38 px), the channel's name and its country/genre/language on one line where they fit.
- **27 presets** in 3 rows of 9 (was 18 in 2 rows). Saved presets are kept; the 9 new slots start empty (the store pads saved lists, no migration). Short screens (≤ 800 px tall): 2 rows of 14 logos, names on hover; phones: 7 per row so each button stays at least 44 px wide (4 rows); landscape phones: 3 rows of 9.
- Still no scrolling on 1512×860 and 1920×1000; 1280×720 and 1100×700 scroll 4–12 px only with the picker open.

## 21. Hide-menu button, Recently watched only when used, clearer logos, auto-skip on (2026-12-23)
- The owner picked 4, 5, 10 and 11 from a list of 20 suggestions (they hadn't known ☰ hid the menu).
- **Menu:** a "« Hide menu" item at the bottom of the menu on computers; ☰'s tooltip says "Hide the menu…" / "Show the menu"; the first time it's hidden a tip says ☰ brings it back.
- **Recently watched** is hidden until you've watched something; the picture gets the space.
- **Logos:** picker logos are bigger (46×34) on a light tile so dark logos show; channels with no logo, or whose logo fails to load, get a coloured tile with two letters (e.g. "SN" for Sky News), and a failed logo isn't fetched again during the visit, so rows don't jump.
- **Auto-skip is on by default** (Settings can turn it off; switched on once for saved settings): a channel that won't play shows No signal for 3 s with **Stay** and **Next now**, then moves to the next channel not known to be broken; after 5 in a row it stops and shows the usual No signal screen with Retry.

## Open items / not verified
- Not yet tried on a real iPhone, iPhone Duo, Fold or Apple TV after the redesign; the device work was tested with emulated safe areas and hinges (the AirPlay change itself was confirmed by the owner before it).
- Video's picker swipe fix (§10) hasn't been confirmed on the Fold yet (radio's has).
- Buffering (§13) was tested against a local live stream with injected outages and slow segments, not yet on real channels on the owner's devices; Safari's own HLS player (used for AirPlay) manages its own buffer, so the cushion and growth there are best effort.
- Language flag choices the owner may want changed: Urdu → 🇵🇰, Latin → 🇮🇹, Cantonese → 🇨🇳 (§7).
- Possible later: i.mjh.nz FAST lists (Pluto, Samsung TV Plus) if they can be verified to work in a browser.
