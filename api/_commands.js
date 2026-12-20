/* =============================================================================
   Mathatised Esports Discord bot: Tournament Hub commands
     /rankings [board] [type] [top]   the ranking table (top 10 by default)
     /team <name>                     a team: ranking, titles, next match, last result
     /player <name>                   a player: the same
     /schedule [today|week]           matches coming up (shown in each reader's own time)
     /live                            matches being played or on stream now
     /bracket <tournament>            links to a tournament's bracket, matches and teams
   Answers are short public embeds with links to the website. Everything comes from
   the Tournament Hub's own data (api/_hub-live.js → api/_hub-engine.js → hub.js), so
   it always matches the website, including hidden profiles.
   Hooked into api/_discord.js (registration list + interaction handler).
============================================================================= */
"use strict";

const live = require("./_hub-live.js");
const { engine } = require("./_hub-engine.js");

const SITE_URL = live.SITE_URL;
const GOLD = 0xe8b931;
const FOOTER = { text: "Mathatised Esports · Tournament Hub" };

/* Ranking boards from config.js (the same list as the website) */
function boardChoices() {
  try {
    return engine().boards.slice(0, 25).map((b) => ({ name: String(b.name || b.key).slice(0, 100), value: String(b.key).slice(0, 100) }));
  } catch (e) { return []; }
}

const NAME = (name, what) => ({ type: 3, name, description: what, required: true, autocomplete: true, max_length: 100 });
const boards = boardChoices();
const COMMANDS = [
  {
    name: "rankings", type: 1, description: "Show the Mathatised Esports rankings",
    options: [
      Object.assign({ type: 3, name: "board", description: "Which ranking (default: the main one)", required: false }, boards.length ? { choices: boards } : {}),
      { type: 3, name: "type", description: "Players or teams (default: players)", required: false, choices: [{ name: "Players", value: "players" }, { name: "Teams", value: "teams" }] },
      { type: 4, name: "top", description: "How many places to show (default 10)", required: false, min_value: 3, max_value: 25 }
    ],
    contexts: [0], integration_types: [0]
  },
  { name: "team", type: 1, description: "Look up a team: ranking, titles and next match", options: [NAME("name", "Team name")], contexts: [0], integration_types: [0] },
  { name: "player", type: 1, description: "Look up a player: ranking, titles and next match", options: [NAME("name", "Player name")], contexts: [0], integration_types: [0] },
  {
    name: "schedule", type: 1, description: "Matches coming up, in your own time",
    options: [{ type: 3, name: "when", description: "Today (next 24 hours) or this week (default: today)", required: false, choices: [{ name: "Today", value: "today" }, { name: "This week", value: "week" }] }],
    contexts: [0], integration_types: [0]
  },
  { name: "live", type: 1, description: "Matches being played or on stream right now", contexts: [0], integration_types: [0] },
  { name: "bracket", type: 1, description: "Links to a tournament's bracket, matches and teams", options: [NAME("tournament", "Tournament name")], contexts: [0], integration_types: [0] }
];
const NAMES = COMMANDS.map((c) => c.name);

/* ------------------------------------------------------------------ helpers */
const md = (s) => String(s == null ? "" : s).replace(/([\\*_~`|>\[\]()])/g, "\\$1").replace(/@(everyone|here)/g, "@\u200b$1");
const url = (p) => SITE_URL + p;
const ts = (ms, style) => "<t:" + Math.floor(ms / 1000) + ":" + (style || "f") + ">";
const img = (E, u) => (E.safeImg(u) ? { url: SITE_URL + u } : undefined);
function opt(i, name) {
  const o = ((i.data && i.data.options) || []).find((x) => x.name === name);
  return o ? o.value : undefined;
}
function embed(o) { return Object.assign({ color: GOLD, footer: FOOTER }, o); }
function cut(lines, max) {
  let out = "";
  for (const l of lines) { if (out.length + l.length + 1 > (max || 3800)) { out += "\n…"; break; } out += (out ? "\n" : "") + l; }
  return out;
}
/* One match as a line: "**A** 2–1 B · Event (Round) · <time>" */
function matchLine(E, x, opts) {
  opts = opts || {};
  const m = x.m, liveNow = E.isLive(m, x.ev.doc), air = E.onStream(m, x.ev.doc);
  const sa = md(E.sideName(m, "a")), sb = md(E.sideName(m, "b"));
  const mid = m.decided || liveNow ? `${m.winner === "a" ? "**" + sa + "**" : sa} ${E.score(m, "a")}–${E.score(m, "b")} ${m.winner === "b" ? "**" + sb + "**" : sb}` : `${sa} vs ${sb}`;
  const t = live.at(m);
  const when = air ? "🔴 On stream" : liveNow ? "🔴 Live" : t && !m.decided ? ts(t, opts.short ? "t" : "f") : "";
  const where = [opts.event === false ? "" : md(x.ev.name), md(m.roundName || m.stageName || "")].filter(Boolean).join(" · ");
  const watch = E.safeLink(m.watchUrl) && !m.decided ? ` · [Watch](${E.safeLink(m.watchUrl)})` : m.decided && E.safeLink(m.vodUrl) ? ` · [Replay](${E.safeLink(m.vodUrl)})` : "";
  return [when, mid, where ? `[${where}](${url(E.matchUrl(x.ev, m))})` : ""].filter(Boolean).join(" · ") + watch;
}
const placeText = (E, p) => (!p ? "" : p.to > p.from ? `${E.ordinal(p.from)}–${E.ordinal(p.to)}` : E.ordinal(p.from));

/* ----------------------------------------------------------------- commands */
function rankings(c, i) {
  const { E, model } = c;
  const b = E.boards.find((x) => x.key === opt(i, "board")) || E.boards[0];
  let kind = opt(i, "type") === "teams" ? "teams" : "players";
  if (b.format === "1v1") kind = "players";
  const top = Math.min(25, Math.max(3, Number(opt(i, "top")) || 10));
  const events = E.boardEvents(model, b, E.defMonths);
  const rows = E.rankActive(E.computeRanking(model, kind, events), E.samePts).filter((r) => !r.inactive).slice(0, top);
  const link = url(`/hub/rankings/${b.key}/${kind}`);
  if (!rows.length) return { embeds: [embed({ title: `${b.name} ${kind === "teams" ? "team" : "player"} ranking`, url: link, description: "No ranking yet: points come in when the first tournament on this board is finished." })] };
  const lines = rows.map((r) => {
    const name = E.isPublic(model, r.x) ? `[${md(r.name)}](${url(`/hub/${kind}/${r.key}`)})` : md(r.name);
    return `**${r.rank}.**${r.tied ? " (tied)" : ""} ${name} · ${E.fmtPts(r.pts)} pts`;
  });
  return { embeds: [embed({ title: `${b.name} ${kind === "teams" ? "team" : "player"} ranking`, url: link, description: cut(lines) + `\n\nPoints from finished tournaments. [Full ranking and how points work](${link})` })] };
}

function profile(c, i, kind) {
  const { E, model } = c;
  const q = String(opt(i, "name") || "").trim();
  const hits = live.findProfile(E, model, kind, q);
  const what = kind === "teams" ? "team" : "player";
  if (!hits.length) return { embeds: [embed({ title: `No ${what} found`, description: `I couldn't find a ${what} called “${md(q)}”. Check the spelling, or browse every ${what} on the [Tournament Hub](${url("/hub/" + kind)}).` })] };
  const X = hits[0];
  const fields = [];
  const tbl = E.rankActive(E.computeRanking(model, kind, E.boardEvents(model, E.boards[0], E.defMonths)), E.samePts);
  const row = tbl.find((r) => r.key === X.key);
  fields.push({ name: "Ranking", value: row ? (row.rank != null ? `#${row.rank}${row.tied ? " (tied)" : ""} · ${E.fmtPts(row.pts)} pts` : `Inactive · ${E.fmtPts(row.pts)} pts`) : "Not ranked yet", inline: true });
  const titles = X.entries.filter((e) => e.place && e.place.final && e.place.from === 1 && e.ev.phase === "past" && (!e.role || e.role === "starter"));
  fields.push({ name: "Titles", value: String(titles.length), inline: true });
  fields.push({ name: "Tournaments", value: String(X.entries.length), inline: true });
  /* The team from their latest tournament that was not cancelled */
  const teamEntry = kind === "players" ? X.entries.find((e) => e.ev.phase !== "cancelled" && e.team && e.teamKey) : null;
  if (teamEntry) fields.push({ name: "Team", value: `[${md(teamEntry.team.name)}](${url("/hub/teams/" + teamEntry.teamKey)})`, inline: true });
  const next = live.nextMatches(E, X)[0];
  if (next) fields.push({ name: "Next match", value: matchLine(E, next), inline: false });
  const last = live.lastMatch(X);
  if (last) {
    const side = last.m.teamA && last.m.teamA.id === last.team.id ? "a" : "b";
    const res = last.m.winner === side ? "Won" : last.m.winner === "draw" ? "Drew" : "Lost";
    fields.push({ name: "Last result", value: `${res} · ${matchLine(E, last)}`, inline: false });
  }
  /* A cancelled tournament never counts as the latest one */
  const latest = X.entries.find((e) => e.ev.phase !== "cancelled");
  if (latest && !next) fields.push({ name: "Latest tournament", value: `[${md(latest.ev.name)}](${url(latest.ev.url)})${latest.place ? " · " + placeText(E, latest.place) + (latest.ev.phase === "past" ? "" : " so far") : ""}`, inline: false });
  const more = hits.length > 1 ? `Also found: ${hits.slice(1, 4).map((x) => md(x.name)).join(", ")}` : "";
  return { embeds: [embed({ title: X.name, url: url(`/hub/${kind}/${X.key}`), thumbnail: img(E, kind === "teams" ? X.logo : X.photo), description: [titles.length ? "🏆 " + titles.slice(0, 3).map((e) => md(e.ev.name)).join(", ") + " Champion" : "", more].filter(Boolean).join("\n") || undefined, fields })] };
}

function schedule(c, i) {
  const { E, model } = c;
  const week = opt(i, "when") === "week";
  const now = Date.now();
  const on = live.liveNow(E, model).slice(0, 5);
  const list = live.between(E, model, now - 15 * 60 * 1000, now + (week ? 7 * 24 : 24) * 3600 * 1000);
  const lines = [];
  if (on.length) { lines.push("**Live now**"); on.forEach((x) => lines.push(matchLine(E, x))); lines.push(""); }
  if (list.length) {
    lines.push(week ? "**This week**" : "**Next 24 hours**");
    list.slice(0, 15).forEach((x) => lines.push(matchLine(E, x)));
    if (list.length > 15) lines.push(`…and ${list.length - 15} more on the website.`);
  }
  if (!lines.length) lines.push(week ? "No matches are scheduled for the next 7 days." : "No matches are scheduled for the next 24 hours. Try `/schedule when:This week`.");
  return { embeds: [embed({ title: week ? "This week's matches" : "Today's matches", url: url("/hub/schedule"), description: cut(lines) + "\n\nTimes show in your own time zone. [Full schedule](" + url("/hub/schedule") + ")" })] };
}

function liveCmd(c) {
  const { E, model } = c;
  const on = live.liveNow(E, model).slice(0, 10);
  if (!on.length) {
    const next = live.between(E, model, Date.now(), Date.now() + 14 * 24 * 3600 * 1000)[0];
    return { embeds: [embed({ title: "Nothing live right now", url: url("/hub/schedule"), description: next ? `Next up: ${matchLine(E, next)}` : `No matches are scheduled yet. Keep an eye on the [Tournament Hub](${url("/hub")}).` })] };
  }
  const lines = on.map((x) => matchLine(E, x));
  const w = on.map((x) => E.safeLink(x.m.watchUrl) || (E.onStream(x.m, x.ev.doc) ? (E.streams(x.ev)[0] || {}).url : "")).filter(Boolean)[0];
  return { embeds: [embed({ title: "🔴 Live now", url: url("/hub/schedule"), description: cut(lines) + (w ? `\n\n[Watch the stream](${w})` : "") })] };
}

function bracket(c, i) {
  const { E, model } = c;
  const q = String(opt(i, "tournament") || "").trim();
  const ev = live.findEvent(model, q)[0];
  if (!ev) return { embeds: [embed({ title: "Tournament not found", description: `I couldn't find a tournament called “${md(q)}”. See every tournament on the [Tournament Hub](${url("/hub/tournaments")}).` })] };
  const stages = (ev.doc.stages || []).slice().sort((a, b) => a.orderIdx - b.orderIdx);
  const slug = (st) => (/^[a-z0-9-]{1,80}$/.test(st.slug || "") ? st.slug : null);
  const links = stages.filter(slug).map((st) => `[${md(st.name)}](${url(ev.url + "/" + slug(st))})`);
  links.push(`[Matches](${url(ev.url + "/matches")})`, `[${ev.solo ? "Players" : "Teams"}](${url(ev.url + "/teams")})`);
  const status = ev.phase === "live" ? `🔴 Live now${ev.liveCount ? " · " + ev.liveCount + " match" + (ev.liveCount === 1 ? "" : "es") + " on" : ""}` : ev.phase === "upcoming" ? "Coming up" : ev.phase === "cancelled" ? "Cancelled" : "Finished";
  const fields = [{ name: "Status", value: status, inline: true }];
  if (ev.start) fields.push({ name: "Dates", value: ev.start + (ev.end && ev.end !== ev.start ? " to " + ev.end : ""), inline: true });
  if (ev.champion) fields.push({ name: "Champion", value: "🏆 " + md(ev.champion.name), inline: true });
  if (ev.watch && ev.phase === "live") fields.push({ name: "Watch", value: `[Watch live](${ev.watch})`, inline: true });
  fields.push({ name: "Pages", value: links.join(" · ").slice(0, 1000), inline: false });
  return { embeds: [embed({ title: ev.name, url: url(ev.url), thumbnail: img(E, ev.logo), fields })] };
}

/* Name suggestions while typing (Discord autocomplete) */
function suggest(c, i) {
  const { E, model } = c;
  const focused = ((i.data && i.data.options) || []).find((o) => o.focused) || {};
  const q = String(focused.value || "");
  let list = [];
  if (i.data.name === "team" || i.data.name === "player") {
    const kind = i.data.name === "team" ? "teams" : "players";
    list = (q ? live.findProfile(E, model, kind, q) : live.profiles(E, model, kind).sort((a, b) => String(b.lastStart || "").localeCompare(String(a.lastStart || "")))).map((x) => x.name);
  } else if (i.data.name === "bracket") {
    list = live.findEvent(model, q).map((e) => e.name);
  }
  const seen = {};
  return list.filter((n) => n && !seen[n] && (seen[n] = true)).slice(0, 25).map((n) => ({ name: String(n).slice(0, 100), value: String(n).slice(0, 100) }));
}

/* ------------------------------------------------------------------- hook */
function handles(name) { return NAMES.indexOf(name) > -1; }

/** Called from api/_discord.js. helpers: { later, editOriginal } from there. */
async function handle(i, opts, helpers) {
  if (i.type === 4) {
    let choices = [];
    try {
      const c = await Promise.race([live.loadData(), new Promise((r) => setTimeout(() => r(null), 2200))]);
      if (c) choices = suggest(c, i);
    } catch (e) { choices = []; }
    return { status: 200, body: { type: 8, data: { choices } } };
  }
  const name = i.data.name;
  helpers.later(opts, async () => {
    let reply;
    try {
      const c = await live.loadData();
      if (!c) reply = { content: "The tournament data isn't available right now. Try again in a minute, or open " + url("/hub") };
      else if (name === "rankings") reply = rankings(c, i);
      else if (name === "team") reply = profile(c, i, "teams");
      else if (name === "player") reply = profile(c, i, "players");
      else if (name === "schedule") reply = schedule(c, i);
      else if (name === "live") reply = liveCmd(c);
      else reply = bracket(c, i);
    } catch (e) {
      console.error("[discord] hub command failed", name, e);
      reply = { content: "Something went wrong getting that. Try again in a minute, or open " + url("/hub") };
    }
    await helpers.editOriginal(i, Object.assign({ content: "" }, reply));
  });
  return { status: 200, body: { type: 5 } };
}

module.exports = { COMMANDS, NAMES, handles, handle, _suggest: suggest, _run: { rankings, profile, schedule, liveCmd, bracket } };
