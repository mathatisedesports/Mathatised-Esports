// Shared helpers for the public bracket site: a tiny Upstash Redis REST client
// (no dependencies) and the publish-key check. Files starting with "_" are not
// exposed as endpoints by Vercel.

const crypto = require('node:crypto');

const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';

class HttpError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

async function call(path, body) {
  if (!REDIS_URL || !REDIS_TOKEN) throw new HttpError(503, 'storage_not_configured');
  const r = await fetch(REDIS_URL.replace(/\/$/, '') + path, {
    method: 'POST',
    headers: { authorization: `Bearer ${REDIS_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new HttpError(502, `storage_error: ${j.error || r.status}`);
  return j;
}

/** One Redis command, e.g. redis('GET', 'key'). */
async function redis(...command) {
  return (await call('', command)).result;
}

/** Several commands in one request; returns their results in order. */
async function pipeline(commands) {
  const out = await call('/pipeline', commands);
  return out.map((x) => x.result);
}

/** The tool sends "Authorization: Bearer <PUBLISH_KEY>"; compared in constant time. */
function authorized(req) {
  const key = process.env.PUBLISH_KEY || '';
  const given = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (key.length < 16 || given.length !== key.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(key));
}

/**
 * Public GETs accept only the listed query values. Anything else (e.g. ?x=<random>)
 * is refused, so nobody can skip the edge cache and hammer the storage.
 */
function onlyParams(req, allowed) {
  const q = new URL(req.url || '/', 'http://x').searchParams;
  const seen = new Set();
  for (const k of q.keys()) {
    if (!allowed.includes(k) || seen.has(k)) throw new HttpError(400, 'unexpected_query');
    seen.add(k);
  }
}

/** Wraps a handler: JSON errors, and only the listed methods. */
function handler(methods, fn) {
  return async (req, res) => {
    try {
      if (!methods.includes(req.method)) throw new HttpError(405, 'method_not_allowed');
      await fn(req, res);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      res.setHeader('Cache-Control', 'no-store');
      res.status(status).json({ ok: false, error: e instanceof HttpError ? e.code : 'server_error' });
    }
  };
}

/* ---- Discord posting key, visitor address, rate limits (sign-ups, check-in, posting) ---- */

function keyMatches(req, key) {
  const given = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!key || key.length < 16 || given.length !== key.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(key));
}

/**
 * Posting to Discord: the separate STUDIO_KEY when it is set in Vercel, otherwise the
 * publish key (so nothing changes until STUDIO_KEY is added).
 */
function studioAuthorized(req) {
  const studio = process.env.STUDIO_KEY || '';
  return studio ? keyMatches(req, studio) : authorized(req);
}

/** Either key (the tool's own requests that don't post to Discord). */
function anyKeyAuthorized(req) {
  return authorized(req) || keyMatches(req, process.env.STUDIO_KEY || '');
}

/** STUDIO_CHANNELS (comma-separated channel IDs): when set, posts only go to those channels. */
function channelAllowed(channelId) {
  const list = String(process.env.STUDIO_CHANNELS || '').split(',').map((s) => s.trim()).filter(Boolean);
  return !list.length || list.includes(String(channelId));
}

/** The visitor's address (Vercel puts it first in x-forwarded-for). */
function clientIp(req) {
  const h = req.headers || {};
  const fwd = String(h['x-forwarded-for'] || h['x-real-ip'] || '').split(',')[0].trim();
  return (fwd || (req.socket && req.socket.remoteAddress) || 'unknown').slice(0, 64);
}

/** true = too many tries: at most `max` per `seconds` for this key (counted in Redis). */
async function tooMany(key, max, seconds) {
  // The first try starts the window (SET … NX with an expiry); INCR keeps that expiry.
  const [, n] = await pipeline([['SET', `rl:${key}`, '0', 'EX', String(seconds), 'NX'], ['INCR', `rl:${key}`]]);
  return Number(n) > max;
}

module.exports = { redis, pipeline, authorized, handler, onlyParams, HttpError, studioAuthorized, anyKeyAuthorized, channelAllowed, clientIp, tooMany };
