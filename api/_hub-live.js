// Live tournament facts for the website's server: matches on now, the schedule,
// latest results, and finding a team, player or tournament by name. Built on the
// Hub's own model (api/_hub-engine.js runs hub.js), so names, addresses, live
// flags and hidden profiles always match the website.
// Used by the Discord commands (api/_commands.js), the /ask assistant and the sitemap.
// Files starting with "_" are not web endpoints.

'use strict';

const { loadData, SITE_URL } = require('./_hub-engine');

const HOUR = 3600 * 1000;

function norm(s) {
  return String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
const at = (m) => { const t = Date.parse((m && m.scheduledAt) || ''); return Number.isNaN(t) ? null : t; };

/** Every real match of every tournament still shown as one (not hand-kept archives, not cancelled). */
function allMatches(model) {
  const out = [];
  model.events.forEach((ev) => {
    if (ev.archive || ev.phase === 'cancelled') return;
    ev.matches.forEach((m) => out.push({ m, ev }));
  });
  return out;
}

/** Matches being played or on stream right now; the ones on stream first. */
function liveNow(E, model) {
  return allMatches(model)
    .filter((x) => E.isLive(x.m, x.ev.doc) || E.onStream(x.m, x.ev.doc))
    .sort((a, b) => (E.onStream(b.m, b.ev.doc) ? 1 : 0) - (E.onStream(a.m, a.ev.doc) ? 1 : 0));
}

/** Matches that start between two moments (live ones are listed separately), in start order. */
function between(E, model, from, to) {
  return allMatches(model)
    .filter((x) => { const t = at(x.m); return t != null && t >= from && t < to && !E.isLive(x.m, x.ev.doc) && !E.onStream(x.m, x.ev.doc); })
    .sort((a, b) => at(a.m) - at(b.m) || (a.m.seriesNo || 0) - (b.m.seriesNo || 0));
}

/** The most recent decided series (by match time, then tournament date). */
function latestResults(E, model, n, sinceMs) {
  const list = allMatches(model).filter((x) => x.m.decided && x.m.teamA && x.m.teamB && x.m.winner);
  const when = (x) => at(x.m) || Date.parse(E.evDate(x.ev) || '') || 0;
  return list.filter((x) => !sinceMs || when(x) >= sinceMs).sort((a, b) => when(b) - when(a) || (b.m.seriesNo || 0) - (a.m.seriesNo || 0)).slice(0, n);
}

/** "Team A 2–1 Team B", "Team A vs Team B" before it starts */
function scoreLine(E, x) {
  const m = x.m, live = E.isLive(m, x.ev.doc);
  const sa = E.sideName(m, 'a'), sb = E.sideName(m, 'b');
  return m.decided || live ? `${sa} ${E.score(m, 'a')}–${E.score(m, 'b')} ${sb}` : `${sa} vs ${sb}`;
}

/** Best name match: exact, starts with, a word starts with, anywhere (names, old names, alternate IDs). */
function pick(list, q, namesOf) {
  const want = norm(q);
  if (!want) return [];
  const scored = [];
  list.forEach((x) => {
    let best = -1;
    namesOf(x).forEach((n) => {
      const s = norm(n);
      const v = s === want ? 0 : s.indexOf(want) === 0 ? 1 : (` ${s}`).indexOf(` ${want}`) > -1 ? 2 : s.indexOf(want) > -1 ? 3 : -1;
      if (v > -1 && (best < 0 || v < best)) best = v;
    });
    if (best > -1) scored.push({ x, s: best });
  });
  return scored.sort((a, b) => a.s - b.s || String(a.x.name).localeCompare(String(b.x.name))).map((r) => r.x);
}

/** Public teams / players (hidden profiles never come back). */
function profiles(E, model, kind) {
  const src = kind === 'teams' ? model.teams : model.players;
  return Object.keys(src).map((k) => src[k]).filter((x) => E.isPublic(model, x));
}
function findProfile(E, model, kind, q) {
  const list = profiles(E, model, kind);
  const exact = list.find((x) => x.key === String(q || '').trim().toLowerCase());
  return exact ? [exact] : pick(list, q, (x) => [x.name, x.key].concat(Object.keys(x.names || {})));
}

/** Tournaments by name: live first, then upcoming, then the most recent. */
function findEvent(model, q) {
  const list = model.events.filter((e) => !e.archive);
  const order = { live: 0, upcoming: 1, past: 2, cancelled: 3 };
  if (q) return pick(list, q, (e) => [e.name, e.toolName || '', e.slug, e.path]);
  return list.slice().sort((a, b) => (order[a.phase] - order[b.phase]) || String(b.start || '').localeCompare(String(a.start || '')));
}

/** A team's or player's matches still to play (same rule as the Hub's "Next matches"). */
function nextMatches(E, X) {
  const out = [], seen = {};
  X.entries.forEach((e) => {
    if (!e.team || e.ev.archive || e.ev.phase === 'past' || e.ev.phase === 'cancelled') return;
    if (e.role && e.role !== 'starter' && e.role !== 'substitute') return;
    e.ev.matches.forEach((m) => {
      if (m.decided || seen[m.id] || !((m.teamA && m.teamA.id === e.team.id) || (m.teamB && m.teamB.id === e.team.id))) return;
      seen[m.id] = true; out.push({ m, ev: e.ev });
    });
  });
  const rank = (x) => (E.onStream(x.m, x.ev.doc) || E.isLive(x.m, x.ev.doc) ? 0 : 1);
  return out.sort((a, b) => rank(a) - rank(b) || (at(a.m) || 8.64e15) - (at(b.m) || 8.64e15));
}

/** A team's or player's latest decided series. */
function lastMatch(X) {
  const out = [];
  X.entries.forEach((e) => {
    if (!e.team || e.ev.archive || e.ev.phase === 'cancelled') return;
    e.ev.matches.forEach((m) => { if (m.decided && ((m.teamA && m.teamA.id === e.team.id) || (m.teamB && m.teamB.id === e.team.id))) out.push({ m, ev: e.ev, team: e.team }); });
  });
  const when = (x) => at(x.m) || 0;
  return out.sort((a, b) => String(b.ev.start || '').localeCompare(String(a.ev.start || '')) || when(b) - when(a) || (b.m.seriesNo || 0) - (a.m.seriesNo || 0))[0] || null;
}

const UTC_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const UTC_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "Sat 14 Dec, 18:00 UTC" */
function utcText(ms) {
  const d = new Date(ms);
  return `${UTC_DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${UTC_MONTHS[d.getUTCMonth()]}, ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
}

/**
 * A short plain-text block for the /ask assistant: matches on now, the next 24 hours,
 * the latest results and tournaments taking sign-ups. Never longer than maxChars.
 */
function assistantBlock(E, model, now, maxChars) {
  now = now || Date.now();
  maxChars = maxChars || 2500;
  const where = (x) => [x.ev.name, x.m.roundName || x.m.stageName].filter(Boolean).join(', ');
  const lines = [];
  const live = liveNow(E, model).slice(0, 6);
  lines.push('Live right now:');
  if (!live.length) lines.push('- Nothing is being played right now.');
  live.forEach((x) => {
    const w = E.safeLink(x.m.watchUrl) || (E.onStream(x.m, x.ev.doc) ? E.safeLink(x.ev.watch) : '');
    lines.push(`- ${scoreLine(E, x)} (${where(x)})${E.onStream(x.m, x.ev.doc) ? ', on stream now' : ', live'}${w ? `, watch: ${w}` : ''}. Page: ${x.ev.url}`);
  });
  const soon = between(E, model, now, now + 24 * HOUR).slice(0, 10);
  lines.push('Next 24 hours (exact start times, in UTC):');
  if (!soon.length) lines.push('- No matches are scheduled in the next 24 hours.');
  soon.forEach((x) => lines.push(`- ${utcText(at(x.m))}: ${scoreLine(E, x)} (${where(x)}). Page: ${x.ev.url}`));
  const done = latestResults(E, model, 8, now - 7 * 24 * HOUR);
  lines.push('Latest results (last 7 days):');
  if (!done.length) lines.push('- No results in the last 7 days.');
  done.forEach((x) => {
    const w = x.m.winner === 'a' ? E.sideName(x.m, 'a') : x.m.winner === 'b' ? E.sideName(x.m, 'b') : '';
    lines.push(`- ${scoreLine(E, x)} (${where(x)})${w ? `: ${w} won` : ''}${x.m.resultType === 'forfeit' ? ' by forfeit' : ''}.`);
  });
  const open = model.events.filter((e) => !e.archive && (e.phase === 'upcoming' || e.phase === 'live')).map((e) => ({ e, r: E.regState(e.registration, now) })).filter((x) => x.r && x.r.state !== 'closed').slice(0, 4);
  if (open.length) {
    lines.push('Tournaments taking sign-ups (from the Tournament Hub):');
    const when = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s)) ? String(s) : Number.isNaN(Date.parse(s)) ? String(s) : utcText(Date.parse(s)));
    open.forEach((x) => lines.push(`- ${x.e.name}: registration ${x.r.state === 'soon' ? `opens ${when(x.r.opens)}` : x.r.closes ? `open until ${when(x.r.closes)}` : 'open'}${x.e.registration.teamSlots ? `, ${x.e.registration.teamSlots} spots` : ''}. Page: ${x.e.url}`));
  }
  let text = '';
  for (const l of lines) { if (text.length + l.length + 1 > maxChars) break; text += (text ? '\n' : '') + l; }
  return text;
}

module.exports = { loadData, SITE_URL, norm, at, allMatches, liveNow, between, latestResults, scoreLine, pick, profiles, findProfile, findEvent, nextMatches, lastMatch, utcText, assistantBlock };
