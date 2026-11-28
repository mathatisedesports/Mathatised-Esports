// GET /api/stats -> headline numbers for the website, worked out from what the
// tournament tool publishes (the same data as the Tournament Hub):
//   { tournaments, teams, players, matches, prize: { amount, label }, recent: [...] }
// Cached at the edge for 5 minutes. Past events that aren't in the tool are added
// by the page itself from config.js (hub.archive).

const { redis, pipeline, handler, onlyParams } = require('./_store');

// The numbers are worked out at most once every 5 minutes and kept in storage,
// so even requests that miss the edge cache only read one small key.
const CACHE_KEY = 'cache:stats';
const CACHE_SECONDS = 300;

// "$20 USD", "€20", "~$150", "20 EUR" -> 20 / 150 (approximate, any currency)
function amount(text) {
  const m = String(text || '').replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : 0;
}

module.exports = handler(['GET'], async (req, res) => {
  onlyParams(req, []);
  const cached = await redis('GET', CACHE_KEY);
  if (cached) {
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=3600');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.status(200).send(cached);
  }
  const raw = await redis('GET', 'site:index');
  if (!raw) {
    res.setHeader('Cache-Control', 'public, s-maxage=60');
    return res.status(404).json({ ok: false, error: 'not_published' });
  }
  const index = JSON.parse(raw);
  const events = Array.isArray(index.events) ? index.events : [];
  const docs = events.length ? await pipeline(events.map((e) => ['GET', `event:${e.id}`])) : [];

  const teams = new Set(), players = new Set();
  let matches = 0, prize = 0;
  docs.forEach((d) => {
    if (!d) return;
    const doc = JSON.parse(d);
    prize += amount(doc.event && doc.event.prizePool);
    (doc.teams || []).forEach((t) => {
      teams.add(String(t.name || '').toLowerCase().trim());
      (t.players || []).forEach((p) => players.add(String(p.displayName || '').toLowerCase().trim()));
    });
    (doc.stages || []).forEach((s) => (s.rounds || []).forEach((r) => (r.matches || []).forEach((m) => {
      if (m.decided && !m.bye && !m.notNeeded) matches++;
    })));
  });

  const out = JSON.stringify({
    ok: true,
    tournaments: events.length,
    teams: teams.size,
    players: players.size,
    matches,
    prize,
    recent: events
      .filter((e) => e.champion)
      .sort((a, b) => String(b.endDate || b.startDate || '').localeCompare(String(a.endDate || a.startDate || '')))
      .slice(0, 4)
      .map((e) => ({ slug: e.slug, name: e.name, endDate: e.endDate || e.startDate, champion: e.champion.name, logo: e.champion.logo })),
    live: events.filter((e) => e.phase === 'live').map((e) => ({ slug: e.slug, name: e.name })),
    events: events.map((e) => ({ slug: e.slug, start: e.startDate }))
  });
  await redis('SET', CACHE_KEY, out, 'EX', CACHE_SECONDS);
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=3600');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.status(200).send(out);
});
