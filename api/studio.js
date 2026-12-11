// POST /api/studio  (needs the publish key, like publishing)
//
// The tournament tool's "writing room", using the website's free Gemini key and the
// Mathatised Discord bot, so the tool needs no keys of its own:
//   { action: "recap", tournamentId }        -> a Discord rankings update after a finished event (draft only)
//   { action: "channels" }                   -> the Discord channels the bot can see
//   { action: "post", channelId, text }      -> posts the (checked, maybe edited) update as the bot
//   { action: "notesPlan", tournamentId }    -> the sections the casting notes will have
//   { action: "notes", tournamentId, item }  -> one written section of casting notes
// Every fact is worked out by the Hub's own maths (api/_hub-engine.js); the AI only writes.

const { authorized, handler, HttpError } = require('./_store');
const { loadData, recapFacts, notesPlan, notesFacts, SITE_URL } = require('./_hub-engine');
const { askGemini, MODELS } = require('./_assistant');

const DISCORD_API = 'https://discord.com/api/v10';
const ID = /^[A-Za-z0-9_:-]{1,80}$/;
const SNOWFLAKE = /^\d{15,25}$/;

/* ------------------------------------------------------------------ Gemini */
// Writing quality first: the larger free models before the "lite" ones.
const WRITERS = process.env.GEMINI_MODEL ? [process.env.GEMINI_MODEL] : MODELS.filter((m) => !/lite/.test(m)).concat(MODELS.filter((m) => /lite/.test(m)));

async function write(system, facts, maxTokens) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new HttpError(503, 'ai_not_configured');
  const contents = [{ role: 'user', parts: [{ text: 'FACTS (JSON):\n' + JSON.stringify(facts) }] }];
  let last = 503;
  for (const model of WRITERS) {
    const r = await askGemini(model, key, system, contents, { timeoutMs: 45000, maxTokens, temperature: 0.8 });
    if (r.ok) return r.text.replace(/@(everyone|here)/g, '@​$1').trim();
    last = r.status;
    if (r.blocked) break;
  }
  throw new HttpError(last === 429 ? 429 : 502, last === 429 ? 'ai_busy' : 'ai_failed');
}

const RULES = [
  'Use ONLY the FACTS. Never invent a name, number, score, placement, date, rivalry or result. If a fact is missing, leave it out; never guess.',
  'Names exactly as written in the FACTS.',
  'Never mention "Elo", "MMR", "rating" or any rating number unless the FACTS contain a "ratings" section with numbers. A "favourite" or "winnerChance" may be described in words (favourites, underdogs, against the odds), never as a rating.',
];

const RECAP_SYSTEM = [
  'You are the voice of Mathatised Esports, writing the official rankings update that the Mathatised bot posts in Discord right after a tournament ends.',
  'Style: a hyped, stylish esports broadcaster. Vivid verbs (storms, climbs, leapfrogs, dethrones, holds the crown), short punchy lines, a few well-placed emojis (🏆 📈 📉 🔥 ⚡ 👑 🚀), never cringe, never repetitive. It must feel hand-written, not like a template.',
  ...RULES,
  'Discord formatting only: one title line starting with "# ", section lines starting with "## ", **bold** for names and numbers, lines starting with "- " for lists, at most one "> " highlight quote. No tables, no code blocks, no @mentions.',
  'Structure: (1) title with the tournament name; (2) one or two sentences on the champion and how the event went; (3) the podium; (4) for each ranking table, a "## " section: did the leader hold on or was there a new #1, the biggest climbers with how many spots they jumped and who they overtook (use "passed" only when listed), new entries, notable drops (kindly), and the top 5 now with points; (5) giant-killing upsets if any; (6) a ratings section ONLY if the FACTS have one; (7) a final line pointing to the full rankings at the rankingsUrl, written as a plain link.',
  'Ranks are "#3", spots are "up 4 spots". Points with one decimal at most. Tied ranks: say "tied".',
  'Length: 1,200 to 3,200 characters. Write in English.',
].join('\n');

const NOTES_SYSTEM = [
  'You are the research producer for Mathatised Esports broadcasts, writing private casting notes that the casters read before and during the stream.',
  'Goal: storylines, not statistics lists. Find the narratives in the FACTS and tell them: redemption (fell short last time, now a second chance), dynasties and defending champions, rising underdogs, first-timers, roster changes and who joined or left, former teammates now facing each other, player-vs-player history, head-to-head records and rematches, region stories (a team mostly seen in one region\'s events now playing in its usual region, or travelling to another), giant-killers, consistency vs boom-or-bust.',
  'Region stories: "mostPlayedRegion" is where a team or player has mostly competed. When it matches "thisEventRegion", that can be framed as familiar ground or home servers; when it differs, they are away from where they usually play. Say "mostly competed in" rather than claiming where they are from.',
  ...RULES,
  'Format: Markdown. "## " heading per team or match, short paragraphs, "- " bullet points, **bold** for names and key numbers. For a match use these parts: **The story**, **Head-to-head**, **Players to watch**, **Talking points** (bullets), **Lines for the cast** (2–3 punchy one-liners a caster can say on air). For a team use: **Who they are**, **Their path so far**, **Roster**, **Storyline to watch**, **Lines for the cast**. For the overview use: **The big picture**, **Favourites**, **Dark horses**, **Storylines across the event**, **Numbers worth saying**.',
  'If two sides have never met, say it is their first ever meeting. If a team has no history, make that the story (fresh faces, unknown quantity).',
  'Be generous with detail: casters want too much rather than too little, but every line must be true to the FACTS.',
].join('\n');

/* ----------------------------------------------------------------- Discord */
async function discord(method, path, body) {
  const token = process.env.DISCORD_BOT_TOKEN;
  if (!token) throw new HttpError(503, 'discord_not_configured');
  const r = await fetch(DISCORD_API + path, {
    method,
    headers: { Authorization: 'Bot ' + token, 'Content-Type': 'application/json', 'User-Agent': `DiscordBot (${SITE_URL}, 1.0)` },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) {
    const code = r.status === 403 ? 'discord_no_permission' : r.status === 404 ? 'discord_channel_not_found' : r.status === 429 ? 'discord_busy' : 'discord_failed';
    throw new HttpError(r.status === 403 || r.status === 404 ? 400 : 502, code);
  }
  return r.status === 204 ? null : r.json();
}

/** Discord allows 2,000 characters per message: split on paragraphs, then lines. */
function chunks(text) {
  const out = [];
  let cur = '';
  const push = (piece, sep) => {
    if ((cur + sep + piece).length <= 1950) { cur = cur ? cur + sep + piece : piece; return; }
    if (cur) out.push(cur);
    cur = piece;
    while (cur.length > 1950) { out.push(cur.slice(0, 1950)); cur = cur.slice(1950); }
  };
  String(text).split(/\n{2,}/).forEach((para) => {
    if (para.length <= 1950) push(para, '\n\n');
    else para.split('\n').forEach((line, i) => push(line, i ? '\n' : '\n\n'));
  });
  if (cur) out.push(cur);
  return out;
}

/* ----------------------------------------------------------------- handler */
module.exports = handler(['POST'], async (req, res) => {
  if (!authorized(req)) throw new HttpError(401, 'bad_publish_key');
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const tid = String(body.tournamentId || '');
  res.setHeader('Cache-Control', 'no-store');

  switch (body.action) {
    case 'recap': {
      if (!ID.test(tid)) throw new HttpError(400, 'invalid_tournament');
      const data = await loadData(true);
      if (!data) throw new HttpError(404, 'not_published');
      const facts = recapFacts(data, tid);
      if (facts.error) return res.status(200).json({ ok: false, message: facts.error });
      const text = await write(RECAP_SYSTEM, facts, 6144);
      return res.status(200).json({ ok: true, text, facts });
    }
    case 'channels': {
      const guilds = await discord('GET', '/users/@me/guilds');
      const out = [];
      for (const g of (guilds || []).slice(0, 5)) {
        const list = await discord('GET', `/guilds/${g.id}/channels`).catch(() => []);
        const cats = {};
        list.filter((c) => c.type === 4).forEach((c) => { cats[c.id] = c.name; });
        list.filter((c) => c.type === 0 || c.type === 5).sort((a, b) => a.position - b.position).forEach((c) => out.push({ id: c.id, name: c.name, category: cats[c.parent_id] || '', server: g.name }));
      }
      return res.status(200).json({ ok: true, channels: out });
    }
    case 'post': {
      const channelId = String(body.channelId || '');
      const text = String(body.text || '').trim();
      if (!SNOWFLAKE.test(channelId)) throw new HttpError(400, 'invalid_channel');
      if (!text || text.length > 12000) throw new HttpError(400, 'invalid_text');
      const parts = chunks(text);
      let first = null;
      for (const content of parts) {
        const msg = await discord('POST', `/channels/${channelId}/messages`, { content, allowed_mentions: { parse: [] } });
        if (!first && msg) first = msg;
      }
      return res.status(200).json({ ok: true, messages: parts.length, url: first && first.guild_id ? `https://discord.com/channels/${first.guild_id}/${channelId}/${first.id}` : null });
    }
    case 'notesPlan': {
      if (!ID.test(tid)) throw new HttpError(400, 'invalid_tournament');
      const data = await loadData(true);
      if (!data) throw new HttpError(404, 'not_published');
      const plan = notesPlan(data, tid);
      if (plan.error) return res.status(200).json({ ok: false, message: plan.error });
      return res.status(200).json({ ok: true, ...plan });
    }
    case 'notes': {
      const item = String(body.item || '');
      if (!ID.test(tid) || !ID.test(item)) throw new HttpError(400, 'invalid_item');
      const data = await loadData();
      if (!data) throw new HttpError(404, 'not_published');
      const facts = notesFacts(data, tid, item);
      if (facts.error) return res.status(200).json({ ok: false, message: facts.error });
      const text = await write(NOTES_SYSTEM, facts, 8192);
      return res.status(200).json({ ok: true, text });
    }
    default:
      throw new HttpError(400, 'unknown_action');
  }
});

module.exports._chunks = chunks;
