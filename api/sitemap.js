// GET /sitemap.xml (rewritten here by vercel.json) -> the site map for search engines,
// made from what is published: the main pages, then every Tournament Hub page that
// exists right now (series, tournaments, teams, players, ranking boards, schedule).
// Player and team pages that aren't public yet (Public site → Profiles minimum) and
// the skill rating page while it is switched off are left out, the same as on the Hub.
// If the tournament data can't be read, the main pages are still listed.

'use strict';

const { loadData, SITE_URL } = require('./_hub-engine');

/* The website's own pages (the main site; not the Hub) */
const MAIN = [
  ['/', '1.0'], ['/mecs-regionals', '0.9'], ['/who-we-are', '0.7'], ['/join-us', '0.6'],
  ['/host-your-event', '0.6'], ['/sponsor', '0.6'], ['/contact', '0.5'],
];

function xml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}
const day = (iso) => (/^\d{4}-\d{2}-\d{2}/.test(String(iso || '')) ? String(iso).slice(0, 10) : null);
const enc = (p) => p.split('/').map((x, i) => (i ? encodeURIComponent(x) : x)).join('/');

/** [path, priority, lastmod] for every page; exported for tests. */
function pages(cache) {
  const out = MAIN.map(([p, pr]) => [p, pr, null]);
  out.push(['/hub', '0.9', null], ['/hub/tournaments', '0.8', null], ['/hub/schedule', '0.8', null], ['/hub/rankings', '0.8', null], ['/hub/teams', '0.6', null], ['/hub/players', '0.6', null], ['/hub/mathatised-esports', '0.6', null]);
  if (!cache) return out;
  const { E, model } = cache;
  const seen = new Set(out.map((x) => x[0]));
  const add = (p, pr, lm) => { if (!seen.has(p)) { seen.add(p); out.push([p, pr, lm || null]); } };
  E.boards.forEach((b) => ['players', 'teams'].forEach((kind) => { if (kind === 'teams' && b.format === '1v1') return; add(`/hub/rankings/${b.key}/${kind}`, '0.6'); }));
  if (E.ratingShown(model)) add('/hub/rankings/rating', '0.6');
  model.series.forEach((s) => { if (s.events.length) add(`/hub/${s.key}`, '0.7'); });
  model.events.forEach((ev) => {
    const lm = day(ev.summary && ev.summary.updatedAt) || day(ev.end) || day(ev.start);
    add(ev.url, ev.phase === 'live' ? '0.9' : ev.phase === 'upcoming' ? '0.8' : '0.6', lm);
    if (!ev.archive) { add(ev.url + '/matches', '0.5', lm); add(ev.url + '/teams', '0.4', lm); }
  });
  Object.keys(model.teams).forEach((k) => { const T = model.teams[k]; if (E.isPublic(model, T)) add(`/hub/teams/${T.key}`, '0.5', day(E.lastPlayed(T))); });
  Object.keys(model.players).forEach((k) => { const P = model.players[k]; if (E.isPublic(model, P)) add(`/hub/players/${P.key}`, '0.4', day(E.lastPlayed(P))); });
  return out;
}

function render(list) {
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    list.map(([p, pr, lm]) => `  <url><loc>${xml(SITE_URL + enc(p))}</loc>${lm ? `<lastmod>${lm}</lastmod>` : ''}<priority>${pr}</priority></url>`).join('\n') +
    '\n</urlset>\n';
}

async function handler(req, res) {
  let cache = null;
  try { cache = await loadData(); } catch (e) { cache = null; }
  let body;
  try { body = render(pages(cache)); } catch (e) { body = render(pages(null)); }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.end(body);
}

module.exports = handler;
module.exports._pages = pages;
module.exports._render = render;
