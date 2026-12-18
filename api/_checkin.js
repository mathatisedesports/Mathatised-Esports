/* =============================================================================
   Discord /checkin command (hooked into api/_discord.js)

   /checkin team:<name> [event:<tournament>]
   - Works while a tournament's check-in is open (set in the tournament tool).
   - The captain who signed the team up on the website (their Discord name) can
     check the team in. Staff ("Timeout Members" or Administrator) can check in
     any team.
   - The tool reads the check-ins and shows them on its Teams page.
============================================================================= */
"use strict";

const { redis } = require("./_store.js");
const reg = require("./register.js")._lib;

const DISCORD_API = "https://discord.com/api/v10";

const COMMAND = {
  name: "checkin", type: 1,
  description: "Check your team in for a tournament",
  options: [
    { type: 3, name: "team", description: "Your team name", required: true, max_length: 60 },
    { type: 3, name: "event", description: "The tournament (only needed when more than one has check-in open)", required: false, max_length: 80 }
  ],
  contexts: [0], integration_types: [0]
};

function optionValue(i, name) {
  const o = ((i.data && i.data.options) || []).find((x) => x.name === name);
  return o ? o.value : undefined;
}

/** "@Owl.Cap#0001" -> "owl.cap" */
function discordName(s) {
  return String(s == null ? "" : s).trim().replace(/^@+/, "").replace(/#\d{1,4}$/, "").toLowerCase();
}

function namesOf(i) {
  const m = i.member || {};
  const u = m.user || i.user || {};
  return [u.username, u.global_name, m.nick].map(discordName).filter(Boolean);
}

/** Events in the published index whose check-in is open now. */
async function openEvents() {
  const raw = await redis("GET", "site:index");
  let index = null;
  try { index = raw ? JSON.parse(raw) : null; } catch (e) { index = null; }
  return ((index && index.events) || []).filter((e) => e && e.id && reg.checkinOpen({ event: e }));
}

async function work(i, isStaff) {
  const teamName = reg.clean(optionValue(i, "team"), 60);
  const eventText = reg.nameKey(reg.clean(optionValue(i, "event"), 80));
  if (!teamName) return "Type your team name after `/checkin`.";
  let events = await openEvents();
  if (!events.length) return "Check-in isn't open for any tournament right now.";
  if (eventText) events = events.filter((e) => reg.nameKey(e.name).includes(eventText) || reg.nameKey(e.slug || "").includes(eventText));
  if (!events.length) return "I couldn't find a tournament with check-in open by that name.";

  /* find the team in the open tournaments */
  const found = [];
  for (const e of events.slice(0, 5)) {
    const doc = await reg.loadEvent(e.id);
    const team = doc ? reg.findTeam(doc, teamName) : null;
    if (team) found.push({ e, doc, team });
  }
  if (!found.length) return "I couldn't find **" + teamName + "** in " + (events.length === 1 ? events[0].name : "the tournaments with check-in open") + ". Check the spelling (it must match the team name on the website).";
  if (found.length > 1) return "That team is in more than one tournament with check-in open. Add the tournament: `/checkin team:" + teamName + " event:<name>`.";
  const { e, team } = found[0];

  /* who may check this team in */
  if (!isStaff(i)) {
    const k = reg.nameKey(team.name);
    const sign = (await reg.loadSignups(e.id)).find((s) => s.status !== "rejected" && reg.nameKey(s.team) === k);
    const captain = sign ? discordName(sign.captain) : "";
    if (!captain || !namesOf(i).includes(captain)) return "Only the team captain who signed up (or staff) can check **" + team.name + "** in. Ask your captain, or ask staff for help.";
  }
  const r = await reg.recordCheckin(e.id, team, "discord");
  return r.already ? "**" + r.name + "** is already checked in for " + e.name + ". You're all set." : "✅ **" + r.name + "** is checked in for " + e.name + ". Good luck!";
}

function editOriginal(i, content) {
  return fetch(DISCORD_API + "/webhooks/" + i.application_id + "/" + i.token + "/messages/@original", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: String(content).replace(/@(everyone|here)/g, "@​$1"), allowed_mentions: { parse: [] } })
  }).catch(() => null);
}

/**
 * Called from api/_discord.js for /checkin. Answers privately: first "thinking…",
 * then the result (Discord only waits 3 seconds for the first answer).
 * helpers: { isStaff(i) }
 */
function handle(i, opts, helpers) {
  const isStaff = (helpers && helpers.isStaff) || (() => false);
  const p = work(i, isStaff)
    .catch((e) => { console.error("[checkin]", e); return "Something went wrong. Try again in a minute, or ask staff to check you in."; })
    .then((text) => editOriginal(i, text));
  if (opts && typeof opts.waitUntil === "function") opts.waitUntil(p);
  return { status: 200, body: { type: 5, data: { flags: 64 } } };
}

module.exports = { COMMAND, handle, _work: work, _discordName: discordName };
