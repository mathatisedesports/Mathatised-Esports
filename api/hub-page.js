// GET /hub/... (rewritten here by vercel.json as /api/hub-page?p=<path>)
//
// Serves the Tournament Hub page (hub.html) with link-preview tags for that
// address, so a player, team or tournament link shared on Discord, WhatsApp,
// X and so on shows its own name, a short summary and its logo, not only the
// generic "Tournament Hub" card. The page itself is unchanged: hub.js still
// draws everything in the browser from /api/site and /api/event.
//
// Safe by design: if anything goes wrong (storage down, unknown address, bad
// data) the plain hub.html is served, exactly as before this file existed.

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { redis, pipeline } = require('./_store');

const ROOT = path.join(__dirname, '..');
const SITE_URL = (process.env.SITE_URL || 'https://mathatisedesports.com').replace(/\/$/, '');
const HUB = '/hub';
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const HASH = /^\/api\/logo\?h=([a-f0-9]{16,64})$/;
const IMG = /^\/assets\/img\/[a-z0-9._-]+\.(webp|png|jpe?g)$/i;

let HTML = null;
let SITE = null;
function page() {
  if (HTML == null) HTML = fs.readFileSync(path.join(ROOT, 'hub.html'), 'utf8');
  return HTML;
}
/** config.js sets window.SITE; run it in an empty sandbox to read the Hub settings. */
function config() {
  if (SITE == null) {
    try {
      const ctx = { window: {} };
      vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'assets/js/config.js'), 'utf8'), ctx, { timeout: 500 });
      SITE = ctx.window.SITE || {};
    } catch (e) {
      return {}; // not remembered: the next request tries again
    }
  }
  return SITE;
}

/* ---- the same naming rules as hub.js ---- */
function slugify(t) {
  return String(t || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'item';
}
function hash36(s) { let h = 5381; s = String(s); for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
/** Same as hub.js: names with no Latin letters/digits get a short stable code, not "item". */
function nameKey(name, id) {
  const k = slugify(name);
  return k !== 'item' || /item/i.test(String(name)) ? k : 'n-' + hash36(id || String(name).trim());
}
function seriesFor(hub, text) {
  const t = String(text || '').toLowerCase().trim();
  for (const s of hub.series || []) {
    for (const w0 of s.match || []) {
      const w = String(w0);
      if (w.length > 2 && w[0] === '/' && w[w.length - 1] === '/') { if (new RegExp(w.slice(1, -1), 'i').test(t)) return s.key; }
      else if (t.includes(w.toLowerCase())) return s.key;
    }
  }
  return 'other';
}
function aliasKey(map, name) {
  const want = slugify(name);
  for (const main of Object.keys(map || {})) {
    if (slugify(main) === want || (map[main] || []).some((a) => slugify(a) === want)) return slugify(main);
  }
  return want;
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function dateRange(a, b) {
  const p = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? { y: +m[1], m: +m[2] - 1, d: +m[3] } : null; };
  const x = p(a), y = p(b || a);
  if (!x) return '';
  if (!y || (x.y === y.y && x.m === y.m && x.d === y.d)) return `${x.d} ${MONTHS[x.m]} ${x.y}`;
  if (x.y === y.y && x.m === y.m) return `${x.d}–${y.d} ${MONTHS[x.m]} ${x.y}`;
  if (x.y === y.y) return `${x.d} ${MONTHS[x.m]} – ${y.d} ${MONTHS[y.m]} ${x.y}`;
  return `${x.d} ${MONTHS[x.m]} ${x.y} – ${y.d} ${MONTHS[y.m]} ${y.y}`;
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;
const starters = (t) => (t.players || []).filter((p) => !p.role || p.role === 'starter');

/* Same as hub.js (realMatches + matchKeys): the matches shown on the site, and each one's own
   address part, from its code ("ub-final"), made unique within the tournament. */
function realMatches(doc) {
  const out = [];
  (doc.stages || []).forEach((st) => { if (st) (st.rounds || []).forEach((r) => { if (r) (r.matches || []).forEach((m) => { if (m && !m.bye && !m.notNeeded) out.push(m); }); }); });
  return out;
}
function matchKeys(matches) {
  const keys = {}, count = {}, used = {};
  const base = (m) => { const c = String(m.code || '').trim(); return c ? slugify(c) : ''; };
  matches.forEach((m) => { const b = base(m); if (b && b !== 'item') count[b] = (count[b] || 0) + 1; });
  matches.forEach((m) => {
    const b = base(m);
    let k = b && b !== 'item' && count[b] === 1 ? b : b && b !== 'item' ? slugify(`${m.stageName || ''}-${m.code}`) : '';
    if (!k || k === 'item' || used[k]) k = String(m.id);
    used[k] = true; keys[m.id] = k;
  });
  return keys;
}
const side = (m, s) => { const t = s === 'a' ? m.teamA : m.teamB; return t ? t.name : (s === 'a' ? m.placeholderA : m.placeholderB) || 'TBD'; };
const scoreOf = (m, s) => { const v = s === 'a' ? (m.scoreA != null ? m.scoreA : m.seriesA) : (m.scoreB != null ? m.scoreB : m.seriesB); return v == null ? '' : v; };

/** Every published event with its Hub address, name and data. */
function events(index, docs, hub) {
  const used = {};
  return (index.events || []).map((s) => {
    const doc = docs[s.id];
    if (!doc) return null;
    const cfg = (hub.events || {})[s.slug] || {};
    const series = cfg.series || seriesFor(hub, `${s.name} ${s.slug}`);
    let p = slugify(cfg.path || s.slug.replace(new RegExp(`^${series}-`), '').replace(/^mecs-(?=.)/, ''));
    while (used[`${series}/${p}`]) p += '-2';
    used[`${series}/${p}`] = true;
    const teams = doc.teams || [];
    const solo = teams.some((t) => starters(t).length === 1) && teams.every((t) => starters(t).length <= 1);
    const counts = {};
    teams.forEach((t) => { const n = starters(t).length; if (n) counts[n] = (counts[n] || 0) + 1; });
    const common = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
    return {
      s, doc, series, path: p, name: cfg.name || s.name, solo,
      format: solo ? '1v1' : common ? `${common}v${common}` : '',
      start: s.startDate || cfg.start || null, end: s.endDate || cfg.end || null,
      champion: s.cancelled ? null : s.champion || null,
    };
  }).filter(Boolean);
}

/** What a Hub address is about: { title, desc, image } (image: a site path), or null for the default card. */
function describe(parts, index, docs, site) {
  const hub = site.hub || {};
  const evs = events(index, docs, hub);
  const seriesName = (k) => ((hub.series || []).find((x) => x.key === k) || {}).name || (k === 'other' ? 'Other Tournaments' : '');
  // Same as hub.js: while the visibility rule is on, people with too few tournaments get no own page.
  const vis = index.visibility || {};
  const hidden = (n) => vis.enabled && n < (vis.minTournaments || 1);
  // Tool → Public site → "Show skill rating on the website" (off = rankings only).
  const rated = vis.showRating === true;
  const [a, b] = parts;

  if (!a) return null;
  if (a === 'schedule' && !b && !(hub.series || []).some((x) => x.key === 'schedule')) return { title: 'Schedule', desc: "Today's and this week's matches from every Mathatised Esports tournament, shown in your own time zone, with live scores." };
  // Old links (/hub/e/<event>): describe the tournament they now open.
  if (a === 'e' && b) {
    const old = evs.find((x) => x.s.slug === b);
    if (!old) return null;
    return describe([old.series, old.path].concat(parts.slice(2)), index, docs, site);
  }
  // Same as hub.js (assets/js/hub-register.js): /hub/register/<event slug> and /hub/checkin/<event slug>.
  if ((a === 'register' || a === 'checkin') && b) {
    const e = evs.find((x) => x.s.slug === b || x.s.id === b);
    if (!e) return null;
    return a === 'register'
      ? { title: `Sign up: ${e.name}`, desc: `Sign your team up for ${e.name} on Mathatised Esports.`, image: e.s.logo || null }
      : { title: `Check in: ${e.name}`, desc: `Check your team in for ${e.name} on Mathatised Esports.`, image: e.s.logo || null };
  }
  if (a === 'tournaments' && !b) return { title: 'Tournaments', desc: 'Every Mathatised Esports tournament: live, upcoming and finished, with champions and prize pools.' };
  if (a === 'rankings') {
    if (b === 'rating' && rated) return { title: 'Skill rating', desc: 'The Mathatised Esports skill rating for players and teams: it goes up with every series won and down with every series lost.' };
    const boards = ((hub.rankings || {}).boards) || [];
    const board = boards.find((x) => x.key === b);
    // Rating hidden: /hub/rankings/rating just shows the Rankings page, so tell Google the main one is /hub/rankings.
    if (b === 'rating') return { title: 'Rankings', desc: 'Player and team rankings from every Mathatised Esports tournament. Tap any points total to see how it was earned.', canonical: '/hub/rankings' };
    return { title:`${board && board.key !== 'overall' ? board.name + ' ' : ''}Rankings`, desc: 'Player and team rankings from every Mathatised Esports tournament. Tap any points total to see how it was earned.' };
  }
  if ((a === 'teams' || a === 'players') && !b) {
    return { title: a === 'teams' ? 'Teams' : 'Players', desc: `Every ${a === 'teams' ? 'team' : 'player'} that has played a Mathatised Esports tournament, with results, titles and ${rated ? 'ratings' : 'rankings'}.` };
  }

  if (a === 'teams' && b) {
    let name = '', logo = null, last = '', titles = []; const seen = new Set();
    evs.forEach((e) => {
      if (e.solo) return;
      (e.doc.teams || []).forEach((t) => {
        const keys = [nameKey(t.profileName || t.name, t.profileId), aliasKey(hub.teams, t.name)].concat((t.formerNames || []).map(slugify));
        if (!keys.includes(b) || seen.has(e.s.id)) return;
        seen.add(e.s.id);
        if (e.s.phase === 'past' && e.champion && e.champion.id === t.id) titles.push(e.name);
        if (String(e.start || '') >= last) { last = String(e.start || ''); name = t.profileName || t.name; if (t.logo) logo = t.logo; }
      });
    });
    const n = seen.size;
    if (!n || hidden(n)) return null;
    return {
      title: name,
      desc: `${name} on the Mathatised Esports Tournament Hub: ${plural(n, 'tournament')}${titles.length ? `, ${plural(titles.length, 'title')} (${titles.join(', ')} Champion)` : ''}. Results, roster and ranking${rated ? ' and rating' : ''}.`,
      image: logo,
    };
  }

  if (a === 'players' && b) {
    let name = '', photo = null, team = '', last = '', titles = []; const seen = new Set();
    evs.forEach((e) => {
      (e.doc.teams || []).forEach((t) => {
        const list = e.solo ? [starters(t)[0] || (t.players || [])[0] || { displayName: t.name }] : (t.players || []);
        list.forEach((p) => {
          if (!p) return;
          const keys = [nameKey(p.profileName || p.displayName, p.profileId), aliasKey(hub.players, p.displayName)];
          if (!keys.includes(b) || seen.has(e.s.id)) return;
          seen.add(e.s.id);
          if (e.s.phase === 'past' && e.champion && e.champion.id === t.id && (!p.role || p.role === 'starter')) titles.push(e.name);
          if (String(e.start || '') >= last) {
            last = String(e.start || '');
            name = p.profileName || p.displayName;
            if (!e.solo) team = t.name;
            photo = p.photo || (e.solo ? t.logo : null) || photo;
          }
        });
      });
    });
    const n = seen.size;
    if (!n || hidden(n)) return null;
    return {
      title: name,
      desc: `${name}${team ? ` (${team})` : ''} on the Mathatised Esports Tournament Hub: ${plural(n, 'tournament')}${titles.length ? `, ${plural(titles.length, 'title')}` : ''}. Results and ranking${rated ? ' and rating' : ''}.`,
      image: photo,
    };
  }

  if (a && !b) {
    const name = seriesName(a);
    const list = evs.filter((e) => e.series === a);
    if (!name && !list.length) return null;
    const s = (hub.series || []).find((x) => x.key === a) || {};
    return { title: name || a, desc: s.about || `${plural(list.length, 'edition')} on the Mathatised Esports Tournament Hub.` };
  }

  const e = evs.find((x) => x.series === a && x.path === b);
  if (!e) {
    const arc = (hub.archive || []).find((x) => (x.series || seriesFor(hub, x.name)) === a && slugify(x.path || x.slug || x.name) === b);
    if (!arc) return null;
    return { title: arc.name, desc: `${[dateRange(arc.start, arc.end), arc.region, arc.format].filter(Boolean).join(' · ')}.${arc.podium && arc.podium[0] ? ` Champion: ${arc.podium[0]}.` : ''}`, image: arc.logo || null };
  }
  // A shared match: /hub/<series>/<event>/matches/<code> → "Team A 2–1 Team B · Event"
  if (parts[2] === 'matches' && parts[3]) {
    const list = realMatches(e.doc), keys = matchKeys(list);
    const want = parts[3], wantSlug = slugify(want);
    const m = list.find((x) => keys[x.id] === want || keys[x.id] === wantSlug) || list.find((x) => x.id === want);
    if (m) {
      const live = !m.decided && (m.status === 'live' || m.status === 'paused' || m.id === e.doc.liveMatchId || m.onAir);
      const title = `${side(m, 'a')} ${m.decided || live ? `${scoreOf(m, 'a')}–${scoreOf(m, 'b')}` : 'vs'} ${side(m, 'b')} · ${e.name}`;
      const where = [m.roundName, m.stageName].filter(Boolean).join(' · ');
      const state = live ? 'Live now: follow the score game by game.'
        : m.decided ? 'Final score, with game-by-game results.'
        : m.scheduledAt ? 'Coming up: match time in your own time zone.' : 'Coming up.';
      const logo = e.s.logo || (m.teamA && m.teamA.logo) || (m.teamB && m.teamB.logo) || null;
      return { title, desc: `${where ? where + '. ' : ''}${state}`, image: logo };
    }
  }
  const facts = [dateRange(e.start, e.end), e.s.region, e.format, e.s.teamCount ? plural(Number(e.s.teamCount), e.solo ? 'player' : 'team') : ''].filter(Boolean).join(' · ');
  if (e.s.cancelled) return { title: e.name, desc: `${facts ? facts + '. ' : ''}This tournament was cancelled.`, image: e.s.logo || null };
  const state = e.s.phase === 'live' ? 'Live now: bracket, scores and where to watch.'
    : e.s.phase === 'upcoming' ? 'Coming up: teams, bracket and match times.'
    : e.champion ? `Champion: ${e.champion.name}.` : 'Final standings and results.';
  return { title: e.name, desc: `${facts}. ${state}`, image: e.s.logo || null };
}

/* ---- writing the tags ---- */
function attr(s) {
  return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function setMeta(html, re, tag) { return re.test(html) ? html.replace(re, tag) : html; }
function inject(html, info, urlPath) {
  const title = `${info.title} | Tournament Hub | Mathatised Esports`;
  const url = SITE_URL + (info.canonical || urlPath);
  let out = html;
  out = out.replace(/<title>[^<]*<\/title>/, `<title>${attr(title)}</title>`);
  out = setMeta(out, /<meta name="description" content="[^"]*">/, `<meta name="description" content="${attr(info.desc)}">`);
  out = setMeta(out, /<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${attr(info.title)} | Mathatised Esports">`);
  out = setMeta(out, /<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${attr(info.desc)}">`);
  out = setMeta(out, /<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${attr(url)}">`);
  out = setMeta(out, /<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${attr(url)}">`);
  if (info.imageUrl) {
    // A logo is small and square: show it as a thumbnail card instead of the big banner.
    out = setMeta(out, /<meta property="og:image" content="[^"]*">/, `<meta property="og:image" content="${attr(info.imageUrl)}">`);
    out = out.replace(/\s*<meta property="og:image:width" content="[^"]*">/, '').replace(/\s*<meta property="og:image:height" content="[^"]*">/, '');
    out = setMeta(out, /<meta name="twitter:image" content="[^"]*">/, `<meta name="twitter:image" content="${attr(info.imageUrl)}">`);
    out = setMeta(out, /<meta name="twitter:card" content="[^"]*">/, '<meta name="twitter:card" content="summary">');
  }
  return out;
}

/** A logo from the site's image store, only if it's a format preview cards can show (not SVG). */
async function imageUrl(img) {
  if (!img) return null;
  if (IMG.test(img)) return SITE_URL + img;
  const m = HASH.exec(img);
  if (!m) return null;
  // Logos are stored as {"mime":"image/png","data":"..."}; reading the first bytes is enough.
  const head = await redis('GETRANGE', `logo:${m[1]}`, 0, 60).catch(() => null);
  const mime = /"mime":"(image\/[a-z+.-]+)"/.exec(head || '');
  return mime && /^image\/(png|jpeg|webp|gif)$/.test(mime[1]) ? SITE_URL + img : null;
}

// Tournament data kept in memory for a minute, so a burst of link previews
// (a link posted in a busy channel) reads storage once, not once per visit.
let CACHE = null;
async function loadData() {
  if (CACHE && Date.now() - CACHE.at < 60000) return CACHE.data;
  const data = await readData();
  if (data) CACHE = { at: Date.now(), data };
  return data;
}
async function readData() {
  const raw = await redis('GET', 'site:index');
  if (!raw) return null;
  const index = JSON.parse(raw);
  const ids = (index.events || []).map((e) => String(e.id)).filter((id) => ID.test(id));
  const docs = {};
  if (ids.length) {
    const got = await pipeline(ids.map((id) => ['GET', `event:${id}`]));
    got.forEach((txt, i) => { if (txt) { try { docs[ids[i]] = JSON.parse(txt); } catch (e) { /* skip a bad one */ } } });
  }
  return { index, docs };
}

function cleanParts(p) {
  return String(p || '').split('/').map((x) => { try { return decodeURIComponent(x); } catch (e) { return x; } })
    .map((x) => x.trim()).filter(Boolean).slice(0, 6);
}

async function handler(req, res) {
  let html;
  try { html = page(); } catch (e) { res.statusCode = 500; res.end('The Tournament Hub is unavailable.'); return; }
  let out = html;
  try {
    const q = new URL(req.url || '/', 'http://x').searchParams;
    const parts = cleanParts(q.get('p'));
    const urlPath = HUB + (parts.length ? '/' + parts.map(encodeURIComponent).join('/') : '');
    // Extras such as tracking tags don't change the preview, and the minute-long
    // memory cache above means they can't force extra storage reads either.
    if (parts.length) {
      const noData = ['tournaments', 'rankings'].includes(parts[0]) || (parts.length === 1 && ['teams', 'players', 'schedule'].includes(parts[0]));
      const data = noData ? { index: { events: [] }, docs: {} } : await loadData();
      const info = data ? describe(parts, data.index, data.docs, config()) : null;
      if (info && info.title) {
        info.imageUrl = await imageUrl(info.image).catch(() => null);
        out = inject(html, info, urlPath);
      }
    }
  } catch (e) {
    out = html; // never break the page over a preview
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  // Previews change rarely; the page's live data comes from /api/* in the browser.
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400');
  res.end(out);
}

module.exports = handler;
module.exports._describe = describe;
module.exports._inject = inject;
module.exports._config = config;
module.exports._cleanParts = cleanParts;
