// POST /api/register  -> sign-ups and check-in for tournaments
//
// Anyone (from the Tournament Hub pages /hub/register/<event> and /hub/checkin/<event>):
//   { action: "signup", event, team, short, captain, contact, country, logo, players: [{ name, uid }] }
//       -> { ok, code }   (code: the team's check-in code)
//   { action: "checkin", event, team, code } -> { ok, team }
// The tournament tool (publish key, or STUDIO_KEY):
//   { action: "list", event }                -> { ok, signups, checkins }
//   { action: "mark", event, id, status }    -> status: approved | rejected
//
// The form only takes sign-ups while the tool says so: the event's published
// registration has formEnabled, and its dates and team slots (if set) allow it.
// Check-in follows the event's published check-in window. Storage (Redis):
//   signups:<event>   hash  id -> sign-up (JSON)
//   checkins:<event>  hash  team name (lower case) -> { name, at, by }

const crypto = require('node:crypto');
const { redis, handler, HttpError, anyKeyAuthorized, clientIp, tooMany } = require('./_store');

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const SIGNUP_ID = /^[a-f0-9]{12}$/;
const MAX_SIGNUPS = 300;
const MAX_PLAYERS = 10;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** One line of plain text: no control characters or angle brackets, single spaces, at most `max` characters. */
function clean(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
/** Team names are matched without caring about capitals or extra spaces (same rule as the tool). */
function nameKey(s) {
  return String(s == null ? '' : s).normalize('NFKC').toLowerCase().replace(/[\s​]+/g, ' ').trim();
}
function newCode() {
  const b = crypto.randomBytes(6);
  let out = '';
  for (let i = 0; i < 6; i++) out += CODE_CHARS[b[i] % CODE_CHARS.length];
  return out;
}

/** Redis HGETALL comes back as [field, value, field, value…] (or an object). */
function hashValues(h) {
  if (!h) return [];
  if (Array.isArray(h)) {
    const out = [];
    for (let i = 0; i < h.length; i += 2) out.push([h[i], h[i + 1]]);
    return out;
  }
  return Object.entries(h);
}
function parse(s) {
  try { return JSON.parse(s); } catch (e) { return null; }
}

async function loadEvent(id) {
  const raw = await redis('GET', `event:${id}`);
  return raw ? parse(raw) : null;
}
async function loadSignups(id) {
  return hashValues(await redis('HGETALL', `signups:${id}`)).map(([, v]) => parse(v)).filter(Boolean);
}
async function loadCheckins(id) {
  const out = {};
  hashValues(await redis('HGETALL', `checkins:${id}`)).forEach(([k, v]) => { const x = parse(v); if (x) out[k] = x; });
  return out;
}

/** A day without a time ("2026-12-20") counts to the end of that day. */
function startMs(s) { return Date.parse(s); }
function endMs(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s)) ? Date.parse(s) + 86399999 : Date.parse(s); }

/** Teams in the event that are taking part (published by the tool). */
function eventTeams(doc) {
  return ((doc && doc.teams) || []).filter((t) => t && t.status !== 'withdrawn' && t.status !== 'disqualified');
}

/** off | soon | open | closed | full */
function signupState(doc, pendingCount, now) {
  const ev = (doc && doc.event) || {};
  const reg = ev.registration;
  if (!reg || !reg.formEnabled) return 'off';
  if (ev.phase === 'past' || ev.cancelled) return 'closed';
  now = now || Date.now();
  if (reg.opensAt && now < startMs(reg.opensAt)) return 'soon';
  if (reg.closesAt && now > endMs(reg.closesAt)) return 'closed';
  if (reg.teamSlots && eventTeams(doc).length + (pendingCount || 0) >= reg.teamSlots) return 'full';
  return 'open';
}

function checkinOpen(doc, now) {
  const c = doc && doc.event && doc.event.checkin;
  if (!c || (!c.opensAt && !c.closesAt)) return false;
  now = now || Date.now();
  if (c.opensAt && now < startMs(c.opensAt)) return false;
  if (c.closesAt && now > endMs(c.closesAt)) return false;
  return true;
}

/** Record a check-in for a published team. Returns { name, already }. */
async function recordCheckin(eventId, team, by) {
  const k = nameKey(team.name);
  const old = await redis('HGET', `checkins:${eventId}`, k);
  if (old) return { name: team.name, already: true };
  await redis('HSET', `checkins:${eventId}`, k, JSON.stringify({ name: team.name, at: new Date().toISOString(), by }));
  return { name: team.name, already: false };
}

function findTeam(doc, name) {
  const k = nameKey(name);
  return eventTeams(doc).find((t) => nameKey(t.name) === k || (t.shortName && nameKey(t.shortName) === k)) || null;
}

/* ---------------------------------------------------------------- sign-up */
async function signup(req, body) {
  const event = String(body.event || '');
  if (!ID.test(event)) throw new HttpError(400, 'invalid_event');
  // A hidden field people never see: anything typed there is a bot. Say "done" and keep nothing.
  if (clean(body.website, 200)) return { ok: true, code: '' };
  if (await tooMany(`su:${clientIp(req)}`, 6, 3600)) throw new HttpError(429, 'too_many');

  const team = clean(body.team, 40);
  const short = clean(body.short, 6).replace(/[^\p{L}\p{N}]/gu, '').toUpperCase();
  const captain = clean(body.captain, 40);
  const contact = clean(body.contact, 80);
  const country = clean(body.country, 40);
  const logo = clean(body.logo, 300);
  const players = (Array.isArray(body.players) ? body.players : []).slice(0, MAX_PLAYERS)
    .map((p) => ({ name: clean(p && p.name, 30), uid: clean(p && p.uid, 40) }))
    .filter((p) => p.name);
  if (team.length < 2) throw new HttpError(400, 'invalid_team');
  if (captain.length < 2) throw new HttpError(400, 'invalid_captain');
  if (contact.length < 3) throw new HttpError(400, 'invalid_contact');
  if (logo && !/^https:\/\/[^\s]+$/i.test(logo)) throw new HttpError(400, 'invalid_logo');
  if (!players.length) throw new HttpError(400, 'invalid_players');

  const doc = await loadEvent(event);
  if (!doc) throw new HttpError(404, 'not_found');
  const all = await loadSignups(event);
  const pending = all.filter((s) => s.status === 'pending');
  const state = signupState(doc, pending.length);
  if (state !== 'open') throw new HttpError(409, 'signup_' + state);
  if (all.length >= MAX_SIGNUPS) throw new HttpError(409, 'signup_full');
  const k = nameKey(team);
  if (findTeam(doc, team) || all.some((s) => s.status !== 'rejected' && nameKey(s.team) === k)) throw new HttpError(409, 'name_taken');

  const id = crypto.randomBytes(6).toString('hex');
  const code = newCode();
  const entry = { id, at: new Date().toISOString(), status: 'pending', team, short, captain, contact, country, logo, players, code };
  await redis('HSET', `signups:${event}`, id, JSON.stringify(entry));
  return { ok: true, code };
}

/* ---------------------------------------------------------------- check-in */
async function checkin(req, body) {
  const event = String(body.event || '');
  if (!ID.test(event)) throw new HttpError(400, 'invalid_event');
  if (await tooMany(`ci:${clientIp(req)}`, 12, 600)) throw new HttpError(429, 'too_many');
  const doc = await loadEvent(event);
  if (!doc) throw new HttpError(404, 'not_found');
  if (!checkinOpen(doc)) throw new HttpError(409, 'checkin_closed');
  const team = findTeam(doc, clean(body.team, 60));
  if (!team) throw new HttpError(404, 'team_not_found');
  const k = nameKey(team.name);
  const sign = (await loadSignups(event)).find((s) => s.status !== 'rejected' && (nameKey(s.team) === k));
  if (!sign || !sign.code) throw new HttpError(409, 'no_code');
  const code = clean(body.code, 12).replace(/\s+/g, '').toUpperCase();
  if (!code || code !== sign.code) throw new HttpError(403, 'bad_code');
  const r = await recordCheckin(event, team, 'website');
  return { ok: true, team: r.name, already: r.already };
}

/* ---------------------------------------------------------------- the tool */
async function list(body) {
  const event = String(body.event || '');
  if (!ID.test(event)) throw new HttpError(400, 'invalid_event');
  const [signups, checkins] = await Promise.all([loadSignups(event), loadCheckins(event)]);
  signups.sort((a, b) => String(a.at).localeCompare(String(b.at)));
  return { ok: true, signups, checkins };
}

async function mark(body) {
  const event = String(body.event || '');
  const id = String(body.id || '');
  if (!ID.test(event) || !SIGNUP_ID.test(id)) throw new HttpError(400, 'invalid_body');
  if (body.status !== 'approved' && body.status !== 'rejected') throw new HttpError(400, 'invalid_status');
  const raw = await redis('HGET', `signups:${event}`, id);
  const s = raw ? parse(raw) : null;
  if (!s) throw new HttpError(404, 'not_found');
  s.status = body.status;
  s.doneAt = new Date().toISOString();
  await redis('HSET', `signups:${event}`, id, JSON.stringify(s));
  return { ok: true };
}

module.exports = handler(['POST'], async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  res.setHeader('Cache-Control', 'no-store');
  let out;
  switch (body.action) {
    case 'signup': out = await signup(req, body); break;
    case 'checkin': out = await checkin(req, body); break;
    case 'list':
    case 'mark':
      if (!anyKeyAuthorized(req)) throw new HttpError(401, 'bad_publish_key');
      out = body.action === 'list' ? await list(body) : await mark(body);
      break;
    default:
      throw new HttpError(400, 'unknown_action');
  }
  return res.status(200).json(out);
});

// Shared with the Discord /checkin command (api/_checkin.js) and the tests.
module.exports._lib = { nameKey, clean, signupState, checkinOpen, recordCheckin, findTeam, loadEvent, loadSignups, endMs };
