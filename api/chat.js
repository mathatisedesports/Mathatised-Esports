/* =============================================================================
   Mathatised Esports assistant: website chat endpoint (POST /api/chat)
   The answering itself lives in api/_assistant.js (shared with Discord).
============================================================================= */
"use strict";

const crypto = require("crypto");
const assistant = require("./_assistant.js");
const store = require("./_store.js");

const MAX_TURNS = 8;          /* messages of history sent to the model */
const MAX_USER_CHARS = 600;   /* per user message */
const MAX_BOT_CHARS = 2000;   /* per earlier assistant message */
const PER_MINUTE = 6, PER_DAY = 60;  /* per visitor */
const ALL_PER_DAY = 1500;            /* everyone together: protects the Gemini allowance */
const limitedHere = assistant.makeLimiter(PER_MINUTE, PER_DAY); /* backup if storage is down */

/* Usage limits kept in storage, so they hold across all of Vercel's servers.
   Visitors are counted by a one-way hash of their address, not the address itself. */
async function limited(ip) {
  if (limitedHere(ip)) return true;
  try {
    const now = Date.now(), day = new Date(now).toISOString().slice(0, 10);
    const who = crypto.createHash("sha256").update("chat:" + ip).digest("hex").slice(0, 24);
    const keys = ["rl:chat:m:" + who + ":" + Math.floor(now / 60000), "rl:chat:d:" + who + ":" + day, "rl:chat:all:" + day];
    const r = await store.pipeline([
      ["INCR", keys[0]], ["EXPIRE", keys[0], 70],
      ["INCR", keys[1]], ["EXPIRE", keys[1], 90000],
      ["INCR", keys[2]], ["EXPIRE", keys[2], 90000]
    ]);
    return r[0] > PER_MINUTE || r[2] > PER_DAY || r[4] > ALL_PER_DAY;
  } catch (e) {
    return false; /* storage unavailable: the per-server limit above still applies */
  }
}

/* Only accept requests sent from pages on this same website. */
function sameOrigin(req) {
  const origin = req.headers.origin || req.headers.referer || "";
  const host = req.headers["x-forwarded-host"] || req.headers.host || "";
  try { return !!origin && new URL(origin).host === host; } catch (e) { return false; }
}

function cleanHistory(body) {
  const list = body && Array.isArray(body.messages) ? body.messages.slice(-MAX_TURNS) : [];
  const out = [];
  for (const m of list) {
    if (!m || typeof m.text !== "string") continue;
    const role = m.role === "assistant" ? "model" : m.role === "user" ? "user" : null;
    if (!role) continue;
    const text = m.text.trim().slice(0, role === "user" ? MAX_USER_CHARS : MAX_BOT_CHARS);
    if (!text) continue;
    /* Gemini expects turns to alternate; merge any repeats */
    if (out.length && out[out.length - 1].role === role) out[out.length - 1].parts[0].text += "\n" + text;
    else out.push({ role, parts: [{ text }] });
  }
  while (out.length && out[0].role !== "user") out.shift();
  if (!out.length || out[out.length - 1].role !== "user") return null;
  return out;
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ error: "method" }); }
  if (!sameOrigin(req)) return res.status(403).json({ error: "forbidden" });
  if (!process.env.GEMINI_API_KEY) return res.status(503).json({ error: "unavailable" });

  /* Vercel sets x-real-ip itself, so visitors can't fake it. */
  const ip = String(req.headers["x-real-ip"] || req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (await limited(ip)) return res.status(429).json({ error: "rate" });

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = null; } }
  const contents = cleanHistory(body);
  if (!contents) return res.status(400).json({ error: "bad_request" });

  const r = await assistant.answer(contents, "website");
  /* Discord channel codes mean nothing on the website */
  if (r.ok) return res.status(200).json({ reply: r.text.replace(/<#\d+>/g, "a channel in our Discord") });
  return res.status(r.error === "busy" ? 429 : 503).json({ error: r.error });
};
