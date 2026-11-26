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
    var t = String(text || "").toLowerCase();
    var list = HUB.series || [];
    for (var i = 0; i < list.length; i++) {
      var words = list[i].match || [];
      for (var j = 0; j < words.length; j++) if (t.indexOf(String(words[j]).toLowerCase()) > -1) return list[i].key;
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

    index.events.forEach(function (s) {
      var doc = state.docs[s.id];
      if (!doc) return;
      var cfg = (HUB.events || {})[s.slug] || {};
      var series = cfg.series || seriesFor(s.name + " " + s.slug);
      if (!model.seriesMap[series]) {
        var other = { key: series, name: series === "other" ? "Other Tournaments" : series, about: "", page: "", events: [] };
        model.series.push(other); model.seriesMap[series] = other;
      }
      var path = slugify(cfg.path || s.slug.replace(new RegExp("^" + series + "-"), ""));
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
          var pa = playerAlias[slugify(p.displayName)];
          var pkey = pa ? pa.key : slugify(p.displayName);
          ev.soloKey[t.id] = pkey;
          var P = model.players[pkey] || (model.players[pkey] = { key: pkey, name: pa ? pa.name : p.displayName, names: {}, entries: [], photo: null, country: null, lastStart: "" });
          P.names[p.displayName] = true;
          P.entries.push({ ev: ev, teamKey: null, team: t, role: "starter", place: placeOf[t.id] || null, rec: recordOf(t) });
          if ((ev.start || "") >= P.lastStart) { P.lastStart = ev.start || ""; if (!pa) P.name = p.displayName; }
          var photo = safeImg(p.photo) ? p.photo : safeImg(t.logo) ? t.logo : null;
          if (photo && !P.photo) P.photo = photo;
          if (p.country) P.country = p.country;
        });
        return;
      }

      (doc.teams || []).forEach(function (t) {
        var a = teamAlias[slugify(t.name)];
        var key = a ? a.key : (t.slug || slugify(t.name));
        var T = model.teams[key] || (model.teams[key] = { key: key, name: a ? a.name : t.name, names: {}, entries: [], logo: null, lastStart: "" });
        T.names[t.name] = true;
        var rec = { w: 0, l: 0 };
        matches.forEach(function (m) {
          if (!m.decided || !m.winner || m.winner === "draw") return;
          var side = m.teamA && m.teamA.id === t.id ? "a" : m.teamB && m.teamB.id === t.id ? "b" : null;
          if (!side) return;
          if (m.winner === side) rec.w++; else rec.l++;
        });
        var entry = { ev: ev, team: t, place: placeOf[t.id] || null, rec: rec, players: t.players || [] };
        T.entries.push(entry);
        if ((ev.start || "") >= T.lastStart) { T.lastStart = ev.start || ""; if (safeImg(t.logo)) T.logo = t.logo; if (!a) T.name = t.name; T.latest = entry; }
        else if (!T.logo && safeImg(t.logo)) T.logo = t.logo;

        (t.players || []).forEach(function (p) {
          var pa = playerAlias[slugify(p.displayName)];
          var pkey = pa ? pa.key : slugify(p.displayName);
          var P = model.players[pkey] || (model.players[pkey] = { key: pkey, name: pa ? pa.name : p.displayName, names: {}, entries: [], photo: null, country: null, lastStart: "" });
          P.names[p.displayName] = true;
          P.entries.push({ ev: ev, teamKey: key, team: t, role: p.role, place: placeOf[t.id] || null });
          if ((ev.start || "") >= P.lastStart) { P.lastStart = ev.start || ""; if (!pa) P.name = p.displayName; }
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
        if (href !== location.pathname) go(href);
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
    var items = [["", "Overview", BASE], ["tournaments", "Tournaments", BASE + "#all"], ["teams", "Teams", BASE + "/teams"], ["players", "Players", BASE + "/players"], [ORG_KEY, "Organizer", BASE + "/" + ORG_KEY]];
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

  function stageSlug(st) { return st.slug || slugify(st.name); }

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
          return '<tr class="' + (r.zone ? "zone-" + esc(r.zone) : "") + '"' + (r.zoneLabel ? ' title="' + esc(r.zoneLabel) + '"' : "") + '><td class="num">' + esc(r.groupRank || r.rank) + "</td><td>" + teamLink(model, r.team, ev) + '</td><td class="num">' + r.played + '</td><td class="num">' + r.wins + "</td>" +
            (draws ? '<td class="num">' + r.draws + "</td>" : "") + '<td class="num">' + r.losses + '</td><td class="num">' + (r.gameDiff > 0 ? "+" : "") + r.gameDiff + '</td><td class="num"><strong>' + r.points + "</strong></td></tr>";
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

  var ROLE = { starter: "Player", substitute: "Substitute", coach: "Coach", manager: "Manager" };
  function roster(model, players) {
    if (!players || !players.length) return '<p class="hub-muted hub-small">Roster not published.</p>';
    return '<ul class="hub-roster">' + players.map(function (p) {
      var pa = aliasMap(HUB.players)[slugify(p.displayName)];
      var key = pa ? pa.key : slugify(p.displayName);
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
      .sort(function (a, b) { return a.name.localeCompare(b.name, undefined, { sensitivity: "base" }); });
    setTitle(isTeams ? "Teams" : "Players", isTeams ? "Every team that has played a Mathatised Esports tournament." : "Every player who has played a Mathatised Esports tournament.");
    var html = subnav(kind) + head({ crumbs: [{ label: isTeams ? "Teams" : "Players" }], eyebrow: "Tournament Hub", title: isTeams ? "Teams" : "Players", lead: esc(plural(list.length, isTeams ? "team" : "player") + " across every Mathatised tournament.") });
    html += '<div class="container hub-body"><label class="hub-search">' + icon("crosshair") + '<span class="sr-only">Search</span><input type="search" id="hub-search" placeholder="Search ' + (isTeams ? "teams" : "players") + '…" autocomplete="off"></label>' +
      '<ul class="hub-dir" id="hub-dir">' + list.map(function (x) {
        var titles = x.entries.filter(function (e) { return e.place && e.place.from === 1 && e.place.final && e.ev.phase === "past"; }).length;
        var sub = isTeams ? plural(x.entries.length, "tournament") : (x.latestTeam ? x.latestTeam.team.name : plural(x.entries.length, "tournament"));
        return '<li data-name="' + esc(Object.keys(x.names).join(" ").toLowerCase()) + '"><a href="' + BASE + "/" + kind + "/" + esc(x.key) + '">' + logo(isTeams ? x.logo : x.photo, x.name, "hub-logo--sm" + (isTeams ? "" : " hub-avatar")) +
          "<span><strong>" + esc(x.name) + '</strong><span class="hub-muted hub-small">' + esc(sub) + (titles ? " · " + icon("trophy") + " " + titles : "") + "</span></span></a></li>";
      }).join("") + '</ul><p class="hub-empty" id="hub-dir-none" hidden>Nothing matches that search.</p></div>';
    return html;
  }
  function wireSearch() {
    var input = document.getElementById("hub-search");
    if (!input) return;
    input.addEventListener("input", function () {
      var q = input.value.trim().toLowerCase(), any = false;
      Array.prototype.forEach.call(document.querySelectorAll("#hub-dir li"), function (li) {
        var ok = !q || li.getAttribute("data-name").indexOf(q) > -1;
        li.hidden = !ok; if (ok) any = true;
      });
      document.getElementById("hub-dir-none").hidden = any;
    });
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
    var names = otherNames(T);
    var latest = T.latest || T.entries[0];
    var box = infobox(T.name, logo(T.logo, T.name, "hub-logo--xl"), [
      ["Also known as", esc(names.join(", "))],
      ["Tournaments", esc(T.entries.length)],
      ["Titles", titles.length ? esc(titles.length) : ""],
      ["Best finish", best ? esc(rankLabel(best.place.from, best.place.to)) + ' <span class="hub-muted">(' + esc(best.ev.name) + ")</span>" : ""],
      ["Series record", esc(w + "–" + l)],
      ["Latest event", latest ? '<a href="' + latest.ev.url + '">' + esc(latest.ev.name) + "</a>" : ""]
    ]);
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
      '<section class="hub-section"><h2>Tournament results</h2><div class="hub-table-wrap"><table class="hub-table"><thead><tr><th scope="col">Date</th><th scope="col">Tournament</th><th scope="col">Place</th><th scope="col" class="num">W–L</th><th scope="col">Roster</th></tr></thead><tbody>' +
      T.entries.map(function (e) {
        return '<tr><td class="nowrap">' + esc(shortDate(e.ev.start)) + '</td><td><a href="' + e.ev.url + '">' + esc(e.ev.name) + "</a></td><td>" + placeCell(e) + '</td><td class="num">' + (e.ev.archive ? "—" : e.rec.w + "–" + e.rec.l) + "</td><td>" +
          e.players.filter(function (p) { return p.role === "starter" || p.role === "substitute"; }).map(function (p) {
            var pa = aliasMap(HUB.players)[slugify(p.displayName)];
            return '<a href="' + BASE + "/players/" + esc(pa ? pa.key : slugify(p.displayName)) + '">' + esc(p.displayName) + "</a>";
          }).join(", ") + "</td></tr>";
      }).join("") + "</tbody></table></div></section>" +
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
    var box = infobox(P.name, logo(P.photo, P.name, "hub-logo--xl hub-avatar"), [
      ["Alternate IDs", esc(names.join(", "))],
      ["Country", esc(P.country || "")],
      ["Latest team", cur ? '<a href="' + BASE + "/teams/" + esc(cur.key) + '">' + esc(cur.team.name) + "</a>" : ""],
      ["Teams", Object.keys(teams).map(function (k) { return '<a href="' + BASE + "/teams/" + esc(k) + '">' + esc(teams[k]) + "</a>"; }).join(", ")],
      ["Tournaments", esc(P.entries.length)],
      ["Titles", titles.length ? esc(titles.length) : ""]
    ]);
    var html = subnav("players") + head({ crumbs: [{ label: "Players", href: BASE + "/players" }, { label: P.name }], media: logo(P.photo, P.name, "hub-logo--lg hub-avatar"), eyebrow: "Player", title: P.name,
      lead: titles.length ? icon("trophy") + " " + titles.map(function (e) { return esc(e.ev.name) + " Champion"; }).join(" · ") : "" });
    html += '<div class="container hub-body hub-split"><div class="hub-main"><section class="hub-section"><h2>Tournament results</h2><div class="hub-table-wrap"><table class="hub-table"><thead><tr><th scope="col">Date</th><th scope="col">Tournament</th><th scope="col">Team</th><th scope="col">Role</th><th scope="col">Place</th></tr></thead><tbody>' +
      P.entries.map(function (e) {
        return '<tr><td class="nowrap">' + esc(shortDate(e.ev.start)) + '</td><td><a href="' + e.ev.url + '">' + esc(e.ev.name) + "</a></td><td>" + (e.teamKey ? teamLink(model, e.team, e.ev) : '<span class="hub-muted">—</span>') + "</td><td>" + esc(ROLE[e.role] || e.role || "") + "</td><td>" + placeCell(e) + "</td></tr>";
      }).join("") + "</tbody></table></div></section></div>" + box + "</div>";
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
          return "<tr><td>Game " + g.number + '</td><td class="num' + (g.winner === "a" ? " is-win" : "") + '">' + esc(g.a) + '</td><td class="num' + (g.winner === "b" ? " is-win" : "") + '">' + esc(g.b) + "</td><td>" + (g.overtime ? '<span class="hub-chip">OT</span>' : "") + "</td></tr>";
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
    else if (b[0] === "teams") {
      if (!b[1]) { html = directory(model, "teams"); after = wireSearch; }
      else html = model.teams[b[1]] ? pageTeam(model, model.teams[b[1]]) : notFound("team");
    } else if (b[0] === "players") {
      if (!b[1]) { html = directory(model, "players"); after = wireSearch; }
      else {
        var pa = aliasMap(HUB.players)[b[1]];
        var P = model.players[b[1]] || (pa && model.players[pa.key]);
        html = P ? pagePlayer(model, P) : notFound("player");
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
    if (after) after();
    if (navigated) { window.scrollTo(0, 0); filterState = { t: "", s: "" }; }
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
