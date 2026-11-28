/* =============================================================================
   MATHATISED ESPORTS — TOURNAMENT HUB  (/hub/...)
   Reads what the tournament tool publishes (/api/site and /api/event) and turns
   it into organizer, series, tournament, team and player pages. Grouping and
   official names come from config.js (SITE.hub). Everything else — brackets,
   teams, players, scores, prizes, champions — comes from the tool, live.
   ========================================================================== */
(function () {
  "use strict";

  var SITE = window.SITE || {};
  var HUB = SITE.hub || {};
  var root = document.getElementById("hub-root");
  var dialog = document.getElementById("hub-match");
  if (!root) return;

  var BASE = "/hub";
  var ORG_KEY = "mathatised-esports";
  var RESERVED = ["teams", "players", ORG_KEY, "e"];

  /* ------------------------------------------------------------- helpers */
  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function icon(name, cls) { return SITE.icon ? SITE.icon(name, cls) : ""; }
  function slugify(t) {
    return String(t || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "item";
  }
  function ordinal(n) {
    var s = ["th", "st", "nd", "rd"], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }
  function rankLabel(from, to) { return to > from ? ordinal(from) + "–" + ordinal(to) : ordinal(from); }
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function parts(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
    return m ? { y: +m[1], m: +m[2] - 1, d: +m[3] } : null;
  }
  function dateRange(a, b) {
    var x = parts(a), y = parts(b || a);
    if (!x) return "Dates to be announced";
    if (!y || (x.y === y.y && x.m === y.m && x.d === y.d)) return x.d + " " + MONTHS[x.m] + " " + x.y;
    if (x.y === y.y && x.m === y.m) return x.d + "–" + y.d + " " + MONTHS[x.m] + " " + x.y;
    if (x.y === y.y) return x.d + " " + MONTHS[x.m] + " – " + y.d + " " + MONTHS[y.m] + " " + x.y;
    return x.d + " " + MONTHS[x.m] + " " + x.y + " – " + y.d + " " + MONTHS[y.m] + " " + y.y;
  }
  function shortDate(iso) { var x = parts(iso); return x ? x.d + " " + MONTHS[x.m] + " " + x.y : "—"; }
  function initials(name) {
    var w = String(name || "?").replace(/[^A-Za-z0-9 ]/g, " ").trim().split(/\s+/);
    return ((w[0] || "?").charAt(0) + (w[1] ? w[1].charAt(0) : "")).toUpperCase();
  }
  /* Images only ever come from the site's own image store. */
  function safeImg(url) { return typeof url === "string" && (/^\/api\/logo\?h=[a-f0-9]{16,64}$/.test(url) || /^\/assets\/img\/[a-z0-9._-]+\.(webp|png|jpe?g|svg)$/i.test(url)) ? url : null; }
  function logo(url, name, cls) {
    var u = safeImg(url);
    return u
      ? '<img class="hub-logo ' + (cls || "") + '" src="' + u + '" alt="" loading="lazy" decoding="async">'
      : '<span class="hub-logo hub-logo--blank ' + (cls || "") + '" aria-hidden="true">' + esc(initials(name)) + "</span>";
  }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : (many || one + "s")); }
  function social(key) { return (SITE.socials || []).filter(function (s) { return s.key === key; })[0] || null; }

  /* --------------------------------------------------------------- data */
  var state = { index: null, docs: {}, status: "loading", model: null };

  function getJSON(url) {
    return fetch(url, { cache: "no-store" }).then(function (r) {
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    });
  }

  function loadAll(first) {
    return getJSON("/api/site").then(function (index) {
      if (!index || !Array.isArray(index.events)) { state.status = "empty"; state.index = null; return; }
      state.index = index;
      /* Fetch events we don't have yet, or whose summary says they changed. */
      var need = index.events.filter(function (s) {
        var d = state.docs[s.id];
        return !d || d.event.updatedAt !== s.updatedAt || s.phase === "live";
      });
      return Promise.all(need.map(function (s) {
        return getJSON("/api/event?id=" + encodeURIComponent(s.id)).then(function (d) { if (d && d.event) state.docs[s.id] = d; }).catch(function () {});
      })).then(function () { state.status = "ok"; });
    }).catch(function () {
      if (first || !state.model) state.status = "offline";
    }).then(function () {
      state.model = buildModel();
    });
  }

  /* Alternate IDs from config: { "Main": ["alt"] } -> slug lookup */
  function aliasMap(cfg) {
    var map = {};
    Object.keys(cfg || {}).forEach(function (main) {
      var key = slugify(main);
      map[key] = { key: key, name: main };
      (cfg[main] || []).forEach(function (alt) { map[slugify(alt)] = { key: key, name: main, alt: alt }; });
    });
    return map;
  }

  function seriesFor(text) {
    var t = String(text || "").toLowerCase().trim();
    var list = HUB.series || [];
    for (var i = 0; i < list.length; i++) {
      var words = list[i].match || [];
      for (var j = 0; j < words.length; j++) {
        var w = String(words[j]);
        /* "/…/" is a pattern, e.g. /^mecs (apac|eu|middle east) [ivx]+$/ */
        if (w.length > 2 && w.charAt(0) === "/" && w.charAt(w.length - 1) === "/") { if (new RegExp(w.slice(1, -1), "i").test(t)) return list[i].key; }
        else if (t.indexOf(w.toLowerCase()) > -1) return list[i].key;
      }
    }
    return "other";
  }

  function realMatches(doc) {
    var out = [];
    (doc.stages || []).forEach(function (st) {
      (st.rounds || []).forEach(function (r) {
        (r.matches || []).forEach(function (m) { if (!m.bye && !m.notNeeded) out.push(m); });
      });
    });
    return out;
  }
  function isLive(m, doc) { return !m.decided && (m.status === "live" || m.status === "paused" || m.id === doc.liveMatchId); }
  function score(m, side) {
    var v = side === "a" ? (m.scoreA != null ? m.scoreA : m.seriesA) : (m.scoreB != null ? m.scoreB : m.seriesB);
    return v == null ? "" : v;
  }

  /* Final standings of an event: the last stage's placements, then teams knocked
     out in earlier stages (sharing the places below). */
  function finalStandings(doc) {
    var stages = (doc.stages || []).slice().sort(function (a, b) { return a.orderIdx - b.orderIdx; });
    var placed = {}, rows = [], offset = 0;
    for (var i = stages.length - 1; i >= 0; i--) {
      var st = stages[i], list = (st.placements || []).filter(function (p) { return p.team && !placed[p.team.id]; });
      if (!list.length) continue;
      var isLast = !rows.length;
      if (!isLast) list = list.filter(function (p) { return p.status !== "advanced" && p.status !== "qualified"; });
      list.sort(function (a, b) { return a.rank - b.rank; });
      if (isLast) {
        /* shared places, e.g. 5th–6th */
        var counts = {};
        list.forEach(function (p) { counts[p.sharedRank] = (counts[p.sharedRank] || 0) + 1; });
        list.forEach(function (p) {
          rows.push({ team: p.team, from: p.sharedRank, to: p.sharedRank + counts[p.sharedRank] - 1, status: p.status, stage: st.name, final: true });
          placed[p.team.id] = true;
        });
        offset = list.length;
      } else if (list.length) {
        list.forEach(function (p) {
          rows.push({ team: p.team, from: offset + 1, to: offset + list.length, status: "eliminated", stage: st.name });
          placed[p.team.id] = true;
        });
        offset += list.length;
      }
    }
    return rows;
  }

  function buildModel() {
    var index = state.index;
    var model = { events: [], byUrl: {}, bySlug: {}, series: [], seriesMap: {}, teams: {}, players: {}, matches: {}, org: index ? index.org : null };
    (HUB.series || []).forEach(function (s) {
      var o = { key: s.key, name: s.name, about: s.about || "", short: s.short || s.about || "", page: s.page || "", facts: s.facts || [], events: [] };
      model.series.push(o); model.seriesMap[s.key] = o;
    });
    if (!index) return model;

    var teamAlias = aliasMap(HUB.teams), playerAlias = aliasMap(HUB.players);
    var usedPaths = {};
    model.visibility = index.visibility || { enabled: false, minTournaments: 1 };
    model.playerKeyOf = {};

    /* Who is who across tournaments. The tool sends each player/team's permanent profile
       (profileId + current name); older data without one falls back to matching names
       (plus the alternate names in config.js). Returns the page address (key) and, for a
       profile, the name to show. */
    var profileKeys = { team: {}, player: {} }, usedKeys = { team: {}, player: {} };
    function identity(kind, profileId, profileName, eventName) {
      if (profileId) {
        if (profileKeys[kind][profileId]) return { key: profileKeys[kind][profileId], name: profileName || eventName, fixed: true };
        var base = slugify(profileName || eventName), k = base, n = 2;
        while (usedKeys[kind][k]) k = base + "-" + n++;
        usedKeys[kind][k] = true;
        profileKeys[kind][profileId] = k;
        return { key: k, name: profileName || eventName, fixed: true };
      }
      var al = (kind === "team" ? teamAlias : playerAlias)[slugify(eventName)];
      var key = al ? al.key : slugify(eventName);
      usedKeys[kind][key] = true;
      return { key: key, name: al ? al.name : eventName, fixed: !!al };
    }
    function addNames(x, list) { (list || []).forEach(function (n) { if (n) x.names[n] = true; }); }

    index.events.forEach(function (s) {
      var doc = state.docs[s.id];
      if (!doc) return;
      var cfg = (HUB.events || {})[s.slug] || {};
      var series = cfg.series || seriesFor(s.name + " " + s.slug);
      if (!model.seriesMap[series]) {
        var other = { key: series, name: series === "other" ? "Other Tournaments" : series, about: "", page: "", events: [] };
        model.series.push(other); model.seriesMap[series] = other;
      }
      /* short address: "mecs-regionals-eu-i" / "mecs-middle-east-i" -> "eu-i" / "middle-east-i" */
      var path = slugify(cfg.path || s.slug.replace(new RegExp("^" + series + "-"), "").replace(/^mecs-(?=.)/, ""));
      while (usedPaths[series + "/" + path]) path += "-2";
      usedPaths[series + "/" + path] = true;

      var matches = realMatches(doc);
      var standings = finalStandings(doc);
      /* Where each team went out: the round of its last lost series */
      standings.forEach(function (r) {
        var lost = null;
        matches.forEach(function (m) {
          if (!m.decided || !m.winner || m.winner === "draw") return;
          var side = m.teamA && m.teamA.id === r.team.id ? "a" : m.teamB && m.teamB.id === r.team.id ? "b" : null;
          if (side && m.winner !== side) lost = m;
        });
        r.out = r.final && r.from === 1 && s.phase === "past" ? "Champion"
          : r.final && r.from === 2 && s.phase === "past" ? "Runner-up"
          : !r.final ? r.stage /* knocked out in an earlier stage, e.g. "Group Stage" */
          : lost ? lost.roundName || lost.stageName : r.stage;
      });
      var ev = {
        id: s.id, slug: s.slug, series: series, path: path, url: BASE + "/" + series + "/" + path,
        name: cfg.name || s.name, toolName: s.name, about: cfg.about || "", watch: cfg.watch || "", docs: cfg.docs || [],
        summary: s, doc: doc, phase: s.phase, start: s.startDate || cfg.start || null, end: s.endDate || cfg.end || null,
        region: s.region, game: s.gameName || "Rocket League", logo: s.logo,
        prize: (doc.event.prizePool || "").trim(), teamCount: s.teamCount,
        champion: s.champion || null, standings: standings,
        runnerUp: (standings.filter(function (r) { return r.from === 2; })[0] || {}).team || null,
        matches: matches, liveCount: matches.filter(function (m) { return isLive(m, doc); }).length
      };
      model.events.push(ev);
      model.byUrl[series + "/" + path] = ev;
      model.bySlug[s.slug] = ev;
      model.seriesMap[series].events.push(ev);
      matches.forEach(function (m) { model.matches[m.id] = { m: m, ev: ev }; });

      /* placement lookup for this event */
      var placeOf = {};
      standings.forEach(function (r) { placeOf[r.team.id] = r; });

      /* 1v1 tournaments: every entrant is a single player, so they're players, not teams */
      var starters = function (t) { return (t.players || []).filter(function (p) { return !p.role || p.role === "starter"; }); };
      ev.solo = (doc.teams || []).length > 0 && (doc.teams || []).every(function (t) { return starters(t).length <= 1; });
      ev.soloKey = {};
      ev.lineup = {}; /* team id -> its starting players' keys (for the Elo rating) */
      /* format (1v1 / 2v2 / 3v3): the most common number of starting players */
      var nStart = {};
      (doc.teams || []).forEach(function (t) { var n = starters(t).length; if (n) nStart[n] = (nStart[n] || 0) + 1; });
      var common = Object.keys(nStart).sort(function (a, b) { return nStart[b] - nStart[a]; })[0];
      ev.format = ev.solo ? "1v1" : common ? common + "v" + common : "";
      function recordOf(t) {
        var rec = { w: 0, l: 0 };
        matches.forEach(function (m) {
          if (!m.decided || !m.winner || m.winner === "draw") return;
          var side = m.teamA && m.teamA.id === t.id ? "a" : m.teamB && m.teamB.id === t.id ? "b" : null;
          if (side) { if (m.winner === side) rec.w++; else rec.l++; }
        });
        return rec;
      }
      if (ev.solo) {
        (doc.teams || []).forEach(function (t) {
          var p = starters(t)[0] || (t.players || [])[0] || { displayName: t.name, photo: t.logo, country: t.country };
          var who = identity("player", p.profileId, p.profileName, p.displayName);
          var pkey = who.key;
          ev.soloKey[t.id] = pkey;
          ev.lineup[t.id] = [pkey];
          var P = model.players[pkey] || (model.players[pkey] = { key: pkey, name: who.name, fixed: who.fixed, names: {}, entries: [], photo: null, country: null, lastStart: "" });
          P.names[p.displayName] = true;
          addNames(P, p.aliases);
          P.entries.push({ ev: ev, teamKey: null, team: t, role: "starter", place: placeOf[t.id] || null, rec: recordOf(t) });
          if ((ev.start || "") >= P.lastStart) { P.lastStart = ev.start || ""; if (!P.fixed) P.name = p.displayName; }
          var photo = safeImg(p.photo) ? p.photo : safeImg(t.logo) ? t.logo : null;
          if (photo && !P.photo) P.photo = photo;
          if (p.country) P.country = p.country;
        });
        return;
      }

      (doc.teams || []).forEach(function (t) {
        var tw = identity("team", t.profileId, t.profileName, t.name);
        var key = tw.key;
        var T = model.teams[key] || (model.teams[key] = { key: key, name: tw.name, fixed: tw.fixed, names: {}, formerNames: [], entries: [], logo: null, lastStart: "" });
        T.names[t.name] = true;
        addNames(T, t.aliases);
        addNames(T, t.formerNames);
        if (t.formerNames && t.formerNames.length) T.formerNames = t.formerNames;
        var rec = { w: 0, l: 0 };
        matches.forEach(function (m) {
          if (!m.decided || !m.winner || m.winner === "draw") return;
          var side = m.teamA && m.teamA.id === t.id ? "a" : m.teamB && m.teamB.id === t.id ? "b" : null;
          if (!side) return;
          if (m.winner === side) rec.w++; else rec.l++;
        });
        var entry = { ev: ev, team: t, place: placeOf[t.id] || null, rec: rec, players: t.players || [] };
        ev.lineup[t.id] = [];
        T.entries.push(entry);
        if ((ev.start || "") >= T.lastStart) { T.lastStart = ev.start || ""; if (safeImg(t.logo)) T.logo = t.logo; if (!T.fixed) T.name = t.name; T.latest = entry; }
        else if (!T.logo && safeImg(t.logo)) T.logo = t.logo;

        (t.players || []).forEach(function (p) {
          var who = identity("player", p.profileId, p.profileName, p.displayName);
          var pkey = who.key;
          var P = model.players[pkey] || (model.players[pkey] = { key: pkey, name: who.name, fixed: who.fixed, names: {}, entries: [], photo: null, country: null, lastStart: "" });
          P.names[p.displayName] = true;
          addNames(P, p.aliases);
          P.entries.push({ ev: ev, teamKey: key, team: t, role: p.role, dnp: !!p.dnp, place: placeOf[t.id] || null });
          model.playerKeyOf[p.id] = pkey;
          if ((!p.role || p.role === "starter") && ev.lineup[t.id].indexOf(pkey) < 0) ev.lineup[t.id].push(pkey);
          if ((ev.start || "") >= P.lastStart) { P.lastStart = ev.start || ""; if (!P.fixed) P.name = p.displayName; }
          /* most recent team, even if their latest event was a 1v1 */
          if ((ev.start || "") >= (P.lastTeamStart || "")) { P.lastTeamStart = ev.start || ""; P.latestTeam = { key: key, team: t }; }
          if (safeImg(p.photo) && (!P.photo || (ev.start || "") >= P.lastStart)) P.photo = p.photo;
          if (p.country) P.country = p.country;
        });
      });
    });

    /* Past tournaments that aren't in the tool (config: hub.archive). One hides itself
       as soon as the tool publishes the same tournament (same address, series + path,
       or series + start date), so it never shows twice. */
    (HUB.archive || []).forEach(function (a) {
      var series = a.series || seriesFor(a.name);
      var path = slugify(a.path || a.slug || a.name);
      var dup = model.bySlug[a.slug] || model.byUrl[series + "/" + path] ||
        model.events.some(function (e) { return e.series === series && a.start && e.start === a.start; });
      if (dup) return;
      if (!model.seriesMap[series]) {
        var o = { key: series, name: series === "other" ? "Other Tournaments" : series, about: "", page: "", events: [] };
        model.series.push(o); model.seriesMap[series] = o;
      }
      while (model.byUrl[series + "/" + path]) path += "-2";
      var ev = {
        id: "archive-" + path, slug: a.slug || path, series: series, path: path, url: BASE + "/" + series + "/" + path,
        name: a.name, about: a.about || "", watch: a.watch || "", docs: a.docs || [], archive: true, formatText: a.format || "",
        format: (/\b(\d)v\1\b/i.exec(a.format || "") || [""])[0].toLowerCase(),
        summary: {}, phase: "past", start: a.start || null, end: a.end || null, region: a.region || "", game: a.game || "Rocket League",
        logo: a.logo || null, prize: a.prize || "", teamCount: a.teams || "", matches: [], liveCount: 0,
        doc: { event: { about: "", description: "" }, stages: [], teams: [], labels: {}, timesIn: "" }
      };
      var outs = ["Champion", "Runner-up", "3rd place"];
      ev.standings = (a.podium || []).map(function (name, i) {
        return { team: { id: "arc-" + path + "-" + i, name: name, shortName: name, logo: null }, from: i + 1, to: i + 1, final: true, out: outs[i] || ordinal(i + 1) };
      });
      ev.doc.teams = ev.standings.map(function (r) { return r.team; });
      ev.champion = ev.standings[0] ? ev.standings[0].team : null;
      ev.runnerUp = ev.standings[1] ? ev.standings[1].team : null;
      model.events.push(ev); model.byUrl[series + "/" + path] = ev; model.bySlug[ev.slug] = ev;
      model.seriesMap[series].events.push(ev);
      ev.standings.forEach(function (r) {
        var ta = teamAlias[slugify(r.team.name)];
        var key = ta ? ta.key : slugify(r.team.name);
        var T = model.teams[key] || (model.teams[key] = { key: key, name: ta ? ta.name : r.team.name, names: {}, entries: [], logo: null, lastStart: "" });
        T.names[r.team.name] = true;
        T.entries.push({ ev: ev, team: r.team, place: r, rec: { w: 0, l: 0 }, players: [] });
        if (!T.latest) T.latest = T.entries[T.entries.length - 1];
      });
    });

    var phaseOrder = { live: 0, upcoming: 1, past: 2 };
    function byDate(a, b) {
      return (phaseOrder[a.phase] - phaseOrder[b.phase]) || String(b.start || "9999").localeCompare(String(a.start || "9999"));
    }
    model.events.sort(byDate);
    model.series.forEach(function (s) { s.events.sort(byDate); });
    model.series = model.series.filter(function (s) { return s.events.length || (HUB.series || []).some(function (x) { return x.key === s.key; }); });
    Object.keys(model.teams).forEach(function (k) { model.teams[k].entries.sort(function (a, b) { return String(b.ev.start || "").localeCompare(String(a.ev.start || "")); }); });
    Object.keys(model.players).forEach(function (k) { model.players[k].entries.sort(function (a, b) { return String(b.ev.start || "").localeCompare(String(a.ev.start || "")); }); });
    return model;
  }

  /* ------------------------------------------------------------ rankings
     Points from finished tournaments only (config: SITE.hub.rankings).
     Teams: the team's placement points. Players: starters get the team's
     points, substitutes a share (none if marked "did not play" in the tool),
     coaches/managers none. 1v1 results count for players only. */
  var RK = HUB.rankings || {};
  function rangeTable(obj) { /* { "5-6": 25, "17+": 2 } -> [[5, 25], [17, 2]] */
    return Object.keys(obj || {}).map(function (k) { return [parseInt(k, 10), Number(obj[k])]; })
      .filter(function (r) { return r[0] > 0 && !isNaN(r[1]); }).sort(function (a, b) { return a[0] - b[0]; });
  }
  var PTS = rangeTable(RK.points || { "1": 100, "2": 70, "3": 50, "4": 40, "5-6": 25, "7-8": 15, "9-12": 10, "13-16": 5, "17+": 2 });
  var BIG = rangeTable(RK.bigEvents || { "9-16": 1.5, "17+": 2 });
  var SUB = RK.substitute != null ? Number(RK.substitute) : 0.5;
  var BOARDS = (RK.boards && RK.boards.length ? RK.boards : [{ key: "overall", name: "Overall", about: "Every Mathatised tournament." }]);
  var WINDOWS = (RK.windows && RK.windows.length ? RK.windows : [0]).map(Number);
  var DEF_MONTHS = Number(RK.months) || 0;
  var AWARDS_ON = !!(RK.awards && RK.awards.show);
  if (WINDOWS.indexOf(DEF_MONTHS) < 0) WINDOWS.unshift(DEF_MONTHS);

  function lookup(table, n, dflt) { var v = dflt; table.forEach(function (r) { if (n >= r[0]) v = r[1]; }); return v; }
  function placePoints(from) { return lookup(PTS, from, 0); }
  function sizeFactor(ev) { return lookup(BIG, Number(ev.teamCount) || 0, 1); }
  function fmtPts(n) { var r = Math.round(n * 10) / 10; return r % 1 ? r.toFixed(1) : String(r); }
  function evDate(ev) { return String(ev.end || ev.start || ""); }
  function shareOf(e, kind) {
    if (kind === "teams" || !e.teamKey) return 1;           /* a team, or a 1v1 entrant */
    if (!e.role || e.role === "starter") return 1;
    if (e.role === "substitute") return e.dnp ? 0 : SUB;
    return 0;                                                /* coach, manager */
  }
  function boardOf(key) { return BOARDS.filter(function (b) { return b.key === key; })[0] || null; }
  function inBoard(ev, b) {
    return (!b.series || !b.series.length || b.series.indexOf(ev.series) > -1) && (!b.format || ev.format === b.format);
  }
  function windowCut(months) {
    if (!months) return "";
    var d = new Date(); d.setMonth(d.getMonth() - months);
    return d.toISOString().slice(0, 10);
  }
  function boardEvents(model, b, months) {
    var cut = windowCut(months);
    return model.events.filter(function (ev) { return ev.phase === "past" && inBoard(ev, b) && (!cut || (evDate(ev) && evDate(ev) >= cut)); });
  }
  function cmpRows(a, b) {
    return Math.round(b.pts * 10) - Math.round(a.pts * 10) || b.titles - a.titles || (a.best || 999) - (b.best || 999) || b.last.localeCompare(a.last);
  }
  function computeRanking(model, kind, events) {
    var inSet = {}; events.forEach(function (e) { inSet[e.id] = true; });
    var src = kind === "teams" ? model.teams : model.players, rows = [];
    Object.keys(src).forEach(function (k) {
      var x = src[k], r = { x: x, key: x.key, name: x.name, pts: 0, events: 0, titles: 0, best: 0, placeSum: 0, placed: 0, last: "", results: [] };
      x.entries.forEach(function (e) {
        if (!inSet[e.ev.id] || (kind === "teams" && e.ev.solo)) return;
        var share = shareOf(e, kind);
        if (!share) return;
        var P = entryPts(model, e, share), pts = P.pts;
        r.pts += pts; r.events++;
        if (e.place) {
          if (e.place.final && e.place.from === 1) r.titles++;
          if (!r.best || e.place.from < r.best) r.best = e.place.from;
          r.placeSum += e.place.from; r.placed++;
        }
        if (pts > 0 && evDate(e.ev) > r.last) r.last = evDate(e.ev);
        r.results.push({ ev: e.ev, place: e.place, pts: pts, base: P.base, factor: P.factor, bonus: P.bonus, share: share, role: e.role });
      });
      if (!r.events) return;
      r.avg = r.placed ? r.placeSum / r.placed : 999;
      r.results.sort(function (a, b) { return evDate(b.ev).localeCompare(evDate(a.ev)); });
      rows.push(r);
    });
    rows.sort(function (a, b) { return cmpRows(a, b) || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }); });
    rows.forEach(function (r, i) { var p = rows[i - 1]; r.rank = p && !cmpRows(p, r) ? p.rank : i + 1; });
    return rows;
  }
  /* Rank before the most recent tournament in the table, for the up/down arrows. */
  function previousRanks(model, kind, events) {
    if (events.length < 3) return null;
    var latest = events.slice().sort(function (a, b) { return evDate(b).localeCompare(evDate(a)); })[0];
    var map = {};
    computeRanking(model, kind, events.filter(function (e) { return e !== latest; })).forEach(function (r) { map[r.key] = r.rank; });
    return { map: map, ev: latest };
  }
  /* All-time overall row for a player/team page */
  function overallRow(model, kind, key) {
    model._rank = model._rank || {};
    if (!model._rank[kind]) {
      var map = {}, rows = computeRanking(model, kind, boardEvents(model, BOARDS[0], DEF_MONTHS));
      rows.forEach(function (r) { map[r.key] = r; });
      model._rank[kind] = { map: map, total: rows.length };
    }
    return model._rank[kind].map[key] ? { row: model._rank[kind].map[key], total: model._rank[kind].total } : null;
  }

  /* ------------------------------------------------------------ Elo rating
     One rating per format (1v1 / 2v2 / 3v3), worked out by replaying every
     series of every finished tournament in date order (config: rankings.rating).
     Players carry the rating; a team's rating is the average of its starting
     players'. Substitutes don't play in every series, so their rating stays as
     it is. Forfeits count like any other win. */
  function num(v, d) { return v == null || v === "" || isNaN(Number(v)) ? d : Number(v); }
  var EL = RK.rating || {}, EF = EL.field || {};
  var R0 = num(EL.start, 1000), EK = num(EL.k, 32), EK_NEW = num(EL.newK, 48), E_NEWN = num(EL.newSeries, 5);
  var F_SCALE = num(EF.scale, 400) || 400, F_MIN = num(EF.min, 0.75), F_MAX = num(EF.max, 1.5);
  var UPSET = num(EL.upset, 10), RATING_ON = EL.show !== false, ELO_POINTS = RATING_ON && EL.points !== false;
  var FORMAT_ORDER = ["1v1", "2v2", "3v3", "4v4"];
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function winChance(ra, rb) { return 1 / (1 + Math.pow(10, (rb - ra) / 400)); }
  /* An event's series in play order: stage by stage, then bracket series number
     (or round by round in groups). */
  function playOrder(ev) {
    var at = {};
    (ev.doc.stages || []).forEach(function (st) {
      (st.rounds || []).forEach(function (r, ri) {
        (r.matches || []).forEach(function (m, mi) { at[m.id] = [Number(st.orderIdx) || 0, m.seriesNo != null ? Number(m.seriesNo) : (ri + 1) * 1000 + mi]; });
      });
    });
    return ev.matches.slice().sort(function (a, b) { var x = at[a.id] || [0, 0], y = at[b.id] || [0, 0]; return x[0] - y[0] || x[1] - y[1]; });
  }
  function ratingOf(model) {
    if (model._elo) return model._elo;
    var out = model._elo = { fmt: {}, ev: {} };
    if (!RATING_ON) return out;
    model.events.filter(function (ev) { return ev.phase === "past" && !ev.archive && ev.lineup && /^\dv\d$/.test(ev.format || ""); })
      .sort(function (a, b) { return String(a.start || evDate(a)).localeCompare(String(b.start || evDate(b))) || evDate(a).localeCompare(evDate(b)) || String(a.id).localeCompare(String(b.id)); })
      .forEach(function (ev) {
        var F = has(out.fmt, ev.format) ? out.fmt[ev.format] : (out.fmt[ev.format] = { players: {}, series: 0 });
        var lineup = ev.lineup;
        var pl = function (k) { return has(F.players, k) ? F.players[k] : (F.players[k] = { key: k, r: R0, n: 0, w: 0, l: 0, d: 0, peak: null, hist: [], last: "" }); };
        var teamR = function (id) {
          var ks = lineup[id] || [], s = 0;
          if (!ks.length) return null;
          ks.forEach(function (k) { s += pl(k).r; });
          return s / ks.length;
        };
        /* field strength: every team's rating going into the event */
        var before = {}, sum = 0, cnt = 0;
        Object.keys(lineup).forEach(function (id) { var r = teamR(id); if (r != null) { before[id] = r; sum += r; cnt++; } });
        var field = cnt ? sum / cnt : R0;
        var E = out.ev[ev.id] = { format: ev.format, field: field, factor: Math.min(F_MAX, Math.max(F_MIN, 1 + (field - R0) / F_SCALE)), before: before, after: {}, bonus: {}, rec: {}, series: 0 };
        var start = {};
        playOrder(ev).forEach(function (m) {
          if (!m.decided || !m.winner || !m.teamA || !m.teamB) return;
          var A = lineup[m.teamA.id], B = lineup[m.teamB.id];
          if (!A || !A.length || !B || !B.length) return;
          var ra = teamR(m.teamA.id), rb = teamR(m.teamB.id), ea = winChance(ra, rb);
          var sa = m.winner === "a" ? 1 : m.winner === "b" ? 0 : 0.5;
          [[A, sa, ea, m.teamA.id], [B, 1 - sa, 1 - ea, m.teamB.id]].forEach(function (s) {
            var rec = E.rec[s[3]] || (E.rec[s[3]] = { w: 0, l: 0, d: 0 });
            if (s[1] === 1) rec.w++; else if (s[1] === 0) rec.l++; else rec.d++;
            s[0].forEach(function (k) {
              var p = pl(k);
              if (!has(start, k)) start[k] = p.r;
              p.r += (p.n < E_NEWN ? EK_NEW : EK) * (s[1] - s[2]);
              p.n++;
              if (s[1] === 1) p.w++; else if (s[1] === 0) p.l++; else p.d++;
            });
            /* upset bonus: the bigger the underdog, the bigger the bonus */
            if (s[1] === 1) E.bonus[s[3]] = (E.bonus[s[3]] || 0) + UPSET * (1 - s[2]);
          });
          E.series++; F.series++;
        });
        Object.keys(start).forEach(function (k) {
          var p = pl(k);
          p.hist.push({ ev: ev, from: start[k], r: p.r });
          p.last = evDate(ev);
          if (p.peak == null || p.r > p.peak) p.peak = p.r;
        });
        Object.keys(lineup).forEach(function (id) { var r = teamR(id); if (r != null) E.after[id] = r; });
      });
    return out;
  }
  function ratedFormats(model) {
    var F = ratingOf(model).fmt;
    return Object.keys(F).filter(function (f) { return F[f].series > 0; }).sort(function (a, b) {
      var x = FORMAT_ORDER.indexOf(a), y = FORMAT_ORDER.indexOf(b);
      return (x < 0 ? 99 : x) - (y < 0 ? 99 : y) || a.localeCompare(b);
    });
  }
  function sortRated(rows) {
    rows.sort(function (a, b) { return Math.round(b.r) - Math.round(a.r) || b.n - a.n || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }); });
    rows.forEach(function (r, i) { var p = rows[i - 1]; r.rank = p && Math.round(p.r) === Math.round(r.r) ? p.rank : i + 1; });
    return rows;
  }
  /* Rating table for one format. A team's rating is where it stood after its
     latest tournament in that format. */
  function ratingRows(model, kind, f) {
    model._rate = model._rate || {};
    var ck = kind + "|" + f;
    if (model._rate[ck]) return model._rate[ck];
    var R = ratingOf(model), F = has(R.fmt, f) ? R.fmt[f] : null, rows = [];
    if (F && kind === "players") {
      Object.keys(F.players).forEach(function (k) {
        var p = F.players[k], P = has(model.players, k) ? model.players[k] : null;
        if (!p.n || !P) return;
        rows.push({ x: P, key: k, name: P.name, r: p.r, n: p.n, w: p.w, l: p.l, d: p.d, peak: p.peak, last: p.last, hist: p.hist });
      });
    } else if (F) {
      Object.keys(model.teams).forEach(function (k) {
        var T = model.teams[k], row = { x: T, key: k, name: T.name, r: R0, n: 0, w: 0, l: 0, d: 0, peak: null, last: "", hist: [] };
        T.entries.slice().reverse().forEach(function (e) { /* oldest first */
          var E = R.ev[e.ev.id], rec = E && E.format === f && !e.ev.solo ? E.rec[e.team.id] : null;
          if (!rec || E.after[e.team.id] == null) return;
          row.w += rec.w; row.l += rec.l; row.d += rec.d; row.n += rec.w + rec.l + rec.d;
          row.hist.push({ ev: e.ev, from: E.before[e.team.id], r: E.after[e.team.id] });
          row.r = E.after[e.team.id]; row.last = evDate(e.ev);
          if (row.peak == null || row.r > row.peak) row.peak = row.r;
        });
        if (row.n) rows.push(row);
      });
    }
    sortRated(rows);
    rows.byKey = {};
    rows.forEach(function (r) { rows.byKey[r.key] = r; });
    return (model._rate[ck] = rows);
  }
  /* Ranking points of one result: (place points × size × field strength + upset bonus) × share */
  function entryPts(model, e, share) {
    var base = e.place ? placePoints(e.place.from) * sizeFactor(e.ev) : 0;
    var E = ELO_POINTS ? ratingOf(model).ev[e.ev.id] : null;
    var f = E ? E.factor : 1, bonus = E && e.team ? E.bonus[e.team.id] || 0 : 0;
    return { pts: (base * f + bonus) * share, base: base * share, factor: f, bonus: bonus * share };
  }
  function fmtRating(r) { return String(Math.round(r)); }
  function fmtDelta(d) { var n = Math.round(d); return n > 0 ? "+" + n : n < 0 ? "−" + Math.abs(n) : "±0"; }

  function rankHref(board, kind, months) {
    return BASE + "/rankings/" + board + "/" + kind + (months !== DEF_MONTHS ? "?months=" + months : "");
  }
  function monthsParam() {
    var m = /[?&]months=(\d+)/.exec(location.search);
    var n = m ? Number(m[1]) : DEF_MONTHS;
    return WINDOWS.indexOf(n) > -1 ? n : DEF_MONTHS;
  }
  function windowLabel(m) { return m ? "Last " + m + " months" : "All time"; }
  function seg(label, items, active) {
    return '<div class="hub-seg" role="group" aria-label="' + esc(label) + '">' + items.map(function (it) {
      var on = it[0] === active;
      return '<a href="' + it[2] + '"' + (on ? ' aria-current="true" class="is-active"' : "") + ">" + esc(it[1]) + "</a>";
    }).join("") + "</div>";
  }
  function rankTabs(active, months) {
    var tabs = BOARDS.map(function (b) { return [b.key, b.name, rankHref(b.key, "players", months)]; });
    if (RATING_ON) tabs.push(["rating", "Elo rating", BASE + "/rankings/rating"]);
    if (AWARDS_ON) tabs.push(["awards", "Monthly awards", BASE + "/rankings/awards"]);
    return '<div class="hub-tabbar"><div class="container"><nav class="hub-tabs" aria-label="Rankings"><ul>' + tabs.map(function (t) {
      var on = t[0] === active;
      return '<li><a href="' + t[2] + '"' + (on ? ' aria-current="page" class="is-active"' : "") + ">" + esc(t[1]) + "</a></li>";
    }).join("") + "</ul></nav></div></div>";
  }
  function whoLink(model, kind, r, cls) {
    var x = r.x, isTeam = kind === "teams";
    var inner = logo(isTeam ? x.logo : x.photo, x.name, "hub-logo--sm" + (isTeam ? "" : " hub-avatar")) + '<span class="hub-team-name">' + esc(x.name) + "</span>";
    return isPublic(model, x) ? '<a class="hub-team ' + (cls || "") + '" href="' + BASE + "/" + kind + "/" + esc(x.key) + '">' + inner + "</a>" : '<span class="hub-team ' + (cls || "") + '">' + inner + "</span>";
  }
  function formChip(res) {
    var p = res.place, from = p ? p.from : 0;
    var label = !p ? "–" : p.to > p.from ? p.from + "–" + p.to : ordinal(p.from);
    var tip = res.ev.name + " · " + (p ? rankLabel(p.from, p.to) : "no placement") + " · " + fmtPts(res.pts) + " pts" + (res.share < 1 ? " (substitute)" : "") + ptsBreakdown(res);
    return '<a class="hub-form' + (p && p.final && from <= 3 ? " hub-form--" + from : "") + (res.share < 1 ? " hub-form--sub" : "") + '" href="' + res.ev.url + '" title="' + esc(tip) + '">' + esc(label) + "</a>";
  }
  /* " = 100 place × 1.12 field strength + 6.3 upset bonus" */
  function ptsBreakdown(res) {
    var f = res.factor || 1, b = res.bonus || 0;
    if (Math.abs(f - 1) < 0.005 && b < 0.05) return "";
    return " = " + fmtPts(res.base) + " for the place" + (Math.abs(f - 1) >= 0.005 ? " × " + f.toFixed(2) + " field strength" : "") + (b >= 0.05 ? " + " + fmtPts(b) + " upset bonus" : "");
  }
  function moveCell(prev, r) {
    if (!prev) return "";
    var was = prev.map[r.key];
    if (was == null) return r.results[0] && r.results[0].ev === prev.ev ? '<span class="hub-mv hub-mv--new">New</span>' : "";
    var d = was - r.rank;
    if (!d) return '<span class="hub-mv" aria-label="No change">–</span>';
    return '<span class="hub-mv hub-mv--' + (d > 0 ? "up" : "down") + '" aria-label="' + (d > 0 ? "Up " : "Down ") + Math.abs(d) + '">' + (d > 0 ? "▲" : "▼") + Math.abs(d) + "</span>";
  }
  function rankTable(model, kind, rows, prev, opts) {
    opts = opts || {};
    if (!rows.length) return "";
    var isTeam = kind === "teams";
    return '<div class="hub-table-wrap"><table class="hub-table hub-table--rank"><thead><tr><th scope="col" class="num">#</th>' + (prev ? '<th scope="col" class="hub-col-opt"><span class="sr-only">Change</span></th>' : "") +
      '<th scope="col">' + (isTeam ? "Team" : "Player") + '</th><th scope="col" class="num">Points</th><th scope="col" class="num hub-col-opt">Events</th><th scope="col" class="num">Titles</th><th scope="col" class="hub-col-opt">Best</th><th scope="col" class="hub-col-form">Recent results</th></tr></thead><tbody>' +
      rows.slice(0, opts.limit || rows.length).map(function (r) {
        var sub = !isTeam && r.x.latestTeam ? '<span class="hub-rank-sub">' + esc(r.x.latestTeam.team.name) + "</span>" : "";
        return '<tr class="' + (r.rank <= 3 ? "hub-rank-top hub-rank-top--" + r.rank : "") + '"><td class="num hub-rank-n">' + r.rank + "</td>" + (prev ? '<td class="hub-col-opt">' + moveCell(prev, r) + "</td>" : "") +
          '<th scope="row">' + whoLink(model, kind, r) + sub + '</th><td class="num hub-rank-pts">' + fmtPts(r.pts) + '</td><td class="num hub-col-opt">' + r.events + '</td><td class="num">' + (r.titles ? icon("trophy") + " " + r.titles : '<span class="hub-muted">0</span>') +
          '</td><td class="hub-col-opt">' + (r.best ? esc(ordinal(r.best)) : "—") + '</td><td class="hub-col-form">' + r.results.slice(0, 5).map(formChip).join("") + "</td></tr>";
      }).join("") + "</tbody></table></div>";
  }
  function rulesBox() {
    var spans = PTS.map(function (r, i) {
      var next = PTS[i + 1], label = next ? (next[0] - 1 > r[0] ? ordinal(r[0]) + "–" + ordinal(next[0] - 1) : ordinal(r[0])) : ordinal(r[0]) + " and below";
      return "<li><span>" + esc(label) + "</span><b>" + fmtPts(r[1]) + "</b></li>";
    }).join("");
    var big = BIG.map(function (r, i) { var next = BIG[i + 1]; return (next ? r[0] + "–" + (next[0] - 1) : r[0] + "+") + " teams: ×" + fmtPts(r[1]); }).join(" · ");
    return '<section class="hub-section hub-rules" aria-labelledby="hub-rules"><h2 id="hub-rules">How the points work</h2><div class="hub-rules-grid">' +
      '<div><h3>Points for each place</h3><ul class="hub-pts">' + spans + "</ul></div>" +
      "<div><h3>The rules</h3><ul class=\"hub-rule-list\">" +
      "<li>Only finished tournaments count. Results come straight from the tournament tool.</li>" +
      (big ? "<li>Bigger tournaments are worth more. " + esc(big) + ". Up to " + (BIG[0][0] - 1) + " teams: normal points.</li>" : "") +
      (ELO_POINTS ? "<li>Stronger fields are worth more. The place points are multiplied by the field strength: ×1 for an average field, up to ×" + fmtPts(F_MAX) + " for the strongest and down to ×" + fmtPts(F_MIN) + " for the weakest. It's based on the teams' <a href=\"" + BASE + "/rankings/rating\">Elo ratings</a> going into the tournament.</li>" +
        "<li>Every series win adds an upset bonus of up to " + fmtPts(UPSET) + " points: about " + fmtPts(UPSET / 2) + " for beating an equal team, close to " + fmtPts(UPSET) + " for beating a much stronger one, and almost nothing for beating a much weaker one. Forfeit wins count too.</li>" : "") +
      "<li>Every starting player gets their team's points. Substitutes get " + (SUB === 0.5 ? "half" : Math.round(SUB * 100) + "%") + ", or nothing if marked as \"did not play\".</li>" +
      "<li>1v1 results count for players only.</li>" +
      "<li>Equal points: more titles first, then the better best finish, then whoever scored more recently.</li>" +
      "</ul></div></div></section>";
  }

  function pageRankings(model, b, kind, months) {
    var soloOnly = b.format === "1v1";
    if (soloOnly) kind = "players";
    setTitle(b.name + " rankings", "Mathatised Esports " + b.name + " rankings for " + kind + ": points from every finished tournament.");
    var events = boardEvents(model, b, months);
    var rows = computeRanking(model, kind, events);
    var prev = previousRanks(model, kind, events);
    var pending = model.events.filter(function (e) { return e.phase !== "past" && inBoard(e, b); });
    var html = subnav("rankings") + head({ crumbs: [{ label: "Rankings", href: BASE + "/rankings" }, { label: b.name }], eyebrow: "Rankings", title: b.name + " rankings", lead: esc(b.about || "") }) + rankTabs(b.key, months);
    html += '<div class="container hub-body"><div class="hub-filters hub-rank-controls">' +
      (soloOnly ? "" : seg("Players or teams", [["players", "Players", rankHref(b.key, "players", months)], ["teams", "Teams", rankHref(b.key, "teams", months)]], kind)) +
      (WINDOWS.length > 1 ? seg("Time window", WINDOWS.map(function (m) { return [m, windowLabel(m), rankHref(b.key, kind, m)]; }), months) : "") +
      '<span class="hub-muted hub-small">' + esc(plural(events.length, "tournament")) + (months ? " in the last " + months + " months" : "") + "</span></div>";
    if (pending.length) html += '<p class="hub-note">' + icon("clock") + "<span>" + pending.map(function (e) { return '<a href="' + e.url + '">' + esc(e.name) + "</a>"; }).join(", ") +
      (pending.length === 1 ? " is" : " are") + (pending.some(function (e) { return e.phase === "live"; }) ? " being played now" : " coming up") + ". Points are added as soon as " + (pending.length === 1 ? "it finishes" : "each one finishes") + ".</span></p>";
    html += rows.length ? rankTable(model, kind, rows, prev) : '<p class="hub-empty">No finished tournaments here yet' + (months ? " in this time window" : "") + ".</p>";
    if (prev && rows.length) html += '<p class="hub-muted hub-small hub-rank-foot">Arrows show the change since before ' + esc(prev.ev.name) + ". Hover over a result to see its points.</p>";
    html += rulesBox() + "</div>";
    return html;
  }

  /* Elo rating table: /hub/rankings/rating/<format>/<players|teams> */
  function ratingHref(f, kind) { return BASE + "/rankings/rating/" + f + "/" + kind; }
  function ratingRules() {
    return '<section class="hub-section hub-rules" aria-labelledby="hub-rate-rules"><h2 id="hub-rate-rules">How the rating works</h2><div class="hub-rules-grid hub-rules-grid--one"><ul class="hub-rule-list">' +
      "<li>The Elo rating measures skill from who you beat and who you lose to, series by series. Every player starts at " + R0 + ".</li>" +
      "<li>Winning a series raises your rating and losing lowers it. Beating a stronger opponent gains more than beating a weaker one, and losing to a weaker opponent costs more.</li>" +
      "<li>Each format has its own rating: 1v1, 2v2 and 3v3 are rated separately.</li>" +
      "<li>A team's rating is the average of its starting players' ratings. Substitutes keep their rating, because we can't tell which series they played.</li>" +
      "<li>A rating marked <span class=\"hub-prov\">new</span> is based on fewer than " + E_NEWN + " series, so it moves faster while it settles.</li>" +
      "<li>Forfeit wins count like any other win. Only finished tournaments count.</li>" +
      (ELO_POINTS ? '<li>The ratings also feed the <a href="' + BASE + '/rankings">ranking points</a>: tournaments with a stronger field are worth more, and upsets earn bonus points.</li>' : "") +
      "</ul></div></section>";
  }
  function pageRating(model, f, kind) {
    var fmts = ratedFormats(model);
    if (!f) f = fmts.slice().sort(function (a, b) { return ratingOf(model).fmt[b].series - ratingOf(model).fmt[a].series; })[0] || "3v3";
    var solo = f === "1v1";
    if (solo) kind = "players";
    setTitle(f + " Elo rating", "Mathatised Esports " + f + " Elo rating for " + kind + ": a skill rating from every series played.");
    var rows = ratingRows(model, kind, f), isTeam = kind === "teams";
    var F = ratingOf(model).fmt[f];
    var html = subnav("rankings") + head({ crumbs: [{ label: "Rankings", href: BASE + "/rankings" }, { label: "Elo rating" }], eyebrow: "Rankings", title: "Elo rating",
      lead: "A skill rating from every series played at Mathatised tournaments. Win and it goes up, lose and it goes down, by more or less depending on how strong the opponent was." }) + rankTabs("rating", DEF_MONTHS);
    html += '<div class="container hub-body"><div class="hub-filters hub-rank-controls">' +
      (fmts.length ? seg("Format", fmts.map(function (x) { return [x, x, ratingHref(x, x === "1v1" ? "players" : kind)]; }), f) : "") +
      (solo ? "" : seg("Players or teams", [["players", "Players", ratingHref(f, "players")], ["teams", "Teams", ratingHref(f, "teams")]], kind)) +
      (F ? '<span class="hub-muted hub-small">' + esc(plural(F.series, "series", "series")) + " rated</span>" : "") + "</div>";
    html += rows.length ? '<div class="hub-table-wrap"><table class="hub-table hub-table--rank hub-table--rate"><thead><tr><th scope="col" class="num">#</th><th scope="col">' + (isTeam ? "Team" : "Player") +
      '</th><th scope="col" class="num">Rating</th><th scope="col" class="num hub-col-opt">Last event</th><th scope="col" class="num">Series</th><th scope="col" class="num hub-col-opt">Peak</th><th scope="col" class="hub-col-opt">Last played</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var lastH = r.hist[r.hist.length - 1], d = lastH ? lastH.r - lastH.from : 0;
        /* a player's team at their latest tournament in this format */
        var te = !isTeam && !solo && lastH ? r.x.entries.filter(function (e) { return e.ev === lastH.ev && e.teamKey; })[0] : null;
        var sub = te ? '<span class="hub-rank-sub">' + esc(te.team.name) + "</span>" : "";
        return '<tr class="' + (r.rank <= 3 ? "hub-rank-top hub-rank-top--" + r.rank : "") + '"><td class="num hub-rank-n">' + r.rank + '</td><th scope="row">' + whoLink(model, kind, r) + sub +
          '</th><td class="num hub-rank-pts">' + fmtRating(r.r) + (r.n < E_NEWN ? ' <span class="hub-prov" title="Fewer than ' + E_NEWN + ' series: still settling">new</span>' : "") +
          '</td><td class="num hub-col-opt">' + (lastH ? '<span class="hub-mv' + (Math.round(d) > 0 ? " hub-mv--up" : Math.round(d) < 0 ? " hub-mv--down" : "") + '" title="' + esc(lastH.ev.name) + '">' + fmtDelta(d) + "</span>" : "") +
          '</td><td class="num nowrap">' + r.w + "–" + r.l + (r.d ? "–" + r.d : "") + '</td><td class="num hub-col-opt">' + (r.peak != null ? fmtRating(r.peak) : "—") +
          '</td><td class="hub-col-opt nowrap">' + esc(shortDate(r.last)) + "</td></tr>";
      }).join("") + "</tbody></table></div>" +
      '<p class="hub-muted hub-small hub-rank-foot">Series: wins–losses. Last event: the change at their most recent ' + esc(f) + " tournament.</p>"
      : '<p class="hub-empty">No rated ' + esc(f) + " series yet.</p>";
    html += ratingRules() + "</div>";
    return html;
  }

  /* Rating over time: one small line chart per format (single series, so no legend). */
  function ratingChart(hist, title) {
    if (!hist.length) return "";
    var pts = [{ y: hist[0].from, tip: "Start: " + fmtRating(hist[0].from) }].concat(hist.map(function (h) {
      return { y: h.r, tip: h.ev.name + " (" + shortDate(evDate(h.ev)) + "): " + fmtRating(h.r) + " (" + fmtDelta(h.r - h.from) + ")" };
    }));
    var W = 420, H = 170, L = 40, Rt = 46, T = 12, B = 22;
    var ys = pts.map(function (p) { return p.y; }).concat([R0]);
    var lo = Math.min.apply(null, ys), hi = Math.max.apply(null, ys);
    var span = Math.max(hi - lo, 40), step = span > 300 ? 100 : span > 120 ? 50 : 25;
    lo = Math.floor((lo - 5) / step) * step; hi = Math.ceil((hi + 5) / step) * step;
    var X = function (i) { return L + (pts.length < 2 ? (W - L - Rt) / 2 : i * (W - L - Rt) / (pts.length - 1)); };
    var Y = function (v) { return T + (hi - v) * (H - T - B) / (hi - lo); };
    var grid = "";
    for (var v = lo; v <= hi; v += step) {
      grid += '<line class="hub-chart-grid' + (v === R0 ? " hub-chart-base" : "") + '" x1="' + L + '" x2="' + (W - Rt) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '"/>' +
        '<text class="hub-chart-tick" x="' + (L - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end">' + v + "</text>";
    }
    var line = pts.map(function (p, i) { return (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(p.y).toFixed(1); }).join("");
    var marks = pts.map(function (p, i) {
      return '<g class="hub-chart-pt"><title>' + esc(p.tip) + '</title><circle class="hub-chart-hit" cx="' + X(i).toFixed(1) + '" cy="' + Y(p.y).toFixed(1) + '" r="10"/>' +
        '<circle class="hub-chart-dot" cx="' + X(i).toFixed(1) + '" cy="' + Y(p.y).toFixed(1) + '" r="4"/></g>';
    }).join("");
    var lastP = pts[pts.length - 1];
    var label = '<text class="hub-chart-label" x="' + (X(pts.length - 1) + 8).toFixed(1) + '" y="' + (Y(lastP.y) + 4).toFixed(1) + '">' + fmtRating(lastP.y) + "</text>";
    var axis = '<text class="hub-chart-tick" x="' + L + '" y="' + (H - 6) + '">Start</text><text class="hub-chart-tick" x="' + (W - Rt) + '" y="' + (H - 6) + '" text-anchor="end">' + esc(shortDate(evDate(hist[hist.length - 1].ev))) + "</text>";
    return '<figure class="hub-chart"><figcaption>' + esc(title) + '</figcaption><svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(title + ": from " + fmtRating(pts[0].y) + " to " + fmtRating(lastP.y) + " over " + plural(hist.length, "tournament")) + '">' +
      grid + '<path class="hub-chart-line" d="' + line + '"/>' + marks + label + axis + "</svg></figure>";
  }
  /* Infobox rows + chart section for a player's or team's ratings */
  function ratingBlocks(model, kind, key) {
    var rows = [], charts = "", evRate = {};
    if (!RATING_ON) return { rows: rows, charts: charts, evRate: evRate };
    ratedFormats(model).forEach(function (f) {
      if (kind === "teams" && f === "1v1") return;
      var all = ratingRows(model, kind, f), r = has(all.byKey, key) ? all.byKey[key] : null;
      if (!r) return;
      rows.push([f + " rating", '<a href="' + ratingHref(f, kind) + '">' + fmtRating(r.r) + "</a> · #" + r.rank + " of " + all.length + (r.n < E_NEWN ? ' <span class="hub-prov">new</span>' : "")]);
      charts += ratingChart(r.hist, f + " rating");
      r.hist.forEach(function (h) { evRate[h.ev.id] = h; });
    });
    return { rows: rows, charts: charts ? '<section class="hub-section"><h2>Elo rating</h2><div class="hub-charts">' + charts + '</div><p class="hub-muted hub-small">Each dot is a tournament. The Rating column in the results above shows the rating after each one. <a href="' + BASE + '/rankings/rating">How the rating works</a></p></section>' : "", evRate: evRate };
  }
  function rateCell(h) {
    if (!h) return '<span class="hub-muted">—</span>';
    var d = Math.round(h.r - h.from);
    return fmtRating(h.r) + ' <span class="hub-mv' + (d > 0 ? " hub-mv--up" : d < 0 ? " hub-mv--down" : "") + '">' + fmtDelta(h.r - h.from) + "</span>";
  }

  /* Monthly cycle awards: each month's Regionals + Showdown */
  function pageAwards(model) {
    setTitle("Monthly awards", "Mathatised Esports monthly awards: player and team of the month, most consistent and breakout player.");
    var A = RK.awards || {}, from = A.from || "", min = Number(A.consistentMin) || 2;
    var aw = { key: "awards", series: A.series || [] };
    var byMonth = {};
    model.events.forEach(function (ev) {
      var k = String(ev.start || "").slice(0, 7);
      if (k && k >= from && inBoard(ev, aw)) (byMonth[k] = byMonth[k] || []).push(ev);
    });
    /* each player's first month at any Mathatised tournament (for Breakout) */
    var firstMonth = {};
    Object.keys(model.players).forEach(function (k) {
      model.players[k].entries.forEach(function (e) {
        var m = String(e.ev.start || "").slice(0, 7);
        if (m && shareOf(e, "players") && (!firstMonth[k] || m < firstMonth[k])) firstMonth[k] = m;
      });
    });
    var nowKey = new Date().toISOString().slice(0, 7);
    var FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    function names(model, kind, list) { return list.map(function (r) { return whoLink(model, kind, r, "hub-award-who"); }).join(""); }
    function card(title, kind, list, why) {
      return '<article class="hub-award"><p class="hub-award-title">' + icon("trophy") + " " + esc(title) + "</p>" +
        (list.length ? names(model, kind, list) + '<p class="hub-muted hub-small">' + esc(why(list[0])) + "</p>" : '<p class="hub-muted hub-small">Not awarded this month.</p>') + "</article>";
    }
    function top(rows, cmp) {
      if (!rows.length) return [];
      rows = rows.slice().sort(cmp);
      return rows.filter(function (r) { return !cmp(r, rows[0]); });
    }
    var consistent = function (a, b) { return a.avg - b.avg || b.events - a.events || Math.round(b.pts * 10) - Math.round(a.pts * 10); };
    var keys = Object.keys(byMonth).sort().reverse();
    var html = subnav("rankings") + head({ crumbs: [{ label: "Rankings", href: BASE + "/rankings" }, { label: "Monthly awards" }], eyebrow: "Rankings", title: "Monthly awards",
      lead: "Every month is one MECS cycle: the Middle East, APAC and EU Regionals, then the Showdown. These awards go to the standout players and teams of each cycle." }) + rankTabs("awards", DEF_MONTHS);
    html += '<div class="container hub-body">';
    if (!keys.length) html += '<p class="hub-empty">The first monthly awards appear after the first cycle is played.</p>';
    keys.forEach(function (k) {
      var evs = byMonth[k].slice().sort(function (a, b) { return String(a.start || "").localeCompare(String(b.start || "")); });
      var done = evs.filter(function (e) { return e.phase === "past"; });
      var final = k < nowKey && done.length === evs.length;
      var players = computeRanking(model, "players", done), teams = computeRanking(model, "teams", done);
      var pom = players.filter(function (r) { return r.rank === 1; }), tom = teams.filter(function (r) { return r.rank === 1; });
      var cP = top(players.filter(function (r) { return r.events >= min && r.placed >= min; }), consistent);
      var cT = top(teams.filter(function (r) { return r.events >= min && r.placed >= min; }), consistent);
      var fresh = players.filter(function (r) { return firstMonth[r.key] === k; });
      var bo = fresh.filter(function (r) { return !cmpRows(r, fresh[0]); });
      var y = +k.slice(0, 4), m = +k.slice(5, 7) - 1;
      html += '<section class="hub-section hub-cycle" aria-labelledby="cyc-' + k + '"><div class="hub-cycle-head"><h2 id="cyc-' + k + '">' + FULL[m] + " " + y + " cycle</h2>" +
        (final ? '<span class="hub-chip">Final</span>' : '<span class="hub-chip hub-chip--soon">In progress</span>') + "</div>" +
        '<p class="hub-cycle-events">' + evs.map(function (e) {
          return '<a href="' + e.url + '">' + esc(e.name) + "</a>" + (e.phase === "past" ? (e.champion ? ' <span class="hub-muted">· ' + icon("trophy") + " " + esc(e.champion.name) + "</span>" : "") : phaseChip(e.phase));
        }).join("<br>") + "</p>" +
        (final ? "" : '<p class="hub-muted hub-small">Standings so far. The awards are confirmed when the month\'s last tournament ends.</p>') +
        (done.length ? '<div class="hub-awards">' +
          card("Player of the Month", "players", pom, function (r) { return fmtPts(r.pts) + " points from " + plural(r.events, "tournament"); }) +
          card("Team of the Month", "teams", tom, function (r) { return fmtPts(r.pts) + " points from " + plural(r.events, "tournament"); }) +
          card("Most Consistent Player", "players", cP, function (r) { return "Average finish " + fmtPts(r.avg) + " across " + plural(r.events, "tournament"); }) +
          card("Most Consistent Team", "teams", cT, function (r) { return "Average finish " + fmtPts(r.avg) + " across " + plural(r.events, "tournament"); }) +
          card("Breakout Player", "players", bo, function (r) { return "First month at a Mathatised tournament · " + fmtPts(r.pts) + " points"; }) +
          "</div>" : '<p class="hub-empty">No finished tournaments in this cycle yet.</p>') + "</section>";
    });
    html += '<p class="hub-muted hub-small">Player and Team of the Month: most ranking points in the month. Most Consistent: best average finish, at least ' + min + ' tournaments in the month. Breakout Player: most points among players in their first month at a Mathatised tournament.</p></div>';
    return html;
  }

  /* Top 5 teaser for the Hub home page */
  function rankTeaser(model) {
    var b = BOARDS[0], events = boardEvents(model, b, DEF_MONTHS);
    if (!events.length) return "";
    function mini(kind, title) {
      var rows = computeRanking(model, kind, events).slice(0, 5);
      return '<div class="hub-rank-mini"><h3>' + esc(title) + '</h3><ol>' + rows.map(function (r) {
        return '<li><span class="hub-rank-n">' + r.rank + "</span>" + whoLink(model, kind, r) + '<span class="hub-rank-pts">' + fmtPts(r.pts) + "</span></li>";
      }).join("") + '</ol><a class="hub-more" href="' + rankHref(b.key, kind, DEF_MONTHS) + '">Full ' + esc(kind === "teams" ? "team" : "player") + " ranking " + icon("arrow") + "</a></div>";
    }
    return '<section class="hub-section" aria-labelledby="hub-rk"><h2 id="hub-rk">Rankings</h2><div class="hub-rank-minis">' + mini("players", "Top players") + mini("teams", "Top teams") + "</div></section>";
  }

  /* ------------------------------------------------------------- routing */
  function parseRoute() {
    var p = location.pathname.replace(/\/+$/, "");
    if (p.indexOf(BASE) !== 0) p = BASE;
    var bits = p.slice(BASE.length).split("/").filter(Boolean).map(function (x) { try { return decodeURIComponent(x); } catch (e) { return x; } });
    return bits;
  }

  function go(url, replace) {
    if (replace) history.replaceState(null, "", url); else history.pushState(null, "", url);
    render(true);
  }

  document.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest("a[href]");
    if (a) {
      var href = a.getAttribute("href");
      if (href && (href === BASE || href.indexOf(BASE + "/") === 0) && !a.target) {
        e.preventDefault();
        if (href !== location.pathname + location.search) go(href);
        return;
      }
    }
    var mb = e.target.closest && e.target.closest("[data-match]");
    if (mb) { e.preventDefault(); openMatch(mb.getAttribute("data-match")); }
  });
  window.addEventListener("popstate", function () { render(true); });

  var skip = document.getElementById("hub-skip");
  if (skip) skip.addEventListener("click", function (e) { e.preventDefault(); var m = document.getElementById("main"); if (m) m.focus(); });

  /* ----------------------------------------------------------- page chrome */
  function setTitle(t, desc) {
    document.title = (t ? t + " | " : "") + "Tournament Hub | Mathatised Esports";
    var link = document.querySelector('link[rel="canonical"]');
    if (link) link.setAttribute("href", "https://mathatised-esports.vercel.app" + location.pathname.replace(/\/+$/, ""));
    if (desc) { var m = document.querySelector('meta[name="description"]'); if (m) m.setAttribute("content", desc); }
  }

  function crumbs(list) {
    return '<nav class="hub-crumbs" aria-label="Breadcrumb"><ol>' +
      [{ label: "Tournament Hub", href: BASE }].concat(list).map(function (c, i, arr) {
        return "<li>" + (c.href && i < arr.length - 1 ? '<a href="' + esc(c.href) + '">' + esc(c.label) + "</a>" : '<span aria-current="page">' + esc(c.label) + "</span>") + "</li>";
      }).join("") + "</ol></nav>";
  }

  function subnav(active) {
    var items = [["", "Overview", BASE], ["tournaments", "Tournaments", BASE + "#all"], ["rankings", "Rankings", BASE + "/rankings"], ["teams", "Teams", BASE + "/teams"], ["players", "Players", BASE + "/players"], [ORG_KEY, "Organizer", BASE + "/" + ORG_KEY]];
    return '<nav class="hub-subnav" aria-label="Tournament Hub"><div class="container"><ul>' +
      items.map(function (it) {
        var on = it[0] === active;
        return '<li><a href="' + it[2] + '"' + (on ? ' aria-current="page" class="is-active"' : "") + ">" + it[1] + "</a></li>";
      }).join("") + "</ul></div></nav>";
  }

  function head(opts) {
    return '<section class="hub-head"><div class="container">' + crumbs(opts.crumbs || []) +
      '<div class="hub-head-main">' + (opts.media || "") +
      '<div class="hub-head-text">' + (opts.eyebrow ? '<p class="eyebrow">' + opts.eyebrow + "</p>" : "") +
      "<h1>" + esc(opts.title) + (opts.chip || "") + "</h1>" +
      (opts.lead ? '<p class="hub-lead">' + opts.lead + "</p>" : "") + "</div></div>" +
      (opts.extra || "") + "</div></section>";
  }

  function phaseChip(phase, live) {
    if (phase === "live") return ' <span class="hub-chip hub-chip--live"><span class="hub-dot"></span>Live' + (live ? " · " + plural(live, "match", "matches") : "") + "</span>";
    if (phase === "upcoming") return ' <span class="hub-chip hub-chip--soon">Upcoming</span>';
    return ' <span class="hub-chip">Completed</span>';
  }

  function teamLink(model, t, ev, cls) {
    if (!t) return '<span class="hub-tbd">TBD</span>';
    if (ev && ev.solo) /* 1v1: the entrant is a player */
      return '<a class="hub-team ' + (cls || "") + '" href="' + BASE + "/players/" + esc(ev.soloKey[t.id] || slugify(t.name)) + '">' + logo(t.logo, t.name, "hub-logo--sm hub-avatar") + '<span class="hub-team-name">' + esc(t.name) + "</span></a>";
    var key = teamKeyOf(model, t, ev);
    return '<a class="hub-team ' + (cls || "") + '" href="' + BASE + "/teams/" + esc(key) + '">' + logo(t.logo, t.name, "hub-logo--sm") + '<span class="hub-team-name">' + esc(t.name) + "</span></a>";
  }
  function teamKeyOf(model, t, ev) {
    var keys = Object.keys(model.teams);
    for (var i = 0; i < keys.length; i++) {
      var T = model.teams[keys[i]];
      for (var j = 0; j < T.entries.length; j++) if (T.entries[j].team.id === t.id && (!ev || T.entries[j].ev === ev)) return T.key;
    }
    return slugify(t.name);
  }

  function statBar(list) {
    return '<dl class="hub-stats">' + list.map(function (s) { return '<div><dt>' + esc(s[0]) + "</dt><dd>" + esc(s[1]) + "</dd></div>"; }).join("") + "</dl>";
  }

  function infobox(title, media, rows) {
    return '<aside class="hub-infobox" aria-label="' + esc(title) + ' details">' +
      '<div class="hub-infobox-head">' + (media || "") + "<h2>" + esc(title) + "</h2></div><dl>" +
      rows.filter(function (r) { return r && r[1]; }).map(function (r) { return "<dt>" + esc(r[0]) + "</dt><dd>" + r[1] + "</dd>"; }).join("") +
      "</dl></aside>";
  }

  /* --------------------------------------------------------- tournament list */
  function eventTable(model, events, opts) {
    opts = opts || {};
    if (!events.length) return '<p class="hub-empty">No tournaments here yet.</p>';
    return '<div class="hub-table-wrap"><table class="hub-table hub-table--events"><thead><tr>' +
      "<th scope=\"col\">Tournament</th>" + (opts.noSeries ? "" : '<th scope="col">Series</th>') +
      '<th scope="col">Dates</th><th scope="col">Region</th><th scope="col" class="num">Teams</th><th scope="col">Prize</th><th scope="col">Champion</th>' +
      (opts.runnerUp ? '<th scope="col">Runner-up</th>' : "") + "</tr></thead><tbody>" +
      events.map(function (ev) {
        var s = model.seriesMap[ev.series];
        return "<tr" + (ev.phase === "live" ? ' class="is-live"' : "") + '><th scope="row"><a class="hub-event-link" href="' + ev.url + '">' + logo(ev.logo, ev.name, "hub-logo--sm") + "<span>" + esc(ev.name) + "</span></a>" + (ev.phase !== "past" ? phaseChip(ev.phase) : "") + "</th>" +
          (opts.noSeries ? "" : '<td><a href="' + BASE + "/" + esc(ev.series) + '">' + esc(s ? s.name : ev.series) + "</a></td>") +
          '<td class="nowrap">' + esc(dateRange(ev.start, ev.end)) + "</td><td>" + esc(ev.region || "—") + '</td><td class="num">' + esc(ev.teamCount || "—") + "</td><td>" + esc(ev.prize || "—") + "</td>" +
          "<td>" + (ev.champion ? teamLink(model, ev.champion, ev) : '<span class="hub-muted">' + (ev.phase === "past" ? "—" : "To be decided") + "</span>") + "</td>" +
          (opts.runnerUp ? "<td>" + (ev.runnerUp ? teamLink(model, ev.runnerUp, ev) : '<span class="hub-muted">—</span>') + "</td>" : "") + "</tr>";
      }).join("") + "</tbody></table></div>";
  }

  function liveBanner(model) {
    var live = model.events.filter(function (e) { return e.phase === "live"; });
    if (!live.length) return "";
    return live.map(function (ev) {
      var lm = ev.matches.filter(function (m) { return isLive(m, ev.doc); })[0];
      return '<a class="hub-live" href="' + ev.url + '"><span class="hub-chip hub-chip--live"><span class="hub-dot"></span>Live now</span><strong>' + esc(ev.name) + "</strong>" +
        (lm ? '<span class="hub-live-match">' + esc(lm.teamA ? lm.teamA.name : "TBD") + " <b>" + esc(score(lm, "a")) + "–" + esc(score(lm, "b")) + "</b> " + esc(lm.teamB ? lm.teamB.name : "TBD") + "</span>" : "") +
        '<span class="hub-live-go">Open bracket ' + icon("arrow") + "</span></a>";
    }).join("");
  }

  /* ------------------------------------------------------------------ pages */
  function pageHome(model) {
    setTitle("", "Every Mathatised Esports tournament in one place: live brackets, results, teams, players and champions.");
    var nTeams = Object.keys(model.teams).length, nPlayers = Object.keys(model.players).length;
    var played = model.events.reduce(function (n, e) { return n + e.matches.filter(function (m) { return m.decided; }).length; }, 0);
    var html = subnav("") + head({
      eyebrow: "Tournament Hub",
      title: "Every Mathatised tournament, live and on record",
      lead: "Brackets update live while matches are played. Every result, team, player and champion stays here for good.",
      extra: statBar([["Tournaments", model.events.length], ["Teams", nTeams], ["Players", nPlayers], ["Matches played", played]])
    });
    html += '<div class="container hub-body">' + liveBanner(model);
    html += '<section class="hub-section" aria-labelledby="hub-series"><h2 id="hub-series">Series</h2><div class="hub-cards">' +
      model.series.filter(function (s) { return s.events.length; }).map(function (s) {
        var last = s.events.filter(function (e) { return e.champion; })[0];
        return '<a class="hub-card" href="' + BASE + "/" + esc(s.key) + '"><h3>' + esc(s.name) + "</h3><p>" + esc(s.short || s.about) + '</p><p class="hub-card-meta"><span>' + plural(s.events.length, "edition") + "</span>" +
          (last ? "<span>" + icon("trophy") + " Latest: " + esc(last.champion.name) + "</span>" : "") + "</p></a>";
      }).join("") + "</div></section>";
    html += rankTeaser(model);
    html += '<section class="hub-section" id="all" aria-labelledby="hub-all"><h2 id="hub-all">All tournaments</h2>' + eventTable(model, model.events) + "</section>";
    html += "</div>";
    return html;
  }

  function pageOrganizer(model) {
    setTitle("Mathatised Esports", "Mathatised Esports as a tournament organizer: every series and tournament, with champions.");
    var nTeams = Object.keys(model.teams).length, nPlayers = Object.keys(model.players).length;
    var socials = (SITE.socials || []).map(function (s) { return '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.label) + "</a>"; }).join(", ");
    var box = infobox("Mathatised Esports", '<img class="hub-logo hub-logo--xl" src="assets/img/logo-160.webp" alt="">', [
      ["Type", "Tournament organizer"],
      ["Games", "Rocket League"],
      ["Series", model.series.filter(function (s) { return s.events.length; }).map(function (s) { return '<a href="' + BASE + "/" + esc(s.key) + '">' + esc(s.name) + "</a>"; }).join("<br>")],
      ["Tournaments", esc(model.events.length)],
      ["Teams", esc(nTeams)],
      ["Players", esc(nPlayers)],
      ["Website", '<a href="/">mathatised-esports.vercel.app</a>'],
      ["Contact", SITE.email ? '<a href="mailto:' + esc(SITE.email) + '">' + esc(SITE.email) + "</a>" : ""],
      ["Socials", socials]
    ]);
    var champs = model.events.filter(function (e) { return e.champion; });
    var html = subnav(ORG_KEY) + head({ crumbs: [{ label: "Mathatised Esports" }], eyebrow: "Organizer", title: "Mathatised Esports", lead: esc(SITE.tagline || "") });
    html += '<div class="container hub-body hub-split"><div class="hub-main">' +
      '<section class="hub-section"><h2>About</h2><p>Mathatised Esports designs, runs and broadcasts Rocket League competitions, with live casting on YouTube, Twitch and Kick. ' +
      'Its series include the MECS Regionals, the MECS Middle East Showdown, the original MECS championship and the South Asia Premier League.</p>' +
      '<p><a class="hub-more" href="/who-we-are">More about us ' + icon("arrow") + "</a></p></section>" +
      '<section class="hub-section"><h2>Tournaments</h2>' + eventTable(model, model.events) + "</section>" +
      '<section class="hub-section"><h2>Champions</h2>' + (champs.length ? '<ul class="hub-champs">' + champs.map(function (e) {
        return '<li><a href="' + e.url + '">' + esc(e.name) + "</a>" + teamLink(model, e.champion, e) + "</li>";
      }).join("") + "</ul>" : '<p class="hub-empty">No champions yet.</p>') + "</section></div>" + box + "</div>";
    return html;
  }

  function pageSeries(model, s) {
    setTitle(s.name, s.about);
    var titles = {};
    s.events.forEach(function (e) {
      if (!e.champion) return;
      var k = teamKeyOf(model, e.champion, e);
      (titles[k] = titles[k] || { team: e.champion, ev: e, n: 0, events: [] }).n++;
      titles[k].events.push(e);
    });
    var tl = Object.keys(titles).map(function (k) { return titles[k]; }).sort(function (a, b) { return b.n - a.n; });
    var html = subnav("tournaments") + head({
      crumbs: [{ label: s.name }], eyebrow: "Series", title: s.name, lead: esc(s.about),
      extra: statBar([["Editions", s.events.length], ["Completed", s.events.filter(function (e) { return e.phase === "past"; }).length], ["Different champions", tl.length]].concat(s.facts || []))
    });
    html += '<div class="container hub-body">' + liveBanner({ events: s.events }) +
      '<section class="hub-section"><h2>Editions</h2>' + eventTable(model, s.events, { noSeries: true, runnerUp: true }) + "</section>" +
      (tl.length ? '<section class="hub-section"><h2>Titles</h2><div class="hub-table-wrap"><table class="hub-table"><thead><tr><th scope="col">Team</th><th scope="col" class="num">Titles</th><th scope="col">Won</th></tr></thead><tbody>' +
        tl.map(function (t) { return "<tr><td>" + teamLink(model, t.team, t.ev) + '</td><td class="num">' + t.n + "</td><td>" + t.events.map(function (e) { return '<a href="' + e.url + '">' + esc(e.name) + "</a>"; }).join(", ") + "</td></tr>"; }).join("") +
        "</tbody></table></div></section>" : "") +
      (s.page ? '<p><a class="hub-more" href="' + esc(s.page) + '">About ' + esc(s.name) + " on our website " + icon("arrow") + "</a></p>" : "") + "</div>";
    return html;
  }

  /* ---------------------------------------------------------- event pages */
  var KIND = { round_robin: "Groups", swiss: "Swiss", single_elim: "Bracket", double_elim: "Bracket", two_legged: "Two-legged ties", manual: "Matches" };
  var KIND_LONG = { round_robin: "Round robin groups", swiss: "Swiss stage", single_elim: "Single elimination", double_elim: "Double elimination", two_legged: "Two-legged ties", manual: "Matches" };

  /* A stage's address part: the tool's slug if it's a plain one, otherwise made safe here. */
  function stageSlug(st) { return /^[a-z0-9-]{1,80}$/.test(st.slug || "") ? st.slug : slugify(st.slug || st.name); }

  function eventTabs(ev, active) {
    var stages = (ev.doc.stages || []).slice().sort(function (a, b) { return a.orderIdx - b.orderIdx; });
    var tabs = [["", "Overview"]];
    stages.forEach(function (st) { tabs.push([stageSlug(st), stages.length === 1 ? KIND[st.type] || st.name : st.name]); });
    tabs.push(["matches", "Matches"], ["teams", ev.solo ? "Players" : "Teams"]);
    return '<nav class="hub-tabs" aria-label="' + esc(ev.name) + '"><ul>' + tabs.map(function (t) {
      var href = ev.url + (t[0] ? "/" + t[0] : ""), on = t[0] === active;
      return '<li><a href="' + href + '"' + (on ? ' aria-current="page" class="is-active"' : "") + ">" + esc(t[1]) + "</a></li>";
    }).join("") + "</ul></nav>";
  }

  function eventHead(model, ev, tabKey) {
    var s = model.seriesMap[ev.series];
    return subnav("tournaments") + head({
      crumbs: [{ label: s ? s.name : ev.series, href: BASE + "/" + ev.series }, { label: ev.name }],
      media: logo(ev.logo, ev.name, "hub-logo--lg"),
      eyebrow: esc(s ? s.name : "Tournament") + " · " + esc(dateRange(ev.start, ev.end)),
      title: ev.name, chip: phaseChip(ev.phase, ev.liveCount)
    }) + (ev.archive ? "" : '<div class="hub-tabbar"><div class="container">' + eventTabs(ev, tabKey) + "</div></div>");
  }

  function eventInfobox(model, ev) {
    var s = model.seriesMap[ev.series];
    var stages = (ev.doc.stages || []).slice().sort(function (a, b) { return a.orderIdx - b.orderIdx; });
    var links = (ev.docs || []).map(function (d) { return '<a href="' + esc(d[1]) + '" target="_blank" rel="noopener">' + esc(d[0]) + "</a>"; });
    if (ev.series === "mecs-regionals") links.push('<a href="/assets/docs/mecs-regionals-format.pdf" target="_blank" rel="noopener">Format (PDF)</a>');
    links.push('<a href="/assets/docs/mathatised-esports-rules-and-regulations.pdf" target="_blank" rel="noopener">Rules (PDF)</a>');
    if (ev.watch) links.push('<a href="' + esc(ev.watch) + '" target="_blank" rel="noopener noreferrer">Watch</a>');
    ["youtube", "twitch", "kick"].forEach(function (k) { var so = social(k); if (so) links.push('<a href="' + esc(so.url) + '" target="_blank" rel="noopener noreferrer">' + esc(so.label) + "</a>"); });
    return infobox(ev.name, logo(ev.logo, ev.name, "hub-logo--xl"), [
      ["Series", s ? '<a href="' + BASE + "/" + esc(s.key) + '">' + esc(s.name) + "</a>" : ""],
      ["Organizer", '<a href="' + BASE + "/" + ORG_KEY + '">Mathatised Esports</a>'],
      ["Game", esc(ev.game)],
      ["Region", esc(ev.region)],
      ["Dates", esc(dateRange(ev.start, ev.end))],
      ["Format", ev.archive ? esc(ev.formatText) : stages.map(function (st) { return esc(st.name) + (KIND_LONG[st.type] && KIND_LONG[st.type].toLowerCase() !== String(st.name).toLowerCase() ? ' <span class="hub-muted">(' + esc(KIND_LONG[st.type]) + ")</span>" : ""); }).join("<br>")],
      ["Teams", esc(ev.teamCount)],
      ["Prize pool", esc(ev.prize)],
      ["Champion", ev.champion ? teamLink(model, ev.champion, ev) : ""],
      ["Runner-up", ev.runnerUp ? teamLink(model, ev.runnerUp, ev) : ""],
      ["Links", links.join("<br>")]
    ]);
  }

  function standingsTable(model, ev) {
    if (!ev.standings.length) return '<p class="hub-empty">Standings appear as results come in.</p>';
    return '<div class="hub-table-wrap"><table class="hub-table hub-table--standings"><thead><tr><th scope="col">Place</th><th scope="col">Team</th><th scope="col" class="num">Series W–L</th><th scope="col">Out in</th></tr></thead><tbody>' +
      ev.standings.map(function (r) {
        var T = ev.solo ? model.players[ev.soloKey[r.team.id]] : model.teams[teamKeyOf(model, r.team, ev)];
        var e = T ? T.entries.filter(function (x) { return x.ev === ev; })[0] : null;
        var medal = r.from <= 3 && r.final && ev.phase === "past" ? " hub-place--" + r.from : "";
        return '<tr><td class="hub-place' + medal + '">' + esc(rankLabel(r.from, r.to)) + "</td><td>" + teamLink(model, r.team, ev) + '</td><td class="num">' + (e && !ev.archive ? e.rec.w + "–" + e.rec.l : "—") + "</td><td>" + esc(r.out) + "</td></tr>";
      }).join("") + "</tbody></table></div>";
  }

  function matchRow(model, ev, m) {
    var live = isLive(m, ev.doc), win = m.decided ? m.winner : null;
    return '<button type="button" class="hub-mrow' + (live ? " is-live" : "") + '" data-match="' + esc(m.id) + '">' +
      '<span class="hub-mrow-when">' + (live ? '<span class="hub-chip hub-chip--live"><span class="hub-dot"></span>Live</span>' : esc(m.scheduledTime ? m.scheduledDate + " · " + m.scheduledTime : (m.decided ? "Played" : "Not scheduled"))) + "</span>" +
      '<span class="hub-mrow-team hub-mrow-a' + (win === "a" ? " is-win" : win === "b" ? " is-loss" : "") + '"><span class="hub-mrow-tn">' + esc(m.teamA ? m.teamA.name : m.placeholderA || "TBD") + "</span>" + logo(m.teamA && m.teamA.logo, m.teamA ? m.teamA.name : "?", "hub-logo--xs") + "</span>" +
      '<span class="hub-mrow-score">' + (m.decided || live ? esc(score(m, "a")) + "<i>–</i>" + esc(score(m, "b")) : '<span class="hub-muted">vs</span>') + "</span>" +
      '<span class="hub-mrow-team hub-mrow-b' + (win === "b" ? " is-win" : win === "a" ? " is-loss" : "") + '">' + logo(m.teamB && m.teamB.logo, m.teamB ? m.teamB.name : "?", "hub-logo--xs") + '<span class="hub-mrow-tn">' + esc(m.teamB ? m.teamB.name : m.placeholderB || "TBD") + "</span></span>" +
      '<span class="hub-mrow-meta">' + esc(m.formatShort || "") + (m.status === "forfeit" ? " · Forfeit" : "") + "</span></button>";
  }

  function pageEventOverview(model, ev) {
    setTitle(ev.name, ev.name + ": bracket, results, teams and standings.");
    var doc = ev.doc;
    var live = ev.matches.filter(function (m) { return isLive(m, doc); });
    var next = ev.matches.filter(function (m) { return !m.decided && !isLive(m, doc) && m.teamA && m.teamB; })
      .sort(function (a, b) { return String(a.scheduledAt || "9999").localeCompare(String(b.scheduledAt || "9999")) || (a.seriesNo || 0) - (b.seriesNo || 0); }).slice(0, 4);
    var recent = ev.matches.filter(function (m) { return m.decided; }).slice(-4).reverse();
    var about = ev.about || doc.event.description || "";
    var html = eventHead(model, ev, "") + '<div class="container hub-body hub-split"><div class="hub-main">';
    if (about) html += '<section class="hub-section"><h2>About</h2><p>' + esc(about) + "</p></section>";
    if (live.length) html += '<section class="hub-section"><h2>Live now</h2><div class="hub-mlist">' + live.map(function (m) { return matchRow(model, ev, m); }).join("") + "</div></section>";
    if (next.length) html += '<section class="hub-section"><h2>Up next</h2>' + (doc.timesIn ? '<p class="hub-muted hub-small">' + esc(doc.timesIn) + "</p>" : "") + '<div class="hub-mlist">' + next.map(function (m) { return matchRow(model, ev, m); }).join("") + "</div></section>";
    html += '<section class="hub-section"><h2>' + (ev.phase === "past" ? "Final standings" : "Standings so far") + "</h2>" + standingsTable(model, ev) + "</section>";
    if (recent.length && ev.phase !== "past") html += '<section class="hub-section"><h2>Latest results</h2><div class="hub-mlist">' + recent.map(function (m) { return matchRow(model, ev, m); }).join("") + "</div></section>";
    var notes = String(doc.event.about || "").trim();
    if (notes) html += '<section class="hub-section"><h2>Notes</h2><div class="hub-notes">' + notes.split(/\n+/).map(function (l) { return "<p>" + esc(l) + "</p>"; }).join("") + "</div></section>";
    html += "</div>" + eventInfobox(model, ev) + "</div>";
    return html;
  }

  /* Bracket: one column per round, upper / lower / final sections. */
  function matchCard(model, ev, m) {
    var live = isLive(m, ev.doc), win = m.decided ? m.winner : null;
    function side(t, ph, sc, seed, s) {
      var cls = win === s ? " is-win" : win && win !== "draw" ? " is-loss" : "";
      return '<span class="hub-mc-team' + cls + '">' + (seed ? '<span class="hub-mc-seed">' + esc(seed) + "</span>" : '<span class="hub-mc-seed"></span>') +
        logo(t && t.logo, t ? t.name : "?", "hub-logo--xs") + '<span class="hub-mc-name">' + esc(t ? t.name : ph || "TBD") + "</span>" +
        '<span class="hub-mc-score">' + (m.decided || live ? esc(sc) : "") + "</span></span>";
    }
    return '<button type="button" class="hub-mc' + (live ? " is-live" : "") + (m.decided ? " is-done" : "") + '" data-match="' + esc(m.id) + '" aria-label="' + esc((m.teamA ? m.teamA.name : "TBD") + " versus " + (m.teamB ? m.teamB.name : "TBD") + ", " + (m.roundName || "")) + '">' +
      '<span class="hub-mc-head"><span>' + esc(m.code || "") + "</span><span>" + (live ? '<span class="hub-live-tag">Live</span>' : esc(m.formatShort || "")) + "</span></span>" +
      side(m.teamA, m.placeholderA, score(m, "a"), m.seedA, "a") + side(m.teamB, m.placeholderB, score(m, "b"), m.seedB, "b") + "</button>";
  }

  function bracketView(model, ev, st) {
    var labels = ev.doc.labels || {};
    var sides = [], bySide = {};
    (st.rounds || []).forEach(function (r) {
      var ms = (r.matches || []).filter(function (m) { return !m.bye && !m.notNeeded; });
      if (!ms.length) return;
      var k = r.bracket || "main";
      if (!bySide[k]) { bySide[k] = []; sides.push(k); }
      bySide[k].push({ r: r, ms: ms });
    });
    if (!sides.length) return '<p class="hub-empty">The bracket appears once it has been drawn.</p>';
    var title = { upper: labels.upper || "Upper Bracket", lower: labels.lower || "Lower Bracket", final: "Grand Final" };
    var oneSide = sides.length === 1;
    return sides.map(function (k) {
      return '<section class="hub-bracket-part"><h3>' + esc(oneSide ? "Bracket" : title[k] || "Bracket") + '</h3><div class="hub-bracket" tabindex="0" role="region" aria-label="' + esc(title[k] || "Bracket") + '">' +
        bySide[k].map(function (col) {
          return '<div class="hub-round"><h4>' + esc(col.r.name) + '</h4><div class="hub-round-matches">' + col.ms.map(function (m) { return matchCard(model, ev, m); }).join("") + "</div></div>";
        }).join("") + "</div></section>";
    }).join("");
  }

  function groupsView(model, ev, st) {
    var groups = st.groups || [];
    var html = groups.length ? '<div class="hub-groups">' + groups.map(function (g) {
      var draws = g.rows.some(function (r) { return r.draws; });
      return '<div class="hub-group"><h3>' + esc(g.label || g.name) + '</h3><div class="hub-table-wrap"><table class="hub-table hub-table--group"><thead><tr><th scope="col" class="num">#</th><th scope="col">Team</th><th scope="col" class="num" title="Played">P</th><th scope="col" class="num" title="Won">W</th>' +
        (draws ? '<th scope="col" class="num" title="Drawn">D</th>' : "") + '<th scope="col" class="num" title="Lost">L</th><th scope="col" class="num" title="Game difference">+/−</th><th scope="col" class="num" title="Points">Pts</th></tr></thead><tbody>' +
        g.rows.map(function (r) {
          return '<tr class="' + (r.zone ? "zone-" + esc(r.zone) : "") + '"' + (r.zoneLabel ? ' title="' + esc(r.zoneLabel) + '"' : "") + '><td class="num">' + esc(r.groupRank || r.rank) + "</td><td>" + teamLink(model, r.team, ev) + '</td><td class="num">' + esc(r.played) + '</td><td class="num">' + esc(r.wins) + "</td>" +
            (draws ? '<td class="num">' + esc(r.draws) + "</td>" : "") + '<td class="num">' + esc(r.losses) + '</td><td class="num">' + (r.gameDiff > 0 ? "+" : "") + esc(r.gameDiff) + '</td><td class="num"><strong>' + esc(r.points) + "</strong></td></tr>";
        }).join("") + "</tbody></table></div></div>";
    }).join("") + "</div>" : "";
    var zones = (st.zones || []).filter(function (z) { return z.label; });
    if (zones.length) html += '<ul class="hub-legend">' + zones.map(function (z) { return '<li class="zone-' + esc(z.status) + '"><span></span>' + esc(z.label) + "</li>"; }).join("") + "</ul>";
    html += roundsList(model, ev, st);
    return html;
  }

  var TIE_RULE = { aggregate: "Won on aggregate", decider: "Won in the decider", away_goals: "Won on away goals", overtime: "Won in overtime", admin: "Decided by the admins", forfeit: "Won by forfeit" };
  function tiesView(model, ev, st) {
    var ties = st.ties || [];
    if (!ties.length) return '<p class="hub-empty">The ties appear once they have been drawn.</p>';
    return '<div class="hub-ties">' + ties.map(function (t) {
      var w = t.winner;
      return '<div class="hub-tie"><div class="hub-tie-teams"><span class="' + (w === "a" ? "is-win" : w === "b" ? "is-loss" : "") + '">' + teamLink(model, t.teamA, ev) + "</span>" +
        '<span class="hub-tie-agg" title="Aggregate">' + esc(t.aggregateA) + "<i>–</i>" + esc(t.aggregateB) + "</span>" +
        '<span class="' + (w === "b" ? "is-win" : w === "a" ? "is-loss" : "") + '">' + teamLink(model, t.teamB, ev) + "</span></div>" +
        '<ul class="hub-tie-legs">' + (t.legs || []).map(function (l) {
          return '<li><button type="button" data-match="' + esc(l.matchId) + '">' + esc(l.label || "Leg " + l.leg) + ": <b>" + esc(l.a == null ? "–" : l.a) + "–" + esc(l.b == null ? "–" : l.b) + "</b></button></li>";
        }).join("") + (t.decider && t.decider.needed ? '<li><button type="button" data-match="' + esc(t.decider.matchId) + '">' + esc(t.decider.label || "Decider") + ": <b>" + esc(t.decider.a == null ? "–" : t.decider.a) + "–" + esc(t.decider.b == null ? "–" : t.decider.b) + "</b></button></li>" : "") + "</ul>" +
        (t.decidedBy || t.ruleLabel ? '<p class="hub-muted hub-small">' + esc(TIE_RULE[t.decidedBy] || t.decidedBy || t.ruleLabel) + "</p>" : "") + "</div>";
    }).join("") + "</div>";
  }

  function roundsList(model, ev, st) {
    var rounds = (st.rounds || []).map(function (r) { return { r: r, ms: (r.matches || []).filter(function (m) { return !m.bye && !m.notNeeded; }) }; }).filter(function (x) { return x.ms.length; });
    if (!rounds.length) return "";
    return '<div class="hub-rounds">' + rounds.map(function (x) {
      return '<section class="hub-section"><h3>' + esc(x.r.name) + '</h3><div class="hub-mlist">' + x.ms.map(function (m) { return matchRow(model, ev, m); }).join("") + "</div></section>";
    }).join("") + "</div>";
  }

  function pageEventStage(model, ev, st) {
    setTitle(st.name + " · " + ev.name, ev.name + " " + st.name + ": live bracket and results.");
    var body;
    if (st.type === "double_elim" || st.type === "single_elim") body = bracketView(model, ev, st);
    else if (st.type === "round_robin" || st.type === "swiss") body = groupsView(model, ev, st);
    else if (st.type === "two_legged") body = tiesView(model, ev, st);
    else body = roundsList(model, ev, st) || '<p class="hub-empty">No matches yet.</p>';
    var hint = st.type === "double_elim" || st.type === "single_elim" ? '<p class="hub-muted hub-small">Tap any match for game-by-game scores.' + (ev.doc.timesIn ? " " + esc(ev.doc.timesIn) + "." : "") + "</p>" : "";
    return eventHead(model, ev, stageSlug(st)) + '<div class="container hub-body"><div class="hub-stage-head"><h2>' + esc(st.name) + '</h2><span class="hub-muted">' + esc(KIND_LONG[st.type] || "") + " · " + esc(st.decidedCount + " of " + st.matchCount + " played") + "</span></div>" + hint + body + "</div>";
  }

  function pageEventMatches(model, ev) {
    setTitle("Matches · " + ev.name, "Every match of " + ev.name + " with game-by-game scores.");
    var stages = (ev.doc.stages || []).slice().sort(function (a, b) { return a.orderIdx - b.orderIdx; });
    var teams = (ev.doc.teams || []).slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
    var html = eventHead(model, ev, "matches") + '<div class="container hub-body">' +
      '<div class="hub-filters" role="group" aria-label="Filter matches">' +
      '<label>Team <select id="hub-f-team"><option value="">All teams</option>' + teams.map(function (t) { return '<option value="' + esc(t.id) + '">' + esc(t.name) + "</option>"; }).join("") + "</select></label>" +
      '<label>Show <select id="hub-f-status"><option value="">Everything</option><option value="live">Live</option><option value="upcoming">Upcoming</option><option value="done">Results</option></select></label>' +
      (ev.doc.timesIn ? '<span class="hub-muted hub-small">' + esc(ev.doc.timesIn) + "</span>" : "") + "</div>" +
      '<div id="hub-mlist-all">' + stages.map(function (st) {
        var rounds = (st.rounds || []).map(function (r) { return { r: r, ms: (r.matches || []).filter(function (m) { return !m.bye && !m.notNeeded; }) }; }).filter(function (x) { return x.ms.length; });
        if (!rounds.length) return "";
        return '<section class="hub-section hub-mstage"><h2>' + esc(st.name) + "</h2>" + rounds.map(function (x) {
          return '<div class="hub-mround"><h3>' + esc(x.r.name) + '</h3><div class="hub-mlist">' + x.ms.map(function (m) {
            var stt = isLive(m, ev.doc) ? "live" : m.decided ? "done" : "upcoming";
            return '<div class="hub-mwrap" data-teams="' + esc((m.teamA ? m.teamA.id : "") + " " + (m.teamB ? m.teamB.id : "")) + '" data-status="' + stt + '">' + matchRow(model, ev, m) + "</div>";
          }).join("") + "</div></div>";
        }).join("") + "</section>";
      }).join("") + '</div><p class="hub-empty" id="hub-mlist-none" hidden>No matches for this filter.</p></div>';
    return html;
  }
  function wireMatchFilters() {
    var ft = document.getElementById("hub-f-team"), fs = document.getElementById("hub-f-status");
    if (!ft || !fs) return;
    function apply() {
      var t = ft.value, s = fs.value, any = false;
      Array.prototype.forEach.call(document.querySelectorAll(".hub-mwrap"), function (el) {
        var ok = (!t || (" " + el.getAttribute("data-teams") + " ").indexOf(" " + t + " ") > -1) && (!s || el.getAttribute("data-status") === s);
        el.hidden = !ok; if (ok) any = true;
      });
      Array.prototype.forEach.call(document.querySelectorAll(".hub-mround, .hub-mstage"), function (sec) {
        sec.hidden = !sec.querySelector(".hub-mwrap:not([hidden])");
      });
      document.getElementById("hub-mlist-none").hidden = any;
      filterState = { t: t, s: s };
    }
    ft.value = filterState.t; fs.value = filterState.s;
    ft.addEventListener("change", apply); fs.addEventListener("change", apply);
    apply();
  }
  var filterState = { t: "", s: "" };

  /* A roster player's page address: their profile's, or (older data) their name's. */
  function playerKey(model, p) {
    if (model.playerKeyOf && model.playerKeyOf[p.id]) return model.playerKeyOf[p.id];
    var pa = aliasMap(HUB.players)[slugify(p.displayName)];
    return pa ? pa.key : slugify(p.displayName);
  }

  /* An old page address (a former name or alternate ID) → the profile it belongs to now. */
  function byOldName(map, slug) {
    var want = slugify(slug), keys = Object.keys(map);
    if (map[want]) return map[want];
    for (var i = 0; i < keys.length; i++) {
      var x = map[keys[i]];
      if (Object.keys(x.names).some(function (n) { return slugify(n) === want; })) return x;
    }
    return null;
  }

  /* Public Site → "Player & team pages": below the minimum, a page shows a short notice instead. */
  function isPublic(model, x) {
    var v = model.visibility || {};
    return !v.enabled || x.entries.length >= (v.minTournaments || 1);
  }
  function hiddenPage(kind, x) {
    setTitle(x.name);
    return subnav(kind + "s") + head({
      crumbs: [{ label: kind === "team" ? "Teams" : "Players", href: BASE + "/" + kind + "s" }, { label: x.name }],
      eyebrow: kind === "team" ? "Team" : "Player", title: x.name,
      lead: "This " + kind + "'s page isn't public yet. It appears once they've played more Mathatised tournaments."
    }) + '<div class="container hub-body"><p><a class="hub-more" href="' + BASE + "/" + kind + 's">Back to ' + kind + "s " + icon("arrow") + "</a></p></div>";
  }

  var ROLE = { starter: "Player", substitute: "Substitute", coach: "Coach", manager: "Manager" };
  function roster(model, players) {
    if (!players || !players.length) return '<p class="hub-muted hub-small">Roster not published.</p>';
    return '<ul class="hub-roster">' + players.map(function (p) {
      var key = playerKey(model, p);
      return '<li><a href="' + BASE + "/players/" + esc(key) + '">' + logo(p.photo, p.displayName, "hub-logo--xs hub-avatar") + "<span>" + esc(p.displayName) + "</span></a>" +
        (p.role && p.role !== "starter" ? '<span class="hub-role">' + esc(ROLE[p.role] || p.role) + "</span>" : "") + "</li>";
    }).join("") + "</ul>";
  }

  function pageEventTeams(model, ev) {
    setTitle("Teams · " + ev.name, "Every team and roster at " + ev.name + ".");
    var placeOf = {};
    ev.standings.forEach(function (r) { placeOf[r.team.id] = r; });
    var teams = (ev.doc.teams || []).slice().sort(function (a, b) {
      var pa = placeOf[a.id], pb = placeOf[b.id];
      return ((pa ? pa.from : 99) - (pb ? pb.from : 99)) || a.name.localeCompare(b.name);
    });
    if (ev.solo) {
      setTitle("Players · " + ev.name, "Every player at " + ev.name + ".");
      return eventHead(model, ev, "teams") + '<div class="container hub-body"><ul class="hub-dir">' + teams.map(function (t) {
        var p = placeOf[t.id];
        return '<li><a href="' + BASE + "/players/" + esc(ev.soloKey[t.id] || slugify(t.name)) + '">' + logo(t.logo, t.name, "hub-logo--sm hub-avatar") +
          "<span><strong>" + esc(t.name) + '</strong><span class="hub-muted hub-small">' + esc(p ? rankLabel(p.from, p.to) : "") + "</span></span></a></li>";
      }).join("") + "</ul></div>";
    }
    return eventHead(model, ev, "teams") + '<div class="container hub-body"><div class="hub-team-grid">' + teams.map(function (t) {
      var p = placeOf[t.id];
      return '<article class="hub-team-card"><a class="hub-team-card-head" href="' + BASE + "/teams/" + esc(teamKeyOf(model, t, ev)) + '">' + logo(t.logo, t.name, "hub-logo--md") +
        "<span><strong>" + esc(t.name) + "</strong>" + (p ? '<span class="hub-muted hub-small">' + esc(rankLabel(p.from, p.to)) + "</span>" : "") + "</span></a>" + roster(model, t.players) + "</article>";
    }).join("") + "</div></div>";
  }

  /* ------------------------------------------------------- teams & players */
  function directory(model, kind) {
    var isTeams = kind === "teams";
    var list = Object.keys(isTeams ? model.teams : model.players).map(function (k) { return (isTeams ? model.teams : model.players)[k]; })
      .filter(function (x) { return isPublic(model, x); })
      .sort(function (a, b) { return a.name.localeCompare(b.name, undefined, { sensitivity: "base" }); });
    setTitle(isTeams ? "Teams" : "Players", isTeams ? "Every team that has played a Mathatised Esports tournament." : "Every player who has played a Mathatised Esports tournament.");
    var html = subnav(kind) + head({ crumbs: [{ label: isTeams ? "Teams" : "Players" }], eyebrow: "Tournament Hub", title: isTeams ? "Teams" : "Players", lead: esc(plural(list.length, isTeams ? "team" : "player") + " across every Mathatised tournament.") });
    /* Filters: search, tournament, series, and sort order */
    var evs = model.events.filter(function (e) { return list.some(function (x) { return x.entries.some(function (en) { return en.ev === e; }); }); });
    var sers = model.series.filter(function (s) { return evs.some(function (e) { return e.series === s.key; }); });
    html += '<div class="container hub-body"><div class="hub-filters hub-filters--dir" role="group" aria-label="Filter ' + kind + '">' +
      '<label class="hub-search">' + icon("crosshair") + '<span class="sr-only">Search</span><input type="search" id="hub-search" placeholder="Search ' + (isTeams ? "teams" : "players") + '…" autocomplete="off"></label>' +
      '<label>Tournament <select id="hub-f-event"><option value="">All tournaments</option>' + evs.map(function (e) { return '<option value="' + esc(e.id) + '">' + esc(e.name) + "</option>"; }).join("") + "</select></label>" +
      '<label>Series <select id="hub-f-series"><option value="">All series</option>' + sers.map(function (s) { return '<option value="' + esc(s.key) + '">' + esc(s.name) + "</option>"; }).join("") + "</select></label>" +
      '<label>Sort <select id="hub-f-sort"><option value="name">A–Z</option><option value="events">Most tournaments</option><option value="titles">Most titles</option><option value="recent">Most recent</option></select></label>' +
      '<span class="hub-muted hub-small" id="hub-dir-count"></span></div>' +
      '<ul class="hub-dir" id="hub-dir">' + list.map(function (x) {
        var titles = x.entries.filter(function (e) { return e.place && e.place.from === 1 && e.place.final && e.ev.phase === "past"; }).length;
        var sub = isTeams ? plural(x.entries.length, "tournament") : (x.latestTeam ? x.latestTeam.team.name : plural(x.entries.length, "tournament"));
        var last = x.entries.reduce(function (m, e) { return String(e.ev.start || "") > m ? String(e.ev.start || "") : m; }, "");
        return '<li data-name="' + esc(Object.keys(x.names).join(" ").toLowerCase()) + '" data-sortname="' + esc(x.name.toLowerCase()) + '" data-events=" ' + esc(x.entries.map(function (e) { return e.ev.id; }).join(" ")) + ' " data-series=" ' +
          esc(x.entries.map(function (e) { return e.ev.series; }).join(" ")) + ' " data-count="' + x.entries.length + '" data-titles="' + titles + '" data-last="' + esc(last) + '"><a href="' + BASE + "/" + kind + "/" + esc(x.key) + '">' + logo(isTeams ? x.logo : x.photo, x.name, "hub-logo--sm" + (isTeams ? "" : " hub-avatar")) +
          "<span><strong>" + esc(x.name) + '</strong><span class="hub-muted hub-small">' + esc(sub) + (titles ? " · " + icon("trophy") + " " + titles : "") + "</span></span></a></li>";
      }).join("") + '</ul><p class="hub-empty" id="hub-dir-none" hidden>Nothing matches that search.</p></div>';
    return html;
  }
  var dirState = { q: "", ev: "", series: "", sort: "name" };
  function wireSearch() {
    var input = document.getElementById("hub-search");
    if (!input) return;
    var fe = document.getElementById("hub-f-event"), fs = document.getElementById("hub-f-series"), so = document.getElementById("hub-f-sort");
    var ul = document.getElementById("hub-dir");
    function apply() {
      dirState = { q: input.value.trim().toLowerCase(), ev: fe.value, series: fs.value, sort: so.value };
      var items = Array.prototype.slice.call(ul.children), shown = 0;
      items.forEach(function (li) {
        var ok = (!dirState.q || li.getAttribute("data-name").indexOf(dirState.q) > -1) &&
          (!dirState.ev || li.getAttribute("data-events").indexOf(" " + dirState.ev + " ") > -1) &&
          (!dirState.series || li.getAttribute("data-series").indexOf(" " + dirState.series + " ") > -1);
        li.hidden = !ok; if (ok) shown++;
      });
      var num = function (li, k) { return Number(li.getAttribute(k)) || 0; };
      items.sort(function (a, b) {
        var byName = a.getAttribute("data-sortname").localeCompare(b.getAttribute("data-sortname"));
        if (dirState.sort === "events") return num(b, "data-count") - num(a, "data-count") || byName;
        if (dirState.sort === "titles") return num(b, "data-titles") - num(a, "data-titles") || num(b, "data-count") - num(a, "data-count") || byName;
        if (dirState.sort === "recent") return b.getAttribute("data-last").localeCompare(a.getAttribute("data-last")) || byName;
        return byName;
      }).forEach(function (li) { ul.appendChild(li); });
      document.getElementById("hub-dir-none").hidden = shown > 0;
      document.getElementById("hub-dir-count").textContent = shown + " shown";
    }
    input.value = dirState.q; fe.value = dirState.ev; fs.value = dirState.series; so.value = dirState.sort;
    [fe, fs, so].forEach(function (el) { el.addEventListener("change", apply); });
    input.addEventListener("input", apply);
    apply();
  }

  /* Other names a team/player has used (ignoring upper/lower case differences) */
  function otherNames(x) {
    var seen = {}; seen[String(x.name).toLowerCase().trim()] = true;
    return Object.keys(x.names).filter(function (n) {
      var k = n.toLowerCase().trim();
      if (seen[k]) return false;
      seen[k] = true; return true;
    });
  }

  function placeCell(e) {
    if (!e.place) return '<span class="hub-muted">' + (e.ev.phase === "past" ? "—" : "In progress") + "</span>";
    var champ = e.place.final && e.place.from === 1 && e.ev.phase === "past";
    return '<span class="hub-place' + (champ ? " hub-place--1" : e.place.final && e.place.from <= 3 && e.ev.phase === "past" ? " hub-place--" + e.place.from : "") + '">' + (champ ? icon("trophy") + " " : "") + esc(rankLabel(e.place.from, e.place.to)) + "</span>";
  }

  function pageTeam(model, T) {
    setTitle(T.name, T.name + ": Mathatised Esports tournament history, results and rosters.");
    var titles = T.entries.filter(function (e) { return e.place && e.place.final && e.place.from === 1 && e.ev.phase === "past"; });
    var w = 0, l = 0, best = null;
    T.entries.forEach(function (e) { w += e.rec.w; l += e.rec.l; if (e.place && e.place.final && (!best || e.place.from < best.place.from)) best = e; });
    var former = (T.formerNames || []).filter(function (n) { return n.toLowerCase() !== T.name.toLowerCase(); });
    var names = otherNames(T).filter(function (n) { return former.indexOf(n) < 0; });
    var latest = T.latest || T.entries[0];
    var rk = overallRow(model, "teams", T.key), ptsOf = {};
    if (rk) rk.row.results.forEach(function (x) { ptsOf[x.ev.id] = x.pts; });
    var rate = ratingBlocks(model, "teams", T.key), hasRate = rate.rows.length > 0;
    var box = infobox(T.name, logo(T.logo, T.name, "hub-logo--xl"), [
      ["Ranking", rk ? '<a href="' + rankHref(BOARDS[0].key, "teams", DEF_MONTHS) + '">#' + rk.row.rank + " " + esc(BOARDS[0].name) + "</a> · " + fmtPts(rk.row.pts) + " pts" : ""]].concat(rate.rows, [
      ["Formerly", esc(former.join(", "))],
      ["Also known as", esc(names.join(", "))],
      ["Tournaments", esc(T.entries.length)],
      ["Titles", titles.length ? esc(titles.length) : ""],
      ["Best finish", best ? esc(rankLabel(best.place.from, best.place.to)) + ' <span class="hub-muted">(' + esc(best.ev.name) + ")</span>" : ""],
      ["Series record", esc(w + "–" + l)],
      ["Latest event", latest ? '<a href="' + latest.ev.url + '">' + esc(latest.ev.name) + "</a>" : ""]
    ]));
    var matches = [];
    T.entries.forEach(function (e) {
      e.ev.matches.forEach(function (m) {
        if (m.decided && ((m.teamA && m.teamA.id === e.team.id) || (m.teamB && m.teamB.id === e.team.id))) matches.push({ m: m, ev: e.ev });
      });
    });
    matches.sort(function (a, b) { return String(b.ev.start || "").localeCompare(String(a.ev.start || "")) || (b.m.seriesNo || 0) - (a.m.seriesNo || 0); });
    var html = subnav("teams") + head({ crumbs: [{ label: "Teams", href: BASE + "/teams" }, { label: T.name }], media: logo(T.logo, T.name, "hub-logo--lg"), eyebrow: "Team", title: T.name,
      lead: titles.length ? icon("trophy") + " " + titles.map(function (e) { return esc(e.ev.name) + " Champion"; }).join(" · ") : "" });
    html += '<div class="container hub-body hub-split"><div class="hub-main">' +
      (latest ? '<section class="hub-section"><h2>Roster</h2><p class="hub-muted hub-small">At ' + esc(latest.ev.name) + "</p>" + roster(model, latest.players) + "</section>" : "") +
      '<section class="hub-section"><h2>Tournament results</h2><div class="hub-table-wrap"><table class="hub-table"><thead><tr><th scope="col">Date</th><th scope="col">Tournament</th><th scope="col">Place</th><th scope="col" class="num">Pts</th>' + (hasRate ? '<th scope="col" class="num">Rating</th>' : "") + '<th scope="col" class="num">W–L</th><th scope="col">Roster</th></tr></thead><tbody>' +
      T.entries.map(function (e) {
        return '<tr><td class="nowrap">' + esc(shortDate(e.ev.start)) + '</td><td><a href="' + e.ev.url + '">' + esc(e.ev.name) + "</a></td><td>" + placeCell(e) + '</td><td class="num">' + (ptsOf[e.ev.id] != null ? fmtPts(ptsOf[e.ev.id]) : '<span class="hub-muted">—</span>') + "</td>" + (hasRate ? '<td class="num nowrap">' + rateCell(rate.evRate[e.ev.id]) + "</td>" : "") + '<td class="num">' + (e.ev.archive ? "—" : e.rec.w + "–" + e.rec.l) + "</td><td>" +
          e.players.filter(function (p) { return p.role === "starter" || p.role === "substitute"; }).map(function (p) {
            return '<a href="' + BASE + "/players/" + esc(playerKey(model, p)) + '">' + esc(p.displayName) + "</a>";
          }).join(", ") + "</td></tr>";
      }).join("") + "</tbody></table></div></section>" + rate.charts +
      (matches.length ? '<section class="hub-section"><h2>Recent matches</h2><div class="hub-mlist">' + matches.slice(0, 12).map(function (x) { return matchRow(model, x.ev, x.m); }).join("") + "</div></section>" : "") +
      "</div>" + box + "</div>";
    return html;
  }

  function pagePlayer(model, P) {
    setTitle(P.name, P.name + ": Mathatised Esports tournament history.");
    var titles = P.entries.filter(function (e) { return e.place && e.place.final && e.place.from === 1 && e.ev.phase === "past"; });
    var names = otherNames(P);
    var cur = P.latestTeam;
    var teams = {};
    P.entries.forEach(function (e) { if (e.teamKey) teams[e.teamKey] = e.team.name; });
    var rk = overallRow(model, "players", P.key), ptsOf = {};
    if (rk) rk.row.results.forEach(function (x) { ptsOf[x.ev.id] = x.pts; });
    var rate = ratingBlocks(model, "players", P.key), hasRate = rate.rows.length > 0;
    var box = infobox(P.name, logo(P.photo, P.name, "hub-logo--xl hub-avatar"), [
      ["Ranking", rk ? '<a href="' + rankHref(BOARDS[0].key, "players", DEF_MONTHS) + '">#' + rk.row.rank + " " + esc(BOARDS[0].name) + "</a> · " + fmtPts(rk.row.pts) + " pts" : ""]].concat(rate.rows, [
      ["Alternate IDs", esc(names.join(", "))],
      ["Country", esc(P.country || "")],
      ["Latest team", cur ? '<a href="' + BASE + "/teams/" + esc(cur.key) + '">' + esc(cur.team.name) + "</a>" : ""],
      ["Teams", Object.keys(teams).map(function (k) { return '<a href="' + BASE + "/teams/" + esc(k) + '">' + esc(teams[k]) + "</a>"; }).join(", ")],
      ["Tournaments", esc(P.entries.length)],
      ["Titles", titles.length ? esc(titles.length) : ""]
    ]));
    var html = subnav("players") + head({ crumbs: [{ label: "Players", href: BASE + "/players" }, { label: P.name }], media: logo(P.photo, P.name, "hub-logo--lg hub-avatar"), eyebrow: "Player", title: P.name,
      lead: titles.length ? icon("trophy") + " " + titles.map(function (e) { return esc(e.ev.name) + " Champion"; }).join(" · ") : "" });
    html += '<div class="container hub-body hub-split"><div class="hub-main"><section class="hub-section"><h2>Tournament results</h2><div class="hub-table-wrap"><table class="hub-table"><thead><tr><th scope="col">Date</th><th scope="col">Tournament</th><th scope="col">Team</th><th scope="col">Role</th><th scope="col">Place</th><th scope="col" class="num">Pts</th>' + (hasRate ? '<th scope="col" class="num">Rating</th>' : "") + "</tr></thead><tbody>" +
      P.entries.map(function (e) {
        return '<tr><td class="nowrap">' + esc(shortDate(e.ev.start)) + '</td><td><a href="' + e.ev.url + '">' + esc(e.ev.name) + "</a></td><td>" + (e.teamKey ? teamLink(model, e.team, e.ev) : '<span class="hub-muted">—</span>') + "</td><td>" + esc(ROLE[e.role] || e.role || "") + (e.dnp ? ' <span class="hub-muted">(did not play)</span>' : "") + "</td><td>" + placeCell(e) + '</td><td class="num">' + (ptsOf[e.ev.id] != null ? fmtPts(ptsOf[e.ev.id]) : '<span class="hub-muted">—</span>') + "</td>" + (hasRate ? '<td class="num nowrap">' + rateCell(rate.evRate[e.ev.id]) + "</td>" : "") + "</tr>";
      }).join("") + "</tbody></table></div></section>" + rate.charts + "</div>" + box + "</div>";
    return html;
  }

  /* ------------------------------------------------------------ match dialog */
  var openMatchId = null;
  function openMatch(id) {
    var model = state.model, x = model && model.matches[id];
    if (!x || !dialog) return;
    openMatchId = id;
    dialog.innerHTML = matchDetail(model, x.ev, x.m);
    if (!dialog.open) { if (dialog.showModal) dialog.showModal(); else dialog.setAttribute("open", ""); }
  }
  function matchDetail(model, ev, m) {
    var live = isLive(m, ev.doc);
    var games = (m.games || []).filter(function (g) { return g.a != null || g.b != null; });
    return '<div class="hub-dialog-inner"><div class="hub-dialog-head"><p class="eyebrow">' + esc(ev.name) + " · " + esc(m.stageName) + "</p>" +
      '<h2 id="hub-match-title">' + esc(m.roundName || "Match") + (m.code ? ' <span class="hub-muted">' + esc(m.code) + "</span>" : "") + "</h2>" +
      '<button type="button" class="icon-btn hub-dialog-close" aria-label="Close" data-close>' + icon("close") + "</button></div>" +
      '<div class="hub-md-score">' +
      '<div class="hub-md-team' + (m.winner === "a" ? " is-win" : "") + '">' + logo(m.teamA && m.teamA.logo, m.teamA ? m.teamA.name : "?", "hub-logo--md") + "<span>" + esc(m.teamA ? m.teamA.name : m.placeholderA || "TBD") + "</span></div>" +
      '<div class="hub-md-num">' + (m.decided || live ? esc(score(m, "a")) + "<i>–</i>" + esc(score(m, "b")) : "vs") + "</div>" +
      '<div class="hub-md-team' + (m.winner === "b" ? " is-win" : "") + '">' + logo(m.teamB && m.teamB.logo, m.teamB ? m.teamB.name : "?", "hub-logo--md") + "<span>" + esc(m.teamB ? m.teamB.name : m.placeholderB || "TBD") + "</span></div></div>" +
      '<p class="hub-md-meta">' + [live ? '<span class="hub-chip hub-chip--live"><span class="hub-dot"></span>Live</span>' : "", esc(m.formatLabel || ""), m.status === "forfeit" ? "Forfeit" : "", m.scheduledTime ? esc(m.scheduledDate + " · " + m.scheduledTime + (m.scheduledZone ? " " + m.scheduledZone : "")) : ""].filter(Boolean).join(" · ") + "</p>" +
      (games.length ? '<table class="hub-table hub-table--games"><thead><tr><th scope="col">Game</th><th scope="col" class="num">' + esc(m.teamA ? m.teamA.shortName || m.teamA.name : "A") + '</th><th scope="col" class="num">' + esc(m.teamB ? m.teamB.shortName || m.teamB.name : "B") + "</th><th></th></tr></thead><tbody>" +
        games.map(function (g) {
          return "<tr><td>Game " + esc(g.number) + '</td><td class="num' + (g.winner === "a" ? " is-win" : "") + '">' + esc(g.a) + '</td><td class="num' + (g.winner === "b" ? " is-win" : "") + '">' + esc(g.b) + "</td><td>" + (g.overtime ? '<span class="hub-chip">OT</span>' : "") + "</td></tr>";
        }).join("") + "</tbody></table>" : '<p class="hub-muted">' + (m.decided ? "Game scores weren't recorded for this match." : "Game scores appear here as the match is played.") + "</p>") +
      "</div>";
  }
  if (dialog) {
    dialog.addEventListener("click", function (e) {
      if (e.target === dialog || (e.target.closest && e.target.closest("[data-close]"))) dialog.close();
    });
    dialog.addEventListener("close", function () { openMatchId = null; });
  }

  /* --------------------------------------------------------------- render */
  function notFound(what) {
    setTitle("Not found");
    return subnav("") + head({ eyebrow: "Tournament Hub", title: "We couldn't find that " + what, lead: 'It may have been renamed or not published yet. <a href="' + BASE + '">Back to the Tournament Hub</a>.' });
  }

  /* The site menu has both "Tournament Hub" and "Rankings"; mark the one this page belongs to. */
  function syncNav() {
    var onRk = location.pathname.indexOf(BASE + "/rankings") === 0;
    Array.prototype.forEach.call(document.querySelectorAll(".main-nav a, #mobile-menu a"), function (a) {
      var h = a.getAttribute("href");
      if (h !== BASE && h !== BASE + "/rankings") return;
      var on = h === BASE ? !onRk : onRk;
      if (a.classList.contains("nav-link")) a.classList.toggle("is-active", on);
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }

  var lastPath = "";
  function render(navigated) {
    var model = state.model;
    if (state.status === "loading") return;
    if (!model || (!model.events.length && state.status !== "ok")) {
      root.innerHTML = subnav("") + head({
        eyebrow: "Tournament Hub", title: state.status === "offline" ? "The Tournament Hub can't load right now" : "No tournaments published yet",
        lead: state.status === "offline" ? "Check your connection and try again in a moment." : "Tournaments appear here as soon as they are published."
      });
      return;
    }
    var b = parseRoute(), html = "", after = null;
    if (navigated) dirState = { q: "", ev: "", series: "", sort: "name" };

    /* Links from the old live-bracket site: /hub/e/<event>/... */
    if (b[0] === "e" && !b[1]) return go(BASE, true);
    if (b[0] === "e" && b[1]) {
      var old = model.bySlug[b[1]];
      if (!old) { root.innerHTML = notFound("tournament"); return; }
      var rest = b.slice(2);
      if (rest[0] === "teams" && rest[1]) {
        var ot = (old.doc.teams || []).filter(function (t) { return t.slug === rest[1] || t.id === rest[1]; })[0];
        return go(ot ? BASE + "/teams/" + teamKeyOf(model, ot, old) : old.url + "/teams", true);
      }
      return go(old.url + (rest[0] ? "/" + rest[0] : ""), true);
    }

    if (!b.length) html = pageHome(model);
    else if (b[0] === ORG_KEY) html = pageOrganizer(model);
    else if (b[0] === "rankings") {
      if (b[1] === "awards" && !b[2]) {
        if (!AWARDS_ON) return go(BASE + "/rankings", true); /* awards switched off in config.js */
        html = pageAwards(model);
      } else if (b[1] === "rating" && RATING_ON) {
        html = (!b[2] || /^\dv\d$/.test(b[2])) && (!b[3] || b[3] === "players" || b[3] === "teams") && !b[4] ? pageRating(model, b[2] || "", b[3] === "teams" ? "teams" : "players") : notFound("rating");
      } else {
        var rb = boardOf(b[1] || BOARDS[0].key);
        html = rb && (!b[2] || b[2] === "players" || b[2] === "teams") && !b[3] ? pageRankings(model, rb, b[2] === "teams" ? "teams" : "players", monthsParam()) : notFound("ranking");
      }
    } else if (b[0] === "teams") {
      if (!b[1]) { html = directory(model, "teams"); after = wireSearch; }
      else if (!model.teams[b[1]] && byOldName(model.teams, b[1])) return go(BASE + "/teams/" + byOldName(model.teams, b[1]).key, true);
      else html = !model.teams[b[1]] ? notFound("team") : isPublic(model, model.teams[b[1]]) ? pageTeam(model, model.teams[b[1]]) : hiddenPage("team", model.teams[b[1]]);
    } else if (b[0] === "players") {
      if (!b[1]) { html = directory(model, "players"); after = wireSearch; }
      else {
        var pa = aliasMap(HUB.players)[b[1]];
        var P = model.players[b[1]] || (pa && model.players[pa.key]);
        if (!P) { var oldP = byOldName(model.players, b[1]); if (oldP) return go(BASE + "/players/" + oldP.key, true); }
        html = !P ? notFound("player") : isPublic(model, P) ? pagePlayer(model, P) : hiddenPage("player", P);
      }
    } else if (b.length === 1 && model.bySlug[b[0]] && !model.seriesMap[b[0]]) {
      return go(model.bySlug[b[0]].url, true);
    } else if (b.length === 1) {
      html = model.seriesMap[b[0]] ? pageSeries(model, model.seriesMap[b[0]]) : notFound("page");
    } else {
      var ev = model.byUrl[b[0] + "/" + b[1]];
      if (!ev) html = notFound("tournament");
      else if (!b[2]) html = pageEventOverview(model, ev);
      else if (b[2] === "matches") { html = pageEventMatches(model, ev); after = wireMatchFilters; }
      else if (b[2] === "teams") html = pageEventTeams(model, ev);
      else {
        var st = (ev.doc.stages || []).filter(function (s) { return stageSlug(s) === b[2] || s.id === b[2]; })[0];
        html = st ? pageEventStage(model, ev, st) : notFound("stage");
      }
    }
    root.innerHTML = html;
    syncNav();
    if (after) after();
    /* switching tabs or filters inside the rankings keeps the scroll position */
    var stay = navigated && lastPath.indexOf(BASE + "/rankings") === 0 && location.pathname.indexOf(BASE + "/rankings") === 0;
    lastPath = location.pathname;
    if (navigated) { if (!stay) window.scrollTo(0, 0); filterState = { t: "", s: "" }; }
    if (openMatchId && dialog && dialog.open) openMatch(openMatchId);
  }

  /* ----------------------------------------------------------------- start */
  function anyLive() { return state.model && state.model.events.some(function (e) { return e.phase === "live"; }); }
  var timer = null;
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(function () {
      if (document.hidden) return schedule();
      var before = JSON.stringify(Object.keys(state.docs).map(function (k) { return state.docs[k].publishedAt; })) + (state.index ? state.index.publishedAt : "");
      loadAll(false).then(function () {
        var now = JSON.stringify(Object.keys(state.docs).map(function (k) { return state.docs[k].publishedAt; })) + (state.index ? state.index.publishedAt : "");
        if (now !== before) {
          /* keep the user's place and any filter while the page refreshes */
          var y = window.scrollY, active = document.activeElement && document.activeElement.id;
          var searchVal = document.getElementById("hub-search") ? document.getElementById("hub-search").value : null;
          render(false);
          if (searchVal != null && document.getElementById("hub-search")) { var s = document.getElementById("hub-search"); s.value = searchVal; s.dispatchEvent(new Event("input")); }
          if (active && document.getElementById(active)) document.getElementById(active).focus();
          window.scrollTo(0, y);
        }
        schedule();
      });
    }, anyLive() ? 5000 : 30000);
  }
  document.addEventListener("visibilitychange", function () { if (!document.hidden) { clearTimeout(timer); timer = setTimeout(function () { schedule(); }, 0); } });

  loadAll(true).then(function () { render(false); schedule(); });
})();
