// POST /api/studio  (needs the publish key, like publishing)
//
// The tournament tool's "writing room", using the website's free Gemini key and the
// Mathatised Discord bot, so the tool needs no keys of its own:
//   { action: "recap", tournamentId }        -> a Discord rankings update after a finished event (draft only)
//   { action: "channels" }                   -> the Discord channels the bot can see
//   { action: "recap", tournamentId, tone }  -> tone: hype (default) | calm | short
//   { action: "post", channelId, text, image? } -> posts the (checked, maybe edited) update as the bot, optional PNG (base64)
//   { action: "notesPlan", tournamentId }    -> the sections the casting notes will have
//   { action: "notes", tournamentId, item }  -> one written section of casting notes
// Every fact is worked out by the Hub's own maths (api/_hub-engine.js); the AI only writes.

// Posting to Discord ("post") needs STUDIO_KEY when it is set in Vercel (else the publish key);
// STUDIO_CHANNELS (comma-separated channel IDs), when set, limits which channels can be posted in.
const { handler, HttpError, studioAuthorized, anyKeyAuthorized, channelAllowed } = require('./_store');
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

// How the update sounds. Every tone must read like a real person from the community wrote it.
const HUMAN = 'Sound like a real person from the community typing it, not an AI or a press release: natural rhythm, a mix of short and longer sentences, contractions (they\'re, didn\'t), a little personality and warmth, the odd aside. Do NOT use stock phrases such as "buckle up", "in a stunning turn of events", "let\'s dive in", "without further ado", "the stage is set", "a testament to", "showcasing", "it\'s worth noting", "in conclusion". Not every line is an exclamation. Never stack emojis.';
const TONES = {
  hype: 'Tone: hyped and excited, like a caster who loved watching it, but believable. Energy comes from vivid verbs (storms up, leapfrogs, dethrones, holds onto the crown) and from the facts themselves, not from capital letters or exclamation marks everywhere. 3 to 6 emojis in the whole post (🏆 📈 📉 🔥 👑 🚀), placed where they mean something. Length: 1,200 to 3,000 characters.',
  calm: 'Tone: friendly and relaxed, like a community manager giving a clear round-up. Light enthusiasm, at most 3 emojis. Length: 1,000 to 2,500 characters.',
  short: 'Tone: upbeat but brief. Keep only the headline story, the podium, the biggest climbers and the new top 5. 2 or 3 emojis. Length: 500 to 1,100 characters.',
};
const recapSystem = (tone) => [
  'You are the voice of Mathatised Esports, writing the official rankings update that the Mathatised bot posts in Discord right after a tournament ends.',
  TONES[tone] || TONES.hype,
  HUMAN,
  ...RULES,
  'Discord formatting only: one title line starting with "# ", section lines starting with "## ", **bold** for names and numbers, lines starting with "- " for lists, at most one "> " highlight quote. No tables, no code blocks, no @mentions.',
  'Structure: (1) title with the tournament name; (2) one or two sentences on the champion and how the event went; (3) the podium; (4) for each ranking table, a "## " section: did the leader hold on or was there a new #1, the biggest climbers with how many spots they jumped and who they overtook (use "passed" only when listed), new entries, notable drops (kindly), and the top 5 now with points; (5) giant-killing upsets if any; (6) a ratings section ONLY if the FACTS have one; (7) a final line pointing to the full rankings at the rankingsUrl, written as a plain link.',
  'Ranks are "#3", spots are "up 4 spots". Points with one decimal at most. Tied ranks: say "tied".',
  'Vary how each section starts. Finish with a short, warm line to the players and the community before the rankings link. Write in English.',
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
async function discord(method, path, body, file) {
  const token = process.env.DISCORD_BOT_TOKEN;
  if (!token) throw new HttpError(503, 'discord_not_configured');
  const headers = { Authorization: 'Bot ' + token, 'User-Agent': `DiscordBot (${SITE_URL}, 1.0)` };
  let payload;
  if (file) {
    // A picture goes with the message: multipart, the message itself as payload_json.
    payload = new FormData();
    payload.append('payload_json', JSON.stringify({ ...body, attachments: [{ id: 0, filename: file.name }] }));
    payload.append('files[0]', new Blob([file.bytes], { type: 'image/png' }), file.name);
  } else if (body) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const r = await fetch(DISCORD_API + path, { method, headers, body: payload });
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
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  if (body.action === 'post') {
    if (!studioAuthorized(req)) throw new HttpError(401, process.env.STUDIO_KEY ? 'bad_studio_key' : 'bad_publish_key');
  } else if (!anyKeyAuthorized(req)) throw new HttpError(401, 'bad_publish_key');
  const tid = String(body.tournamentId || '');
  res.setHeader('Cache-Control', 'no-store');

  switch (body.action) {
    case 'recap': {
      if (!ID.test(tid)) throw new HttpError(400, 'invalid_tournament');
      const data = await loadData(true);
      if (!data) throw new HttpError(404, 'not_published');
      const facts = recapFacts(data, tid);
      if (facts.error) return res.status(200).json({ ok: false, message: facts.error });
      const tone = TONES[body.tone] ? body.tone : 'hype';
      const text = await write(recapSystem(tone), facts, 6144);
      return res.status(200).json({ ok: true, text, facts });
    }
    case 'channels': {
      const guilds = await discord('GET', '/users/@me/guilds');
      const out = [];
      for (const g of (guilds || []).slice(0, 5)) {
        const list = await discord('GET', `/guilds/${g.id}/channels`).catch(() => []);
        const cats = {};
        list.filter((c) => c.type === 4).forEach((c) => { cats[c.id] = c.name; });
        list.filter((c) => (c.type === 0 || c.type === 5) && channelAllowed(c.id)).sort((a, b) => a.position - b.position).forEach((c) => out.push({ id: c.id, name: c.name, category: cats[c.parent_id] || '', server: g.name }));
      }
      return res.status(200).json({ ok: true, channels: out });
    }
    case 'post': {
      const channelId = String(body.channelId || '');
      const text = String(body.text || '').trim();
      if (!SNOWFLAKE.test(channelId)) throw new HttpError(400, 'invalid_channel');
      if (!channelAllowed(channelId)) throw new HttpError(403, 'channel_not_allowed');
      if (!text || text.length > 12000) throw new HttpError(400, 'invalid_text');
      // Optional picture (PNG, base64) posted with the last message, under the text.
      let file = null;
      if (body.image) {
        const bytes = Buffer.from(String(body.image).replace(/^data:image\/png;base64,/, ''), 'base64');
        if (bytes.length < 100 || bytes.length > 3 * 1024 * 1024 || bytes.readUInt32BE(0) !== 0x89504e47) throw new HttpError(400, 'invalid_image');
        file = { name: 'rankings.png', bytes };
      }
      const parts = chunks(text);
      let first = null;
      for (const [i, content] of parts.entries()) {
        const msg = await discord('POST', `/channels/${channelId}/messages`, { content, allowed_mentions: { parse: [] } }, i === parts.length - 1 ? file : null);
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
