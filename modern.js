'use strict';
/* The screen: now playing (with the TV picture), presets, recently watched and the channel picker.
   Modelled on radio.sala.company's screen. The player, tester, playlists and storage are in app.js. */
window.Modern = (() => {
  const root = document.getElementById('modernApp');
  if (!root) return null;
  const $m = id => document.getElementById(id);
  const WIDE = '(min-width: 1050px)';
  // Short, wide screens (phones in landscape, narrow outer displays): a vertical side rail replaces the top bar.
  const RAIL = '(orientation: landscape) and (max-height: 560px) and (min-width: 560px)';
  let dual = ''; // a folding screen split by a hinge: 'h' side by side, 'v' top and bottom, '' one screen
  let browserOpen = matchMedia(WIDE).matches;
  let pickerChoice = browserOpen; // the picker as you last left it (open or closed), apart from folds
  let navOpen = false;
  // What the picker shows: a playlist ('list') or recently watched, narrowed by language, country, genre and search.
  let view = 'list', lang = '', country = '', genre = '', query = '';
  let chosenPreset = -1; // the exact slot tapped, even if the same channel is saved twice
  let holdTimer = 0, held = false;
  let items = [];        // the channels the picker lists (all of them, not only the rows drawn)
  let drawnSig = '', presetSig = '', recentSig = null, liveSig = ''; // recentSig null: the first draw always runs (hides an empty Recently watched)
  const badLogos = new Set(); // logo links that failed to load this visit

  const safe = x => esc(String(x ?? ''));
  const alpha = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
  const sortName = n => n.trim().replace(/^[^\p{L}\p{N}]+/u, '');
  // Logos: a failed one is remembered (badLogos) and drawn as a lettered tile from then on, so redraws don't
  // fetch it again or make the row jump. Channels without a logo get the same tile (2 letters, colour by name).
  const initials = name => {
    const w = sortName(String(name || '')).match(/[\p{L}\p{N}]+/gu) || ['?'];
    return (w.length > 1 ? [...w[0]][0] + [...w[1]][0] : [...w[0]].slice(0, 2).join('')).toUpperCase(); // "3AW" → 3A, "Sky News" → SN
  };
  const hue = name => [...String(name || '')].reduce((h, c) => (h * 31 + c.codePointAt(0)) % 360, 7);
  const tile = ch => `<span class="m-fallback m-initials" style="--hue:${hue(ch?.name)}" aria-hidden="true">${safe(initials(ch?.name))}</span>`;
  const logo = (ch, cls = '') => ch?.logo && !badLogos.has(ch.logo)
    ? `<img class="${cls}" loading="lazy" referrerpolicy="no-referrer" src="${safe(ch.logo)}" alt="" data-name="${safe(ch.name)}" onerror="videoLogoFailed(this)">`
    : tile(ch);
  window.videoLogoFailed = img => { badLogos.add(img.getAttribute('src')); img.outerHTML = tile({ name: img.dataset.name }); };
  const channelFor = c => S.byKey.get(c.key) || c;
  const status = ch => { try { return channelStatus(ch); } catch { return { cls: 'untested', label: '' }; } };
  // Verified: a real test or play (or your own "Smooth" rating) shows it works, not just a guess.
  const verified = ch => status(ch).cls === 'good' && ch.sources.some(s => {
    const h = S.health.get(s.url);
    return h?.rating === 'good' || h?.probe?.status === 'ok' || h?.lastResult === 'ok';
  });
  function marker(ch) {
    const st = status(ch), ts = testState(ch), good = verified(ch);
    const cls = ts ? 'checking' : good ? 'good' : st.cls === 'good' ? 'untested' : st.cls;
    const label = ts === 'checking' ? 'Checking…' : ts === 'queued' ? 'Waiting to be checked'
      : good ? 'Verified working' : ({ warn: 'Slow or buffers', bad: 'Unavailable', blocked: 'Blocked in browsers', untested: 'Not checked yet' }[cls] || 'Not checked yet');
    const text = ts ? '◌' : good ? '✓' : ({ warn: '! Slow', bad: '×', blocked: '×', untested: '?' }[cls] || '?');
    return `<span class="m-status m-status-${cls}" aria-label="${label}" title="${safe(st.tip ? label + ' · ' + st.tip : label)}">${text}</span>`;
  }

  /* ---------- layouts: one screen (narrow, wide, rail) or two screens either side of a hinge ---------- */
  const railMode = () => !dual && matchMedia(RAIL).matches;
  // The picker covers the screen (narrow and rail layouts) or sits beside it (wide, and folds: its own screen).
  const overlayMode = () => !dual && (railMode() || !matchMedia(WIDE).matches);
  // The menu is a drawer, except on wide screens and in the rail, where it's always there.
  const navOverlay = () => !railMode() && (!!dual || !matchMedia(WIDE).matches);
  function syncInert() {
    root.querySelector('.m-central').inert = (overlayMode() && browserOpen) || (navOverlay() && navOpen);
    $m('mBrowser').inert = !browserOpen || (navOverlay() && navOpen);
    $m('mNav').inert = navOverlay() ? !navOpen : (navHidden && !railMode());
    navTitle();
    $m('mNavToggle').setAttribute('aria-expanded', String(navOverlay() ? navOpen : !navHidden));
  }
  // On wide screens the menu slides out of the way (☰) and back; remembered in this browser.
  const NAV_KEY = 'video-nav-hidden';
  let navHidden = localStorage.getItem(NAV_KEY) === '1';
  root.classList.toggle('m-nav-hide', navHidden);
  function hideNav(hide) {
    navHidden = hide;
    root.classList.add('m-nav-anim'); // animate this change only (not the divider drag)
    root.classList.toggle('m-nav-hide', hide);
    setTimeout(() => root.classList.remove('m-nav-anim'), 320);
    try { localStorage.setItem(NAV_KEY, hide ? '1' : '0'); } catch { /* private mode */ }
    syncInert();
    // The first time only: say how to get it back.
    if (hide && !localStorage.getItem('video-nav-tip')) {
      try { localStorage.setItem('video-nav-tip', '1'); } catch { /* private mode */ }
      toast('Menu hidden · ☰ at the top left brings it back');
    }
  }
  // ☰ says what it will do (the owner didn't know it hid the menu on computers).
  function navTitle() {
    $m('mNavToggle').title = navOverlay() ? 'Menu' : navHidden ? 'Show the menu' : 'Hide the menu for a bigger picture';
  }
  // auto: opened or closed by a fold, not by you; after folding back the picker returns to your choice.
  function openBrowser(open, auto = false) {
    if (dual && !open) return; // on a fold the picker has its own screen
    if (!auto) pickerChoice = open;
    browserOpen = open;
    root.classList.toggle('m-browser-open', open);
    $m('mChannelToggle').setAttribute('aria-expanded', String(open));
    syncInert();
    if (open) {
      drawnSig = '';
      draw();
      if (overlayMode()) $m('mBrowserClose').focus({ preventScroll: true });
    } else if (overlayMode()) $m('mChannelToggle').focus({ preventScroll: true });
  }
  function openNav(open) {
    navOpen = open;
    root.classList.toggle('m-nav-open', open);
    syncInert();
    if (open) root.querySelector('.m-navitem')?.focus({ preventScroll: true });
  }
  function setView(v) {
    view = v; lang = ''; country = ''; genre = ''; query = ''; $m('mSearch').value = '';
    openNav(false);
    openBrowser(true);
    scrollColumns(v === 'list' ? 0 : 4);
  }

  /* ---------- the channel list behind the picker ---------- */
  // Sorted A–Z once per channel set, so filtering keeps that order without re-sorting 12,000 names.
  let sortedFor = null, sorted = [];
  function source() {
    if (view === 'recent') return S.recent.map(channelFor);
    return S.channels;
  }
  function sortedSource() {
    const src = source();
    const sig = view === 'list' ? src : view + '|' + src.map(c => c.key).join('|');
    if (sig !== sortedFor) {
      sortedFor = sig;
      sorted = view === 'recent' ? src.slice() // newest first
        : src.slice().sort((a, b) => alpha.compare(sortName(a.name), sortName(b.name)) || alpha.compare(a.name, b.name));
    }
    return sorted;
  }
  // A channel can have several languages; one with none listed goes under "Unknown".
  const langsFor = ch => { const l = langsOf(ch); return l.length ? l : ['__none__']; };
  const inLang = ch => !lang || langsFor(ch).some(l => lang.split('|').includes(l));
  // Each language's flag: the country it started in (English → UK, Arabic → Saudi Arabia). Languages
  // with no country of their own (Kurdish, Romani, Tibetan, Uyghur, Serbo-Croatian) have none.
  const LANG_HOME = Object.fromEntries('abk:ge acf:lc ach:ug acm:iq adh:ug afr:za aho:in aii:iq alz:ug amh:et ara:sa arm:am arz:eg asm:in asp:dz ayb:bj aym:bo aze:az bak:ru bam:ml bbo:bf bel:by ben:bd bho:in bib:bf bos:ba box:bf bul:bg cat:es ceb:ph ces:cz cgg:ug cmn:cn cnr:me cnu:dz cym:uk cze:cz czh:cn dan:dk deu:de ger:de dgi:bf div:mv dje:ne dut:nl dyu:bf ell:gr gre:gr eng:uk est:ee eus:es baq:es ewe:gh fas:ir per:ir fil:ph fin:fi fon:bj fra:fr fre:fr fry:nl fuc:sn ful:sn gcf:gp gla:uk gle:ie glg:es gom:in grn:py gug:py guj:in gux:bf hat:ht hau:ng heb:il her:na hin:in hmn:cn hmo:pg hne:in hrv:hr hun:hu hye:am icr:co iku:ca ind:id isl:is ice:is ita:it its:ng jap:jp jav:id jpn:jp kab:dz kan:in kat:ge geo:ge kaz:kz kbp:tg kdi:ug khm:kh kik:ke kin:rw kir:kg kmz:ir kok:in kon:cd koo:ug kor:kr lah:pk laj:ug lao:la lat:it lav:lv lee:bf lin:cd lit:lt lob:bf ltz:lu lua:cd lug:ug luo:ke lus:in mai:in mak:id mal:in mar:in mkd:mk mac:mk mkw:cg mlt:mt mnk:ml mon:mn mos:bf mri:nz mao:nz msa:my may:my mya:mm bur:mm mzb:dz nan:cn nbl:za nep:np nld:nl nor:no nob:no nno:no nyn:ug nyo:ug ori:in ory:in pam:ph pan:in pap:cw pol:pl por:pt prd:af prs:af pus:af que:pe rif:ma rkm:bf ron:ro rum:ro run:bi rus:ru sah:ru sat:in sbd:bf sfs:za shi:ma shy:dz sin:lk slk:sk slo:sk slv:si smo:ws snd:pk som:so spa:es sqi:al alb:al srp:rs ssw:sz stj:bf sun:id svc:vc swa:tz swe:se sym:bf syr:sy tah:pf tam:in taq:ml tat:ru tel:in tgk:tj tgl:ph tha:th tig:er tir:er tmh:ml tpi:pg tso:za ttj:ug tuk:tm tur:tr tzm:ma ukr:ua urd:pk uzb:uz ven:za vie:vn wol:sn xho:za xms:ma yor:ng yua:mx yue:cn zho:cn chi:cn zul:za zza:tr bre:fr oci:fr cos:fr sco:uk kal:gl fao:fo sme:no ast:es tsn:bw sot:ls nya:mw sna:zw orm:et mlg:mg kas:in ibo:ng aka:gh'.split(' ').map(x => x.split(':')));
  const langFlag = l => (LANG_HOME[l] ? countryFlag(LANG_HOME[l]) + ' ' : '');
  const ccOf = ch => countryOf(ch) || '__other__';
  const genresOf = ch => { const g = groupsOf(ch); return g.length ? g : ['Other']; };
  const inCountry = ch => !country || country.split('|').includes(ccOf(ch));
  const inGenre = ch => !genre || genresOf(ch).some(g => genre.split('|').includes(g));
  // Search: every word must appear in the channel's name, genre, country or language names. Accents and
  // letter case don't matter ("tele" finds "Télé"), and spaces / punctuation can be left out ("aljazeera").
  const fold = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const squash = t => t.replace(/[^\p{L}\p{N}]+/gu, '');
  const hayMemo = new WeakMap();
  function haystack(ch) {
    const m = hayMemo.get(ch);
    if (m && m.v === L.version) return m;
    const text = fold([ch.name, ch.group, countryOf(ch) ? countryName(countryOf(ch)) : '', langsOf(ch).map(langName).join(' ')].join(' '));
    const h = { v: L.version, text, tight: squash(text) };
    hayMemo.set(ch, h);
    return h;
  }
  const queryWords = () => fold(query).split(/\s+/).filter(Boolean);
  function matches(ch, words = queryWords()) {
    if (!words.length) return true;
    const h = haystack(ch);
    return words.every(w => h.text.includes(w) || (squash(w) && h.tight.includes(squash(w))));
  }
  // Works out what's listed and hands it to the player, so next / previous follow the picker.
  function compute() {
    const words = queryWords();
    items = sortedSource().filter(ch => inLang(ch) && inCountry(ch) && inGenre(ch) && matches(ch, words));
    S.filtered = items;
  }

  /* ---------- the picker: Collections → Languages → Countries → Genres → Channels ---------- */
  let shownListId;
  function draw() {
    // Another playlist opened (added, removed, imported, shared): show its channels, not the old filters.
    if (S.ui.currentId !== shownListId) {
      if (shownListId && view === 'list') { lang = ''; country = ''; genre = ''; query = ''; $m('mSearch').value = ''; }
      shownListId = S.ui.currentId;
    }
    compute();
    if (!browserOpen) return;
    const all = sortedSource();
    const langs = new Map(), countries = new Map(), genres = new Map();
    for (const ch of all) {
      for (const l of langsFor(ch)) langs.set(l, (langs.get(l) || 0) + 1);
      if (!inLang(ch)) continue;
      const cc = ccOf(ch);
      countries.set(cc, (countries.get(cc) || 0) + 1);
      if (!inCountry(ch)) continue;
      for (const g of genresOf(ch)) genres.set(g, (genres.get(g) || 0) + 1);
    }
    const lLabel = l => (l === '__none__' ? 'Unknown' : langName(l));
    const lSorted = [...langs].sort((a, b) => (a[0] === '__none__') - (b[0] === '__none__') || alpha.compare(lLabel(a[0]), lLabel(b[0])));
    const ccLabel = cc => (cc === '__other__' ? 'Other' : countryName(cc));
    const ccSorted = [...countries].sort((a, b) => alpha.compare(ccLabel(a[0]), ccLabel(b[0])));
    const gSorted = [...genres].sort((a, b) => alpha.compare(a[0], b[0]));

    const pick = (attr, cur, value, label, n, extra = '') =>
      `<button type="button" data-${attr}="${safe(value)}" class="${cur === value ? 'selected' : ''}"${extra}>${label}${n != null ? ` <small>${n}</small>` : ''}<span>›</span></button>`;
    const merged = (attr, cur, e, single) => e.keys.length === 1 ? single(e.keys[0], e.n)
      : `<button type="button" data-${attr}="${safe(e.keys.join('|'))}" class="m-merged${cur === e.keys.join('|') ? ' selected' : ''}" title="${safe(e.labels.join(', '))}" aria-label="${safe(e.labels.join(', ') + ', ' + e.n + ' channels')}" data-names="${safe(JSON.stringify(e.labels))}"${attr === 'country' ? ` data-codes="${safe(e.keys.map(k => (k === '__other__' ? 'Other' : k.toUpperCase())).join('·'))}"` : ''}><b class="m-merge-names">${safe(e.labels.join(' · '))}</b> <small>${e.n}</small><span>›</span></button>`;

    const lists = '<div class="m-column m-column-source"><h3>Collections</h3>' +
      S.playlists.map(p => pick('list', view === 'list' ? S.ui.currentId : null, p.id, safe(p.name), p.count)).join('') +
      pick('list', view === 'recent' ? '__recent__' : null, '__recent__', '◷ Recently watched', S.recent.length) +
      '<button type="button" data-add-list class="m-add-list">＋ Add playlist</button></div>';
    // A merged row counts each channel once, even one that's in several of its languages or genres.
    const recount = (entries, pool, keysOf) => entries.map(e => (e.keys.length < 2 ? e
      : { ...e, n: pool.filter(ch => keysOf(ch).some(k => e.keys.includes(k))).length }));
    const inL = all.filter(inLang), inLC = inL.filter(inCountry);
    const lCol = `<div class="m-column"><h3>Languages <small>${langs.size}</small></h3>` + pick('lang', lang, '', 'All languages') +
      lSorted.map(([l, n]) => pick('lang', lang, l, langFlag(l) + safe(lLabel(l)), n)).join('') + '</div>'; // every language on its own row
    const ccCol = `<div class="m-column"><h3>Countries <small>${countries.size}</small></h3>` + pick('country', country, '', 'All countries') +
      recount(mergeSmall(ccSorted.map(([cc, n]) => ({ key: cc, n, label: ccLabel(cc) }))), inL, ch => [ccOf(ch)]).map(e => merged('country', country, e,
        (cc, n) => pick('country', country, cc, (cc === '__other__' ? '' : countryFlag(cc) + ' ') + safe(ccLabel(cc)), n))).join('') + '</div>';
    const gCol = `<div class="m-column"><h3>Genres <small>${genres.size}</small></h3>` + pick('genre', genre, '', 'All genres') +
      recount(mergeSmall(gSorted.map(([g, n]) => ({ key: g, n, label: g }))), inLC, genresOf).map(e => merged('genre', genre, e,
        (g, n) => pick('genre', genre, g, safe(g), n))).join('') + '</div>';
    const rows = items.slice(0, 350).map((ch, i) => {
      const on = S.current?.key === ch.key;
      return `<div class="m-st-row${verified(ch) ? ' m-verified' : ''}${on ? ' m-on' : ''}"><button type="button" data-ch="${i}" class="m-st-select" title="${safe(ch.name)}"${on ? ' aria-current="true"' : ''}>${logo(ch)}<span class="m-st-text"><strong>${flagHtml(ch)}${safe(ch.name)}</strong>${langTag(ch) ? `<small class="m-lang" title="${safe(langsOf(ch).map(langName).join(', '))}">${safe(langTag(ch))}</small>` : ''}${marker(ch)}</span></button></div>`;
    }).join('');
    const chCol = `<div class="m-column m-column-stations"><h3>Channels <small>${items.length}</small></h3>` + (rows || emptyText()) +
      (items.length > 350 ? '<p class="m-more">Showing the first 350. Pick a language, country or genre, or search, to narrow it down.</p>' : '') + '</div>';

    const holder = $m('mColumns');
    const x = holder.scrollLeft, ys = [...holder.children].map(c => c.scrollTop);
    holder.innerHTML = lists + lCol + ccCol + gCol + chCol;
    // What's chosen, always in sight: a language picked in a column that's scrolled off screen still narrows
    // everything, so it shows here with a ✕ to clear it.
    const names = (key, label, flag = () => '') => key.split('|').map(k => flag(k) + label(k));
    const chips = [];
    if (lang) chips.push(['lang', names(lang, lLabel, l => (l === '__none__' ? '' : langFlag(l))).join(', ')]);
    if (country) chips.push(['country', names(country, ccLabel, cc => (cc === '__other__' ? '' : countryFlag(cc) + ' ')).join(', ')]);
    if (genre) chips.push(['genre', genre.split('|').join(', ')]);
    const bar = $m('mFilters');
    const html = chips.length ? chips.map(([k, t]) => `<button type="button" class="m-chip" data-clear="${k}" title="Show all ${k === 'lang' ? 'languages' : k === 'country' ? 'countries' : 'genres'}" aria-label="Clear ${safe(t)}"><span>${safe(t)}</span> ✕</button>`).join('') +
      (chips.length > 1 ? '<button type="button" class="m-chip m-chip-all" data-clear="all">Clear all</button>' : '') : '';
    if (bar.innerHTML !== html) bar.innerHTML = html;
    bar.hidden = !chips.length;
    // A redraw in the middle of the slide to the next column (channels arriving, checks finishing)
    // would otherwise stop it part way, leaving the channels off screen on phones and folds.
    const goal = holder._goal;
    holder.scrollLeft = goal && Date.now() < goal.until ? goal.left : x;
    if (goal && Date.now() < goal.until) holder.scrollTo({ left: goal.left, behavior: 'instant' });
    [...holder.children].forEach((c, i) => { c.scrollTop = ys[i] || 0; });
    fitMergedNames();
    autoTestSoon();
    restoreScroll();
  }
  function emptyText() {
    if (S.loading) return `<p class="m-empty"><span class="m-spin"></span>${safe(S.loading)}</p>`;
    if (view === 'list' && !S.playlists.length) {
      return S.loadError
        ? `<p class="m-empty">Couldn’t download the channel list. ${safe(S.loadError)} Retrying automatically…</p><div class="m-empty-acts"><button type="button" data-act="seed">Retry now</button><button type="button" data-add-list>＋ Add your own</button></div>`
        : '<p class="m-empty">No playlist yet.</p><div class="m-empty-acts"><button type="button" data-act="seed">Load all channels</button><button type="button" data-add-list>＋ Add your own</button></div>';
    }
    if (view === 'recent' && !S.recent.length) return '<p class="m-empty">Nothing watched yet. Channels you play show up here.</p>';
    // A search that finds nothing within the chosen language / country / genre, but would elsewhere: say so.
    if (query && (lang || country || genre)) {
      const words = queryWords(), n = sortedSource().filter(ch => matches(ch, words)).length;
      if (n) return `<p class="m-empty">No “${safe(query)}” within your language, country and genre choices, but ${n} channel${n > 1 ? 's' : ''} elsewhere.</p><div class="m-empty-acts"><button type="button" data-act="search-all">Search all ${n}</button></div>`;
    }
    return '<p class="m-empty">No channels match. Try another collection, language, country or genre.</p>';
  }
  // Countries / genres with only 1–2 channels are merged, A–Z, with the next small ones until the group
  // holds at least 6, so these columns scroll less. Bigger entries stay as they are.
  function mergeSmall(entries) {
    const out = [];
    let bucket = null;
    for (const e of entries) {
      if (e.n > 2) { out.push({ keys: [e.key], labels: [e.label], n: e.n }); continue; }
      if (!bucket) { bucket = { keys: [], labels: [], n: 0 }; out.push(bucket); }
      bucket.keys.push(e.key); bucket.labels.push(e.label); bucket.n += e.n;
      if (bucket.n >= 6) bucket = null;
    }
    if (bucket && bucket.n < 6) { // a short leftover joins the previous merged group
      const prev = out.slice(0, out.indexOf(bucket)).reverse().find(g => g.keys.length > 1);
      if (prev) { prev.keys.push(...bucket.keys); prev.labels.push(...bucket.labels); prev.n += bucket.n; out.splice(out.indexOf(bucket), 1); }
    }
    return out;
  }
  // Merged names stay on one line: shorten each a step at a time; countries then switch to their codes.
  const shorten = (name, k) => (name.length <= k + 1 ? name : name.slice(0, k).replace(/[\s.,&-]+$/, '') + '.');
  function fitMergedNames() {
    for (const b of $m('mColumns').querySelectorAll('.m-merged')) {
      const el = b.querySelector('.m-merge-names'), names = JSON.parse(b.dataset.names || '[]');
      el.textContent = names.join(' · ');
      for (let k = 10; k >= 3 && el.scrollWidth > el.clientWidth; k--) el.textContent = names.map(n => shorten(n, k)).join(k <= 4 ? '·' : ' · ');
      if (b.dataset.codes && el.scrollWidth > el.clientWidth && /(^|·)\S{1,3}\.(·|$)/.test(el.textContent)) el.textContent = b.dataset.codes;
    }
  }
  function scrollColumns(i) {
    const holder = $m('mColumns'), col = holder.children[i];
    if (!col) return;
    const left = Math.min(col.offsetLeft - holder.children[0].offsetLeft, holder.scrollWidth - holder.clientWidth);
    holder._goal = { left, until: Date.now() + 1500 }; // finished after a redraw, see draw()
    holder.scrollTo({ left, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }
  // Quiet checks for the channel rows on screen, while you scroll (Settings → test quietly).
  let autoTimer = 0;
  function autoTestSoon() { clearTimeout(autoTimer); autoTimer = setTimeout(autoTestShown, 500); }
  function autoTestShown() {
    if (!S.settings.autoTest || !browserOpen) return;
    const holder = $m('mColumns'), box = holder.getBoundingClientRect();
    const onScreen = [...holder.querySelectorAll('.m-column-stations [data-ch]')].filter(b => {
      const r = b.getBoundingClientRect();
      return r.bottom > box.top && r.top < box.bottom && r.right > box.left && r.left < box.right;
    }).map(b => items[+b.dataset.ch]).filter(Boolean);
    const urls = testUrlsFor(onScreen);
    if (urls.length) queueTests(urls, { show: true });
  }

  /* ---------- presets and recently watched ---------- */
  function paintPresets() {
    const list = Presets.all();
    // Only one slot lights up: the one you tapped, else the first slot holding the channel that's on.
    const hits = list.map((p, i) => (p && S.current?.key === p.key ? i : -1)).filter(i => i >= 0);
    const active = hits.includes(chosenPreset) ? chosenPreset : hits[0] ?? -1;
    const sig = list.map(p => p?.key || '').join('|') + '|' + active;
    if (sig === presetSig) return;
    presetSig = sig;
    $m('mPresets').innerHTML = list.map((p, i) =>
      `<button type="button" class="m-preset${i === active ? ' active' : ''}" data-preset="${i}" title="${safe(p ? p.name + ' · long-press to replace' : 'Long-press to save the channel that’s on')}" aria-label="Preset ${i + 1}${p ? ' ' + safe(p.name) : ' empty'}; long-press or Shift Enter to save the channel that’s on">` +
      `<span class="m-preset-number">${i + 1}</span>${p ? logo(p) : '<span class="m-preset-add">＋</span>'}<span class="m-preset-label">${safe(p?.name || 'Save')}</span></button>`).join('');
  }
  function paintRecent() {
    const rec = S.recent.slice(0, 12);
    const sig = rec.map(r => r.key).join('|');
    if (sig === recentSig) return;
    recentSig = sig;
    $m('mRecent').closest('section').hidden = !rec.length; // nothing watched yet: give the space to the picture
    $m('mRecent').innerHTML = rec.length
      ? rec.map((r, i) => `<button type="button" data-recent="${i}" title="${safe(r.name)}">${logo(r)}<span>${safe(r.name)}</span></button>`).join('')
      : '<p class="m-empty">Channels you watch show up here.</p>';
  }
  function assign(i) {
    if (!S.current) return toast('Play a channel first, then long-press a preset to save it');
    const list = Presets.all().slice();
    const ch = S.current;
    list[i] = { key: ch.key, name: ch.name, logo: ch.logo, group: ch.group, country: countryOf(ch), sources: ch.sources };
    Presets.set(list);
    chosenPreset = i;
    paintPresets();
    toast(`Saved ${ch.name} to preset ${i + 1}`);
  }

  /* ---------- now playing ---------- */
  const STATES = {
    standby: ['Ready', 'Choose a channel to watch'],
    stopped: ['Ready', 'Tap Play to watch'],
    tuning: ['Connecting…', 'Opening the stream'],
    live: ['Connected · On air', ''],
    paused: ['Paused', 'Tap Play to carry on'],
    buffering: ['Buffering…', 'Waiting for the stream to catch up'],
    nosignal: ['No signal', 'Couldn’t play this channel'],
    sleep: ['Sleeping', 'The sleep timer turned the sound off. Tap Play to carry on'],
  };
  function liveState() {
    if (!S.current) return 'standby';
    const st = TV.state;
    if (st === 'live' && video.paused) return 'paused';
    if (st === 'standby') return 'stopped';
    return STATES[st] ? st : 'standby';
  }
  function paintLive() {
    const ch = S.current, state = liveState();
    const sig = [ch?.key, ch?.name, state, S.note, status(ch || { sources: [] }).cls, testState(ch || { sources: [] }), S.rev].join('|');
    if (sig !== liveSig) {
      liveSig = sig;
      $m('mNowName').innerHTML = ch ? flagHtml(ch) + safe(ch.name) : 'Pick a channel';
      $m('mNowLogo').innerHTML = ch ? logo(ch) : '▶';
      const cc = ch && countryOf(ch);
      $m('mNowMeta').textContent = ch
        ? [`CH ${chNum(ch)}`, cc ? countryName(cc) : '', groupLabel(ch), langsOf(ch).map(langName).slice(0, 2).join(', ')].filter(Boolean).join(' · ')
        : 'Tap Channels to find something to watch';
      $m('mNowBadge').innerHTML = ch ? marker(ch) : '';
      $m('mDetails').hidden = !ch;
      for (const b of [$m('mPrev'), $m('mNext')]) b.disabled = !S.filtered.length;
    }
    const [title, generic] = STATES[state];
    let detail = generic;
    if (['tuning', 'nosignal'].includes(state) && S.note) detail = S.note;
    if (state === 'live') detail = liveDetail();
    $m('mConnection').dataset.state = state;
    if ($m('mConnTitle').textContent !== title) $m('mConnTitle').textContent = title;
    if ($m('mConnSub').textContent !== detail) $m('mConnSub').textContent = detail;
    $m('mRetry').hidden = state !== 'nosignal';
    // While connecting or buffering a press stops the attempt, so it shows pause too.
    const busy = ['live', 'tuning', 'buffering'].includes(state);
    $m('mPlay').textContent = busy ? '❚❚' : '▶';
    $m('mPlay').setAttribute('aria-label', busy ? 'Pause' : 'Play');
    $m('mPlay').disabled = !ch;
    if (document.activeElement !== $m('mVolume')) $m('mVolume').value = Math.round((video.muted ? 0 : video.volume) * 100);
    paintSleep();
    paintMediaSession();
  }
  // "Source 1 of 2 · HLS · 720p"
  function liveDetail() {
    const s = session;
    if (!s) return '';
    const kind = nativeHls ? 'HLS' : { hls: 'HLS', mpegts: 'TS', native: 'Direct' }[engine] || '';
    // "12 s buffered", or while it grows toward a bigger goal "12 of 20 s buffered"
    const buf = S.buffered == null ? '' : S.filling ? `${S.buffered} of ${S.filling} s buffered` : `${S.buffered} s buffered`;
    return [s.order.length > 1 ? `Source ${s.idx + 1} of ${s.order.length}` : '', kind, video.videoHeight ? video.videoHeight + 'p' : '', buf].filter(Boolean).join(' · ') || 'Picture confirmed';
  }
  // One sleep control: the chosen duration shows the live countdown; Sleep Off cancels.
  const sleepSel = $m('mSleep');
  for (const o of sleepSel.options) o.dataset.label = o.textContent;
  function paintSleep() {
    const at = Sleep.at(), on = at > 0, left = Math.max(0, at - Date.now());
    if (!on && sleepSel.value !== '0') sleepSel.value = '0';
    if (on && !Sleep.fading() && document.activeElement !== sleepSel && sleepSel.dataset.at !== String(at)) {
      const mins = Math.ceil(left / 60000), opts = [...sleepSel.options].map(o => +o.value).filter(v => v > 0);
      sleepSel.value = String(opts.find(v => v >= mins) ?? opts[opts.length - 1]);
      sleepSel.dataset.at = String(at);
    }
    if (!on) delete sleepSel.dataset.at;
    for (const o of sleepSel.options) if (o.textContent !== o.dataset.label) o.textContent = o.dataset.label;
    if (on) {
      const sel = sleepSel.selectedOptions[0];
      const text = Sleep.fading() ? 'Sleep · Fading…' : 'Sleep · ' + Sleep.left();
      if (sel && sel.textContent !== text) sel.textContent = text;
    }
  }
  // Lock screen, Control Center and AirPlay remote: the channel's name and logo, play/pause, next/previous.
  let mediaKey = '';
  function paintMediaSession() {
    const ms = navigator.mediaSession, ch = S.current;
    if (!ms || !ch || mediaKey === ch.key) return;
    mediaKey = ch.key;
    try {
      ms.metadata = new MediaMetadata({ title: ch.name, artist: [countryOf(ch) ? countryName(countryOf(ch)) : '', groupLabel(ch)].filter(Boolean).join(' · '),
        album: 'video.sala.company', artwork: ch.logo ? [{ src: ch.logo }] : [] });
    } catch { /* older browsers */ }
  }
  if (navigator.mediaSession) {
    const on = (action, fn) => { try { navigator.mediaSession.setActionHandler(action, fn); } catch { /* not supported */ } };
    on('play', () => { if (liveState() !== 'live') playPause(); });
    on('pause', () => { if (liveState() === 'live') video.pause(); });
    on('nexttrack', () => step(1));
    on('previoustrack', () => step(-1));
  }
  function playPause() {
    const ch = S.current;
    if (!ch) return;
    const state = liveState();
    if (state === 'live') video.pause();
    else if (state === 'paused') video.play().catch(() => playChannel(ch));
    else if (state === 'tuning' || state === 'buffering') stopChannel();
    else playChannel(ch);
  }

  /* ---------- redraw loop: only what changed ---------- */
  function progressText() {
    if (!T.manual || (!T.active && !T.queue.length)) return '';
    return `Checked ${T.done} of ${T.total}`;
  }
  function refresh() {
    paintLive(); paintPresets(); paintRecent();
    const sig = [view, lang, country, genre, query, S.ui.currentId, S.channels.length, S.playlists.length, S.recent.length, S.recent[0]?.key,
      S.health.size, T.done, T.active, T.queue.length, S.rev, S.current?.key, S.loading, S.loadError].join('|');
    if (sig !== drawnSig) { drawnSig = sig; draw(); }
    const prog = progressText();
    if ($m('mTestProgress').textContent !== prog) $m('mTestProgress').textContent = prog;
    const running = T.manual && (T.active || T.queue.length);
    $m('mTest').textContent = running ? 'Stop testing' : 'Test channels';
  }

  /* ---------- wiring ---------- */
  $m('mChannelToggle').addEventListener('click', () => openBrowser(!browserOpen));
  $m('mBrowserClose').addEventListener('click', () => openBrowser(false));
  $m('mNavToggle').addEventListener('click', () => (navOverlay() ? openNav(!navOpen) : hideNav(!navHidden)));
  $m('mBackdrop').addEventListener('click', () => { openBrowser(false); openNav(false); });
  $m('mSettings').addEventListener('click', openSettings);
  $m('mPlay').addEventListener('click', playPause);
  $m('mRetry').addEventListener('click', () => S.current && playChannel(S.current));
  $m('mPrev').addEventListener('click', () => step(-1));
  $m('mNext').addEventListener('click', () => step(1));
  sleepSel.addEventListener('change', e => Sleep.set(+e.target.value));
  $m('mVolume').addEventListener('input', e => { video.volume = +e.target.value / 100; video.muted = +e.target.value === 0; });
  let searchTimer = 0;
  // Typing a search slides the picker to the Channels column, where the results are (on phones and narrow
  // panes it's off to the right). Enter, or the keyboard's Search key, puts the keyboard away.
  $m('mSearch').addEventListener('input', e => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      query = e.target.value.trim();
      refresh();
      if (query) scrollColumns(3);
    }, 150);
  });
  $m('mSearch').addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    clearTimeout(searchTimer);
    query = e.target.value.trim();
    refresh();
    if (query) scrollColumns(3);
    e.target.blur();
  });
  $m('mColumns').addEventListener('scroll', autoTestSoon, { capture: true, passive: true });
  $m('mTest').addEventListener('click', () => {
    if (T.manual && (T.active || T.queue.length)) return stopTests();
    const urls = testUrlsFor(items);
    if (!urls.length) return toast(items.length ? 'Everything listed was checked in the last 6 hours' : 'Nothing to test');
    if (urls.length > 1500 && !confirm(`Test ${urls.length} channels? This can take a while. Tip: pick a language, country or genre first.`)) return;
    queueTests(urls, { manual: true });
  });
  root.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || !root.contains(b)) return;
    const d = b.dataset;
    if (d.action) {
      const a = d.action;
      if (a === 'home') { openBrowser(false); openNav(false); }
      else if (a === 'hidenav') hideNav(true);
      else if (a === 'settings') { openNav(false); openSettings(); }
      else if (a === 'add') { openNav(false); openAddDialog(); }
      else if (a === 'channels') setView('list');
      else setView(a);
      return;
    }
    if (d.addList !== undefined) return openAddDialog();
    if (d.act === 'search-all') { lang = country = genre = ''; refresh(); return scrollColumns(3); }
    if (d.clear) {
      if (d.clear === 'lang' || d.clear === 'all') { lang = ''; country = ''; genre = ''; }
      if (d.clear === 'country') { country = ''; genre = ''; }
      if (d.clear === 'genre') genre = '';
      refresh();
      return scrollColumns(d.clear === 'genre' ? 3 : d.clear === 'country' ? 2 : 1);
    }
    if (d.act === 'seed') { S.ui.removedDefault = false; saveUi(); return ensureDefaultPlaylist(true); }
    if (d.list !== undefined) {
      if (d.list === '__recent__') { view = 'recent'; lang = country = genre = ''; refresh(); return scrollColumns(1); }
      view = 'list'; lang = country = genre = ''; query = ''; $m('mSearch').value = '';
      Promise.resolve(d.list === S.ui.currentId ? 0 : selectPlaylist(d.list)).then(refresh);
      return scrollColumns(1);
    }
    if (d.lang !== undefined) { lang = d.lang; country = genre = ''; refresh(); return scrollColumns(2); }
    if (d.country !== undefined) { country = d.country; genre = ''; refresh(); return scrollColumns(3); }
    if (d.genre !== undefined) { genre = d.genre; refresh(); return scrollColumns(4); }
    if (d.ch !== undefined) {
      const ch = items[+d.ch];
      // Where the picker sits beside the TV (computers, folds) it stays open, so you can keep channel surfing;
      // where it covers the TV (phones, the side rail) it closes so you see what you picked.
      if (ch) { chosenPreset = -1; playChannel(ch); if (overlayMode()) openBrowser(false); }
      return;
    }
    if (d.recent !== undefined) { const r = S.recent[+d.recent]; if (r) { chosenPreset = -1; playChannel(channelFor(r)); } return; }
    if (d.preset !== undefined) {
      clearTimeout(holdTimer);
      if (held) { held = false; return; }
      const i = +d.preset, p = Presets.all()[i];
      if (p) { chosenPreset = i; playChannel(channelFor(p)); presetSig = ''; paintPresets(); }
      else toast('Long-press to save the channel that’s on here');
    }
  });
  // Long-press (650 ms) or Shift+Enter saves the channel that's on into a preset.
  const presetsEl = $m('mPresets');
  presetsEl.addEventListener('pointerdown', e => {
    const b = e.target.closest('[data-preset]');
    if (!b) return;
    held = false;
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => { held = true; assign(+b.dataset.preset); navigator.vibrate?.(30); }, 650);
  });
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) presetsEl.addEventListener(t, () => clearTimeout(holdTimer));
  presetsEl.addEventListener('contextmenu', e => { if (e.target.closest('[data-preset]')) e.preventDefault(); });
  presetsEl.addEventListener('keydown', e => {
    const b = e.target.closest('[data-preset]');
    if (b && e.key === 'Enter' && e.shiftKey) { e.preventDefault(); assign(+b.dataset.preset); }
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
    if (navOpen) { e.preventDefault(); openNav(false); $m('mNavToggle').focus({ preventScroll: true }); }
    else if (browserOpen && overlayMode()) { e.preventDefault(); openBrowser(false); }
  });
  /* ---------- devices: folds, rail, keyboard; nothing here reloads or moves the video ---------- */
  // Folding screens report two segments (Chrome/Edge: window.viewport.segments). Each pane gets its own
  // screen and nothing is placed under the hinge.
  function readSegments() {
    const segs = window.viewport?.segments || window.visualViewport?.segments;
    return segs && segs.length === 2 ? [...segs].sort((a, b) => a.x - b.x || a.y - b.y) : null;
  }
  function layout() {
    const segs = readSegments();
    const mode = segs ? (Math.abs(segs[0].y - segs[1].y) < 2 ? 'h' : 'v') : '';
    if (mode !== dual) {
      const was = dual;
      dual = mode;
      root.classList.toggle('m-dual-h', mode === 'h');
      root.classList.toggle('m-dual-v', mode === 'v');
      if (mode && !was) { openNav(false); openBrowser(true, true); }
      // Folded back to one screen: the picker goes back to how you last left it.
      if (!mode && was) openBrowser(pickerChoice, true);
    }
    if (segs) {
      const shell = root.querySelector('.m-shell').getBoundingClientRect(), [a, b] = segs;
      const first = mode === 'h' ? a.x + a.width - shell.left : a.y + a.height - shell.top;
      const hinge = mode === 'h' ? b.x - (a.x + a.width) : b.y - (a.y + a.height);
      root.style.setProperty('--seg-first', Math.max(0, Math.round(first)) + 'px');
      root.style.setProperty('--seg-hinge', Math.max(0, Math.round(hinge)) + 'px');
    }
    const rail = railMode();
    if (root.classList.contains('m-rail') !== rail) root.classList.toggle('m-rail', rail);
    if (!navOverlay()) openNav(false);
    syncInert();
    if (browserOpen) fitMergedNames();
    fitTV();
  }
  // The picture takes the height that's left, so the whole screen fits without scrolling: title, picture,
  // presets, controls, "Recently watched". On a screen too short even for that, the picture stays at TV_MIN
  // and the rest scrolls. Rail and fold layouts size it themselves.
  const scroller = root.querySelector('.m-center-scroll'), tvWrap = root.querySelector('.video-wrap');
  const TV_MIN = 200;
  function fitTV() {
    if (railMode() || dual || document.fullscreenElement || document.webkitFullscreenElement) {
      root.style.removeProperty('--tvh');
      return;
    }
    const det = $m('mDetails');
    const extra = det.open ? det.offsetHeight - (det.querySelector('summary')?.offsetHeight || 0) : 0; // opening details may scroll
    // Height of everything else, measured from the content itself (not the scroll height, which never drops
    // below the visible area and so would never let the picture grow back).
    const kids = [...scroller.children].filter(k => k.offsetParent);
    const cs = getComputedStyle(scroller);
    const content = kids.at(-1).getBoundingClientRect().bottom - kids[0].getBoundingClientRect().top + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    const others = content - tvWrap.getBoundingClientRect().height - extra;
    const h = Math.floor(scroller.clientHeight - others);
    root.style.setProperty('--tvh', Math.max(h, TV_MIN) + 'px'); // too short a screen: smallest picture, then scroll
  }
  let fitTvFrame = 0;
  const refitTV = () => { cancelAnimationFrame(fitTvFrame); fitTvFrame = requestAnimationFrame(fitTV); };
  new ResizeObserver(refitTV).observe(scroller);
  for (const el of scroller.querySelectorAll('.m-now, .m-presets-strip, .m-player-row, .m-section')) new ResizeObserver(refitTV).observe(el);
  // The divider between the TV and the picker on wide screens: drag it (or use ← → when it has focus) to make the
  // picker narrower or wider; double-click puts it back. The width is remembered in this browser.
  const PICK_KEY = 'video-picker-width', resizer = $m('mResizer');
  function pickerBounds() {
    const shell = root.querySelector('.m-shell').getBoundingClientRect(), nav = $m('mNav').getBoundingClientRect();
    return { min: 300, max: Math.max(300, shell.width - nav.width - 360) }; // the TV keeps at least 360 px
  }
  function setPickerWidth(w, save = true) {
    if (w == null) { root.style.removeProperty('--pickcol'); try { localStorage.removeItem(PICK_KEY); } catch { /* storage blocked */ } fitMergedNames(); return; }
    const { min, max } = pickerBounds();
    const px = Math.round(Math.min(max, Math.max(min, w)));
    root.style.setProperty('--pickcol', px + 'px');
    resizer.setAttribute('aria-valuenow', String(px));
    if (save) { try { localStorage.setItem(PICK_KEY, String(px)); } catch { /* storage blocked */ } }
    fitMergedNames();
  }
  try { const w = +localStorage.getItem(PICK_KEY); if (w) setPickerWidth(w, false); } catch { /* storage blocked */ }
  resizer.addEventListener('pointerdown', e => {
    e.preventDefault();
    resizer.setPointerCapture(e.pointerId);
    root.classList.add('m-resizing');
    const right = root.querySelector('.m-shell').getBoundingClientRect().right;
    const move = ev => setPickerWidth(right - ev.clientX, false);
    const up = ev => {
      resizer.removeEventListener('pointermove', move);
      resizer.removeEventListener('pointerup', up);
      resizer.removeEventListener('pointercancel', up);
      root.classList.remove('m-resizing');
      setPickerWidth(right - ev.clientX);
    };
    resizer.addEventListener('pointermove', move);
    resizer.addEventListener('pointerup', up);
    resizer.addEventListener('pointercancel', up);
  });
  resizer.addEventListener('dblclick', () => setPickerWidth(null));
  resizer.addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation(); // ← → change channel elsewhere
    const cur = $m('mBrowser').getBoundingClientRect().width, { min, max } = pickerBounds();
    setPickerWidth(e.key === 'Home' ? max : e.key === 'End' ? min : cur + (e.key === 'ArrowLeft' ? 32 : -32));
  });
  addEventListener('resize', () => { try { const w = +localStorage.getItem(PICK_KEY); if (w) setPickerWidth(w, false); } catch { /* storage blocked */ } });
  addEventListener('resize', layout);
  addEventListener('orientationchange', layout);
  window.viewport?.addEventListener?.('segmentschange', layout);
  for (const q of [WIDE, RAIL, '(horizontal-viewport-segments: 2)', '(vertical-viewport-segments: 2)']) matchMedia(q).addEventListener?.('change', layout);
  navigator.devicePosture?.addEventListener?.('change', layout); // folded / continuous / half-open
  // The on-screen keyboard: how much of the page it covers (iOS doesn't shrink the page for it),
  // so dialogs and the toast stay above it.
  const vv = window.visualViewport;
  function keyboardInset() {
    const kb = vv ? Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) : 0;
    document.documentElement.style.setProperty('--kb', kb + 'px');
  }
  vv?.addEventListener('resize', keyboardInset);
  vv?.addEventListener('scroll', keyboardInset);

  // Keep what you were doing if the page reloads (some phones reload a tab after folding or in the background):
  // the picker's collection, filters, search and scroll, the details section, and the page scroll.
  const SAVE_KEY = 'video-screen';
  function saveState() {
    try {
      const cols = [...$m('mColumns').children].map(c => c.scrollTop);
      sessionStorage.setItem(SAVE_KEY, JSON.stringify({ view, lang, country, genre, query, browserOpen: pickerChoice,
        details: $m('mDetails').open, left: $m('mColumns').scrollLeft, cols, page: root.querySelector('.m-center-scroll').scrollTop }));
    } catch { /* private mode or storage blocked */ }
  }
  let restore = null;
  try { restore = JSON.parse(sessionStorage.getItem(SAVE_KEY) || 'null'); } catch { restore = null; }
  if (restore) {
    ({ view = 'list', lang = '', country = '', genre = '', query = '' } = restore);
    if (view !== 'list' && view !== 'recent') view = 'list';
    $m('mSearch').value = query;
    $m('mDetails').open = !!restore.details;
    if (typeof restore.browserOpen === 'boolean') pickerChoice = browserOpen = restore.browserOpen || matchMedia(WIDE).matches;
  }
  // Scroll positions come back once the channels are there to scroll.
  function restoreScroll() {
    if (!restore || !items.length) return;
    const r = restore;
    restore = null;
    requestAnimationFrame(() => {
      const holder = $m('mColumns');
      holder.scrollLeft = r.left || 0;
      [...holder.children].forEach((c, i) => { c.scrollTop = r.cols?.[i] || 0; });
      root.querySelector('.m-center-scroll').scrollTop = r.page || 0;
    });
  }
  addEventListener('pagehide', saveState);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveState(); });
  setInterval(saveState, 5000);

  for (const ev of ['playing', 'pause', 'waiting']) video.addEventListener(ev, () => paintLive());

  /* ---------- the picture's control bar (one bar along the bottom, in every browser) ---------- */
  const wrap = root.querySelector('.video-wrap'), vbar = $m('mVbar');
  const vb = id => $m(id);
  // Live or a recording? hls.js reports a finite length even for live streams, so ask it; mpegts.js is always live.
  const isLive = () => {
    if (engine === 'hls' && hls?.levels?.length) return hls.levels.some(l => l.details?.live);
    if (engine === 'mpegts') return true;
    return !Number.isFinite(video.duration) || video.duration > 86400;
  };
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  const two = n => String(Math.floor(n)).padStart(2, '0');
  const clock = t => (t >= 3600 ? Math.floor(t / 3600) + ':' + two(t / 60 % 60) : Math.floor(t / 60)) + ':' + two(t % 60);
  function paintBar() {
    const playing = !video.paused && !!session?.started;
    const busy = playing || ['tuning', 'buffering'].includes(TV.state);
    vb('vPlay').textContent = busy ? '❚❚' : '▶';
    vb('vPlay').setAttribute('aria-label', busy ? 'Pause' : 'Play');
    vb('vPlay').disabled = !S.current;
    const live = isLive();
    vb('vLive').hidden = !live || !session?.started;
    vb('vTime').hidden = vb('vSeek').hidden = live || !session?.started;
    if (!live && session?.started) {
      vb('vTime').textContent = clock(video.currentTime || 0) + ' / ' + clock(video.duration || 0);
      if (document.activeElement !== vb('vSeek')) vb('vSeek').value = String(Math.round((video.currentTime / video.duration) * 1000) || 0);
    }
    const muted = video.muted || video.volume === 0;
    vb('vMute').textContent = muted ? '🔇' : '🔊';
    vb('vMute').setAttribute('aria-label', muted ? 'Unmute' : 'Mute');
    if (document.activeElement !== vb('vVol')) vb('vVol').value = String(Math.round((video.muted ? 0 : video.volume) * 100));
    vb('vPip').hidden = !(document.pictureInPictureEnabled || typeof video.webkitSetPresentationMode === 'function');
    vb('vFull').setAttribute('aria-label', fsEl() ? 'Exit full screen' : 'Full screen');
  }
  // Fade the bar while a channel plays; any mouse move, tap or key brings it back for a few seconds.
  let hideTimer = 0;
  function wake() {
    wrap.classList.add('m-vshow');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      // Keyboard focus in the bar keeps it up; focus left by a mouse click doesn't.
      if (!video.paused && !vbar.matches(':hover') && !vbar.querySelector(':focus-visible')) wrap.classList.remove('m-vshow');
    }, 2800);
  }
  wrap.addEventListener('pointermove', wake);
  wrap.addEventListener('pointerdown', wake);
  vbar.addEventListener('focusin', wake);
  for (const ev of ['play', 'pause', 'playing', 'waiting', 'volumechange', 'durationchange', 'emptied']) video.addEventListener(ev, () => { paintBar(); if (video.paused) wrap.classList.add('m-vshow'); });
  video.addEventListener('playing', wake); // starts the countdown to fade
  video.addEventListener('timeupdate', () => { if (!isLive()) paintBar(); });
  vb('vPlay').addEventListener('click', () => { playPause(); wake(); });
  vb('vMute').addEventListener('click', () => {
    if (video.muted || video.volume === 0) { video.muted = false; if (video.volume === 0) video.volume = 0.6; } else video.muted = true;
  });
  vb('vVol').addEventListener('input', e => { video.volume = +e.target.value / 100; video.muted = +e.target.value === 0; });
  vb('vSeek').addEventListener('input', e => { if (Number.isFinite(video.duration)) video.currentTime = (+e.target.value / 1000) * video.duration; });
  // Full screen: the whole picture area (so this bar and the channel messages come along); iPhone only allows
  // the video itself, with the system's own controls.
  async function toggleFull() {
    try {
      if (fsEl()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else if (wrap.requestFullscreen) await wrap.requestFullscreen();
      else if (wrap.webkitRequestFullscreen) wrap.webkitRequestFullscreen();
      else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
    } catch { if (video.webkitEnterFullscreen) video.webkitEnterFullscreen(); }
    paintBar();
  }
  vb('vFull').addEventListener('click', toggleFull);
  video.addEventListener('dblclick', toggleFull);
  for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => { wrap.classList.toggle('m-vfull', !!fsEl()); paintBar(); });
  vb('vPip').addEventListener('click', async () => {
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else if (video.requestPictureInPicture) await video.requestPictureInPicture();
      else video.webkitSetPresentationMode(video.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture');
    } catch { toast('Picture in picture isn’t available for this channel'); }
  });
  // AirPlay: Safari says when an Apple TV (or other AirPlay screen) is around.
  if (window.WebKitPlaybackTargetAvailabilityEvent) {
    video.addEventListener('webkitplaybacktargetavailabilitychanged', e => { vb('vAir').hidden = e.availability !== 'available'; });
    vb('vAir').addEventListener('click', () => video.webkitShowPlaybackTargetPicker());
  }
  // Tapping the picture on a touch screen shows the bar (and doesn't pause): play/pause is the ▶ button.
  wrap.classList.add('m-vshow');
  paintBar();
  setInterval(() => { if (!document.hidden) paintBar(); }, 1000);
  root.classList.toggle('m-browser-open', browserOpen);
  $m('mChannelToggle').setAttribute('aria-expanded', String(browserOpen));
  layout();
  keyboardInset();
  setInterval(() => { if (!document.hidden) refresh(); }, 900);
  refresh();
  // app.js calls sync() whenever the channels or their order change.
  return { refresh, openBrowser, fullscreen: () => toggleFull(), live: () => paintLive(), sync() { drawnSig = ''; refresh(); } };
})();
