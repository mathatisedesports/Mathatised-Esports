// The Tournament Hub's ranking and rating maths, on the server.
//
// hub.js (the browser Hub) is run here unchanged inside a sealed sandbox with a
// stand-in page, and hands over its maths (see "HUB_HEADLESS" at the end of
// hub.js). So the rankings sent to stream overlays, the Discord rankings update
// and the casting notes always match the website exactly: there is only one copy
// of the rules. Files starting with "_" are not web endpoints.

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { redis, pipeline } = require('./_store');

const ROOT = path.join(__dirname, '..');
const SITE_URL = (process.env.SITE_URL || 'https://mathatisedesports.com').replace(/\/$/, '');
const ID = /^[A-Za-z0-9_-]{1,64}$/;

/* ------------------------------------------------------------------ engine */
let ENGINE = null;
function engine() {
  if (ENGINE) return ENGINE;
  const noop = () => {};
  const el = { addEventListener: noop, removeEventListener: noop, appendChild: noop, setAttribute: noop, focus: noop, classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, style: {}, innerHTML: '' };
  const ctx = {
    console: { log: noop, warn: noop, error: noop, info: noop },
    setTimeout: () => 0, clearTimeout: noop, setInterval: () => 0, clearInterval: noop,
    addEventListener: noop, removeEventListener: noop, scrollTo: noop, scrollY: 0,
    document: { getElementById: (id) => (id === 'hub-root' ? el : null), addEventListener: noop, removeEventListener: noop, querySelector: () => null, querySelectorAll: () => [], createElement: () => el, body: el, documentElement: el, hidden: true, title: '', activeElement: null },
    location: { pathname: '/hub', search: '', hash: '', origin: SITE_URL, href: SITE_URL + '/hub' },
    history: { pushState: noop, replaceState: noop },
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    navigator: {},
  };
  ctx.window = ctx;
  let api = null;
  ctx.HUB_HEADLESS = (a) => { api = a; };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets/js/config.js'), 'utf8'), ctx, { timeout: 1000 });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets/js/hub.js'), 'utf8'), ctx, { timeout: 2000 });
  if (!api) throw new Error('hub.js did not start in server mode');
  ENGINE = api;
  return api;
}

/* -------------------------------------------------------------------- data */
let CACHE = null;
/** Published index + every event document, read from storage at most once a minute. */
async function loadData(fresh) {
  if (!fresh && CACHE && Date.now() - CACHE.at < 60000) return CACHE;
  const raw = await redis('GET', 'site:index');
  if (!raw) return null;
  const index = JSON.parse(raw);
  const ids = (index.events || []).map((e) => String(e.id)).filter((id) => ID.test(id));
  const docs = {};
  if (ids.length) {
    const got = await pipeline(ids.map((id) => ['GET', `event:${id}`]));
    got.forEach((txt, i) => { if (txt) { try { docs[ids[i]] = JSON.parse(txt); } catch (e) { /* skip a bad one */ } } });
  }
  const E = engine();
  // buildModel changes the objects it is given, so it gets its own copy.
  const model = E.build(JSON.parse(raw), JSON.parse(JSON.stringify(docs)));
  CACHE = { at: Date.now(), index, docs, model, E };
  return CACHE;
}

/* ----------------------------------------------------------------- helpers */
const abs = (E, url) => (E.safeImg(url) ? SITE_URL + url : null);
const round1 = (n) => Math.round(n * 10) / 10;
const placeText = (E, p) => (!p ? '' : p.to > p.from ? `${E.ordinal(p.from)}–${E.ordinal(p.to)}` : E.ordinal(p.from));
const showRating = (E, model) => E.ratingShown(model);
const boardKinds = (b) => (b.format === '1v1' ? ['players'] : ['players', 'teams']);

/** Tool ids (a team or player id inside one event) → Hub key, for every published event. */
function idMaps(model) {
  const team = {}, player = {};
  Object.keys(model.teams).forEach((k) => model.teams[k].entries.forEach((e) => { if (e.team && e.team.id) team[e.team.id] = k; }));
  Object.keys(model.playerKeyOf || {}).forEach((id) => { player[id] = model.playerKeyOf[id]; });
  model.events.forEach((ev) => Object.keys(ev.soloKey || {}).forEach((tid) => { player[tid] = ev.soloKey[tid]; }));
  return { team, player };
}

/** One ranking table: all time (the website's default window), with movement since before the latest event. */
function table(E, model, b, kind, without) {
  let events = E.boardEvents(model, b, E.defMonths);
  if (without) events = events.filter((e) => e.id !== without);
  return { events, rows: E.rankActive(E.computeRanking(model, kind, events), E.samePts) };
}
function latestOf(E, events) { return events.slice().sort((a, b) => E.evDate(b).localeCompare(E.evDate(a)))[0] || null; }

function plainRow(E, model, kind, r, prevMap) {
  const x = r.x;
  const prev = prevMap && r.rank != null && prevMap[r.key] != null ? prevMap[r.key] : null;
  const out = {
    key: r.key, name: r.name, rank: r.rank, tied: !!r.tied, inactive: !!r.inactive,
    pts: round1(r.pts), events: r.events, titles: r.titles, best: r.best || null, last: r.last,
    move: prev == null ? (prevMap && r.rank != null ? 'new' : null) : prev - r.rank,
    image: abs(E, kind === 'teams' ? x.logo : x.photo),
    form: r.results.slice(0, 5).map((res) => ({ event: res.ev.name, date: E.evDate(res.ev), place: placeText(E, res.place), pts: round1(res.pts) })),
  };
  if (kind === 'players') {
    out.country = x.country || null;
    out.team = x.latestTeam ? (model.teams[x.latestTeam.key] || {}).name || x.latestTeam.team.name : null;
  }
  return out;
}

/* ---------------------------------------------------------------- rankings */
/** Everything the stream overlays need, in one public document. */
function rankingsPayload(cache) {
  const { E, model, index } = cache;
  const shown = showRating(E, model);
  const tables = {};
  E.boards.forEach((b) => {
    boardKinds(b).forEach((kind) => {
      const { events, rows } = table(E, model, b, kind);
      let prevMap = null, since = null;
      const latest = latestOf(E, events);
      if (events.length >= 3 && latest) {
        prevMap = {};
        table(E, model, b, kind, latest.id).rows.forEach((r) => { if (r.rank != null) prevMap[r.key] = r.rank; });
        since = latest.name;
      }
      tables[`${b.key}|${kind}`] = { board: b.key, name: b.name, kind, events: events.length, since, rows: rows.map((r) => plainRow(E, model, kind, r, prevMap)) };
    });
  });
  const ratings = {};
  if (shown) {
    E.ratedFormats(model).forEach((f) => {
      ['players', 'teams'].forEach((kind) => {
        if (kind === 'teams' && f === '1v1') return;
        ratings[`${f}|${kind}`] = E.ratingRows(model, kind, f).map((r) => ({ key: r.key, name: r.name, rank: r.rank, tied: !!r.tied, inactive: !!r.inactive, rating: Math.round(r.r), series: r.n, w: r.w, l: r.l, settling: r.n < E.newSeries, image: abs(E, kind === 'teams' ? r.x.logo : r.x.photo) }));
      });
    });
  }
  return {
    ok: true,
    publishedAt: index.publishedAt,
    showRating: shown,
    boards: E.boards.map((b) => ({ key: b.key, name: b.name, format: b.format || null })),
    tables,
    ratings,
    ids: idMaps(model),
    series: seriesList(E, model),
  };
}

/** Every decided series, for head-to-head records: Hub keys of both sides and their starters. */
function seriesList(E, model) {
  const ids = idMaps(model);
  const out = [];
  model.events.forEach((ev) => {
    if (ev.archive) return;
    ev.matches.forEach((m) => {
      if (!m.decided || !m.winner || !m.teamA || !m.teamB) return;
      const side = (t) => (ev.solo ? ev.soloKey[t.id] : ids.team[t.id]) || null;
      out.push({
        ev: ev.id, event: ev.name, date: (m.scheduledAt || E.evDate(ev) || '').slice(0, 10), solo: !!ev.solo, format: ev.format, region: ev.region || '',
        round: [m.stageName, m.roundName].filter(Boolean).join(' · '),
        a: side(m.teamA), b: side(m.teamB), aName: m.teamA.name, bName: m.teamB.name,
        sa: E.score(m, 'a'), sb: E.score(m, 'b'), winner: m.winner, forfeit: m.resultType === 'forfeit',
        aPlayers: (ev.lineup[m.teamA.id] || []).slice(), bPlayers: (ev.lineup[m.teamB.id] || []).slice(),
      });
    });
  });
  return out;
}

/* ------------------------------------------------------- after-event recap */
/** Facts for the Discord rankings update after a finished event (all numbers worked out here). */
function recapFacts(cache, evId) {
  const { E, model } = cache;
  const ev = model.events.find((e) => e.id === evId);
  if (!ev) return { error: 'This tournament is not on the website. Switch it on in Public site first.' };
  if (ev.phase !== 'past') return { error: 'This tournament is not finished yet. The rankings only change once it is marked as completed.' };
  const out = {
    tournament: { name: ev.name, region: ev.region || '', format: ev.format, teams: Number(ev.teamCount) || ev.doc.teams.length, date: E.evDate(ev), url: SITE_URL + ev.url },
    podium: ev.standings.filter((r) => r.from <= 4).map((r) => ({ place: placeText(E, r), team: r.team.name, players: (r.team && ev.doc.teams.find((t) => t.id === r.team.id) || { players: [] }).players.filter((p) => !p.role || p.role === 'starter').map((p) => p.displayName) })),
    rankings: [],
    ratings: null,
    upsets: [],
    rankingsUrl: SITE_URL + '/hub/rankings',
  };
  E.boards.filter((b) => E.inBoard(ev, b) || b.key === E.boards[0].key).forEach((b) => {
    boardKinds(b).forEach((kind) => {
      if (kind === 'teams' && ev.solo) return;
      const after = table(E, model, b, kind).rows;
      const before = table(E, model, b, kind, ev.id).rows;
      const was = {}, wasRow = {};
      before.forEach((r) => { wasRow[r.key] = r; if (r.rank != null) was[r.key] = r.rank; });
      const gained = (r) => { const res = r.results.find((x) => x.ev.id === ev.id); return res ? round1(res.pts) : 0; };
      const rows = after.filter((r) => r.rank != null);
      const moves = rows.map((r) => {
        const from = was[r.key];
        const passed = from == null ? [] : rows.filter((o) => o.key !== r.key && was[o.key] != null && was[o.key] < from && o.rank > r.rank).map((o) => o.name).slice(0, 3);
        return { name: r.name, rank: r.rank, tied: !!r.tied, from: from == null ? null : from, change: from == null ? null : from - r.rank, newEntry: !wasRow[r.key], pts: round1(r.pts), gained: gained(r), passed };
      });
      const leaderBefore = before.find((r) => r.rank === 1);
      out.rankings.push({
        table: `${b.name} ${kind === 'teams' ? 'team' : 'player'} ranking`,
        top10: moves.filter((m) => m.rank <= 10),
        biggestClimbers: moves.filter((m) => m.change > 0).sort((a, c) => c.change - a.change || a.rank - c.rank).slice(0, 5),
        newEntries: moves.filter((m) => m.newEntry).sort((a, c) => a.rank - c.rank).slice(0, 5),
        biggestDrops: moves.filter((m) => m.change < 0).sort((a, c) => a.change - c.change).slice(0, 3),
        leaderBefore: leaderBefore ? leaderBefore.name : null,
        leaderNow: (moves.find((m) => m.rank === 1) || {}).name || null,
      });
    });
  });
  // Upsets: the winner was the underdog going in (by the internal rating, never shown as a number).
  const R = E.ratingOf(model).ev[ev.id];
  if (R) {
    ev.matches.forEach((m) => {
      if (!m.decided || !m.winner || m.winner === 'draw' || !m.teamA || !m.teamB || m.noShow) return;
      const ra = R.before[m.teamA.id], rb = R.before[m.teamB.id];
      if (ra == null || rb == null) return;
      const pa = E.winChance(ra, rb), chance = m.winner === 'a' ? pa : 1 - pa;
      if (chance < 0.4) out.upsets.push({ winner: m.winner === 'a' ? m.teamA.name : m.teamB.name, loser: m.winner === 'a' ? m.teamB.name : m.teamA.name, score: `${E.score(m, m.winner)}–${E.score(m, m.winner === 'a' ? 'b' : 'a')}`, round: m.roundName || m.stageName || '', winnerChance: `${Math.round(chance * 100)}%` });
    });
    out.upsets.sort((a, c) => parseInt(a.winnerChance, 10) - parseInt(c.winnerChance, 10));
    out.upsets = out.upsets.slice(0, 4);
  }
  if (showRating(E, model) && R) {
    const kind = ev.solo ? 'players' : 'teams';
    const rows = E.ratingRows(model, kind, ev.format);
    const changes = rows.map((r) => { const h = r.hist.find((x) => x.ev.id === ev.id); return h ? { name: r.name, rating: Math.round(h.r), change: Math.round(h.r - h.from), rank: r.rank } : null; }).filter(Boolean);
    out.ratings = { format: ev.format, kind, biggestGains: changes.filter((c) => c.change > 0).sort((a, c) => c.change - a.change).slice(0, 5), top5: rows.filter((r) => r.rank != null && r.rank <= 5).map((r) => ({ name: r.name, rating: Math.round(r.r), rank: r.rank })) };
  }
  return out;
}

/* ------------------------------------------------------------ casting notes */
function teamKeyOf(model, ev, tid) {
  if (ev.solo) return ev.soloKey[tid] || null;
  return idMaps(model).team[tid] || null;
}

/** A team's (or 1v1 player's) story: past events, results, roster moves, this event so far. */
function entrantFacts(E, model, ev, t0, series) {
  // A match only carries the team's name and logo: the roster is in the event's team list.
  const t = (ev.doc.teams || []).find((x) => x.id === t0.id) || t0;
  const key = teamKeyOf(model, ev, t.id);
  const X = key ? (ev.solo ? model.players[key] : model.teams[key]) : null;
  const regionCount = {};
  const history = X ? X.entries.filter((e) => e.ev.id !== ev.id && e.ev.phase === 'past').map((e) => {
    if (e.ev.region) regionCount[e.ev.region] = (regionCount[e.ev.region] || 0) + 1;
    return { event: e.ev.name, date: E.evDate(e.ev), region: e.ev.region || '', format: e.ev.format, teams: Number(e.ev.teamCount) || null, place: placeText(E, e.place), result: e.place && e.place.out ? e.place.out : '', record: e.rec ? `${e.rec.w}–${e.rec.l}` : '', teamName: e.team ? e.team.name : '' };
  }) : [];
  const overall = key ? table(E, model, E.boards[0], ev.solo ? 'players' : 'teams').rows.find((r) => r.key === key) : null;
  const here = ev.matches.filter((m) => m.decided && m.winner && ((m.teamA && m.teamA.id === t.id) || (m.teamB && m.teamB.id === t.id))).map((m) => {
    const isA = m.teamA.id === t.id, won = m.winner === (isA ? 'a' : 'b');
    return `${won ? 'Won' : 'Lost'} ${E.score(m, isA ? 'a' : 'b')}–${E.score(m, isA ? 'b' : 'a')} vs ${isA ? m.teamB.name : m.teamA.name} (${[m.stageName, m.roundName].filter(Boolean).join(' · ')})${m.resultType === 'forfeit' ? ' by forfeit' : ''}`;
  });
  const standing = ev.standings.find((r) => r.team.id === t.id);
  const players = ev.solo ? [] : (t.players || []).map((p) => {
    const pk = model.playerKeyOf[p.id];
    const P = pk ? model.players[pk] : null;
    const pastTeams = {};
    if (P) P.entries.forEach((e) => { if (e.ev.id !== ev.id && e.team && (!X || teamKeyOf(model, e.ev, e.team.id) !== key)) pastTeams[e.ev.solo ? `${e.ev.name} (1v1, ${placeText(E, e.place)})` : `${e.team.name} at ${e.ev.name} (${placeText(E, e.place)})`] = true; });
    const titles = P ? P.entries.filter((e) => e.ev.id !== ev.id && e.place && e.place.final && e.place.from === 1 && e.role !== 'substitute').map((e) => e.ev.name) : [];
    return { name: p.displayName, role: p.role || 'starter', country: p.country || '', otherTeamsAndEvents: Object.keys(pastTeams).slice(0, 6), titles, eventsPlayed: P ? P.entries.filter((e) => e.ev.id !== ev.id && e.ev.phase === 'past').length : 0 };
  });
  // Roster changes since the team's previous event
  let rosterChange = null;
  if (X && !ev.solo) {
    const prev = X.entries.filter((e) => e.ev.id !== ev.id && e.ev.phase === 'past' && !e.ev.archive)[0];
    if (prev) {
      const before = (prev.players || []).filter((p) => !p.role || p.role === 'starter').map((p) => model.playerKeyOf[p.id]);
      const now = (t.players || []).filter((p) => !p.role || p.role === 'starter').map((p) => model.playerKeyOf[p.id]);
      const name = (k) => (model.players[k] || {}).name || k;
      const joined = now.filter((k) => k && before.indexOf(k) < 0).map(name), left = before.filter((k) => k && now.indexOf(k) < 0).map(name);
      if (joined.length || left.length) rosterChange = { since: prev.ev.name, joined, left };
    }
  }
  const homeRegion = Object.keys(regionCount).sort((a, b) => regionCount[b] - regionCount[a])[0] || null;
  return {
    name: t.name, formerNames: X && X.formerNames ? X.formerNames : [], seed: null, country: t.country || '',
    tournamentsBefore: history.length, titles: history.filter((h) => h.result === 'Champion').length,
    mostPlayedRegion: homeRegion, regionsPlayed: regionCount, thisEventRegion: ev.region || '',
    overallRanking: overall && overall.rank != null ? { rank: overall.rank, tied: !!overall.tied, points: round1(overall.pts) } : overall ? 'inactive (no recent tournaments)' : 'unranked (first tournament)',
    history: history.slice(0, 10), rosterChangeSinceLastEvent: rosterChange, players,
    inThisEvent: { results: here, status: standing ? standing.out || '' : '' },
    seriesPlayedOverall: series.filter((s) => s.a === key || s.b === key).length,
  };
}

function recordBetween(series, a, b) {
  const list = series.filter((s) => (s.a === a && s.b === b) || (s.a === b && s.b === a));
  let wa = 0, wb = 0;
  const meetings = list.map((s) => {
    const aIsA = s.a === a, won = s.winner === (aIsA ? 'a' : 'b');
    if (s.winner !== 'draw') { if (won) wa++; else wb++; }
    return { event: s.event, date: s.date, round: s.round, winner: won ? 'first' : 'second', score: aIsA ? `${s.sa}–${s.sb}` : `${s.sb}–${s.sa}` };
  });
  return { meetings: list.length, firstWins: wa, secondWins: wb, list: meetings.slice(-6) };
}

/** What can be written for an event: an overview, the teams (in groups of four) and every match with both sides known. */
function notesPlan(cache, evId) {
  const { model } = cache;
  const ev = model.events.find((e) => e.id === evId);
  if (!ev) return { error: 'This tournament is not on the website. Switch it on in Public site first, then try again.' };
  const teams = ev.doc.teams || [];
  const items = [{ id: 'overview', title: 'Tournament overview' }];
  for (let i = 0; i < teams.length; i += 4) items.push({ id: `teams:${i}`, title: `${ev.solo ? 'Players' : 'Teams'}: ${teams.slice(i, i + 4).map((t) => t.name).join(', ')}` });
  ev.matches.filter((m) => m.teamA && m.teamB && !m.bye).forEach((m) => {
    items.push({ id: `match:${m.id}`, title: `${m.teamA.name} vs ${m.teamB.name}`, round: [m.stageName, m.roundName].filter(Boolean).join(' · '), decided: !!m.decided, when: m.scheduledAt || null });
  });
  return { tournament: ev.name, phase: ev.phase, items };
}

/** The facts for one notes section. */
function notesFacts(cache, evId, itemId) {
  const { E, model } = cache;
  const ev = model.events.find((e) => e.id === evId);
  if (!ev) return { error: 'This tournament is not on the website.' };
  const series = seriesList(E, model);
  const teams = ev.doc.teams || [];
  if (itemId === 'overview') {
    const field = teams.map((t) => { const f = entrantFacts(E, model, ev, t, series); return { name: f.name, tournamentsBefore: f.tournamentsBefore, titles: f.titles, overallRanking: f.overallRanking, mostPlayedRegion: f.mostPlayedRegion }; });
    const past = model.events.filter((e) => e.series === ev.series && e.id !== ev.id && e.phase === 'past').slice(0, 5).map((e) => ({ event: e.name, date: E.evDate(e), champion: e.champion ? e.champion.name : null, runnerUp: e.runnerUp ? e.runnerUp.name : null, region: e.region || '' }));
    return {
      kind: 'overview',
      tournament: { name: ev.name, region: ev.region || '', format: ev.format, teams: teams.length, prize: ev.prize, start: ev.start, end: ev.end, stages: (ev.doc.stages || []).map((s) => s.name), status: ev.phase },
      previousEditionsInThisSeries: past,
      field: field.sort((a, b) => (typeof a.overallRanking === 'object' ? a.overallRanking.rank : 999) - (typeof b.overallRanking === 'object' ? b.overallRanking.rank : 999)),
    };
  }
  let m = /^teams:(\d+)$/.exec(itemId);
  if (m) {
    const i = Number(m[1]);
    return { kind: 'teams', tournament: { name: ev.name, region: ev.region || '', format: ev.format }, entrants: teams.slice(i, i + 4).map((t) => entrantFacts(E, model, ev, t, series)) };
  }
  m = /^match:(.+)$/.exec(itemId);
  if (m) {
    const match = ev.matches.find((x) => x.id === m[1]);
    if (!match || !match.teamA || !match.teamB) return { error: 'That match is not set yet.' };
    const ka = teamKeyOf(model, ev, match.teamA.id), kb = teamKeyOf(model, ev, match.teamB.id);
    const A = entrantFacts(E, model, ev, match.teamA, series), B = entrantFacts(E, model, ev, match.teamB, series);
    // Player vs player and former teammates (team events)
    const playerDuels = [], formerTeammates = [];
    if (!ev.solo) {
      const sa = (ev.lineup[match.teamA.id] || []), sb = (ev.lineup[match.teamB.id] || []);
      sa.forEach((pa) => sb.forEach((pb) => {
        const meet = series.filter((s) => s.ev !== ev.id && ((s.aPlayers.indexOf(pa) > -1 && s.bPlayers.indexOf(pb) > -1) || (s.aPlayers.indexOf(pb) > -1 && s.bPlayers.indexOf(pa) > -1)));
        const nameA = (model.players[pa] || {}).name || pa, nameB = (model.players[pb] || {}).name || pb;
        if (meet.length) {
          let w = 0;
          meet.forEach((s) => { const aSide = s.aPlayers.indexOf(pa) > -1; if (s.winner === (aSide ? 'a' : 'b')) w++; });
          playerDuels.push({ players: `${nameA} vs ${nameB}`, meetings: meet.length, firstWins: w, secondWins: meet.length - w });
        }
        const together = (model.players[pa] || { entries: [] }).entries.filter((e) => e.ev.id !== ev.id && e.team && (model.players[pb] || { entries: [] }).entries.some((f) => f.ev.id === e.ev.id && f.team && f.team.id === e.team.id)).map((e) => `${e.team.name} at ${e.ev.name}`);
        if (together.length) formerTeammates.push({ players: `${nameA} and ${nameB}`, playedTogetherAs: together.slice(0, 3) });
      }));
    }
    // Who is favoured going in (from the internal rating; shown only as a chance)
    let favourite = null;
    const R = E.ratingOf(model);
    const F = R.fmt[ev.format];
    if (F) {
      const teamR = (tid) => { const ks = ev.lineup[tid] || []; if (!ks.length) return null; let s = 0; ks.forEach((k) => { s += F.players[k] ? F.players[k].r : 1000; }); return s / ks.length; };
      const ra = teamR(match.teamA.id), rb = teamR(match.teamB.id);
      if (ra != null && rb != null) { const p = E.winChance(ra, rb); favourite = Math.abs(p - 0.5) < 0.04 ? 'Dead even on past results' : `${p > 0.5 ? match.teamA.name : match.teamB.name} slightly to clearly favoured (about ${Math.round(Math.max(p, 1 - p) * 100)}% on past results)`; }
    }
    return {
      kind: 'match',
      tournament: { name: ev.name, region: ev.region || '', format: ev.format },
      match: { round: match.roundName || '', stage: match.stageName || '', bracketSide: match.bracket || '', bestOf: match.formatLabel || match.formatShort || '', when: match.scheduledAt || null, status: match.decided ? `Finished ${E.score(match, 'a')}–${E.score(match, 'b')}` : match.status || 'upcoming' },
      first: A, second: B,
      headToHead: ka && kb ? recordBetween(series.filter((s) => s.ev !== ev.id), ka, kb) : { meetings: 0 },
      playerDuels: playerDuels.sort((a, b) => b.meetings - a.meetings).slice(0, 8),
      formerTeammates,
      favourite,
    };
  }
  return { error: 'Unknown section.' };
}

module.exports = { engine, loadData, rankingsPayload, recapFacts, notesPlan, notesFacts, seriesList, SITE_URL };
