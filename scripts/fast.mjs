#!/usr/bin/env node
// Builds lists/fast.m3u8: channels from free streaming services and community lists, combined into one
// list with no duplicates, for the player's default "All channels" collection.
//
//   node scripts/fast.mjs              download everything, test duplicates, write lists/fast.m3u8
//   node scripts/fast.mjs --no-probe   skip the stream tests (order duplicates by the hints in their names)
//
// Run daily by .github/workflows/lists.yml. Node 22, no dependencies.
//
// How duplicates are handled:
//   1. A link that iptv-org or Free-TV already has is left out.
//   2. A channel iptv-org or Free-TV already has (same channel ID, or same name in the same country) gets
//      the new link as an extra source of that channel (the player tries the working source first).
//   3. The same channel from several services (same name and language, e.g. "Bob Ross" on Samsung TV Plus,
//      Plex and Pluto TV, in the US, Canada and the UK) becomes ONE channel. Its links are ordered best
//      first: links a web page may play (CORS) before ones it can't, then by the highest picture size the
//      stream offers, then by bit rate. The rest stay as backups.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const RAW = 'https://raw.githubusercontent.com/';
// The services, in the owner's order of preference (used when two links are equally good).
const SOURCES = [
  { id: 'samsung', name: 'Samsung TV Plus', url: RAW + 'BuddyChewChew/app-m3u-generator/main/playlists/samsungtvplus_all.m3u' },
  { id: 'plex', name: 'Plex', url: RAW + 'BuddyChewChew/app-m3u-generator/main/playlists/plex_all.m3u' },
  { id: 'pluto', name: 'Pluto TV', url: RAW + 'BuddyChewChew/app-m3u-generator/main/playlists/plutotv_all.m3u' },
  { id: 'xumo', name: 'Xumo Play', url: RAW + 'BuddyChewChew/xumo-playlist-generator/main/playlists/xumo_playlist.m3u', cc: 'us' },
  { id: 'nexonic', name: 'Nexonic IPTV', url: RAW + 'nexonic-technologies/nexonic-iptv/main/playlists/all.m3u' },
  { id: 'roku', name: 'The Roku Channel', url: RAW + 'BuddyChewChew/app-m3u-generator/main/playlists/roku_all.m3u', cc: 'us' },
  { id: 'freeiptv', name: 'Free IPTV (AU/UK/MT)', url: RAW + 'bstillitano/free-iptv/main/playlists/au-uk-mt.m3u' },
];
const IPTV_ORG = 'https://iptv-org.github.io/iptv/index.m3u';
const FREE_TV = 'lists/free-tv.m3u8';
const OUT = 'lists/fast.m3u8';
const ORIGIN = 'https://video.sala.company';
const args = new Set(process.argv.slice(2));
const PROBE = !args.has('--no-probe');
// For testing: --local=<json file> maps a URL to a file on disk.
const LOCAL = [...args].find(a => a.startsWith('--local='));
const localMap = LOCAL ? JSON.parse(readFileSync(LOCAL.slice(8), 'utf8')) : {};

async function download(url) {
  if (localMap[url]) return readFileSync(localMap[url], 'utf8');
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const t = await r.text();
      if (!/^\uFEFF?#EXTM3U/.test(t)) throw new Error('not an M3U playlist');
      return t;
    } catch (e) {
      if (i >= 2) throw e;
      await new Promise(r => setTimeout(r, 3000 * (i + 1)));
    }
  }
}

/* ---------- reading playlists ---------- */
function parse(text, svc) {
  const out = [];
  let cur = null, opts = [];
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (/^#EXTINF/i.test(line)) {
      const c = titleComma(line);
      const a = {};
      line.slice(0, c).replace(/([\w-]+)="([^"]*)"/g, (_, k, v) => { a[k.toLowerCase()] = v; });
      cur = { a, name: line.slice(c + 1).trim() || a['tvg-name'] || '' };
      opts = [];
    } else if (/^#(EXTVLCOPT|KODIPROP):/i.test(line)) {
      opts.push(line);
    } else if (!line.startsWith('#')) {
      if (cur && /^https?:\/\//i.test(line)) out.push(entry(cur, line, opts, svc));
      cur = null;
    }
  }
  return out;
}
// The comma that ends the attributes (not one inside a quoted value).
function titleComma(line) {
  let q = false;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') q = !q;
    else if (line[i] === ',' && !q) return i;
  }
  return line.length;
}
function entry({ a, name }, url, opts, svc) {
  const group = a['group-title'] || '';
  const gcc = countryCode(group);
  const cc = normCC((a['tvg-country'] || '').split(/[;,]/)[0]) || normCC((a['channel-id'] || '').match(/-([a-z]{2})$/i)?.[1])
    || gcc || svc.cc || '';
  return {
    svc: a['x-src'] || svc.id, name: name.trim(), id: (a['tvg-id'] || '').trim(), logo: a['tvg-logo'] || '',
    genre: gcc || /^fast /i.test(group) ? '' : group, cc, lang: a['tvg-language'] || '', url, opts,
  };
}

/* ---------- countries, languages, names ---------- */
const normCC = v => { const c = (v || '').trim().toLowerCase(); return /^[a-z]{2}$/.test(c) ? (c === 'gb' ? 'uk' : c) : ''; };
const fold = s => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const COUNTRY = new Map([['usa', 'us'], ['uk', 'uk'], ['nz', 'nz'], ['korea', 'kr'], ['south korea', 'kr'], ['uae', 'ae']]);
{
  const dn = new Intl.DisplayNames(['en'], { type: 'region' });
  for (let i = 65; i < 91; i++) for (let j = 65; j < 91; j++) {
    const code = String.fromCharCode(i, j);
    // First code wins: "France" is FR, not the old FX (Metropolitan France).
    try { const n = dn.of(code); if (n && n !== code && !COUNTRY.has(fold(n))) COUNTRY.set(fold(n), normCC(code)); } catch { /* not a region */ }
  }
}
const countryCode = name => COUNTRY.get(fold(name || '').trim()) || '';
const countryName = cc => { try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(cc === 'uk' ? 'GB' : cc.toUpperCase()); } catch { return cc; } };
// The main language of each country these services broadcast in (ISO 639-3, as iptv-org uses).
const LANG_OF = { us: 'eng', ca: 'eng', uk: 'eng', au: 'eng', nz: 'eng', ie: 'eng', in: 'eng', mt: 'eng', de: 'deu', at: 'deu',
  ch: 'deu', fr: 'fra', be: 'fra', es: 'spa', mx: 'spa', ar: 'spa', cl: 'spa', co: 'spa', pe: 'spa', br: 'por', pt: 'por',
  it: 'ita', se: 'swe', no: 'nor', dk: 'dan', fi: 'fin', nl: 'nld', kr: 'kor', jp: 'jpn' };
// Spanish-language channels in the US and Canada lists ("Pluto TV Cine", "… en Español").
const SPANISH = /\b(en espa[ñn]ol|latino|cine|novelas?|telenovelas?|noticias|deportes|pel[ií]culas)\b/i;
const langOf = e => e.lang ? fold(e.lang.split(/[;,]/)[0]).trim() : (SPANISH.test(e.name) && /^(us|ca)$/.test(e.cc) ? 'spa' : LANG_OF[e.cc] || '');
// "Bob Ross (1080p) [Geo-blocked]" -> "bobross"
const QUALITY = /\b(hd|fhd|uhd|sd|4k|hevc|h\.?265|\d{3,4}p)\b/gi;
// "E.R." and "ER", "Martha's" and "Marthas", "&" and "and" are the same.
const norm = n => fold(n).replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(QUALITY, ' ').replace(/[ⒼⓈⓉⓎⓋ]/g, ' ')
  .replace(/['’.]/g, '').replace(/&/g, ' and ').replace(/^\s*the\s+|\s+channel\s*$/g, ' ') // "The Bob Ross Channel" = "Bob Ross"
  .replace(/[^\p{L}\p{N}]+/gu, ''); // spaces too: "So... Real" and "So…Real"
const isIptvOrgId = id => /^[\w-]+\.[a-z]{2}(@[\w-]+)?$/i.test(id);
const idCountry = id => normCC((id.match(/\.([a-z]{2})(?:@|$)/i) || [])[1]);

/* ---------- testing a link (only where there's a choice to make) ---------- */
// Follows redirects by hand so every hop can be checked: a browser only plays the stream when each
// answer lets this site read it (Access-Control-Allow-Origin).
async function probe(url, opts) {
  const ua = (opts.join('\n').match(/http-user-agent=(.*)/i) || [])[1];
  let cors = true;
  for (let hop = 0; hop < 6; hop++) {
    let r;
    try {
      r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10000),
        headers: { Origin: ORIGIN, ...(ua ? { 'User-Agent': ua } : {}) } });
    } catch { return { ok: false }; }
    const acao = r.headers.get('access-control-allow-origin');
    if (!(acao === '*' || acao === ORIGIN)) cors = false;
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
      url = new URL(r.headers.get('location'), url).href;
      continue;
    }
    if (!r.ok) return { ok: false };
    const text = (await r.text().catch(() => '')).slice(0, 200000);
    if (!text.includes('#EXT')) return { ok: true, cors, height: 0, bw: 0 }; // not HLS: can't read its size
    let height = 0, bw = 0;
    for (const m of text.matchAll(/#EXT-X-STREAM-INF:([^\n]*)/g)) {
      const h = +(m[1].match(/RESOLUTION=\d+x(\d+)/) || [])[1] || 0;
      const b = +(m[1].match(/[^-]BANDWIDTH=(\d+)/) || [])[1] || 0;
      if (h > height || (h === height && b > bw)) { height = h; bw = b; }
    }
    return { ok: true, cors, height, bw };
  }
  return { ok: false };
}
async function probeAll(list, limit = 32, budgetMs = 15 * 60000) {
  const end = Date.now() + budgetMs;
  let i = 0, done = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (i < list.length && Date.now() < end) {
      const e = list[i++];
      e.probe = await probe(e.url, e.opts);
      if (++done % 500 === 0) console.log(`  tested ${done} of ${list.length}`);
    }
  }));
  return done;
}
// Higher is better. Without a test, the hints in the name decide.
function score(e) {
  const p = e.probe;
  const hint = /\b(4k|uhd|2160p)\b/i.test(e.name) ? 2160 : /\b(fhd|1080p)\b/i.test(e.name) ? 1080
    : /\b(hd|720p)\b/i.test(e.name) ? 720 : /\b(sd|480p|576p)\b/i.test(e.name) ? 480 : 0;
  if (!p) return 1e6 + hint;                                      // untested: between working and broken
  if (!p.ok) return 0;
  return (p.cors ? 3e6 : 2e6) + (p.height || hint) * 100 + Math.min(p.bw / 1e5, 99);
}

/* ---------- the build ---------- */
const sameLine = s => s.replace(/[\r\n"]/g, ' ').trim();
function extinf(e, id, name) {
  const a = [`tvg-id="${sameLine(id)}"`, `tvg-name="${sameLine(name)}"`];
  if (e.logo) a.push(`tvg-logo="${sameLine(e.logo)}"`);
  if (e.cc) a.push(`tvg-country="${e.cc === 'uk' ? 'GB' : e.cc.toUpperCase()}"`);
  const l = e.lang || langOf(e);
  if (l) a.push(`tvg-language="${sameLine(l)}"`);
  a.push(`group-title="${sameLine(e.genre || (e.cc ? countryName(e.cc) : ''))}"`, `x-src="${e.svc}"`);
  return [`#EXTINF:-1 ${a.join(' ')},${sameLine(name)}`, ...e.opts, e.url].join('\n');
}

async function main() {
  const t0 = Date.now();
  // What the player already has.
  const iptv = parse(await download(IPTV_ORG), { id: 'iptv-org' });
  const freeTv = existsSync(FREE_TV) ? parse(readFileSync(FREE_TV, 'utf8'), { id: 'free-tv' }) : [];
  if (iptv.length < 5000) throw new Error(`iptv-org looks wrong (${iptv.length} channels)`);
  const haveUrl = new Set([...iptv, ...freeTv].map(e => e.url));
  const haveName = new Map(); // "bobross|us" -> its channel ID
  const haveLang = new Map(); // "bobross|eng" -> its channel ID (language from the country; US first)
  for (const e of [...iptv, ...freeTv].sort((a, b) => (idCountry(b.id) === 'us') - (idCountry(a.id) === 'us'))) {
    const cc = idCountry(e.id) || e.cc;
    if (!e.id || !cc) continue;
    haveName.set(norm(e.name) + '|' + cc, e.id);
    const l = e.lang ? fold(e.lang.split(/[;,]/)[0]).trim() : LANG_OF[cc];
    if (l && !haveLang.has(norm(e.name) + '|' + l)) haveLang.set(norm(e.name) + '|' + l, e.id);
  }
  // A previous build, so a service whose list can't be downloaded today keeps yesterday's channels.
  const previous = existsSync(OUT) ? parse(readFileSync(OUT, 'utf8'), { id: '' }) : [];

  let all = [];
  const stats = {};
  for (const svc of SOURCES) {
    let list;
    try {
      list = parse(await download(svc.url), svc);
      stats[svc.id] = { listed: list.length };
    } catch (e) {
      list = previous.filter(p => p.svc === svc.id);
      console.warn(`! ${svc.name}: ${e.message}; keeping the last build's ${list.length} channels`);
      stats[svc.id] = { listed: list.length, failed: e.message };
    }
    all.push(...list);
  }

  // 1. Links the player already has, and links listed twice.
  const seen = new Set(haveUrl);
  all = all.filter(e => !seen.has(e.url) && seen.add(e.url) && e.name);

  // 2. Channels the player already has: the link joins that channel. 3. The rest: grouped by name + language.
  const attached = [], groups = new Map();
  for (const e of all) {
    if (isIptvOrgId(e.id)) { attached.push({ e, id: e.id }); continue; }
    const key = norm(e.name) + '|' + langOf(e);
    if (!norm(e.name)) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  }
  // A group with any link matching a channel the player already has joins that channel as a whole (so the
  // same channel never shows twice, once from iptv-org in Canada and once from here in the US).
  for (const [key, g] of groups) {
    const hits = {};
    for (const e of g) { const id = haveName.get(norm(e.name) + '|' + e.cc); if (id) hits[id] = (hits[id] || 0) + 1; }
    const id = Object.keys(hits).sort((a, b) => hits[b] - hits[a])[0] || haveLang.get(key);
    if (!id) continue;
    for (const e of g) attached.push({ e, id });
    groups.delete(key);
  }
  const multi = [...groups.values()].filter(g => g.length > 1);
  const toTest = multi.flat();
  if (PROBE && toTest.length) {
    console.log(`Testing ${toTest.length} links of ${multi.length} channels found more than once…`);
    const n = await probeAll(toTest);
    console.log(`  tested ${n}`);
  }
  const order = Object.fromEntries(SOURCES.map((s, i) => [s.id, i]));
  const lines = [];
  let merged = 0;
  for (const g of groups.values()) {
    // The channel's country: where most of its links come from (US first on a tie: most of these are American).
    const tally = {};
    for (const e of g) if (e.cc) tally[e.cc] = (tally[e.cc] || 0) + 1 + (e.cc === 'us' ? 0.5 : 0);
    const cc = Object.keys(tally).sort((a, b) => tally[b] - tally[a])[0] || '';
    g.sort((a, b) => score(b) - score(a) || (b.cc === cc) - (a.cc === cc) || order[a.svc] - order[b.svc]);
    const best = { ...g[0], cc };
    merged += g.length - 1;
    const slug = norm(best.name).slice(0, 40) || 'channel';
    const id = `${slug}.${best.cc || 'xx'}@FAST`; // one ID for every link of this channel, so the player merges them
    const name = best.name.replace(/\s*\[[^\]]*\]\s*/g, ' ').trim();
    for (const e of g) lines.push(extinf({ ...e, cc, logo: e.logo || best.logo }, id, name));
  }
  for (const { e, id } of attached) lines.push(extinf(e, id, e.name));

  const channels = groups.size;
  const head = `#EXTM3U\n# Built ${new Date().toISOString().slice(0, 10)} by scripts/fast.mjs from: ${SOURCES.map(s => s.name).join(', ')}.\n` +
    `# ${channels} new channels (${merged} duplicate links folded into them, best first) and ${attached.length} extra links for channels iptv-org or Free-TV already has.`;
  if (channels < 1000) throw new Error(`Only ${channels} channels; not replacing ${OUT}`);
  writeFileSync(OUT, head + '\n' + lines.join('\n') + '\n');
  console.log(head.split('\n').slice(1).join('\n'));
  console.log('Per service:', JSON.stringify(stats));
  console.log(`Done in ${Math.round((Date.now() - t0) / 1000)} s`);
}
main().catch(e => { console.error(e); process.exit(1); });
