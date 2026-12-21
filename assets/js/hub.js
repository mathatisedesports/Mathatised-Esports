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

  /* ------------------------------------------------------------- helpers */
  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function icon(name, cls) { return SITE.icon ? SITE.icon(name, cls) : ""; }
  function slugify(t) {
    return String(t || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "item";
  }
  /* A page address from a name. Names with no Latin letters or digits (Arabic-only,
     emoji-only…) would all become "item", so they get a short stable code instead.
     api/hub-page.js uses the same rule. */
  function hash36(s) { var h = 5381; s = String(s); for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
  function nameKey(name, id) {
    var k = slugify(name);
    return k !== "item" || /item/i.test(String(name)) ? k : "n-" + hash36(id || String(name).trim());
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
  /* Match times in the visitor's own time zone (the tool sends an exact moment, scheduledAt). */
  function localWhen(m) {
    var d = m.scheduledAt ? new Date(m.scheduledAt) : null;
    if (!d || isNaN(d)) return m.scheduledTime ? [m.scheduledDate, m.scheduledTime + (m.scheduledZone ? " " + m.scheduledZone : "")].filter(Boolean).join(" · ") : (m.scheduledDate || "");
    var t; try { t = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); } catch (e) { t = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); }
    return d.getDate() + " " + MONTHS[d.getMonth()] + " " + d.getFullYear() + " · " + t;
  }
  /* A match's start as a number for sorting (times may come with different offsets); unscheduled last. */
  function whenMs(m) { var t = Date.parse(m && m.scheduledAt || ""); return isNaN(t) ? 8.64e15 : t; }
  var ZONE = (function () {
    try {
      var p = new Intl.DateTimeFormat([], { timeZoneName: "short" }).formatToParts(new Date()).filter(function (x) { return x.type === "timeZoneName"; })[0];
      return p ? p.value : "";
    } catch (e) { return ""; }
  })();
  /* The note above a list of matches: times are shown in your own time zone */
  function timesNote(ev) {
    var any = ev.matches.some(function (m) { return m.scheduledAt; });
    return any ? "Times are in your time zone" + (ZONE ? " (" + ZONE + ")" : "") : (ev.doc.timesIn || "");
  }
  /* Two letters for a logo placeholder; works for any alphabet (Arabic, accents…), "?" for emoji-only names. */
  function initials(name) {
    var w;
    try { w = String(name || "").replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/); }
    catch (e) { w = String(name || "").replace(/[^A-Za-z0-9 ]/g, " ").trim().split(/\s+/); }
    var first = function (s) { return s ? Array.from(s)[0] : ""; };
    return ((first(w[0]) || "?") + first(w[1])).toUpperCase();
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
  /* Outside links from the tool (watch, replay, sign-up): full web addresses only. */
  function safeLink(url) { var u = String(url == null ? "" : url).trim(); return /^https?:\/\/[^\s"'<>]+$/i.test(u) && u.length <= 500 ? u : ""; }
  var DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  /* "Wed 16 Dec" in the visitor's own time zone */
  function dayLabel(ms) { var d = new Date(ms); return DAYS[d.getDay()] + " " + d.getDate() + " " + MONTHS[d.getMonth()]; }
  function startOfDay(ms) { var d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }
  function addDays(ms, n) { var d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime(); }
  /* A moment as "16 Dec, 6:00 pm" in the visitor's time zone ("16 Dec 2026" for a plain date) */
  function localMoment(iso, withYear) {
    var plain = /^\d{4}-\d{2}-\d{2}$/.test(String(iso || ""));
    var d = plain ? new Date(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) : new Date(iso);
    if (!iso || isNaN(d)) return "";
    var date = d.getDate() + " " + MONTHS[d.getMonth()] + (withYear || plain ? " " + d.getFullYear() : "");
    if (plain) return date;
    var t; try { t = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); } catch (e) { t = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); }
    return date + ", " + t;
  }
  /* Sign-ups (from the tool): "open" (until closesAt), "soon" (opens at opensAt) or "closed". A plain
     closing date means the end of that day. */
  function regState(reg, now) {
    if (!reg || typeof reg !== "object") return null;
    now = now == null ? Date.now() : now;
    function at(iso, end) {
      if (!iso) return null;
      if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) { var d = new Date(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10) + (end ? 1 : 0)); return d.getTime() - (end ? 1 : 0); }
      var t = Date.parse(iso); return isNaN(t) ? null : t;
    }
    var open = at(reg.opensAt, false), close = at(reg.closesAt, true);
    if (close != null && now > close) return { state: "closed" };
    if (open != null && now < open) return { state: "soon", opens: reg.opensAt, closes: reg.closesAt || null };
    return { state: "open", closes: reg.closesAt || null };
  }
  /* Where the Register button goes: the site's own sign-up form when the event uses it, the
     tool's sign-up link, or (neither) the usual registration link / Discord. */
  function regLink(ev) {
    var reg = ev.registration || {};
    if (reg.formEnabled) return { url: BASE + "/register/" + encodeURIComponent(ev.slug), own: true };
    var url = safeLink(reg.link) || safeLink(SITE.registrationUrl) || (social("discord") || {}).url || "";
    return url ? { url: url, own: false } : null;
  }
  function regText(r) {
    if (!r) return "";
    if (r.state === "soon") return "Registration opens " + localMoment(r.opens);
    if (r.state === "open") return r.closes ? "Registration open until " + localMoment(r.closes) : "Registration is open";
    return "Registration is closed";
  }
  /* A match the tool has put on stream (marked "On air", or its featured match), while not finished */
  function onStream(m, doc) { return !m.decided && (!!m.onAir || (!!doc && m.id === doc.liveMatchId)); }
  /* A match's own address inside its tournament: its code ("ub-final", "m3"), made unique */
  function matchKeys(matches) {
    var keys = {}, count = {};
    function base(m) { var c = String(m.code || "").trim(); return c ? slugify(c) : ""; }
    matches.forEach(function (m) { var b = base(m); if (b && b !== "item") count[b] = (count[b] || 0) + 1; });
    var used = {};
    matches.forEach(function (m) {
      var b = base(m), k = b && b !== "item" && count[b] === 1 ? b : b && b !== "item" ? slugify((m.stageName || "") + "-" + m.code) : "";
      if (!k || k === "item" || used[k]) k = String(m.id);
      used[k] = true; keys[m.id] = k;
    });
    return keys;
  }
  function matchUrl(ev, m) { return ev.url + "/matches/" + encodeURIComponent((ev.matchKey && ev.matchKey[m.id]) || m.id); }
  function sideName(m, s) { var t = s === "a" ? m.teamA : m.teamB; return t ? t.name : (s === "a" ? m.placeholderA : m.placeholderB) || "TBD"; }
  /* "Add to calendar": a small .ics file made here in the browser */
  function icsText(ev, m) {
    var t = Date.parse(m.scheduledAt || "");
    if (isNaN(t)) return "";
    var mins = Math.max(30, (Number(m.maxGames) || 3) * 15);
    var f = function (ms) { return new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""); };
    var tx = function (s) { return String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n"); };
    var url = (location.origin && /^https?:/.test(location.origin) ? location.origin : "https://mathatisedesports.com") + matchUrl(ev, m);
    return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Mathatised Esports//Tournament Hub//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT",
      "UID:" + tx(String(m.id)) + "@mathatisedesports.com", "DTSTAMP:" + f(Date.now()), "DTSTART:" + f(t), "DTEND:" + f(t + mins * 60000),
      "SUMMARY:" + tx(sideName(m, "a") + " vs " + sideName(m, "b") + " · " + ev.name),
      "DESCRIPTION:" + tx([m.stageName, m.roundName].filter(Boolean).join(" · ") + "\n" + url), "URL:" + url,
      "END:VEVENT", "END:VCALENDAR"].join("\r\n") + "\r\n";
  }
  function downloadIcs(id) {
    var x = state.model && state.model.matches[id];
    var text = x ? icsText(x.ev, x.m) : "";
    if (!text) return;
    var name = slugify(sideName(x.m, "a") + "-vs-" + sideName(x.m, "b")) + ".ics", a = document.createElement("a"), url = null;
    try { url = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" })); } catch (e) { url = "data:text/calendar;charset=utf-8," + encodeURIComponent(text); }
    a.href = url; a.download = name; a.style.display = "none";
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    if (url.indexOf("blob:") === 0) setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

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
    var changed = false;
    return getJSON("/api/site").then(function (index) {
      if (!index || !Array.isArray(index.events)) { changed = state.status !== "empty"; state.status = "empty"; state.index = null; return; }
      if (!state.index || state.index.publishedAt !== index.publishedAt) changed = true;
      /* the tool's Public site switches (page minimum, skill rating) also redraw the Hub */
      else if (JSON.stringify(state.index.visibility || null) !== JSON.stringify(index.visibility || null)) changed = true;
      state.index = index;
      /* forget events the tool no longer publishes */
      var listed = {};
      index.events.forEach(function (s) { listed[s.id] = true; });
      Object.keys(state.docs).forEach(function (id) { if (!listed[id]) { delete state.docs[id]; changed = true; } });
      /* Fetch events we don't have yet, or whose summary says they changed. "rev" is a
         fingerprint of the whole published page, so it also catches team merges and
         renames that don't change the tournament itself (older tools only send updatedAt). */
      var need = index.events.filter(function (s) {
        var d = state.docs[s.id];
        if (!d || !d.event || s.phase === "live") return true;
        return s.rev ? d.event.rev !== s.rev : d.event.updatedAt !== s.updatedAt;
      });
      return Promise.all(need.map(function (s) {
        return getJSON("/api/event?id=" + encodeURIComponent(s.id)).then(function (d) {
          if (!d || !d.event) return;
          var old = state.docs[s.id];
          if (!old || old.publishedAt !== d.publishedAt) changed = true;
          state.docs[s.id] = d;
        }).catch(function () {});
      })).then(function () { if (state.status !== "ok") changed = true; state.status = "ok"; state.fetchedAt = Date.now(); });
    }).catch(function () {
      if (first || !state.model) { state.status = "offline"; changed = true; }
    }).then(function () {
      /* only work everything out again (incl. the Elo replay) when something changed */
      if (changed || !state.model) safeBuild();
    });
  }
  /* Build the model; if the data can't be read, keep the last good version. */
  function safeBuild() {
    try { state.model = buildModel(); state.buildError = null; }
    catch (e) {
      state.buildError = e;
      if (window.console) console.error("Tournament Hub: could not read the tournament data", e);
      if (!state.model) state.status = "broken";
    }
  }
  /* Names are what everything else keys on: never let a blank one through. */
  function cleanName(v, fallback) { return String(v == null ? "" : v).replace(/\s+/g, " ").trim() || fallback; }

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
      if (!st) return;
      st.rounds = (st.rounds || []).filter(Boolean);
      st.rounds.forEach(function (r) {
        r.matches = (r.matches || []).filter(Boolean);
        r.matches.forEach(function (m) { if (!m.bye && !m.notNeeded) out.push(m); });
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
    splitShared(rows, stages);
    return rows;
  }
  /* Teams knocked out in the same round get their own place (5th, 6th…, not "5th–6th"):
     teams that played a game first, then more games won minus lost, then the tool's order
     (starting seed), counting games in the stage they went out in. Same order as the tool.
     They still get the points of the shared place (ptsFrom). Teams still playing keep sharing. */
  function splitShared(rows, stages) {
    var stats = {};
    function statsOf(name) {
      if (stats[name]) return stats[name];
      var played = {}, diff = {};
      stages.filter(function (st) { return st.name === name; }).forEach(function (st) {
        realMatches({ stages: [st] }).forEach(function (m) {
          if (!m.decided || !m.teamA || !m.teamB) return;
          var a = Number(m.scoreA != null ? m.scoreA : m.seriesA) || 0, b = Number(m.scoreB != null ? m.scoreB : m.seriesB) || 0;
          [["a", m.teamA.id, a - b], ["b", m.teamB.id, b - a]].forEach(function (s) {
            if (m.status !== "forfeit" || m.winner === s[0]) played[s[1]] = true;
            if (m.status !== "forfeit") diff[s[1]] = (diff[s[1]] || 0) + s[2];
          });
        });
      });
      return (stats[name] = { played: played, diff: diff });
    }
    var i = 0;
    while (i < rows.length) {
      var j = i;
      while (j + 1 < rows.length && rows[j + 1].from === rows[i].from && rows[j + 1].to === rows[i].to) j++;
      if (j > i && rows[i].status !== "alive") {
        var S = statsOf(rows[i].stage), played = S.played, diff = S.diff;
        var group = rows.slice(i, j + 1).map(function (r, k) { return { r: r, k: k }; });
        group.sort(function (x, y) {
          var px = played[x.r.team.id] ? 1 : 0, py = played[y.r.team.id] ? 1 : 0;
          return (py - px) || ((diff[y.r.team.id] || 0) - (diff[x.r.team.id] || 0)) || (x.k - y.k);
        });
        var from = rows[i].from, to = rows[i].to;
        group.forEach(function (g, k) {
          g.r.ptsFrom = from; g.r.sharedTo = to;
          g.r.from = g.r.to = from + k;
          rows[i + k] = g.r;
        });
      }
      i = j + 1;
    }
  }
  /* The place a result's points come from (shared by teams knocked out in the same round) */
  function ptsPlace(p) { return p.ptsFrom || p.from; }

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
        var base = nameKey(profileName || eventName, profileId), k = base, n = 2;
        while (usedKeys[kind][k]) k = base + "-" + n++;
        usedKeys[kind][k] = true;
        profileKeys[kind][profileId] = k;
        return { key: k, name: profileName || eventName, fixed: true };
      }
      var al = (kind === "team" ? teamAlias : playerAlias)[slugify(eventName)];
      var key = al ? al.key : nameKey(eventName);
      usedKeys[kind][key] = true;
      return { key: key, name: al ? al.name : eventName, fixed: !!al };
    }
    function addNames(x, list) { (list || []).forEach(function (n) { if (n) x.names[n] = true; }); }

    /* one tournament with unexpected data is skipped; the rest of the Hub still shows */
    index.events.forEach(function (s) {
      try { addEvent(s); }
      catch (e) { if (window.console) console.error("Tournament Hub: skipped a tournament with unreadable data", s && s.name, e); }
    });
    function addEvent(s) {
      var doc = s && s.id ? state.docs[s.id] : null;
      if (!doc) return;
      s.name = cleanName(s.name, "Untitled tournament");
      s.slug = String(s.slug || slugify(s.name));
      (doc.teams || []).forEach(function (t) {
        t.name = cleanName(t.name, "Unnamed team");
        (t.players || []).forEach(function (p) { p.displayName = cleanName(p.displayName, "Unnamed player"); });
      });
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
      /* A cancelled tournament is shown as "Cancelled": never as a finished one with results */
      var phase = s.cancelled ? "cancelled" : s.phase;
      /* Where each team went out: the round of its last lost series */
      standings.forEach(function (r) {
        var lost = null;
        matches.forEach(function (m) {
          if (!m.decided || !m.winner || m.winner === "draw") return;
          var side = m.teamA && m.teamA.id === r.team.id ? "a" : m.teamB && m.teamB.id === r.team.id ? "b" : null;
          if (side && m.winner !== side) lost = m;
        });
        r.out = phase !== "past" && phase !== "cancelled" && r.status === "alive" ? "Still playing"
          : r.final && r.from === 1 && phase === "past" ? "Champion"
          : r.final && r.from === 2 && phase === "past" ? "Runner-up"
          : !r.final ? r.stage /* knocked out in an earlier stage, e.g. "Group Stage" */
          : lost ? lost.roundName || lost.stageName : r.stage;
      });
      var ev = {
        id: s.id, slug: s.slug, series: series, path: path, url: BASE + "/" + series + "/" + path,
        name: cfg.name || s.name, toolName: s.name, about: cfg.about || "", watch: safeLink(s.watchUrl) || cfg.watch || "", docs: cfg.docs || [],
        summary: s, doc: doc, phase: phase, cancelled: phase === "cancelled", start: s.startDate || cfg.start || null, end: s.endDate || cfg.end || null,
        region: s.region, game: s.gameName || "Rocket League", logo: s.logo,
        prize: (doc.event.prizePool || "").trim(), teamCount: s.teamCount,
        champion: phase === "cancelled" ? null : s.champion || null, standings: standings,
        runnerUp: phase === "cancelled" ? null : (standings.filter(function (r) { return r.from === 2; })[0] || {}).team || null,
        registration: s.registration && typeof s.registration === "object" ? s.registration : null,
        matches: matches, liveCount: matches.filter(function (m) { return isLive(m, doc); }).length,
        matchKey: matchKeys(matches)
      };
      ev.byMatchKey = {};
      matches.forEach(function (m) { ev.byMatchKey[ev.matchKey[m.id]] = m; });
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
      /* 1v1 only when entrants really are single players (a team event published
         before its rosters are filled has 0 players per team, and stays a team event) */
      ev.solo = (doc.teams || []).some(function (t) { return starters(t).length === 1; }) && (doc.teams || []).every(function (t) { return starters(t).length <= 1; });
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
    }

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
        var key = ta ? ta.key : nameKey(r.team.name);
        var T = model.teams[key] || (model.teams[key] = { key: key, name: ta ? ta.name : r.team.name, names: {}, entries: [], logo: null, lastStart: "" });
        T.names[r.team.name] = true;
        T.entries.push({ ev: ev, team: r.team, place: r, rec: { w: 0, l: 0 }, players: [] });
        if (!T.latest) T.latest = T.entries[T.entries.length - 1];
      });
    });

    var phaseOrder = { live: 0, upcoming: 1, past: 2, cancelled: 3 };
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
  /* ---- Active / inactive (config: rankings.inactiveAfter, in months; 0 = off)
     Worked out from tournament dates: someone with no tournament in that many
     months is inactive, and active again as soon as they play a new one.
     Inactive players and teams keep their points and history, but get no place
     number in the rankings and are left out of them unless a visitor asks. */
  var INACTIVE_MONTHS = Math.max(0, num(RK.inactiveAfter, 2));
  var showInactive = false; /* the "Show inactive" switch on the rankings pages */
  function lastPlayed(x) {
    if (x._last == null) x._last = x.entries.reduce(function (m, e) {
      var d = e.ev.phase !== "upcoming" && !e.dnp ? evDate(e.ev) : "";
      return d > m ? d : m;
    }, "");
    return x._last;
  }
  function isInactive(x) { return !!(INACTIVE_MONTHS && x && lastPlayed(x) && lastPlayed(x) < windowCut(INACTIVE_MONTHS)); }
  function monthYear(iso) { var x = parts(iso); return x ? MONTHS[x.m] + " " + x.y : ""; }
  /* "Aug – Sep 2026", "Dec 2025 – Jan 2026", "Sep 2026" */
  function monthRange(a, b) {
    var x = parts(a), y = parts(b || a);
    if (!x) return "";
    if (!y || (x.y === y.y && x.m === y.m)) return MONTHS[x.m] + " " + x.y;
    return x.y === y.y ? MONTHS[x.m] + " – " + MONTHS[y.m] + " " + y.y : MONTHS[x.m] + " " + x.y + " – " + MONTHS[y.m] + " " + y.y;
  }
  function inactiveNote(kind) {
    return (kind === "teams" ? "Teams" : "Players") + " who haven't played a tournament in the last " + plural(INACTIVE_MONTHS, "month") + " are inactive. They keep their points but have no place number, and they're back in the ranking as soon as they play again.";
  }
  /* Rank only the active rows (1, 2, 3… without gaps); inactive rows get no number. */
  function rankActive(rows, same) {
    rows.forEach(function (r) { r.inactive = isInactive(r.x); });
    placeRows(rows.filter(function (r) { return !r.inactive; }), same);
    rows.forEach(function (r) { if (r.inactive) { r.rank = null; r.tied = false; } });
    return rows;
  }
  function samePts(a, b) { return !cmpRows(a, b); }
  function inactiveTag() { return '<span class="hub-tag-off">Inactive</span>'; }
  function inactiveToggle(rows, kind) {
    var n = rows.filter(function (r) { return r.inactive; }).length;
    if (!n) return "";
    return '<button type="button" class="hub-off-btn" id="hub-off-btn" data-inactive-toggle aria-pressed="' + showInactive + '">' +
      (showInactive ? "Hide" : "Show") + " inactive " + (kind === "teams" ? "teams" : "players") + " (" + n + ")</button>";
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
      /* One result per tournament: if the tool lists someone on two teams of the
         same event, only their better result counts. */
      var pick = {}, order = [];
      x.entries.forEach(function (e) {
        if (!inSet[e.ev.id] || (kind === "teams" && e.ev.solo)) return;
        var share = shareOf(e, kind);
        if (!share) return;
        var P = entryPts(model, e, share), id = e.ev.id;
        if (!pick[id]) order.push(id);
        if (!pick[id] || P.pts > pick[id].P.pts) pick[id] = { e: e, share: share, P: P };
      });
      order.forEach(function (id) {
        var e = pick[id].e, share = pick[id].share, P = pick[id].P, pts = P.pts;
        r.pts += pts; r.events++;
        if (e.place) {
          if (e.place.final && e.place.from === 1) r.titles++;
          if (!r.best || e.place.from < r.best) r.best = e.place.from;
          r.placeSum += e.place.from; r.placed++;
        }
        if (pts > 0 && evDate(e.ev) > r.last) r.last = evDate(e.ev);
        r.results.push({ ev: e.ev, place: e.place, pts: pts, base: P.base, factor: P.factor, bonus: P.bonus, share: share, role: e.role, noPlay: !!P.noPlay });
      });
      if (!r.events) return;
      r.avg = r.placed ? r.placeSum / r.placed : 999;
      r.results.sort(function (a, b) { return evDate(b.ev).localeCompare(evDate(a.ev)); });
      rows.push(r);
    });
    rows.sort(function (a, b) { return cmpRows(a, b) || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }); });
    return placeRows(rows, function (a, b) { return !cmpRows(a, b); });
  }
  /* Places with ties and no gaps: 1, 1, 2, 2, 3. Tied rows get r.tied. */
  function placeRows(rows, same) {
    rows.forEach(function (r, i) { var p = rows[i - 1]; r.rank = !p ? 1 : same(p, r) ? p.rank : p.rank + 1; r.tied = false; });
    rows.forEach(function (r, i) { if (rows[i + 1] && rows[i + 1].rank === r.rank) r.tied = rows[i + 1].tied = true; });
    return rows;
  }
  function rankCell(r) {
    if (r.rank == null) return '<td class="num hub-rank-n"><span class="hub-muted" title="Inactive: no place number">–</span></td>';
    return '<td class="num hub-rank-n"' + (r.tied ? ' title="Tied for ' + ordinal(r.rank) + '"' : "") + ">" + r.rank + (r.tied ? '<span class="hub-tied">tied</span>' : "") + "</td>";
  }
  /* Rank before the most recent tournament in the table, for the up/down arrows. */
  function previousRanks(model, kind, events) {
    if (events.length < 3) return null;
    var latest = events.slice().sort(function (a, b) { return evDate(b).localeCompare(evDate(a)); })[0];
    var map = {};
    rankActive(computeRanking(model, kind, events.filter(function (e) { return e !== latest; })), samePts).forEach(function (r) { if (r.rank != null) map[r.key] = r.rank; });
    return { map: map, ev: latest };
  }
  /* All-time overall row for a player/team page */
  function overallRow(model, kind, key) {
    model._rank = model._rank || {};
    if (!model._rank[kind]) {
      var map = {}, rows = rankActive(computeRanking(model, kind, boardEvents(model, BOARDS[0], DEF_MONTHS)), samePts);
      rows.forEach(function (r) { map[r.key] = r; });
      model._rank[kind] = { map: map, total: rows.filter(function (r) { return !r.inactive; }).length };
    }
    return model._rank[kind].map[key] ? { row: model._rank[kind].map[key], total: model._rank[kind].total } : null;
  }

  /* ------------------------------------------------------------ Elo rating
     One rating per format (1v1 / 2v2 / 3v3), worked out by replaying every
     series of every finished tournament in date order (config: rankings.rating).
     Players carry the rating; a team's rating is the average of its starting
     players'. Substitutes don't play in every series, so their rating stays as
     it is. Forfeits count like any other win; a no show only costs the team that didn't turn up. */
  function num(v, d) { return v == null || v === "" || isNaN(Number(v)) ? d : Number(v); }
  var EL = RK.rating || {}, EF = EL.field || {};
  var R0 = num(EL.start, 1000), EK = num(EL.k, 32), EK_NEW = num(EL.newK, 48), E_NEWN = num(EL.newSeries, 5);
  var F_SCALE = num(EF.scale, 400) || 400, F_MIN = num(EF.min, 0.75), F_MAX = num(EF.max, 1.5);
  var UPSET = num(EL.upset, 10), RATING_ON = EL.show !== false, ELO_POINTS = RATING_ON && EL.points !== false;
  /* Tool → Public site → "Show skill rating on the website". Off (or not sent) = the rating
     is still worked out and still feeds ranking points, but visitors don't see it. */
  function ratingShown(model) { return RATING_ON && !!(model && model.visibility && model.visibility.showRating === true); }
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
            /* No show (marked in the tool): the team that didn't turn up loses rating as
               usual, but the winner gains nothing and gets no upset bonus, because no
               game was played. A normal forfeit counts like any other result. */
            var freeWin = m.noShow && s[1] === 1;
            s[0].forEach(function (k) {
              var p = pl(k);
              if (!has(start, k)) start[k] = p.r;
              if (!freeWin) p.r += (p.n < E_NEWN ? EK_NEW : EK) * (s[1] - s[2]);
              p.n++;
              if (s[1] === 1) p.w++; else if (s[1] === 0) p.l++; else p.d++;
            });
            /* upset bonus: the bigger the underdog, the bigger the bonus */
            if (s[1] === 1 && !freeWin) E.bonus[s[3]] = (E.bonus[s[3]] || 0) + UPSET * (1 - s[2]);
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
    return placeRows(rows, function (a, b) { return Math.round(a.r) === Math.round(b.r); });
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
    rankActive(rows, function (a, b) { return Math.round(a.r) === Math.round(b.r); });
    rows.byKey = {};
    rows.forEach(function (r) { rows.byKey[r.key] = r; });
    return (model._rate[ck] = rows);
  }
  /* Ranking points of one result: (place points × size × field strength + upset bonus) × share */
  function entryPts(model, e, share) {
    /* A team that never played a game (every match lost by forfeit or no show) gets no points */
    if (didNotPlay(e)) return { pts: 0, base: 0, factor: 1, bonus: 0, noPlay: true };
    var base = e.place ? placePoints(ptsPlace(e.place)) * sizeFactor(e.ev) : 0;
    var E = ELO_POINTS ? ratingOf(model).ev[e.ev.id] : null;
    var f = E ? E.factor : 1, bonus = E && e.team ? E.bonus[e.team.id] || 0 : 0;
    return { pts: (base * f + bonus) * share, base: base * share, factor: f, bonus: bonus * share };
  }
  /* True when the team (or 1v1 player) of this entry took part in matches but lost every
     one of them by forfeit or no show, so never played a game. A forfeit win counts as
     playing: that team turned up. Worked out once per tournament. */
  function didNotPlay(e) {
    if (!e.team || !e.ev || !e.ev.matches) return false;
    var ev = e.ev;
    if (!ev._noPlay) {
      var seen = {}, played = {};
      ev.matches.forEach(function (m) {
        if (!m.decided || !m.teamA || !m.teamB) return;
        [["a", m.teamA.id], ["b", m.teamB.id]].forEach(function (s) {
          seen[s[1]] = true;
          if (m.status !== "forfeit" || m.winner === s[0]) played[s[1]] = true;
        });
      });
      ev._noPlay = {};
      Object.keys(seen).forEach(function (id) { if (!played[id]) ev._noPlay[id] = true; });
    }
    return !!ev._noPlay[e.team.id];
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
  /* A dropdown whose options are pages (wired by wireNavSelects after each render). */
  function navSelect(label, items, active) {
    /* the id lets a live refresh put keyboard focus back on the same dropdown */
    return '<label class="hub-pick"><span>' + esc(label) + '</span><select data-nav id="hub-nav-' + slugify(label) + '">' + items.map(function (it) {
      return '<option value="' + esc(it[2]) + '"' + (it[0] === active ? " selected" : "") + ">" + esc(it[1]) + "</option>";
    }).join("") + "</select></label>";
  }
  function wireNavSelects() {
    Array.prototype.forEach.call(document.querySelectorAll("select[data-nav]"), function (s) {
      s.addEventListener("change", function () { if (s.value) go(s.value); });
    });
  }
  /* The format with the most rated series opens first. */
  function defaultFormat(model) {
    var F = ratingOf(model).fmt;
    return ratedFormats(model).sort(function (a, b) { return F[b].series - F[a].series; })[0] || "";
  }
  function rateLink(model, kind) {
    var f = defaultFormat(model);
    return f ? ratingHref(f, f === "1v1" ? "players" : kind) : BASE + "/rankings/rating";
  }
  /* "Points | Rating" switch at the top of every rankings page */
  function rankMode(model, mode, kind) {
    if (!ratingShown(model)) return "";
    return seg("Ranking type", [["points", "Points", rankHref(BOARDS[0].key, kind, DEF_MONTHS)], ["rating", "Rating", rateLink(model, kind)]], mode);
  }
  function rankHead(lead) { return subnav("rankings") + head({ compact: true, title: "Rankings", lead: lead, share: true }); }
  function whoLink(model, kind, r, cls) {
    var x = r.x, isTeam = kind === "teams";
    var inner = logo(isTeam ? x.logo : x.photo, x.name, "hub-logo--sm" + (isTeam ? "" : " hub-avatar")) + '<span class="hub-team-name">' + esc(x.name) + "</span>";
    return isPublic(model, x) ? '<a class="hub-team ' + (cls || "") + '" href="' + BASE + "/" + kind + "/" + esc(x.key) + '">' + inner + "</a>" : '<span class="hub-team ' + (cls || "") + '">' + inner + "</span>";
  }
  function formChip(res) {
    var p = res.place, from = p ? p.from : 0;
    var label = !p ? "–" : p.to > p.from ? p.from + "–" + p.to : ordinal(p.from);
    var tip = res.ev.name + " · " + (p ? rankLabel(p.from, p.to) : "no placement") + " · " + fmtPts(res.pts) + " pts" + (res.noPlay ? " (didn't play a game)" : res.share < 1 ? " (substitute)" : "") + ptsBreakdown(res);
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
    if (!d) return '<span class="sr-only">No change</span>';
    return '<span class="hub-mv hub-mv--' + (d > 0 ? "up" : "down") + '"><span aria-hidden="true">' + (d > 0 ? "▲" : "▼") + Math.abs(d) + '</span><span class="sr-only">' + (d > 0 ? "Up " : "Down ") + Math.abs(d) + "</span></span>";
  }
  function rankTable(model, kind, rows, prev, opts) {
    opts = opts || {};
    if (!rows.length) return "";
    var isTeam = kind === "teams", vis = 0;
    return '<div class="hub-table-wrap"><table class="hub-table hub-table--rank"><thead><tr><th scope="col" class="num">#</th>' + (prev ? '<th scope="col" class="hub-col-opt"><span class="sr-only">Change</span></th>' : "") +
      '<th scope="col">' + (isTeam ? "Team" : "Player") + '</th><th scope="col" class="num">Points</th><th scope="col" class="num hub-col-opt">Events</th><th scope="col" class="num">Titles</th><th scope="col" class="hub-col-opt">Best</th><th scope="col" class="hub-col-form">Recent results</th></tr></thead><tbody>' +
      rows.slice(0, opts.limit || rows.length).map(function (r) {
        var sub = !isTeam && r.x.latestTeam ? '<span class="hub-rank-sub">' + esc(r.x.latestTeam.team.name) + "</span>" : "";
        return rankRowOpen(r) + rankCell(r) + (prev ? '<td class="hub-col-opt">' + (r.inactive ? "" : moveCell(prev, r)) + "</td>" : "") +
          '<th scope="row">' + whoLink(model, kind, r) + (r.inactive ? inactiveTag() : "") + sub + '</th><td class="num hub-rank-pts">' + ptsButton(r) + '</td><td class="num hub-col-opt">' + r.events + '</td><td class="num">' + (r.titles ? icon("trophy") + " " + r.titles : '<span class="hub-muted">0</span>') +
          '</td><td class="hub-col-opt">' + (r.best ? esc(ordinal(r.best)) : "—") + '</td><td class="hub-col-form">' + r.results.slice(0, 5).map(formChip).join("") + "</td></tr>";
      }).join("") + "</tbody></table></div>" + moreButton(shownCount(rows), isTeam ? "teams" : "players");
    /* Opening <tr>: inactive rows stay in the page (so "Find a player" still finds
       them) but are hidden until the visitor switches them on. */
    function rankRowOpen(r) {
      var hideOff = r.inactive && !showInactive;
      return '<tr class="' + (r.rank && r.rank <= 3 ? "hub-rank-top hub-rank-top--" + r.rank : "") + (r.inactive ? " is-inactive" : "") + '"' + rowName(r) + (hideOff ? " hidden data-inactive" : moreAttr(vis++)) + ">";
    }
  }
  function shownCount(rows) { return rows.filter(function (r) { return !r.inactive || showInactive; }).length; }
  function rateRowOpen(r, i) {
    var hideOff = r.inactive && !showInactive;
    return '<tr class="' + (r.rank && r.rank <= 3 ? "hub-rank-top hub-rank-top--" + r.rank : "") + (r.inactive ? " is-inactive" : "") + '"' + rowName(r) + (hideOff ? " hidden data-inactive" : moreAttr(i)) + ">";
  }
  /* Long tables show the top SHOW_N rows first, with a "Show all" button. */
  var SHOW_N = 50, showAll = false;
  /* ---- "Find a player/team" box above a rankings table ---- */
  var rankQ = "";
  function rowName(r) { return ' data-name="' + esc(norm([r.name].concat(Object.keys(r.x.names || {})).join(" | "))) + '"'; }
  function findNone() { return '<p class="hub-empty" id="hub-rank-none" hidden>No one by that name in this table.</p>'; }
  function rankFind(kind) {
    var what = kind === "teams" ? "team" : "player";
    return '<label class="hub-search hub-rank-find">' + icon("search") + '<span class="sr-only">Find a ' + what + ' in this table</span><input type="search" id="hub-rank-q" placeholder="Find a ' + what + '…" autocomplete="off" spellcheck="false"></label>';
  }
  function wireRankFind() {
    var input = document.getElementById("hub-rank-q");
    if (!input) return;
    var rows = Array.prototype.slice.call(document.querySelectorAll(".hub-table--rank tbody tr")), none = document.getElementById("hub-rank-none");
    function apply() {
      rankQ = input.value;
      var q = norm(rankQ).trim(), n = 0;
      rows.forEach(function (tr) {
        /* a search also finds inactive players/teams that are switched off */
        var ok = q ? tr.getAttribute("data-name").indexOf(q) > -1 : !tr.hasAttribute("data-more") && !tr.hasAttribute("data-inactive");
        tr.hidden = !ok; if (ok) n++;
      });
      var more = document.querySelector("[data-showall]");
      if (more) more.parentNode.hidden = !!q;
      if (none) none.hidden = !q || n > 0;
    }
    input.value = rankQ;
    input.addEventListener("input", apply);
    if (rankQ) apply();
  }
  function moreAttr(i) { return !showAll && i >= SHOW_N ? " hidden data-more" : ""; }
  function moreButton(n, what) {
    return !showAll && n > SHOW_N ? '<p class="hub-showall-wrap"><button type="button" class="btn btn-outline hub-showall" data-showall>Show all ' + n + " " + esc(what) + "</button></p>" : "";
  }
  /* ---- "How did they get these points?" (tap a points number) ---- */
  var ptsView = null; /* { label, byKey } for the page on screen */
  function ptsButton(r) {
    return '<button type="button" class="hub-pts-btn" data-pts="' + esc(r.key) + '" aria-label="' + esc(fmtPts(r.pts) + " points: see how " + r.name + " got them") + '">' + fmtPts(r.pts) + "</button>";
  }
  /* One result as steps with a running total: [what, total so far] */
  function ptsSteps(res) {
    var p = res.place, sz = sizeFactor(res.ev), f = res.factor || 1;
    if (res.noPlay) return [[(p ? rankLabel(p.from, p.to) + " place" : "No final place") + ", but didn't play a game", 0]];
    var bonus = res.share ? (res.bonus || 0) / res.share : 0;
    var v = p ? placePoints(ptsPlace(p)) : 0, steps = [[p ? rankLabel(p.from, p.to) + " place" + (ptsPlace(p) !== p.from ? " (same points as " + ordinal(ptsPlace(p)) + ": out in the same round)" : "") : "No final place", v]];
    if (sz !== 1) { v *= sz; steps.push([res.ev.teamCount + (res.ev.solo ? " players" : " teams") + ": ×" + fmtPts(sz), v]); }
    if (Math.abs(f - 1) >= 0.005) { v *= f; steps.push([(f > 1 ? "Stronger teams than usual" : "Weaker teams than usual") + ": ×" + f.toFixed(2), v]); }
    if (bonus >= 0.05) { v += bonus; steps.push(["Series wins bonus: +" + fmtPts(bonus), v]); }
    if (res.share < 1) { v *= res.share; steps.push(["Substitute: " + (res.share === 0.5 ? "half" : "×" + fmtPts(res.share)), v]); }
    steps[steps.length - 1][1] = res.pts; /* the last line always matches the total shown (no rounding drift) */
    return steps;
  }
  function ptsDetail(r, evId) {
    var list = evId ? r.results.filter(function (x) { return x.ev.id === evId; }) : r.results;
    if (!list.length) list = r.results;
    var one = evId && list.length === 1, total = one ? list[0].pts : r.pts;
    return '<div class="hub-dialog-inner"><div class="hub-dialog-head"><p class="hub-dialog-sub">' + esc(ptsView.label) + "</p>" +
      '<h2 id="hub-match-title">How ' + esc(r.name) + " got " + fmtPts(total) + " points" + (one ? " at " + esc(list[0].ev.name) : "") + "</h2>" +
      '<button type="button" class="icon-btn hub-dialog-close" aria-label="Close" data-close>' + icon("close") + "</button></div>" +
      '<ul class="hub-pb">' + list.map(function (res) {
        return '<li><div class="hub-pb-head"><a href="' + res.ev.url + '" data-close>' + esc(res.ev.name) + "</a><b>" + fmtPts(res.pts) + "</b></div>" +
          '<ol class="hub-pb-steps">' + ptsSteps(res).map(function (s) { return "<li><span>" + esc(s[0]) + "</span><span>" + fmtPts(s[1]) + "</span></li>"; }).join("") + "</ol></li>";
      }).join("") + "</ul>" +
      (one ? "" : '<p class="hub-pb-total"><span>Total</span><b>' + fmtPts(total) + " points</b></p>") +
      '<p class="hub-small"><a href="' + BASE + '/rankings#how" data-close>How points work</a></p></div>';
  }
  function openPts(key, evId) {
    var r = ptsView && has(ptsView.byKey, key) ? ptsView.byKey[key] : null;
    if (!r || !dialog) return;
    openMatchId = null;
    dialog.innerHTML = ptsDetail(r, evId);
    if (!dialog.open) { if (dialog.showModal) dialog.showModal(); else dialog.setAttribute("open", ""); }
  }

  /* ---- plain-English explanations under the tables ---- */
  function placeList() {
    return '<ul class="hub-pts">' + PTS.map(function (r, i) {
      var next = PTS[i + 1], label = next ? (next[0] - 1 > r[0] ? ordinal(r[0]) + "–" + ordinal(next[0] - 1) : ordinal(r[0])) : ordinal(r[0]) + " and below";
      return "<li><span>" + esc(label) + "</span><b>" + fmtPts(r[1]) + "</b></li>";
    }).join("") + "</ul>";
  }
  function exampleBox(title, lines, total) {
    return '<div class="hub-example"><p class="hub-example-title">' + esc(title) + '</p><ol class="hub-pb-steps">' +
      lines.map(function (l) { return "<li><span>" + esc(l[0]) + "</span><span>" + esc(l[1]) + "</span></li>"; }).join("") + "</ol>" +
      (total ? '<p class="hub-pb-total"><span>' + esc(total[0]) + "</span><b>" + esc(total[1]) + "</b></p>" : "") + "</div>";
  }
  function rulesBox() {
    var big = BIG.map(function (r, i) { var next = BIG[i + 1]; return (next ? r[0] + "–" + (next[0] - 1) : r[0] + " or more") + " teams ×" + fmtPts(r[1]); }).join(", ");
    /* Example worked out with the real settings: 1st of 20 teams, a slightly strong field, 5 series won */
    var n = 20, v = placePoints(1), sz = lookup(BIG, n, 1), ex = [["1st place", fmtPts(v)]];
    if (sz !== 1) { v *= sz; ex.push([n + " teams: ×" + fmtPts(sz), fmtPts(v)]); }
    if (ELO_POINTS) { v *= 1.1; ex.push(["Stronger teams than usual: ×1.1", fmtPts(v)]); v += 25; ex.push(["Won 5 series: +25 bonus", fmtPts(v)]); }
    return '<section class="hub-section hub-rules" id="how" aria-labelledby="hub-rules"><h2 id="hub-rules">How points work</h2><div class="hub-rules-grid hub-rules-grid--3">' +
      "<div><h3>Points for each place</h3>" + placeList() + "</div>" +
      '<div><h3>What changes them</h3><ul class="hub-steps">' +
      (big ? "<li><b>Bigger tournaments:</b> " + esc(big) + ".</li>" : "") +
      (ELO_POINTS ? "<li><b>Tougher tournaments:</b> stronger teams than usual means more points (up to ×" + Math.round(F_MAX * 100) / 100 + "), weaker teams means fewer (down to ×" + Math.round(F_MIN * 100) / 100 + ").</li>" +
        "<li><b>Series wins:</b> every series you win adds up to " + fmtPts(UPSET) + " bonus points. Beating a stronger team gives the most.</li>" : "") +
      "<li><b>Substitutes</b> get " + (SUB === 0.5 ? "half" : Math.round(SUB * 100) + "%") + " of their team's points.</li>" +
      "<li><b>Out in the same round:</b> teams knocked out in the same round get the same points, even with different places.</li>" +
      "<li><b>No games played:</b> a team that didn't play a single game at a tournament gets no points for it.</li>" +
      "</ul></div>" +
      "<div>" + exampleBox("Example", ex, ["Total", fmtPts(v) + " points"]) +
      '<p class="hub-muted hub-small">Tap any points number in the table to see how it was worked out.</p></div>' +
      "</div></section>";
  }

  function pageRankings(model, b, kind, months) {
    var soloOnly = b.format === "1v1";
    if (soloOnly) kind = "players";
    setTitle(b.name + " rankings", "Mathatised Esports " + b.name + " rankings for " + kind + ": points from every finished tournament.");
    var events = boardEvents(model, b, months);
    var rows = rankActive(computeRanking(model, kind, events), samePts);
    var prev = previousRanks(model, kind, events);
    var pending = model.events.filter(function (e) { return e.phase !== "past" && e.phase !== "cancelled" && inBoard(e, b); });
    ptsView = { label: b.name + " ranking · " + windowLabel(months), byKey: {} };
    rows.forEach(function (r) { ptsView.byKey[r.key] = r; });
    var html = rankHead('Points for every tournament result. Tap a points number to see how it adds up, or read <a href="' + esc(rankHref(b.key, kind, months)) + '#how">how points work</a>.');
    html += '<div class="container hub-body"><div class="hub-filters hub-rank-controls">' + rankMode(model, "points", kind) +
      (soloOnly ? "" : seg("Players or teams", [["players", "Players", rankHref(b.key, "players", months)], ["teams", "Teams", rankHref(b.key, "teams", months)]], kind)) +
      (BOARDS.length > 1 ? navSelect("Tournaments", BOARDS.map(function (x) { return [x.key, x.name, rankHref(x.key, x.format === "1v1" ? "players" : kind, months)]; }), b.key) : "") +
      (WINDOWS.length > 1 ? navSelect("Time", WINDOWS.map(function (m) { return [m, windowLabel(m), rankHref(b.key, kind, m)]; }), months) : "") +
      (rows.length > 10 ? rankFind(kind) : "") + inactiveToggle(rows, kind) +
      '<span class="hub-muted hub-small hub-rank-count">' + esc(plural(events.length, "tournament")) + "</span></div>";
    if (pending.length) html += '<p class="hub-note">' + icon("clock") + "<span>" + pending.map(function (e) { return '<a href="' + e.url + '">' + esc(e.name) + "</a>"; }).join(", ") +
      (pending.length === 1 ? " is" : " are") + (pending.some(function (e) { return e.phase === "live"; }) ? " being played now" : " coming up") + ". " + (pending.length === 1 ? "Its" : "Their") + " points are added when " + (pending.length === 1 ? "it ends" : "each one ends") + ".</span></p>";
    html += rows.length ? rankTable(model, kind, rows, prev) + findNone() : '<p class="hub-empty">No finished tournaments here yet' + (months ? " in this time window" : "") + ".</p>";
    if (prev && rows.length) html += '<p class="hub-muted hub-small hub-rank-foot">▲▼ Change since before ' + esc(prev.ev.name) + ".</p>";
    if (rows.some(function (r) { return r.inactive; })) html += '<p class="hub-muted hub-small hub-rank-foot">' + esc(inactiveNote(kind)) + "</p>";
    html += rulesBox() + "</div>";
    return html;
  }

  /* Elo rating table: /hub/rankings/rating/<format>/<players|teams> */
  function ratingHref(f, kind) { return BASE + "/rankings/rating/" + f + "/" + kind; }
  function ratingRules() {
    /* Example with the real settings: a settled player rated R0 */
    var gain = function (opp, won) { return fmtDelta(EK * ((won ? 1 : 0) - winChance(R0, opp))); };
    return '<section class="hub-section hub-rules" id="how" aria-labelledby="hub-rate-rules"><h2 id="hub-rate-rules">How the rating works</h2><div class="hub-rules-grid">' +
      '<ul class="hub-steps">' +
      "<li><b>Everyone starts at " + R0 + ".</b></li>" +
      "<li><b>Win a series and your rating goes up.</b> Lose one and it goes down.</li>" +
      "<li><b>Beating a stronger opponent gives more.</b> Losing to a weaker one costs more.</li>" +
      "<li><b>No shows:</b> a team that doesn't turn up loses rating, but the other team gains nothing for the free win.</li>" +
      "<li><b>1v1, 2v2 and 3v3 each have their own rating.</b> A team's rating is the average of its players' ratings.</li>" +
      '<li><span class="hub-prov">new</span> means fewer than ' + E_NEWN + " series played, so the rating is still settling.</li>" +
      "</ul>" +
      exampleBox("Example: you're rated " + R0, [
        ["You beat someone rated " + (R0 + 100), gain(R0 + 100, true)],
        ["You beat someone rated " + (R0 - 100), gain(R0 - 100, true)],
        ["You lose to someone rated " + (R0 - 100), gain(R0 - 100, false)]
      ]) +
      "</div></section>";
  }
  function pageRating(model, f, kind) {
    var fmts = ratedFormats(model);
    if (!f) f = defaultFormat(model) || "3v3";
    var solo = f === "1v1";
    if (solo) kind = "players";
    setTitle(f + " rating", "Mathatised Esports " + f + " skill rating for " + kind + ": it goes up with every series won and down with every series lost.");
    var rows = ratingRows(model, kind, f), isTeam = kind === "teams", vis = 0;
    var F = ratingOf(model).fmt[f];
    var html = rankHead('A skill rating. It goes up when you win a series and down when you lose one. <a href="' + esc(ratingHref(f, kind)) + '#how">How the rating works</a>.');
    html += '<div class="container hub-body"><div class="hub-filters hub-rank-controls">' + rankMode(model, "rating", kind) +
      (solo ? "" : seg("Players or teams", [["players", "Players", ratingHref(f, "players")], ["teams", "Teams", ratingHref(f, "teams")]], kind)) +
      (fmts.concat(fmts.indexOf(f) < 0 ? [f] : []).length > 1 ? navSelect("Format", fmts.concat(fmts.indexOf(f) < 0 ? [f] : []).map(function (x) { return [x, x, ratingHref(x, x === "1v1" ? "players" : kind)]; }), f) : "") +
      (rows.length > 10 ? rankFind(kind) : "") + inactiveToggle(rows, kind) +
      (F ? '<span class="hub-muted hub-small hub-rank-count">' + esc(plural(F.series, "series", "series")) + " played</span>" : "") + "</div>";
    html += rows.length ? '<div class="hub-table-wrap"><table class="hub-table hub-table--rank hub-table--rate"><thead><tr><th scope="col" class="num">#</th><th scope="col">' + (isTeam ? "Team" : "Player") +
      '</th><th scope="col" class="num">Rating</th><th scope="col" class="num hub-col-opt" title="Change at their latest tournament">Last change</th><th scope="col" class="num">Series won–lost</th><th scope="col" class="num hub-col-opt">Best</th><th scope="col" class="hub-col-opt">Last played</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var lastH = r.hist[r.hist.length - 1], d = lastH ? lastH.r - lastH.from : 0;
        /* a player's team at their latest tournament in this format */
        var te = !isTeam && !solo && lastH ? r.x.entries.filter(function (e) { return e.ev === lastH.ev && e.teamKey; })[0] : null;
        var sub = te ? '<span class="hub-rank-sub">' + esc(te.team.name) + "</span>" : "";
        return rateRowOpen(r, r.inactive && !showInactive ? 0 : vis++) + rankCell(r) + '<th scope="row">' + whoLink(model, kind, r) + (r.inactive ? inactiveTag() : "") + sub +
          '</th><td class="num hub-rank-pts">' + fmtRating(r.r) + (r.n < E_NEWN ? ' <span class="hub-prov" title="Fewer than ' + E_NEWN + ' series: still settling">new</span>' : "") +
          '</td><td class="num hub-col-opt">' + (lastH ? '<span class="hub-mv' + (Math.round(d) > 0 ? " hub-mv--up" : Math.round(d) < 0 ? " hub-mv--down" : "") + '" title="' + esc(lastH.ev.name) + '">' + fmtDelta(d) + "</span>" : "") +
          '</td><td class="num nowrap">' + r.w + "–" + r.l + (r.d ? "–" + r.d : "") + '</td><td class="num hub-col-opt">' + (r.peak != null ? fmtRating(r.peak) : "—") +
          '</td><td class="hub-col-opt nowrap">' + esc(shortDate(r.last)) + "</td></tr>";
      }).join("") + "</tbody></table></div>" + moreButton(shownCount(rows), isTeam ? "teams" : "players") + findNone()
      : '<p class="hub-empty">No ' + esc(f) + " series played yet.</p>";
    if (rows.some(function (r) { return r.inactive; })) html += '<p class="hub-muted hub-small hub-rank-foot">' + esc(inactiveNote(kind).replace("keep their points", "keep their rating")) + "</p>";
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
    var rows = [], charts = "", evRate = {}, glance = [];
    if (!ratingShown(model)) return { rows: rows, charts: charts, evRate: evRate, glance: glance };
    ratedFormats(model).forEach(function (f) {
      if (kind === "teams" && f === "1v1") return;
      var all = ratingRows(model, kind, f), r = has(all.byKey, key) ? all.byKey[key] : null;
      if (!r) return;
      var place = r.rank == null ? "Inactive" : "#" + r.rank + (r.tied ? " (tied)" : "");
      glance.push([f + " rating", '<a href="' + ratingHref(f, kind) + '">' + fmtRating(r.r) + "</a>", place + (r.n < E_NEWN ? ' · <span class="hub-prov">new</span>' : "")]);
      rows.push([f + " rating", '<a href="' + ratingHref(f, kind) + '">' + fmtRating(r.r) + "</a> · " + place + (r.n < E_NEWN ? ' <span class="hub-prov">new</span>' : "")]);
      charts += ratingChart(r.hist, f + " rating");
      r.hist.forEach(function (h) { evRate[h.ev.id] = h; });
    });
    return { glance: glance, rows: rows, charts: charts ? '<section class="hub-section"><h2>Elo rating</h2><div class="hub-charts">' + charts + '</div><p class="hub-muted hub-small">Each dot is a tournament. <a href="' + rateLink(model, kind) + '#how">How the rating works</a></p></section>' : "", evRate: evRate };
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
      if (/^\d{4}-\d{2}$/.test(k) && k >= from && inBoard(ev, aw) && ev.phase !== "cancelled") (byMonth[k] = byMonth[k] || []).push(ev);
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
    var html = subnav("rankings") + head({ crumbs: [{ label: "Rankings", href: BASE + "/rankings" }, { label: "Monthly awards" }], title: "Monthly awards",
      lead: "Every month is one MECS cycle: the Middle East, APAC and EU Regionals, then the Showdown. These awards go to the standout players and teams of each cycle." });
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
      var rows = rankActive(computeRanking(model, kind, events), samePts).filter(function (r) { return !r.inactive; }).slice(0, 5);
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
    /* a link inside the match pop-up (a team, the tournament) closes it */
    if (!replace && dialog && dialog.open && openMatchId) { matchPath = ""; dialog.close(); }
    if (replace) history.replaceState(null, "", url); else history.pushState(null, "", url);
    render(true);
  }

  document.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest("a[href]");
    if (a) {
      var href = a.getAttribute("href");
      if (href && (href === BASE || href.indexOf(BASE + "/") === 0) && !a.target && !a.hasAttribute("data-native")) {
        e.preventDefault();
        if (href !== location.pathname + location.search) go(href);
        return;
      }
    }
    var mb = e.target.closest && e.target.closest("[data-match]");
    if (mb) { e.preventDefault(); openMatch(mb.getAttribute("data-match")); return; }
    var pb = e.target.closest && e.target.closest("[data-pts]");
    if (pb) { e.preventDefault(); openPts(pb.getAttribute("data-pts"), pb.getAttribute("data-ev")); return; }
    var sh = e.target.closest && e.target.closest("[data-share]");
    if (sh) { e.preventDefault(); sharePage(); return; }
    var ic = e.target.closest && e.target.closest("[data-ics]");
    if (ic) { e.preventDefault(); downloadIcs(ic.getAttribute("data-ics")); return; }
    var cp = e.target.closest && e.target.closest("[data-copy]");
    if (cp) {
      e.preventDefault();
      var link = (/^https?:/.test(location.origin || "") ? location.origin : "https://mathatisedesports.com") + cp.getAttribute("data-copy");
      copyText(link).then(function (ok) { toast(ok ? "Link copied" : "Copy this link: " + link); });
      return;
    }
    var sa = e.target.closest && e.target.closest("[data-showall]");
    var off = e.target.closest && e.target.closest("[data-inactive-toggle]");
    if (off) { e.preventDefault(); showInactive = !showInactive; refreshView(); return; }
    if (sa) {
      showAll = true;
      Array.prototype.forEach.call(document.querySelectorAll("tr[data-more]"), function (tr) { tr.hidden = false; tr.removeAttribute("data-more"); });
      sa.parentNode.removeChild(sa);
    }
  });
  window.addEventListener("popstate", function () { render(true); });

  /* Share: the phone's own share menu (WhatsApp, Discord…); on a computer, copy the link */
  function sharePage() {
    var url = location.href.split("#")[0], title = document.title.replace(/ \| Tournament Hub \| Mathatised Esports$/, "") + " | Mathatised Esports";
    var touch = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    if (touch && navigator.share) { navigator.share({ title: title, url: url }).catch(function () {}); return; }
    copyText(url).then(function (ok) { toast(ok ? "Link copied" : "Copy this link: " + url); });
  }
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    var ok = false; try { ok = document.execCommand("copy"); } catch (e) {}
    document.body.removeChild(ta);
    return ok;
  }
  var toastTimer = null;
  function toast(msg) {
    var t = document.getElementById("hub-toast");
    if (!t) { t = document.createElement("div"); t.id = "hub-toast"; t.className = "hub-toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.textContent = msg; t.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("is-on"); }, 2400);
  }

  var skip = document.getElementById("hub-skip");
  if (skip) skip.addEventListener("click", function (e) { e.preventDefault(); var m = document.getElementById("main"); if (m) m.focus(); });

  /* ----------------------------------------------------------- page chrome */
  function setTitle(t, desc) {
    document.title = (t ? t + " | " : "") + "Tournament Hub | Mathatised Esports";
    var link = document.querySelector('link[rel="canonical"]');
    if (link) link.setAttribute("href", "https://mathatisedesports.com" + location.pathname.replace(/\/+$/, ""));
    if (desc) { var m = document.querySelector('meta[name="description"]'); if (m) m.setAttribute("content", desc); }
  }

  /* Only deeper pages (a series, tournament, team or player) get a breadcrumb;
     the Hub menu already shows where the top-level pages are. */
  function crumbs(list) {
    if (!list || !list.length) return "";
    return '<nav class="hub-crumbs" aria-label="Breadcrumb"><ol>' +
      [{ label: "Tournament Hub", href: BASE }].concat(list).map(function (c, i, arr) {
        return "<li>" + (c.href && i < arr.length - 1 ? '<a href="' + esc(c.href) + '">' + esc(c.label) + "</a>" : '<span aria-current="page">' + esc(c.label) + "</span>") + "</li>";
      }).join("") + "</ol></nav>";
  }

  function subnav(active) {
    /* [key, label, short label for phones, address] */
    var items = [["", "Overview", "Hub", BASE], ["tournaments", "Tournaments", "Events", BASE + "/tournaments"], ["schedule", "Schedule", "Matches", BASE + "/schedule"], ["rankings", "Rankings", "Rankings", BASE + "/rankings"], ["teams", "Teams", "Teams", BASE + "/teams"], ["players", "Players", "Players", BASE + "/players"]];
    return '<nav class="hub-subnav" aria-label="Tournament Hub"><div class="container hub-subnav-row"><ul>' +
      items.map(function (it) {
        var on = it[0] === active;
        return '<li><a href="' + it[3] + '" aria-label="' + it[1] + '"' + (on ? ' aria-current="page" class="is-active"' : "") + '><span class="hub-sn-l">' + it[1] + '</span><span class="hub-sn-s">' + it[2] + "</span></a></li>";
      }).join("") + "</ul>" +
      '<div class="hub-find" id="hub-find"><button type="button" class="hub-find-btn" id="hub-find-btn" aria-label="Search the Tournament Hub" aria-expanded="false" aria-controls="hub-find-box">' + icon("search") + "</button>" +
      '<div class="hub-find-box" id="hub-find-box">' + icon("search") + '<label class="sr-only" for="hub-q">Search players, teams and tournaments</label>' +
      '<input type="search" id="hub-q" placeholder="Search players, teams…" autocomplete="off" spellcheck="false" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="hub-q-list">' +
      '<ul class="hub-q-list" id="hub-q-list" role="listbox" aria-label="Search results" hidden></ul></div></div></div></nav>';
  }

  /* ---- Hub search: players, teams, tournaments and series in one box ---- */
  function norm(s) { return String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
  function findIndex(model) {
    if (model._find) return model._find;
    var out = [];
    Object.keys(model.players).forEach(function (k) {
      var P = model.players[k];
      if (isPublic(model, P)) out.push({ t: "Player", o: 0, name: P.name, also: Object.keys(P.names).join(" | "), href: BASE + "/players/" + P.key, img: P.photo, round: true, sub: P.latestTeam ? P.latestTeam.team.name : plural(P.entries.length, "tournament") });
    });
    Object.keys(model.teams).forEach(function (k) {
      var T = model.teams[k];
      if (isPublic(model, T)) out.push({ t: "Team", o: 1, name: T.name, also: Object.keys(T.names).join(" | "), href: BASE + "/teams/" + T.key, img: T.logo, sub: plural(T.entries.length, "tournament") });
    });
    model.events.forEach(function (ev) { out.push({ t: "Tournament", o: 2, name: ev.name, also: ev.toolName || "", href: ev.url, img: ev.logo, sub: dateRange(ev.start, ev.end) }); });
    model.series.forEach(function (s) { if (s.events.length) out.push({ t: "Series", o: 3, name: s.name, also: "", href: BASE + "/" + s.key, img: null, sub: plural(s.events.length, "edition") }); });
    out.forEach(function (x) { x.n = norm(x.name); x.a = norm(x.also); });
    return (model._find = out);
  }
  function findMatches(model, q) {
    q = norm(q).trim();
    if (!q) return [];
    var hits = [];
    findIndex(model).forEach(function (x) {
      var s = x.n.indexOf(q) === 0 ? 0 : (" " + x.n).indexOf(" " + q) > -1 ? 1 : x.n.indexOf(q) > -1 ? 2 : x.a.indexOf(q) > -1 ? 3 : -1;
      if (s > -1) hits.push({ x: x, s: s });
    });
    hits.sort(function (a, b) { return a.s - b.s || a.x.o - b.x.o || a.x.name.localeCompare(b.x.name, undefined, { sensitivity: "base" }); });
    return hits.slice(0, 8).map(function (h) { return h.x; });
  }
  var findDeferred = false; /* a data refresh waits while someone is typing a search */
  function findBusy() {
    var q = document.getElementById("hub-q"), l = document.getElementById("hub-q-list");
    return !!q && (document.activeElement === q || (!!l && !l.hidden));
  }
  function wireFind() {
    var wrap = document.getElementById("hub-find"), input = document.getElementById("hub-q"), list = document.getElementById("hub-q-list"), btn = document.getElementById("hub-find-btn");
    if (!input) return;
    var sel = -1, items = [];
    function mark() {
      Array.prototype.forEach.call(list.querySelectorAll('[role="option"]'), function (li, i) { li.classList.toggle("is-sel", i === sel); li.setAttribute("aria-selected", String(i === sel)); });
      if (sel > -1) input.setAttribute("aria-activedescendant", "hub-q-" + sel); else input.removeAttribute("aria-activedescendant");
    }
    function close() { list.hidden = true; input.setAttribute("aria-expanded", "false"); sel = -1; mark(); }
    function draw() {
      var q = input.value.trim();
      items = findMatches(state.model, q);
      sel = items.length ? 0 : -1;
      list.innerHTML = !q ? "" : items.length ? items.map(function (x, i) {
        return '<li role="option" id="hub-q-' + i + '"><a href="' + esc(x.href) + '">' + logo(x.img, x.name, "hub-logo--xs" + (x.round ? " hub-avatar" : "")) +
          '<span><strong>' + esc(x.name) + '</strong><span class="hub-muted hub-small">' + esc(x.t) + (x.sub ? " · " + esc(x.sub) : "") + "</span></span></a></li>";
      }).join("") : '<li class="hub-q-none">Nothing found for “' + esc(q) + '”</li>';
      list.hidden = !q;
      input.setAttribute("aria-expanded", String(!!q));
      mark();
    }
    function done() {
      if (findDeferred && !findBusy()) { findDeferred = false; refreshView(); }
    }
    input.addEventListener("input", draw);
    input.addEventListener("focus", function () { if (input.value.trim()) draw(); });
    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" && items.length) { e.preventDefault(); sel = Math.min(sel + 1, items.length - 1); mark(); }
      else if (e.key === "ArrowUp" && items.length) { e.preventDefault(); sel = Math.max(sel - 1, 0); mark(); }
      else if (e.key === "Enter" && sel > -1) { e.preventDefault(); go(items[sel].href); }
      else if (e.key === "Escape") { input.value = ""; close(); wrap.classList.remove("is-open"); btn.setAttribute("aria-expanded", "false"); btn.focus(); done(); }
    });
    input.addEventListener("blur", function () {
      setTimeout(function () { if (!wrap.contains(document.activeElement)) { close(); done(); } }, 200);
    });
    btn.addEventListener("click", function () {
      var open = !wrap.classList.contains("is-open");
      wrap.classList.toggle("is-open", open);
      btn.setAttribute("aria-expanded", String(open));
      if (open) input.focus(); else { input.value = ""; close(); done(); }
    });
  }

  /* Page header: optional breadcrumb, title, then one plain line under it
     (opts.meta: short facts like series and dates; opts.lead: a sentence). */
  function head(opts) {
    var c = crumbs(opts.crumbs || []);
    return '<section class="hub-head' + (c ? "" : " hub-head--top") + (opts.compact ? " hub-head--compact" : "") + '"><div class="container">' + c +
      '<div class="hub-head-main">' + (opts.media || "") +
      '<div class="hub-head-text">' +
      "<h1>" + esc(opts.title) + (opts.chip || "") + "</h1>" +
      (opts.meta ? '<p class="hub-head-meta">' + opts.meta + "</p>" : "") +
      (opts.lead ? '<p class="hub-lead">' + opts.lead + "</p>" : "") + "</div>" +
      (opts.share ? '<button type="button" class="hub-share" data-share aria-label="Share this page">' + icon("share") + "<span>Share</span></button>" : "") + "</div>" +
      (opts.extra || "") + "</div></section>";
  }

  function phaseChip(phase, live) {
    if (phase === "live") return ' <span class="hub-chip hub-chip--live"><span class="hub-dot"></span>Live' + (live ? " · " + plural(live, "match", "matches") : "") + "</span>";
    if (phase === "upcoming") return ' <span class="hub-chip hub-chip--soon">Upcoming</span>';
    if (phase === "cancelled") return ' <span class="hub-chip hub-chip--off">Cancelled</span>';
    return ' <span class="hub-chip">Completed</span>';
  }

  function teamLink(model, t, ev, cls) {
    if (!t) return '<span class="hub-tbd">TBD</span>';
    if (ev && ev.solo) /* 1v1: the entrant is a player */
      return '<a class="hub-team ' + (cls || "") + '" href="' + BASE + "/players/" + esc(ev.soloKey[t.id] || nameKey(t.name)) + '">' + logo(t.logo, t.name, "hub-logo--sm hub-avatar") + '<span class="hub-team-name">' + esc(t.name) + "</span></a>";
    var key = teamKeyOf(model, t, ev);
    return '<a class="hub-team ' + (cls || "") + '" href="' + BASE + "/teams/" + esc(key) + '">' + logo(t.logo, t.name, "hub-logo--sm") + '<span class="hub-team-name">' + esc(t.name) + "</span></a>";
  }
  function teamKeyOf(model, t, ev) {
    var keys = Object.keys(model.teams);
    for (var i = 0; i < keys.length; i++) {
      var T = model.teams[keys[i]];
      for (var j = 0; j < T.entries.length; j++) if (T.entries[j].team.id === t.id && (!ev || T.entries[j].ev === ev)) return T.key;
    }
    return nameKey(t.name);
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
      '<th scope="col">Dates</th>' + (opts.format ? '<th scope="col">Format</th>' : "") + '<th scope="col">Region</th><th scope="col" class="num">Teams</th><th scope="col">Prize</th><th scope="col">Champion</th>' +
      (opts.runnerUp ? '<th scope="col">Runner-up</th>' : "") + "</tr></thead><tbody>" +
      events.map(function (ev) {
        var s = model.seriesMap[ev.series];
        var data = opts.rowData ? ' data-series="' + esc(ev.series) + '" data-format="' + esc(ev.format || "") + '" data-phase="' + esc(ev.phase) + '"' : "";
        return "<tr" + data + (ev.phase === "live" ? ' class="is-live"' : "") + '><th scope="row"><a class="hub-event-link" href="' + ev.url + '">' + logo(ev.logo, ev.name, "hub-logo--sm") + "<span>" + esc(ev.name) + "</span></a>" + (ev.phase !== "past" ? phaseChip(ev.phase) : "") + "</th>" +
          (opts.noSeries ? "" : '<td><a href="' + BASE + "/" + esc(ev.series) + '">' + esc(s ? s.name : ev.series) + "</a></td>") +
          '<td class="nowrap">' + esc(dateRange(ev.start, ev.end)) + "</td>" + (opts.format ? "<td>" + esc(ev.format || "—") + "</td>" : "") + "<td>" + esc(ev.region || "—") + '</td><td class="num">' + esc(ev.teamCount || "—") + '</td><td class="nowrap">' + esc(ev.prize || "—") + "</td>" +
          "<td>" + (ev.champion ? teamLink(model, ev.champion, ev) : '<span class="hub-muted">' + (ev.phase === "past" ? "—" : ev.phase === "cancelled" ? "Cancelled" : "To be decided") + "</span>") + "</td>" +
          (opts.runnerUp ? "<td>" + (ev.runnerUp ? teamLink(model, ev.runnerUp, ev) : '<span class="hub-muted">—</span>') + "</td>" : "") + "</tr>";
      }).join("") + "</tbody></table></div>";
  }

  function liveBanner(model) {
    var live = model.events.filter(function (e) { return e.phase === "live"; });
    if (!live.length) return "";
    return live.map(function (ev) {
      /* the match on stream first (the tool's featured / "On air" match), then any live one */
      var sm = ev.matches.filter(function (m) { return onStream(m, ev.doc); })[0];
      var lm = sm || ev.matches.filter(function (m) { return isLive(m, ev.doc); })[0];
      var w = lm && safeLink(lm.watchUrl) ? { key: "play", url: safeLink(lm.watchUrl) } : streams(ev)[0];
      return '<div class="hub-live"><a class="hub-live-main" href="' + ev.url + '"><span class="hub-chip hub-chip--live"><span class="hub-dot"></span>Live now</span><strong>' + esc(ev.name) + "</strong>" +
        (lm ? '<span class="hub-live-match">' + (sm ? '<span class="hub-chip hub-chip--stream">' + icon("broadcast") + "On stream</span> " : "") + esc(lm.teamA ? lm.teamA.name : "TBD") + " <b>" + esc(score(lm, "a")) + "–" + esc(score(lm, "b")) + "</b> " + esc(lm.teamB ? lm.teamB.name : "TBD") + "</span>" : "") +
        '<span class="hub-live-go">Open bracket ' + icon("arrow") + "</span></a>" +
        (w ? '<a class="btn btn-gold hub-live-watch" href="' + esc(w.url) + '" target="_blank" rel="noopener noreferrer">' + icon(w.key === "play" ? "play" : w.key) + "Watch</a>" : "") + "</div>";
    }).join("");
  }

  /* ------------------------------------------------------------------ pages */
  function secHead(id, title, link) {
    return '<div class="hub-sec-head"><h2 id="' + id + '">' + esc(title) + "</h2>" + (link ? '<a class="hub-more" href="' + link[1] + '">' + esc(link[0]) + " " + icon("arrow") + "</a>" : "") + "</div>";
  }
  function resultCard(model, ev) {
    var c = ev.champion;
    return '<a class="hub-card hub-result" href="' + ev.url + '"><span class="hub-result-top">' + logo(ev.logo, ev.name, "hub-logo--sm") +
      "<span><strong>" + esc(ev.name) + '</strong><span class="hub-muted hub-small">' + esc(dateRange(ev.start, ev.end)) + (ev.format ? " · " + esc(ev.format) : "") + "</span></span></span>" +
      (c ? '<span class="hub-result-win">' + icon("trophy") + logo(c.logo, c.name, "hub-logo--xs" + (ev.solo ? " hub-avatar" : "")) + "<span>" + esc(c.name) + "</span></span>" : "") +
      (ev.runnerUp ? '<span class="hub-muted hub-small">Runner-up: ' + esc(ev.runnerUp.name) + "</span>" : "") + "</a>";
  }
  /* "Next up": the next MECS weekend from the website's schedule (config.js: regionals),
     shown until the tool publishes that tournament; then its real page takes over. */
  function nextUp(model) {
    if (!SITE.regionalsList) return null;
    var list;
    try { list = SITE.regionalsList(10); } catch (e) { return null; }
    var nx = list.filter(function (e) { return e.type !== "open" && e.status === "upcoming"; })[0];
    if (!nx) return null;
    var published = model.events.some(function (ev) { return ev.phase !== "past" && (ev.start === nx.sat || ev.start === nx.sun || ev.name === nx.name); });
    return published ? null : nx;
  }
  /* A published tournament that is taking sign-ups (or opens them soon), with its Register button */
  function regCard(ev) {
    var r = regState(ev.registration);
    if (!r || r.state === "closed") return "";
    var go = regLink(ev), slots = ev.registration.teamSlots;
    return '<div class="hub-next"><div class="hub-next-text"><strong>' + esc(ev.name) + "</strong>" +
      '<span class="hub-muted">' + esc([dateRange(ev.start, ev.end), ev.region, ev.format].filter(Boolean).join(" · ")) + "</span>" +
      '<span class="hub-small hub-reg-line">' + icon("calendar") + esc(regText(r)) + (slots ? " · " + esc(plural(slots, ev.solo ? "player spot" : "team spot")) : "") + "</span></div>" +
      '<div class="hub-next-act">' + (go && r.state === "open" ? regButton(go) : "") +
      '<a class="btn btn-outline" href="' + ev.url + '">Tournament page</a></div></div>';
  }
  function regButton(go) {
    return go.own ? '<a class="btn btn-gold" href="' + esc(go.url) + '" data-native>' + icon("enter") + "Register</a>"
      : '<a class="btn btn-gold" href="' + esc(go.url) + '" target="_blank" rel="noopener noreferrer">' + icon(/discord\./i.test(go.url) ? "discord" : "enter") + "Register</a>";
  }
  function nextUpCard(model) {
    var regs = model.events.filter(function (e) { return (e.phase === "upcoming" || e.phase === "live") && !e.archive && regCard(e); })
      .sort(function (a, b) { return String(a.start || "9999").localeCompare(String(b.start || "9999")); }).slice(0, 2);
    var nx = nextUp(model);
    if (!nx && !regs.length) return "";
    if (!nx) return '<section class="hub-section" aria-labelledby="hub-next">' + secHead("hub-next", "Next up") + '<div class="hub-next-list">' + regs.map(regCard).join("") + "</div></section>";
    var dc = social("discord");
    return '<section class="hub-section" aria-labelledby="hub-next">' + secHead("hub-next", "Next up") + (regs.length ? '<div class="hub-next-list">' + regs.map(regCard).join("") + "</div>" : "") +
      '<div class="hub-next"><div class="hub-next-text"><strong>' + esc(nx.name) + "</strong>" +
      '<span class="hub-muted">' + esc(nx.when + " " + nx.sat.slice(0, 4)) + (nx.region ? " · " + esc(nx.region) : "") + " · " + esc(nx.format) + "</span>" +
      '<span class="hub-small hub-muted">Registration and match times are announced on Discord.</span></div>' +
      '<div class="hub-next-act">' + (dc ? '<a class="btn btn-gold" href="' + esc(dc.url) + '" target="_blank" rel="noopener noreferrer">' + icon("discord") + "Register on Discord</a>" : "") +
      '<a class="btn btn-outline" href="/mecs-regionals#schedule">Full schedule</a></div></div></section>';
  }
  function pageHome(model) {
    setTitle("", "Every Mathatised Esports tournament in one place: live brackets, results, rankings, teams and players.");
    var html = subnav("") + head({ compact: true, title: "Tournament Hub", lead: "Live brackets, results and rankings from every Mathatised tournament." });
    html += '<div class="container hub-body">' + liveBanner(model) + nextUpCard(model);
    var soon = model.events.filter(function (e) { return e.phase === "upcoming"; });
    if (soon.length) html += '<section class="hub-section" aria-labelledby="hub-soon">' + secHead("hub-soon", "Coming up") + eventTable(model, soon) + "</section>";
    var done = model.events.filter(function (e) { return e.phase === "past"; }).slice(0, 3);
    if (done.length) html += '<section class="hub-section" aria-labelledby="hub-latest">' + secHead("hub-latest", "Latest results", ["All tournaments", BASE + "/tournaments"]) +
      '<div class="hub-cards hub-cards--fit">' + done.map(function (e) { return resultCard(model, e); }).join("") + "</div></section>";
    html += rankTeaser(model);
    html += '<section class="hub-section" aria-labelledby="hub-series">' + secHead("hub-series", "Series") + '<div class="hub-cards">' +
      model.series.filter(function (s) { return s.events.length; }).map(function (s) {
        var last = s.events.filter(function (e) { return e.champion; })[0];
        return '<a class="hub-card" href="' + BASE + "/" + esc(s.key) + '"><h3>' + esc(s.name) + "</h3><p>" + esc(s.short || s.about) + '</p><p class="hub-card-meta"><span>' + plural(s.events.length, "edition") + "</span>" +
          (last ? "<span>" + icon("trophy") + " Latest: " + esc(last.champion.name) + "</span>" : "") + "</p></a>";
      }).join("") + "</div></section>";
    html += "</div>";
    return html;
  }

  /* /hub/tournaments: every tournament, with filters */
  var evState = { series: "", format: "", status: "" };
  function pageTournaments(model) {
    setTitle("Tournaments", "Every Mathatised Esports tournament: live, upcoming and finished, with champions and prize pools.");
    var sers = model.series.filter(function (s) { return s.events.length; });
    var fmts = [];
    model.events.forEach(function (e) { if (e.format && fmts.indexOf(e.format) < 0) fmts.push(e.format); });
    fmts.sort(function (a, b) { return FORMAT_ORDER.indexOf(a) - FORMAT_ORDER.indexOf(b); });
    var opt = function (v, t) { return '<option value="' + esc(v) + '">' + esc(t) + "</option>"; };
    var html = subnav("tournaments") + head({ compact: true, title: "Tournaments", meta: esc(plural(model.events.length, "tournament")) });
    html += '<div class="container hub-body">' + liveBanner(model) + nextUpCard(model) +
      '<div class="hub-filters" role="group" aria-label="Filter tournaments">' +
      (sers.length > 1 ? '<label>Series <select id="hub-f-ser">' + opt("", "All series") + sers.map(function (s) { return opt(s.key, s.name); }).join("") + "</select></label>" : "") +
      (fmts.length > 1 ? '<label>Format <select id="hub-f-fmt">' + opt("", "All formats") + fmts.map(function (f) { return opt(f, f); }).join("") + "</select></label>" : "") +
      '<label>Show <select id="hub-f-st">' + opt("", "All") + opt("open", "Live and upcoming") + opt("past", "Finished") + "</select></label>" +
      '<span class="hub-muted hub-small" id="hub-ev-count"></span></div>' +
      '<div id="hub-ev-list">' + eventTable(model, model.events, { rowData: true, format: true }) + "</div>" +
      '<p class="hub-empty" id="hub-ev-none" hidden>No tournaments match these filters.</p></div>';
    return html;
  }
  function wireEventFilters() {
    var fs = document.getElementById("hub-f-ser"), ff = document.getElementById("hub-f-fmt"), ft = document.getElementById("hub-f-st");
    if (!ft) return;
    function apply() {
      evState = { series: fs ? fs.value : "", format: ff ? ff.value : "", status: ft.value };
      var shown = 0;
      Array.prototype.forEach.call(document.querySelectorAll("#hub-ev-list tr[data-series]"), function (tr) {
        var ph = tr.getAttribute("data-phase");
        var ok = (!evState.series || tr.getAttribute("data-series") === evState.series) && (!evState.format || tr.getAttribute("data-format") === evState.format) &&
          (!evState.status || (evState.status === "past" ? ph === "past" : ph === "live" || ph === "upcoming"));
        tr.hidden = !ok; if (ok) shown++;
      });
      document.getElementById("hub-ev-list").hidden = !shown;
      document.getElementById("hub-ev-none").hidden = shown > 0;
      document.getElementById("hub-ev-count").textContent = shown + " shown";
    }
    if (fs) fs.value = evState.series;
    if (ff) ff.value = evState.format;
    ft.value = evState.status;
    [fs, ff, ft].forEach(function (el) { if (el) el.addEventListener("change", apply); });
    apply();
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
      ["Website", '<a href="/">mathatisedesports.com</a>'],
      ["Contact", SITE.email ? '<a href="mailto:' + esc(SITE.email) + '">' + esc(SITE.email) + "</a>" : ""],
      ["Socials", socials]
    ]);
    var champs = model.events.filter(function (e) { return e.champion; });
    var html = subnav(ORG_KEY) + head({ crumbs: [{ label: "Mathatised Esports" }], title: "Mathatised Esports", meta: "Tournament organizer" });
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
      crumbs: [{ label: "Tournaments", href: BASE + "/tournaments" }, { label: s.name }], title: s.name, lead: esc(s.about), share: true,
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
      crumbs: [{ label: "Tournaments", href: BASE + "/tournaments" }, { label: s ? s.name : ev.series, href: BASE + "/" + ev.series }, { label: ev.name }],
      media: logo(ev.logo, ev.name, "hub-logo--lg"),
      meta: esc(dateRange(ev.start, ev.end)) + (ev.region ? " · " + esc(ev.region) : "") + (ev.format ? " · " + esc(ev.format) : ""),
      title: ev.name, chip: phaseChip(ev.phase, ev.liveCount), share: true,
      extra: ev.phase === "live" ? '<div class="hub-watch">' + watchLinks(ev) + freshLine() + "</div>" : ""
    }) + (ev.archive ? "" : '<div class="hub-tabbar"><div class="container">' + eventTabs(ev, tabKey) + "</div></div>");
  }
  /* Where to watch a live tournament: its own stream link (config), or our channels */
  function streams(ev) {
    if (ev.watch) return [{ key: "play", label: "Watch live", url: ev.watch }];
    return ["youtube", "twitch", "kick"].map(social).filter(Boolean);
  }
  function watchLinks(ev) {
    return streams(ev).map(function (s, i) {
      return '<a class="btn ' + (i ? "btn-outline hub-watch-alt" : "btn-gold") + '" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + icon(s.key === "play" ? "play" : s.key) +
        (i ? esc(s.label) : s.key === "play" ? "Watch live" : "Watch live on " + esc(s.label)) + "</a>";
    }).join("");
  }
  /* "Updated 5s ago" while a tournament is live, so viewers can trust the scores */
  function freshLine() { return '<span class="hub-fresh"><span class="hub-dot"></span><span data-fresh>' + esc(freshText()) + "</span></span>"; }
  function freshText() {
    if (!state.fetchedAt) return "Updating…";
    var s = Math.max(0, Math.round((Date.now() - state.fetchedAt) / 1000));
    return s < 5 ? "Updated just now" : s < 60 ? "Updated " + s + "s ago" : "Updated " + Math.round(s / 60) + " min ago · reconnecting";
  }
  setInterval(function () {
    var els = document.querySelectorAll("[data-fresh]");
    if (!els.length) return;
    var t = freshText();
    Array.prototype.forEach.call(els, function (el) { if (el.textContent !== t) el.textContent = t; });
  }, 1000);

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
      ["Registration", (function () {
        var r = !ev.archive && (ev.phase === "upcoming" || ev.phase === "live") ? regState(ev.registration) : null;
        if (!r) return "";
        var go = r.state === "open" ? regLink(ev) : null;
        return esc(regText(r)) + (go ? '<br><a href="' + esc(go.url) + '"' + (go.own ? " data-native" : ' target="_blank" rel="noopener noreferrer"') + ">Register</a>" : "");
      })()],
      ["Status", ev.phase === "cancelled" ? "Cancelled" : ""],
      ["Champion", ev.champion ? teamLink(model, ev.champion, ev) : ""],
      ["Runner-up", ev.runnerUp ? teamLink(model, ev.runnerUp, ev) : ""],
      ["Links", links.join("<br>")]
    ]);
  }

  function standingsTable(model, ev) {
    if (!ev.standings.length) return '<p class="hub-empty">Standings appear as results come in.</p>';
    return '<div class="hub-table-wrap"><table class="hub-table hub-table--standings"><thead><tr><th scope="col">Place</th><th scope="col">Team</th><th scope="col" class="num">Series W–L</th><th scope="col">' + (ev.phase === "past" ? "Out in" : "Status") + "</th></tr></thead><tbody>" +
      ev.standings.map(function (r) {
        var T = ev.solo ? model.players[ev.soloKey[r.team.id]] : model.teams[teamKeyOf(model, r.team, ev)];
        var e = T ? T.entries.filter(function (x) { return x.ev === ev; })[0] : null;
        var medal = r.from <= 3 && r.final && ev.phase === "past" ? " hub-place--" + r.from : "";
        return '<tr><td class="hub-place' + medal + '">' + esc(rankLabel(r.from, r.to)) + "</td><td>" + teamLink(model, r.team, ev) + '</td><td class="num">' + (e && !ev.archive ? e.rec.w + "–" + e.rec.l : "—") + "</td><td>" + (r.out === "Still playing" ? '<span class="hub-still">' + esc(r.out) + "</span>" : esc(r.out)) + "</td></tr>";
      }).join("") + "</tbody></table></div>";
  }

  /* One match as a row. opts.round: show the round name; opts.event: show the tournament too
     (lists that mix rounds or tournaments). On phones the two teams stack, each with its score. */
  function matchRow(model, ev, m, opts) {
    opts = opts || {};
    var live = isLive(m, ev.doc), win = m.decided ? m.winner : null, shown = m.decided || live;
    var where = [opts.event ? ev.name : "", opts.round || opts.event ? m.roundName || m.stageName || "" : ""].filter(Boolean).join(" · ");
    function side(t, ph, s) {
      var cls = win === s ? " is-win" : win && win !== "draw" ? " is-loss" : "";
      return '<span class="hub-mrow-team hub-mrow-' + s + cls + '"><span class="hub-mrow-tn">' + esc(t ? t.name : ph || "TBD") + "</span>" + logo(t && t.logo, t ? t.name : "?", "hub-logo--xs") +
        '<span class="hub-mrow-s">' + (shown ? esc(score(m, s)) : "") + "</span></span>";
    }
    var air = onStream(m, ev.doc);
    return '<button type="button" class="hub-mrow' + (live || air ? " is-live" : "") + '" data-match="' + esc(m.id) + '">' +
      '<span class="hub-mrow-when"><span>' + (air ? '<span class="hub-chip hub-chip--live"><span class="hub-dot"></span>On stream</span>' : live ? '<span class="hub-chip hub-chip--live"><span class="hub-dot"></span>Live</span>' : esc(localWhen(m) || (m.decided ? "Played" : "Not scheduled"))) + "</span>" +
      (where ? '<span class="hub-mrow-where">' + esc(where) + "</span>" : "") + "</span>" +
      side(m.teamA, m.placeholderA, "a") +
      '<span class="hub-mrow-score">' + (shown ? esc(score(m, "a")) + "<i>–</i>" + esc(score(m, "b")) : '<span class="hub-muted">vs</span>') + "</span>" +
      side(m.teamB, m.placeholderB, "b") +
      '<span class="hub-mrow-meta">' + esc(m.formatShort || "") + (m.status === "forfeit" ? (m.noShow ? " · No show" : " · Forfeit") : "") +
      (m.decided && safeLink(m.vodUrl) ? ' · <span class="hub-mrow-vod">' + icon("play") + "Replay</span>" : "") + "</span></button>";
  }

  /* Top three of a finished tournament, shown first on its page */
  function podium(model, ev) {
    if (ev.phase !== "past") return "";
    var top = ev.standings.filter(function (r) { return r.final && r.from <= 3; }).slice(0, 4);
    if (!top.length) return "";
    return '<section class="hub-section" aria-label="Podium"><ol class="hub-podium">' + top.map(function (r) {
      var big = r.from === 1;
      return '<li class="hub-podium-' + r.from + '"><span class="hub-podium-place">' + (big ? icon("trophy") + " Champion" : esc(rankLabel(r.from, r.to))) + "</span>" +
        logo(r.team.logo, r.team.name, (big ? "hub-logo--lg" : "hub-logo--md") + (ev.solo ? " hub-avatar" : "")) + teamLink(model, r.team, ev, "hub-podium-name") + "</li>";
    }).join("") + "</ol></section>";
  }
  /* The tool's free-text notes. "Label: value" lines (1st: Nothing $100, Caster: Ali Hassan)
     become a tidy list; anything else stays a plain line. */
  function notesSection(notes) {
    if (!notes) return "";
    var lines = notes.split(/\n+/).map(function (l) { return l.replace(/\s+/g, " ").trim(); }).filter(Boolean);
    var pairs = lines.map(function (l) { var x = /^([^:]{1,30}):\s*(.+)$/.exec(l); return x ? [x[1], x[2]] : null; });
    var prize = pairs.some(function (p) { return p && /^\d+(st|nd|rd|th)\b/i.test(p[0]); });
    var body = "", dl = [];
    function flush() { if (dl.length) { body += '<dl class="hub-notes-list">' + dl.join("") + "</dl>"; dl = []; } }
    lines.forEach(function (l, i) {
      var p = pairs[i];
      if (p) dl.push('<div class="' + (/^1st\b/i.test(p[0]) ? "is-first" : "") + '"><dt>' + esc(p[0]) + "</dt><dd>" + esc(p[1]) + "</dd></div>");
      else { flush(); body += "<p>" + esc(l) + "</p>"; }
    });
    flush();
    return '<section class="hub-section"><h2>' + (prize ? "Prizes and credits" : "Notes") + '</h2><div class="hub-notes">' + body + "</div></section>";
  }
  function pageEventOverview(model, ev) {
    setTitle(ev.name, ev.name + ": bracket, results, teams and standings.");
    var doc = ev.doc;
    var cancelled = ev.phase === "cancelled";
    /* on stream first, then the other live matches */
    var live = cancelled ? [] : ev.matches.filter(function (m) { return isLive(m, doc) || onStream(m, doc); })
      .sort(function (a, b) { return (onStream(b, doc) ? 1 : 0) - (onStream(a, doc) ? 1 : 0); });
    var next = cancelled ? [] : ev.matches.filter(function (m) { return !m.decided && !isLive(m, doc) && !onStream(m, doc) && m.teamA && m.teamB; })
      .sort(function (a, b) { return whenMs(a) - whenMs(b) || (a.seriesNo || 0) - (b.seriesNo || 0); }).slice(0, 4);
    var recent = ev.matches.filter(function (m) { return m.decided; }).slice(-4).reverse();
    var about = ev.about || doc.event.description || "";
    var html = eventHead(model, ev, "") + '<div class="container hub-body hub-split"><div class="hub-main">' + podium(model, ev);
    if (cancelled) html += '<section class="hub-section"><p class="hub-cancelled">' + esc("This tournament was cancelled. It has no results or champion.") + "</p></section>";
    var reg = !ev.archive && (ev.phase === "upcoming" || ev.phase === "live") ? regState(ev.registration) : null;
    if (reg && reg.state !== "closed") {
      var rgo = reg.state === "open" ? regLink(ev) : null, slots = ev.registration.teamSlots;
      html += '<section class="hub-section"><div class="hub-next hub-reg"><div class="hub-next-text"><strong>' + esc(regText(reg)) + "</strong>" +
        (slots ? '<span class="hub-muted">' + esc(plural(slots, ev.solo ? "player spot" : "team spot")) + "</span>" : "") + "</div>" +
        (rgo ? '<div class="hub-next-act">' + regButton(rgo) + "</div>" : "") + "</div></section>";
    }
    if (about) html += '<section class="hub-section"><h2>About</h2><p>' + esc(about) + "</p></section>";
    if (window.HUB_SIGNUP) html += window.HUB_SIGNUP.section(ev); /* "Check in your team" while check-in is open */
    var R = { round: true }, note = timesNote(ev);
    if (live.length) {
      var sm = live.filter(function (m) { return onStream(m, doc); })[0], wl = sm && safeLink(sm.watchUrl) ? safeLink(sm.watchUrl) : "";
      html += '<section class="hub-section"><h2>Live now</h2>' +
        (wl ? '<p><a class="btn btn-gold hub-watch-btn" href="' + esc(wl) + '" target="_blank" rel="noopener noreferrer">' + icon("play") + "Watch " + esc(sideName(sm, "a") + " vs " + sideName(sm, "b")) + "</a></p>" : "") +
        '<div class="hub-mlist">' + live.map(function (m) { return matchRow(model, ev, m, R); }).join("") + "</div></section>";
    }
    if (next.length) html += '<section class="hub-section"><h2>Up next</h2>' + (note ? '<p class="hub-muted hub-small">' + esc(note) + "</p>" : "") + '<div class="hub-mlist">' + next.map(function (m) { return matchRow(model, ev, m, R); }).join("") + "</div></section>";
    if (cancelled) { /* no standings for a cancelled tournament */ }
    else if (ev.phase === "upcoming" && !ev.matches.some(function (m) { return m.decided && !m.bye; })) {
      /* not started: show who's in, or say what comes next */
      var reg = (doc.teams || []).slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
      html += '<section class="hub-section"><h2>' + (ev.solo ? "Players" : "Teams") + "</h2>" + (reg.length
        ? '<ul class="hub-dir">' + reg.map(function (t) { return "<li>" + teamLink(model, t, ev) + "</li>"; }).join("") + "</ul>"
        : '<p class="hub-empty">' + (ev.solo ? "Players" : "Teams") + " and the bracket appear here once registration is confirmed.</p>") + "</section>";
    } else html += '<section class="hub-section"><h2>' + (ev.phase === "past" ? "Final standings" : "Standings so far") + "</h2>" + standingsTable(model, ev) + "</section>";
    if (recent.length && ev.phase !== "past" && !cancelled) html += '<section class="hub-section"><h2>Latest results</h2><div class="hub-mlist">' + recent.map(function (m) { return matchRow(model, ev, m, R); }).join("") + "</div></section>";
    html += notesSection(String(doc.event.about || "").trim());
    html += "</div>" + eventInfobox(model, ev) + "</div>";
    return html;
  }

  /* Bracket: one column per round, upper / lower / final sections. */
  function matchCard(model, ev, m) {
    var live = isLive(m, ev.doc), win = m.decided ? m.winner : null;
    function side(t, ph, sc, seed, s) {
      var cls = win === s ? " is-win" : win && win !== "draw" ? " is-loss" : "";
      return '<span class="hub-mc-team' + cls + '"' + (t ? ' data-tid="' + esc(t.id) + '"' : "") + ">" + (seed ? '<span class="hub-mc-seed">' + esc(seed) + "</span>" : '<span class="hub-mc-seed"></span>') +
        logo(t && t.logo, t ? t.name : "?", "hub-logo--xs") + '<span class="hub-mc-name">' + esc(t ? t.name : ph || "TBD") + "</span>" +
        '<span class="hub-mc-score">' + (m.decided || live ? esc(sc) : "") + "</span></span>";
    }
    return '<button type="button" class="hub-mc' + (live ? " is-live" : "") + (m.decided ? " is-done" : "") + '" data-match="' + esc(m.id) + '" data-teams=" ' + esc((m.teamA ? m.teamA.id : "") + " " + (m.teamB ? m.teamB.id : "")) + ' " aria-label="' + esc((m.teamA ? m.teamA.name : m.placeholderA || "TBD") + " versus " + (m.teamB ? m.teamB.name : m.placeholderB || "TBD") +
        (m.decided || live ? ", " + score(m, "a") + " to " + score(m, "b") + (live ? ", live" : "") : "") + (m.roundName ? ", " + m.roundName : "")) + '">' +
      '<span class="hub-mc-head"><span>' + esc(m.code || "") + "</span><span>" + (onStream(m, ev.doc) ? '<span class="hub-live-tag">On stream</span>' : live ? '<span class="hub-live-tag">Live</span>' : esc(m.formatShort || "")) + "</span></span>" +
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
    var isBracket = st.type === "double_elim" || st.type === "single_elim", note = timesNote(ev);
    var hint = isBracket ? '<p class="hub-muted hub-small">Tap any match for game-by-game scores.' + (note ? " " + esc(note) + "." : "") + "</p>" : "";
    var kind = KIND_LONG[st.type] || "", showKind = kind && kind.toLowerCase() !== String(st.name).toLowerCase();
    /* "Follow a team": light up one team's path through the bracket */
    var teams = {};
    (st.rounds || []).forEach(function (r) { (r.matches || []).forEach(function (m) { [m.teamA, m.teamB].forEach(function (t) { if (t && !m.bye) teams[t.id] = t.name; }); }); });
    var ids = Object.keys(teams).sort(function (a, b) { return teams[a].localeCompare(teams[b]); });
    var follow = isBracket && ids.length > 2 ? '<label class="hub-pick hub-follow"><span>Follow a team</span><select id="hub-follow"><option value="">Everyone</option>' +
      ids.map(function (id) { return '<option value="' + esc(id) + '">' + esc(teams[id]) + "</option>"; }).join("") + "</select></label>" : "";
    return eventHead(model, ev, stageSlug(st)) + '<div class="container hub-body"><div class="hub-stage-head"><h2>' + esc(st.name) + '</h2><span class="hub-muted">' + esc((showKind ? kind + " · " : "") + st.decidedCount + " of " + st.matchCount + " matches played") + "</span>" + follow + "</div>" + hint + body + "</div>";
  }
  var followId = "";
  function wireFollow() {
    var s = document.getElementById("hub-follow");
    if (!s) return;
    function apply() {
      followId = s.value;
      var on = !!followId;
      Array.prototype.forEach.call(document.querySelectorAll(".hub-mc"), function (b) {
        var hit = on && b.getAttribute("data-teams").indexOf(" " + followId + " ") > -1;
        b.classList.toggle("is-follow", hit);
        b.classList.toggle("is-dim", on && !hit);
      });
      Array.prototype.forEach.call(document.querySelectorAll(".hub-mc-team"), function (t) { t.classList.toggle("is-followed", on && t.getAttribute("data-tid") === followId); });
    }
    if (followId && Array.prototype.some.call(s.options, function (o) { return o.value === followId; })) s.value = followId; else followId = "";
    s.addEventListener("change", function () {
      apply();
      /* bring the team's latest match into view (wide brackets scroll sideways) */
      Array.prototype.forEach.call(document.querySelectorAll(".hub-bracket"), function (b) {
        var hits = b.querySelectorAll(".hub-mc.is-follow");
        if (hits.length) scrollBracketTo(b, hits[hits.length - 1].closest(".hub-round"));
      });
    });
    apply();
  }
  function scrollBracketTo(b, col) {
    if (!col || b.scrollWidth <= b.clientWidth + 4) return;
    b.scrollLeft = Math.max(0, col.getBoundingClientRect().left - b.getBoundingClientRect().left + b.scrollLeft - 8);
  }
  /* Wide brackets: open on the round being played, and say they scroll sideways */
  var bracketSeen = "";
  function wireBracket() {
    var first = bracketSeen !== location.pathname;
    bracketSeen = location.pathname;
    var touch = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    Array.prototype.forEach.call(document.querySelectorAll(".hub-bracket"), function (b) {
      if (b.scrollWidth <= b.clientWidth + 4) return;
      var hint = document.createElement("p");
      hint.className = "hub-swipe";
      hint.innerHTML = (touch ? "Swipe" : "Scroll") + " sideways to see all rounds " + icon("arrow");
      b.parentNode.insertBefore(hint, b);
      if (first) {
        var cols = Array.prototype.slice.call(b.querySelectorAll(".hub-round")), target = null;
        cols.some(function (c) { if (c.querySelector(".hub-mc.is-live")) { target = c; return true; } return false; });
        if (!target) cols.some(function (c) {
          var ready = Array.prototype.some.call(c.querySelectorAll(".hub-mc:not(.is-done)"), function (m) { return m.getAttribute("data-teams").trim().split(/\s+/).length === 2; });
          if (ready) { target = c; return true; }
          return false;
        });
        if (target && target !== cols[0]) scrollBracketTo(b, target);
      }
    });
  }

  function pageEventMatches(model, ev) {
    setTitle("Matches · " + ev.name, "Every match of " + ev.name + " with game-by-game scores.");
    if (!ev.matches.length) return eventHead(model, ev, "matches") + '<div class="container hub-body"><p class="hub-empty">The match schedule appears here once the bracket is drawn.</p></div>';
    var stages = (ev.doc.stages || []).slice().sort(function (a, b) { return a.orderIdx - b.orderIdx; });
    var teams = (ev.doc.teams || []).slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
    var html = eventHead(model, ev, "matches") + '<div class="container hub-body">' +
      '<div class="hub-filters" role="group" aria-label="Filter matches">' +
      '<label>Team <select id="hub-f-team"><option value="">All teams</option>' + teams.map(function (t) { return '<option value="' + esc(t.id) + '">' + esc(t.name) + "</option>"; }).join("") + "</select></label>" +
      '<label>Show <select id="hub-f-status"><option value="">Everything</option><option value="live">Live</option><option value="upcoming">Upcoming</option><option value="done">Results</option></select></label>' +
      (timesNote(ev) ? '<span class="hub-muted hub-small">' + esc(timesNote(ev)) + "</span>" : "") + "</div>" +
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
    return pa ? pa.key : nameKey(p.displayName, p.profileId);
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
      title: x.name,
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
    if (!(ev.doc.teams || []).length) return eventHead(model, ev, "teams") + '<div class="container hub-body"><p class="hub-empty">' + (ev.solo ? "Players" : "Teams") + " appear here once registration is confirmed.</p></div>";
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
        return '<li><a href="' + BASE + "/players/" + esc(ev.soloKey[t.id] || nameKey(t.name)) + '">' + logo(t.logo, t.name, "hub-logo--sm hub-avatar") +
          "<span><strong>" + esc(t.name) + '</strong><span class="hub-muted hub-small">' + esc(p && ev.phase !== "upcoming" && ev.phase !== "cancelled" ? rankLabel(p.from, p.to) + (ev.phase !== "past" ? " so far" : "") : "") + "</span></span></a></li>";
      }).join("") + "</ul></div>";
    }
    return eventHead(model, ev, "teams") + '<div class="container hub-body"><div class="hub-team-grid">' + teams.map(function (t) {
      var p = placeOf[t.id];
      return '<article class="hub-team-card"><a class="hub-team-card-head" href="' + BASE + "/teams/" + esc(teamKeyOf(model, t, ev)) + '">' + logo(t.logo, t.name, "hub-logo--md") +
        "<span><strong>" + esc(t.name) + "</strong>" + (p && ev.phase !== "upcoming" && ev.phase !== "cancelled" ? '<span class="hub-muted hub-small">' + esc(rankLabel(p.from, p.to) + (ev.phase !== "past" ? " so far" : "")) + "</span>" : "") + "</span></a>" + roster(model, t.players) + "</article>";
    }).join("") + "</div></div>";
  }

  /* ------------------------------------------------------- teams & players */
  function directory(model, kind) {
    var isTeams = kind === "teams";
    var list = Object.keys(isTeams ? model.teams : model.players).map(function (k) { return (isTeams ? model.teams : model.players)[k]; })
      .filter(function (x) { return isPublic(model, x); })
      .sort(function (a, b) { return a.name.localeCompare(b.name, undefined, { sensitivity: "base" }); });
    setTitle(isTeams ? "Teams" : "Players", isTeams ? "Every team that has played a Mathatised Esports tournament." : "Every player who has played a Mathatised Esports tournament.");
    var html = subnav(kind) + head({ compact: true, title: isTeams ? "Teams" : "Players", meta: esc(plural(list.length, isTeams ? "team" : "player") + " from every Mathatised tournament") });
    /* Filters: search, tournament, series, and sort order */
    var evs = model.events.filter(function (e) { return list.some(function (x) { return x.entries.some(function (en) { return en.ev === e; }); }); });
    var sers = model.series.filter(function (s) { return evs.some(function (e) { return e.series === s.key; }); });
    html += '<div class="container hub-body"><div class="hub-filters hub-filters--dir" role="group" aria-label="Filter ' + kind + '">' +
      '<label class="hub-search">' + icon("search") + '<span class="sr-only">Search</span><input type="search" id="hub-search" placeholder="Search ' + (isTeams ? "teams" : "players") + '…" autocomplete="off"></label>' +
      '<label>Tournament <select id="hub-f-event"><option value="">All tournaments</option>' + evs.map(function (e) { return '<option value="' + esc(e.id) + '">' + esc(e.name) + "</option>"; }).join("") + "</select></label>" +
      '<label>Series <select id="hub-f-series"><option value="">All series</option>' + sers.map(function (s) { return '<option value="' + esc(s.key) + '">' + esc(s.name) + "</option>"; }).join("") + "</select></label>" +
      '<label>Sort <select id="hub-f-sort"><option value="recent">Most recent</option><option value="name">A–Z</option><option value="events">Most tournaments</option><option value="titles">Most titles</option></select></label>' +
      '<span class="hub-muted hub-small" id="hub-dir-count"></span></div>' +
      '<ul class="hub-dir" id="hub-dir">' + list.map(function (x) {
        var titles = x.entries.filter(function (e) { return e.place && e.place.from === 1 && e.place.final && e.ev.phase === "past"; }).length;
        var sub = (isTeams ? plural(x.entries.length, "tournament") : (x.latestTeam ? x.latestTeam.team.name : plural(x.entries.length, "tournament"))) + (isInactive(x) ? " · Inactive" : "");
        var last = x.entries.reduce(function (m, e) { return String(e.ev.start || "") > m ? String(e.ev.start || "") : m; }, "");
        return '<li data-name="' + esc(Object.keys(x.names).join(" ").toLowerCase()) + '" data-sortname="' + esc(x.name.toLowerCase()) + '" data-events=" ' + esc(x.entries.map(function (e) { return e.ev.id; }).join(" ")) + ' " data-series=" ' +
          esc(x.entries.map(function (e) { return e.ev.series; }).join(" ")) + ' " data-count="' + x.entries.length + '" data-titles="' + titles + '" data-last="' + esc(last) + '"><a href="' + BASE + "/" + kind + "/" + esc(x.key) + '">' + logo(isTeams ? x.logo : x.photo, x.name, "hub-logo--sm" + (isTeams ? "" : " hub-avatar")) +
          "<span><strong>" + esc(x.name) + '</strong><span class="hub-muted hub-small">' + esc(sub) + (titles ? " · " + icon("trophy") + " " + titles : "") + "</span></span></a></li>";
      }).join("") + '</ul><p class="hub-empty" id="hub-dir-none" hidden>Nothing matches that search.</p></div>';
    return html;
  }
  var dirState = { q: "", ev: "", series: "", sort: "recent" };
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

  /* "At a glance" strip under a player's or team's name: [label, big value, small note] */
  function glance(items) {
    items = items.filter(function (i) { return i && i[1]; });
    return items.length ? '<dl class="hub-glance">' + items.map(function (i) {
      return "<div><dt>" + esc(i[0]) + "</dt><dd><b>" + i[1] + "</b>" + (i[2] ? "<span>" + i[2] + "</span>" : "") + "</dd></div>";
    }).join("") + "</dl>" : "";
  }
  /* Ranking item: place on the main board + tappable points; also makes the
     Pts column of the results table tappable */
  function rankGlance(rk, kind, key) {
    if (!rk) return null;
    ptsView = { label: BOARDS[0].name + " ranking · " + windowLabel(DEF_MONTHS), byKey: {} };
    ptsView.byKey[key] = rk.row;
    if (rk.row.inactive) return ["Ranking", "Inactive", "No place while inactive · " + ptsButton(rk.row) + " pts"];
    return ["Ranking", '<a href="' + rankHref(BOARDS[0].key, kind, DEF_MONTHS) + '">#' + rk.row.rank + "</a>", (rk.row.tied ? "Tied · " : "") + esc(BOARDS[0].name) + " · " + ptsButton(rk.row) + " pts"];
  }
  /* A result's points in a results table: tap to see how that one was worked out */
  function ptsCell(rk, ev) {
    var res = rk ? rk.row.results.filter(function (x) { return x.ev === ev; })[0] : null;
    return '<td class="num">' + (res ? '<button type="button" class="hub-pts-btn" data-pts="' + esc(rk.row.key) + '" data-ev="' + esc(ev.id) + '" aria-label="' + esc(fmtPts(res.pts) + " points at " + ev.name + ": see how") + '">' + fmtPts(res.pts) + "</button>" : '<span class="hub-muted">—</span>') + "</td>";
  }
  function placeCell(e) {
    if (e.ev.phase === "upcoming") return '<span class="hub-muted">Upcoming</span>';
    if (e.ev.phase === "cancelled") return '<span class="hub-muted">Cancelled</span>';
    if (!e.place) return '<span class="hub-muted">' + (e.ev.phase === "past" ? "—" : "In progress") + "</span>";
    /* still being played: the place can change, so say so */
    if (e.ev.phase !== "past") return '<span class="hub-place hub-place--sofar">' + esc(rankLabel(e.place.from, e.place.to)) + ' <span class="hub-sofar">so far</span></span>';
    var champ = e.place.final && e.place.from === 1 && e.ev.phase === "past";
    return '<span class="hub-place' + (champ ? " hub-place--1" : e.place.final && e.place.from <= 3 && e.ev.phase === "past" ? " hub-place--" + e.place.from : "") + '">' + (champ ? icon("trophy") + " " : "") + esc(rankLabel(e.place.from, e.place.to)) + "</span>";
  }

  function inactiveChip(x) {
    return ' <span class="hub-chip hub-chip--off" title="No tournament since ' + esc(monthYear(lastPlayed(x))) + '">Inactive</span>';
  }
  /* Players who played for this team before but aren't in its latest roster,
     with when they played for it and where they are now (like a Wikipedia
     "former players" list). Coaches and managers aren't listed. */
  /* The current roster: the latest tournament's roster, plus active players whose
     most recent tournament was for this team (a team can field different players
     in 2v2 and 3v3). For an inactive team: just its last roster. */
  function currentRoster(model, T, latest, teamOff) {
    var now = {}, extra = false;
    /* someone from the latest roster who has since played for another team has moved on */
    var list = (latest ? latest.players : []).filter(function (p) {
      var k = playerKey(model, p), P = has(model.players, k) ? model.players[k] : null;
      return teamOff || !P || !P.latestTeam || P.latestTeam.key === T.key;
    });
    list.forEach(function (p) { now[playerKey(model, p)] = true; });
    extra = !!latest && list.length !== latest.players.length;
    if (!teamOff) T.entries.forEach(function (e) { /* newest first */
      (e.players || []).forEach(function (p) {
        if (p.role && p.role !== "starter" && p.role !== "substitute") return;
        var k = playerKey(model, p), P = has(model.players, k) ? model.players[k] : null;
        if (now[k] || !P || !P.latestTeam || P.latestTeam.key !== T.key || isInactive(P)) return;
        now[k] = true; list.push(p); extra = true;
      });
    });
    return { players: list, keys: now, extra: extra };
  }
  function formerPlayers(model, T, now) {
    var seen = {}, list = [];
    T.entries.forEach(function (e) {
      (e.players || []).forEach(function (p) {
        if (p.role && p.role !== "starter" && p.role !== "substitute") return;
        var k = playerKey(model, p);
        if (now[k]) return;
        var f = seen[k] || (seen[k] = list[list.push({ key: k, name: p.displayName, photo: p.photo, first: "", last: "", n: 0, evs: {} }) - 1]);
        if (f.evs[e.ev.id]) return;
        f.evs[e.ev.id] = true; f.n++;
        var s = String(e.ev.start || evDate(e.ev)), d = evDate(e.ev);
        if (!f.first || (s && s < f.first)) f.first = s;
        if (d > f.last) { f.last = d; f.name = p.displayName; if (safeImg(p.photo)) f.photo = p.photo; }
      });
    });
    if (!list.length) return "";
    list.sort(function (a, b) { return b.last.localeCompare(a.last) || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }); });
    return '<section class="hub-section"><h2>Former players</h2><div class="hub-table-wrap"><table class="hub-table hub-table--former"><thead><tr><th scope="col">Player</th><th scope="col">With ' + esc(T.name) + '</th><th scope="col" class="num hub-col-opt">Tournaments</th><th scope="col">Now</th></tr></thead><tbody>' +
      list.map(function (f) {
        var P = has(model.players, f.key) ? model.players[f.key] : null;
        var name = P ? P.name : f.name, cur = P && P.latestTeam;
        var where = cur && cur.key !== T.key ? '<a href="' + BASE + "/teams/" + esc(cur.key) + '">' + esc(cur.team.name) + "</a>" : '<span class="hub-muted">—</span>';
        if (P && isInactive(P)) where += " " + inactiveTag();
        var who = logo(P ? P.photo || f.photo : f.photo, name, "hub-logo--xs hub-avatar") + "<span>" + esc(name) + "</span>";
        return '<tr><th scope="row">' + (P && isPublic(model, P) ? '<a class="hub-team" href="' + BASE + "/players/" + esc(f.key) + '">' + who + "</a>" : '<span class="hub-team">' + who + "</span>") +
          '</th><td class="nowrap">' + esc(monthRange(f.first, f.last)) + '</td><td class="num hub-col-opt">' + f.n + "</td><td>" + where + "</td></tr>";
      }).join("") + "</tbody></table></div></section>";
  }
  /* A player's teams over time, newest first: one row per spell with a team
     (moving away and back again gives two rows). */
  function teamHistory(model, P) {
    var stints = [];
    P.entries.slice().reverse().forEach(function (e) { /* entries are newest first */
      if (!e.teamKey) return;
      var s = stints[stints.length - 1];
      if (!s || s.key !== e.teamKey) stints.push(s = { key: e.teamKey, name: e.team.name, first: String(e.ev.start || evDate(e.ev)), last: "", evs: {}, n: 0 });
      if (s.evs[e.ev.id]) return;
      s.evs[e.ev.id] = true; s.n++; s.name = e.team.name;
      if (evDate(e.ev) > s.last) s.last = evDate(e.ev);
    });
    if (stints.length < 2) return "";
    var off = isInactive(P);
    return '<section class="hub-section"><h2>Team history</h2><div class="hub-table-wrap"><table class="hub-table hub-table--hist"><thead><tr><th scope="col">Team</th><th scope="col">When</th><th scope="col" class="num hub-col-opt">Tournaments</th></tr></thead><tbody>' +
      stints.reverse().map(function (s, i) {
        var T = has(model.teams, s.key) ? model.teams[s.key] : null;
        var name = T ? T.name : s.name, when = i === 0 && !off ? (monthYear(s.first) || "?") + " – now" : monthRange(s.first, s.last);
        return '<tr><th scope="row"><a class="hub-team" href="' + BASE + "/teams/" + esc(s.key) + '">' + logo(T ? T.logo : null, name, "hub-logo--xs") + "<span>" + esc(name) + "</span></a>" + (i === 0 && !off ? ' <span class="hub-tag-now">Current</span>' : "") +
          '</th><td class="nowrap">' + esc(when) + '</td><td class="num hub-col-opt">' + s.n + "</td></tr>";
      }).join("") + "</tbody></table></div></section>";
  }
  function pageTeam(model, T) {
    setTitle(T.name, T.name + ": Mathatised Esports tournament history, results and rosters.");
    var titles = T.entries.filter(function (e) { return e.place && e.place.final && e.place.from === 1 && e.ev.phase === "past"; });
    var w = 0, l = 0, best = null;
    T.entries.forEach(function (e) { w += e.rec.w; l += e.rec.l; if (e.place && e.place.final && (!best || e.place.from < best.place.from)) best = e; });
    var former = (T.formerNames || []).filter(function (n) { return n.toLowerCase() !== T.name.toLowerCase(); });
    /* A name the team only played under before it first used its current name is a former name
       too (a merged/renamed team whose old name was saved as an alternate name). */
    var firstNow = null;
    T.entries.forEach(function (e) { if (e.team.name.toLowerCase() === T.name.toLowerCase() && (firstNow === null || String(e.ev.start || "") < firstNow)) firstNow = String(e.ev.start || ""); });
    if (firstNow !== null) {
      var lastUse = {};
      T.entries.forEach(function (e) { var n = e.team.name; if (n.toLowerCase() !== T.name.toLowerCase() && (!lastUse[n] || String(e.ev.start || "") > lastUse[n])) lastUse[n] = String(e.ev.start || ""); });
      Object.keys(lastUse).forEach(function (n) { if (lastUse[n] < firstNow && former.indexOf(n) < 0) former.push(n); });
    }
    var names = otherNames(T).filter(function (n) { return former.indexOf(n) < 0; });
    var latest = T.latest || T.entries[0];
    var rk = overallRow(model, "teams", T.key);
    var rate = ratingBlocks(model, "teams", T.key), hasRate = rate.rows.length > 0;
    var strip = glance([rankGlance(rk, "teams", T.key)].concat(rate.glance, [
      ["Titles", String(titles.length), best ? "Best: " + esc(rankLabel(best.place.from, best.place.to)) : ""],
      ["Series won–lost", esc(w + "–" + l), plural(T.entries.length, "tournament")]
    ]));
    var box = infobox(T.name, logo(T.logo, T.name, "hub-logo--xl"), [
      ["Previously known as", esc(former.join(", "))],
      ["Also known as", esc(names.join(", "))],
      ["Best finish", best ? esc(rankLabel(best.place.from, best.place.to)) + ' <span class="hub-muted">(' + esc(best.ev.name) + ")</span>" : ""],
      ["Latest event", latest ? '<a href="' + latest.ev.url + '">' + esc(latest.ev.name) + "</a>" : ""],
      ["Last played", esc(monthYear(lastPlayed(T)))],
      ["Tournaments", esc(T.entries.length)]
    ]);
    var matches = recentMatches(T.entries), off = isInactive(T), cur = currentRoster(model, T, latest, off);
    var html = subnav("teams") + head({ crumbs: [{ label: "Teams", href: BASE + "/teams" }, { label: T.name }], media: logo(T.logo, T.name, "hub-logo--lg"), title: T.name, share: true, chip: off ? inactiveChip(T) : "",
      lead: titles.length ? icon("trophy") + " " + titles.map(function (e) { return esc(e.ev.name) + " Champion"; }).join(" · ") : "", extra: strip });
    html += '<div class="container hub-body hub-split"><div class="hub-main">' + nextSection(model, upcomingMatches(T.entries)) +
      (latest ? '<section class="hub-section"><h2>' + (off ? "Last roster" : "Current roster") + '</h2><p class="hub-muted hub-small">' +
        (cur.extra ? "Players whose latest tournament was with " + esc(T.name) : "At " + esc(latest.ev.name)) + "</p>" + roster(model, cur.players) + "</section>" : "") +
      formerPlayers(model, T, cur.keys) +
      '<section class="hub-section"><h2>Tournament results</h2><div class="hub-table-wrap"><table class="hub-table"><thead><tr><th scope="col">Date</th><th scope="col">Tournament</th><th scope="col">Place</th><th scope="col" class="num">Pts</th>' + (hasRate ? '<th scope="col" class="num">Rating</th>' : "") + '<th scope="col" class="num">W–L</th><th scope="col">Roster</th></tr></thead><tbody>' +
      T.entries.map(function (e) {
        return '<tr><td class="nowrap">' + esc(shortDate(e.ev.start)) + '</td><td><a href="' + e.ev.url + '">' + esc(e.ev.name) + "</a></td><td>" + placeCell(e) + "</td>" + ptsCell(rk, e.ev) + (hasRate ? '<td class="num nowrap">' + rateCell(rate.evRate[e.ev.id]) + "</td>" : "") + '<td class="num">' + (e.ev.archive ? "—" : e.rec.w + "–" + e.rec.l) + "</td><td>" +
          e.players.filter(function (p) { return p.role === "starter" || p.role === "substitute"; }).map(function (p) {
            return '<a href="' + BASE + "/players/" + esc(playerKey(model, p)) + '">' + esc(p.displayName) + "</a>";
          }).join(", ") + "</td></tr>";
      }).join("") + "</tbody></table></div></section>" + rate.charts +
      recentSection(model, matches) +
      "</div>" + box + "</div>";
    return html;
  }
  /* Played matches of a team's (or player's) entries, newest first */
  function recentMatches(entries) {
    var out = [];
    entries.forEach(function (e) {
      if (!e.team) return;
      e.ev.matches.forEach(function (m) {
        if (m.decided && ((m.teamA && m.teamA.id === e.team.id) || (m.teamB && m.teamB.id === e.team.id))) out.push({ m: m, ev: e.ev });
      });
    });
    var order = function (x) { return x.m.playedAt || x.m.scheduledAt || ""; };
    return out.sort(function (a, b) {
      return String(b.ev.start || "").localeCompare(String(a.ev.start || "")) || String(order(b)).localeCompare(String(order(a))) || (b.m.seriesNo || 0) - (a.m.seriesNo || 0);
    });
  }
  function recentSection(model, matches) {
    return matches.length ? '<section class="hub-section"><h2>Recent matches</h2><div class="hub-mlist">' + matches.slice(0, 12).map(function (x) { return matchRow(model, x.ev, x.m, { event: true }); }).join("") + "</div></section>" : "";
  }

  function pagePlayer(model, P) {
    setTitle(P.name, P.name + ": Mathatised Esports tournament history.");
    var titles = P.entries.filter(function (e) { return e.place && e.place.final && e.place.from === 1 && e.ev.phase === "past"; });
    var names = otherNames(P);
    var cur = P.latestTeam;
    var teams = {};
    P.entries.forEach(function (e) { if (e.teamKey) teams[e.teamKey] = e.team.name; });
    var rk = overallRow(model, "players", P.key);
    var rate = ratingBlocks(model, "players", P.key), hasRate = rate.rows.length > 0;
    var strip = glance([rankGlance(rk, "players", P.key)].concat(rate.glance, [
      ["Titles", String(titles.length), plural(P.entries.length, "tournament")]
    ]));
    var box = infobox(P.name, logo(P.photo, P.name, "hub-logo--xl hub-avatar"), [
      ["Alternate IDs", esc(names.join(", "))],
      ["Country", esc(P.country || "")],
      ["Latest team", cur ? '<a href="' + BASE + "/teams/" + esc(cur.key) + '">' + esc(cur.team.name) + "</a>" : ""],
      ["Teams", Object.keys(teams).map(function (k) { return '<a href="' + BASE + "/teams/" + esc(k) + '">' + esc(teams[k]) + "</a>"; }).join(", ")],
      ["Last played", esc(monthYear(lastPlayed(P)))],
      ["Tournaments", esc(P.entries.length)]
    ]);
    var html = subnav("players") + head({ crumbs: [{ label: "Players", href: BASE + "/players" }, { label: P.name }], media: logo(P.photo, P.name, "hub-logo--lg hub-avatar"), title: P.name, share: true, chip: isInactive(P) ? inactiveChip(P) : "",
      lead: titles.length ? icon("trophy") + " " + titles.map(function (e) { return esc(e.ev.name) + " Champion"; }).join(" · ") : "", extra: strip });
    html += '<div class="container hub-body hub-split"><div class="hub-main">' +
      nextSection(model, upcomingMatches(P.entries.filter(function (e) { return !e.role || e.role === "starter" || e.role === "substitute"; }))) + teamHistory(model, P) + '<section class="hub-section"><h2>Tournament results</h2><div class="hub-table-wrap"><table class="hub-table"><thead><tr><th scope="col">Date</th><th scope="col">Tournament</th><th scope="col">Team</th><th scope="col">Role</th><th scope="col">Place</th><th scope="col" class="num">Pts</th>' + (hasRate ? '<th scope="col" class="num">Rating</th>' : "") + "</tr></thead><tbody>" +
      P.entries.map(function (e) {
        return '<tr><td class="nowrap">' + esc(shortDate(e.ev.start)) + '</td><td><a href="' + e.ev.url + '">' + esc(e.ev.name) + "</a></td><td>" + (e.teamKey ? teamLink(model, e.team, e.ev) : '<span class="hub-muted">—</span>') + "</td><td>" + esc(ROLE[e.role] || e.role || "") + (e.dnp ? ' <span class="hub-muted">(did not play)</span>' : "") + "</td><td>" + placeCell(e) + "</td>" + ptsCell(rk, e.ev) + (hasRate ? '<td class="num nowrap">' + rateCell(rate.evRate[e.ev.id]) + "</td>" : "") + "</tr>";
      }).join("") + "</tbody></table></div></section>" + rate.charts +
      recentSection(model, recentMatches(P.entries.filter(function (e) { return !e.role || e.role === "starter" || (e.role === "substitute" && !e.dnp); }))) +
      "</div>" + box + "</div>";
    return html;
  }

  /* ------------------------------------------------------ upcoming matches */
  /* A team's (or player's) matches still to play, live ones first, then by start time */
  function upcomingMatches(entries) {
    var out = [], seen = {};
    entries.forEach(function (e) {
      if (!e.team || e.ev.archive || e.ev.phase === "past" || e.ev.phase === "cancelled") return;
      e.ev.matches.forEach(function (m) {
        if (m.decided || seen[m.id] || !((m.teamA && m.teamA.id === e.team.id) || (m.teamB && m.teamB.id === e.team.id))) return;
        seen[m.id] = true; out.push({ m: m, ev: e.ev });
      });
    });
    var rank = function (x) { return onStream(x.m, x.ev.doc) || isLive(x.m, x.ev.doc) ? 0 : 1; };
    return out.sort(function (a, b) { return rank(a) - rank(b) || whenMs(a.m) - whenMs(b.m) || (a.m.seriesNo || 0) - (b.m.seriesNo || 0); });
  }
  /* One match row with its "Add to calendar" button beside it */
  function rowWithCalendar(model, ev, m, opts) {
    var cal = !m.decided && !isLive(m, ev.doc) && !onStream(m, ev.doc) && !isNaN(Date.parse(m.scheduledAt || ""));
    return '<div class="hub-mrow-wrap">' + matchRow(model, ev, m, opts) +
      (cal ? '<button type="button" class="hub-cal-btn" data-ics="' + esc(m.id) + '" aria-label="' + esc("Add " + sideName(m, "a") + " vs " + sideName(m, "b") + " to your calendar") + '" title="Add to calendar">' + icon("calendar") + '<span>Add to calendar</span></button>' : "") + "</div>";
  }
  function nextSection(model, list) {
    if (!list.length) return "";
    var any = list.some(function (x) { return x.m.scheduledAt; });
    return '<section class="hub-section"><h2>' + (list.length === 1 ? "Next match" : "Next matches") + "</h2>" +
      (any ? '<p class="hub-muted hub-small">Times are in your time zone' + (ZONE ? " (" + esc(ZONE) + ")" : "") + "</p>" : "") +
      '<div class="hub-mlist">' + list.slice(0, 3).map(function (x) { return rowWithCalendar(model, x.ev, x.m, { event: true }); }).join("") + "</div></section>";
  }

  /* /hub/schedule: today's and this week's matches from every tournament, in the visitor's time zone */
  function pageSchedule(model) {
    setTitle("Schedule", "Today's and this week's matches from every Mathatised Esports tournament, shown in your own time zone.");
    var now = Date.now(), day0 = startOfDay(now), end = addDays(day0, 7), live = [], days = {};
    model.events.forEach(function (ev) {
      if (ev.archive || ev.phase === "cancelled") return;
      ev.matches.forEach(function (m) {
        if (isLive(m, ev.doc) || onStream(m, ev.doc)) { live.push({ m: m, ev: ev }); return; }
        var t = Date.parse(m.scheduledAt || "");
        if (isNaN(t) || t < day0 || t >= end) return;
        var k = startOfDay(t);
        (days[k] = days[k] || []).push({ m: m, ev: ev });
      });
    });
    live.sort(function (a, b) { return (onStream(b.m, b.ev.doc) ? 1 : 0) - (onStream(a.m, a.ev.doc) ? 1 : 0) || whenMs(a.m) - whenMs(b.m); });
    var keys = Object.keys(days).map(Number).sort(function (a, b) { return a - b; });
    var count = live.length + keys.reduce(function (n, k) { return n + days[k].length; }, 0);
    var html = subnav("schedule") + head({ compact: true, title: "Schedule", share: true, lead: "Matches today and over the next 7 days." + (ZONE ? " Times are in your time zone (" + esc(ZONE) + ")." : " Times are in your time zone.") });
    html += '<div class="container hub-body">';
    /* rows grouped by tournament inside each day, with a link to the tournament */
    function group(list) {
      var byEv = [], at = {};
      list.forEach(function (x) { if (!at[x.ev.id]) { at[x.ev.id] = { ev: x.ev, list: [] }; byEv.push(at[x.ev.id]); } at[x.ev.id].list.push(x); });
      return byEv.map(function (g) {
        return '<div class="hub-sched-ev"><h3><a href="' + g.ev.url + '">' + logo(g.ev.logo, g.ev.name, "hub-logo--xs") + "<span>" + esc(g.ev.name) + "</span></a></h3>" +
          '<div class="hub-mlist">' + g.list.map(function (x) { return rowWithCalendar(model, x.ev, x.m, { round: true }); }).join("") + "</div></div>";
      }).join("");
    }
    if (live.length) html += '<section class="hub-section" aria-labelledby="hub-sch-live"><h2 id="hub-sch-live"><span class="hub-chip hub-chip--live"><span class="hub-dot"></span>Live now</span></h2>' + group(live) + "</section>";
    keys.forEach(function (k) {
      var list = days[k].sort(function (a, b) { return whenMs(a.m) - whenMs(b.m) || (a.m.seriesNo || 0) - (b.m.seriesNo || 0); });
      var label = k === day0 ? "Today" : k === addDays(day0, 1) ? "Tomorrow" : dayLabel(k);
      html += '<section class="hub-section" aria-labelledby="hub-sch-' + k + '"><h2 id="hub-sch-' + k + '">' + esc(label) + (label !== dayLabel(k) ? ' <span class="hub-muted hub-small">' + esc(dayLabel(k)) + "</span>" : "") + "</h2>" + group(list) + "</section>";
    });
    if (!count) {
      var soon = model.events.filter(function (e) { return e.phase === "upcoming"; });
      html += '<p class="hub-empty">No matches are scheduled for the next 7 days.</p>' +
        (soon.length ? '<section class="hub-section"><h2>Coming up</h2>' + eventTable(model, soon) + "</section>" : '<p><a class="hub-more" href="' + BASE + '/tournaments">See all tournaments ' + icon("arrow") + "</a></p>");
    }
    html += "</div>";
    return html;
  }

  /* ------------------------------------------------------------ match dialog */
  var openMatchId = null;
  /* Set while the pop-up was opened from a shared match address (…/matches/<code>);
     closing it goes back to the tournament's Matches page address. */
  var matchPath = "", matchBackTitle = "";
  function openMatch(id) {
    var model = state.model, x = model && model.matches[id];
    if (!x || !dialog) return;
    openMatchId = id;
    /* Live refreshes only redraw the pop-up when the match changed, and keep the
       keyboard/screen-reader place on the close button if it was inside. */
    var html = matchDetail(model, x.ev, x.m);
    if (dialog.innerHTML !== html || !dialog.open) {
      var hadFocus = dialog.open && dialog.contains(document.activeElement);
      dialog.innerHTML = html;
      if (hadFocus) { var c = dialog.querySelector("[data-close]"); if (c) c.focus(); }
    }
    if (!dialog.open) { if (dialog.showModal) dialog.showModal(); else dialog.setAttribute("open", ""); }
  }
  /* Game-score column heading: the team's logo and full name (short codes like "TEAM" were unclear) */
  function gameHead(t, ph) {
    return '<span class="hub-gh">' + logo(t && t.logo, t ? t.name : "?", "hub-logo--xs") + "<span>" + esc(t ? t.name : ph || "TBD") + "</span></span>";
  }
  /* Buttons under a match: watch it live, watch the replay, add it to your calendar, copy its link */
  function matchActions(model, ev, m) {
    var live = isLive(m, ev.doc), air = onStream(m, ev.doc), out = [];
    var watch = safeLink(m.watchUrl) || (air || live ? (streams(ev)[0] || {}).url || "" : "");
    if (!m.decided && watch && (air || live || safeLink(m.watchUrl))) out.push('<a class="btn btn-gold" href="' + esc(watch) + '" target="_blank" rel="noopener noreferrer">' + icon("play") + (air || live ? "Watch live" : "Where to watch") + "</a>");
    if (m.decided && safeLink(m.vodUrl)) out.push('<a class="btn btn-gold" href="' + esc(safeLink(m.vodUrl)) + '" target="_blank" rel="noopener noreferrer">' + icon("play") + "Watch replay</a>");
    if (!m.decided && !live && !air && !isNaN(Date.parse(m.scheduledAt || ""))) out.push('<button type="button" class="btn btn-outline" data-ics="' + esc(m.id) + '">' + icon("calendar") + "Add to calendar</button>");
    if (!ev.archive) out.push('<button type="button" class="btn btn-outline" data-copy="' + esc(matchUrl(ev, m)) + '">' + icon("share") + "Copy link</button>");
    var links = [m.teamA, m.teamB].filter(Boolean).map(function (t) { return teamLink(model, t, ev, "hub-md-link"); });
    return (out.length ? '<div class="hub-md-actions">' + out.join("") + "</div>" : "") +
      '<p class="hub-md-links"><a href="' + ev.url + '">' + esc(ev.name) + "</a>" + (links.length ? " · " + links.join(" · ") : "") + "</p>";
  }
  function matchDetail(model, ev, m) {
    var live = isLive(m, ev.doc), air = onStream(m, ev.doc);
    var games = (m.games || []).filter(function (g) { return g.a != null || g.b != null; });
    return '<div class="hub-dialog-inner"><div class="hub-dialog-head"><p class="hub-dialog-sub">' + esc(ev.name) + " · " + esc(m.stageName) + "</p>" +
      '<h2 id="hub-match-title">' + esc(m.roundName || "Match") + (m.code ? ' <span class="hub-muted">' + esc(m.code) + "</span>" : "") + "</h2>" +
      '<button type="button" class="icon-btn hub-dialog-close" aria-label="Close" data-close>' + icon("close") + "</button></div>" +
      '<div class="hub-md-score">' +
      '<div class="hub-md-team' + (m.winner === "a" ? " is-win" : "") + '">' + logo(m.teamA && m.teamA.logo, m.teamA ? m.teamA.name : "?", "hub-logo--md") + "<span>" + esc(m.teamA ? m.teamA.name : m.placeholderA || "TBD") + "</span></div>" +
      '<div class="hub-md-num">' + (m.decided || live ? esc(score(m, "a")) + "<i>–</i>" + esc(score(m, "b")) : "vs") + "</div>" +
      '<div class="hub-md-team' + (m.winner === "b" ? " is-win" : "") + '">' + logo(m.teamB && m.teamB.logo, m.teamB ? m.teamB.name : "?", "hub-logo--md") + "<span>" + esc(m.teamB ? m.teamB.name : m.placeholderB || "TBD") + "</span></div></div>" +
      '<p class="hub-md-meta">' + [air ? '<span class="hub-chip hub-chip--live"><span class="hub-dot"></span>On stream</span>' : live ? '<span class="hub-chip hub-chip--live"><span class="hub-dot"></span>Live</span>' : "", esc(m.formatLabel || ""), m.status === "forfeit" ? (m.noShow ? "No show" : "Forfeit") : "", localWhen(m) ? esc(localWhen(m) + (m.scheduledAt && ZONE ? " " + ZONE : "")) : ""].filter(Boolean).join(" · ") + "</p>" +
      (games.length ? '<table class="hub-table hub-table--games"><thead><tr><th scope="col">Game</th><th scope="col" class="num">' + gameHead(m.teamA, m.placeholderA) + '</th><th scope="col" class="num">' + gameHead(m.teamB, m.placeholderB) + '</th><th><span class="sr-only">Overtime</span></th></tr></thead><tbody>' +
        games.map(function (g) {
          return "<tr><td>Game " + esc(g.number) + '</td><td class="num' + (g.winner === "a" ? " is-win" : "") + '">' + esc(g.a) + '</td><td class="num' + (g.winner === "b" ? " is-win" : "") + '">' + esc(g.b) + "</td><td>" + (g.overtime ? '<span class="hub-chip">OT</span>' : "") + "</td></tr>";
        }).join("") + "</tbody></table>" : '<p class="hub-muted">' + (m.decided ? "Game scores weren't recorded for this match." : "Game scores appear here as the match is played.") + "</p>") +
      matchActions(model, ev, m) + "</div>";
  }
  if (dialog) {
    dialog.addEventListener("click", function (e) {
      if (e.target === dialog || (e.target.closest && e.target.closest("[data-close]"))) dialog.close();
    });
    dialog.addEventListener("close", function () {
      openMatchId = null;
      if (matchPath && location.pathname === matchPath) {
        history.replaceState(null, "", matchPath.replace(/\/matches\/[^/]+$/, "/matches"));
        lastPath = location.pathname;
        if (matchBackTitle) setTitle(matchBackTitle);
      }
      matchPath = "";
    });
  }

  /* --------------------------------------------------------------- render */
  function notFound(what) {
    setTitle("Not found");
    return subnav("") + head({ title: "We couldn't find that " + what, lead: 'It may have been renamed or not published yet. <a href="' + BASE + '">Back to the Tournament Hub</a>.' });
  }

  var lastPath = "", renderFailed = false;
  /* Safety net: if a page can't be drawn (unexpected data from the tool), say so
     instead of leaving the visitor stuck, and drop the saved copy so the next
     visit starts from fresh data. */
  function render(navigated) {
    try { renderPage(navigated); renderFailed = false; }
    catch (e) {
      renderFailed = true;
      if (window.console) console.error("Tournament Hub: could not show this page", e);
      try { localStorage.removeItem(CACHE_KEY); } catch (e2) {}
      root.innerHTML = subnav("") + head({ title: "Something went wrong showing this page", lead: 'Please try again in a moment. <a href="' + BASE + '">Back to the Tournament Hub</a>.' });
    }
  }
  function renderPage(navigated) {
    var model = state.model;
    if (state.status === "loading") return;
    if (!model || state.status === "broken" || (!model.events.length && state.status !== "ok")) {
      var down = state.status === "offline" || state.status === "broken";
      root.innerHTML = subnav("") + head({
        title: down ? "The Tournament Hub can't load right now" : "No tournaments published yet",
        lead: down ? "Check your connection and try again in a moment." : "Tournaments appear here as soon as they are published."
      });
      return;
    }
    var b = parseRoute(), html = "", after = null;
    ptsView = null;
    if (navigated) { dirState = { q: "", ev: "", series: "", sort: "recent" }; evState = { series: "", format: "", status: "" }; showAll = false; followId = ""; rankQ = ""; filterState = { t: "", s: "" }; }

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

    if (!b.length && location.hash === "#all") return go(BASE + "/tournaments", true); /* old "All tournaments" link */
    if (!b.length) html = pageHome(model);
    else if (b[0] === "tournaments") { if (b[1]) html = notFound("page"); else { html = pageTournaments(model); after = wireEventFilters; } }
    /* Sign up and check in (assets/js/hub-register.js); a form being filled in is never redrawn */
    else if ((b[0] === "register" || b[0] === "checkin") && window.HUB_SIGNUP) {
      var su = window.HUB_SIGNUP.page(model, b, { head: head, subnav: subnav, setTitle: setTitle, notFound: notFound });
      if (su.keep) return;
      html = su.html; after = su.after || null;
    }
    else if (b[0] === "schedule" && !model.seriesMap.schedule) { if (b[1]) return go(BASE + "/schedule", true); html = pageSchedule(model); }
    else if (b[0] === ORG_KEY) html = pageOrganizer(model);
    else if (b[0] === "rankings") {
      if (b[1] === "awards" && !b[2]) {
        if (!AWARDS_ON) return go(BASE + "/rankings", true); /* awards switched off in config.js */
        html = pageAwards(model);
      } else if (b[1] === "rating" && RATING_ON && !ratingShown(model)) {
        /* rating hidden in the tool: show the points rankings here instead (no redirect, so
           an old saved copy of the data can't send someone away before the fresh data arrives) */
        html = pageRankings(model, BOARDS[0], b[3] === "teams" ? "teams" : "players", DEF_MONTHS);
        after = wireRankFind;
      } else if (b[1] === "rating" && RATING_ON) {
        /* a format only exists if some tournament is played in it (rated, or still going) */
        var knownF = !b[2] || ratedFormats(model).indexOf(b[2]) > -1 || model.events.some(function (e) { return e.format === b[2]; });
        html = knownF && (!b[2] || /^\dv\d$/.test(b[2])) && (!b[3] || b[3] === "players" || b[3] === "teams") && !b[4] ? pageRating(model, b[2] || "", b[3] === "teams" ? "teams" : "players") : notFound("rating");
        after = wireRankFind;
      } else {
        var rb = boardOf(b[1] || BOARDS[0].key);
        html = rb && (!b[2] || b[2] === "players" || b[2] === "teams") && !b[3] ? pageRankings(model, rb, b[2] === "teams" ? "teams" : "players", monthsParam()) : notFound("ranking");
        after = wireRankFind;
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
      else if (ev.archive && b[2]) return go(ev.url, true); /* older events kept by hand have only an overview */
      else if (!b[2]) html = pageEventOverview(model, ev);
      else if (b[2] === "matches" && b[3]) {
        /* a shared match: the Matches page with that match's pop-up open */
        var sm = ev.byMatchKey && (ev.byMatchKey[b[3]] || ev.byMatchKey[slugify(b[3])]) || ev.matches.filter(function (m) { return m.id === b[3]; })[0];
        if (!sm || b[4]) return go(ev.url + "/matches", true);
        html = pageEventMatches(model, ev);
        var title = sideName(sm, "a") + (sm.decided ? " " + score(sm, "a") + "–" + score(sm, "b") + " " : " vs ") + sideName(sm, "b") + " · " + ev.name;
        after = function () {
          wireMatchFilters();
          setTitle(title, title + (sm.roundName ? " (" + sm.roundName + ")" : "") + ": game-by-game scores.");
          var open = dialog && dialog.open && openMatchId === sm.id;
          matchBackTitle = "Matches · " + ev.name;
          if (!open) openMatch(sm.id);
          matchPath = location.pathname;
        };
      }
      else if (b[2] === "matches") { html = pageEventMatches(model, ev); after = wireMatchFilters; }
      else if (b[2] === "teams") html = pageEventTeams(model, ev);
      else {
        var st = (ev.doc.stages || []).filter(function (s) { return stageSlug(s) === b[2] || s.id === b[2]; })[0];
        html = st ? pageEventStage(model, ev, st) : notFound("stage");
        if (st) after = function () { wireFollow(); wireBracket(); };
      }
    }
    root.innerHTML = html;
    if (after) after();
    wireNavSelects();
    wireFind();
    /* switching tabs or filters inside the rankings keeps the scroll position */
    var stay = navigated && lastPath.indexOf(BASE + "/rankings") === 0 && location.pathname.indexOf(BASE + "/rankings") === 0;
    var first = !lastPath;
    lastPath = location.pathname;
    if (navigated && !stay) {
      window.scrollTo(0, 0);
      /* screen readers and keyboards start at the new page's title, not the old link */
      var h1 = root.querySelector("h1");
      if (h1) { h1.setAttribute("tabindex", "-1"); try { h1.focus({ preventScroll: true }); } catch (e) { h1.focus(); } }
    }
    /* links like /hub/rankings#how jump to that section */
    if ((navigated || first) && location.hash) {
      var tgt = document.getElementById(location.hash.slice(1));
      if (tgt) window.scrollTo({ top: tgt.getBoundingClientRect().top + window.scrollY - 90, behavior: "instant" });
    }
    if (openMatchId && dialog && dialog.open) openMatch(openMatchId);
  }

  /* ----------------------------------------------------------------- start */
  function anyLive() { return state.model && state.model.events.some(function (e) { return e.phase === "live"; }); }
  function stamp() { return JSON.stringify(Object.keys(state.docs).map(function (k) { return state.docs[k].publishedAt; })) + (state.index ? state.index.publishedAt + JSON.stringify(state.index.visibility || null) : ""); }

  /* New data arrived: redraw the page but keep the visitor's place, filters and focus. */
  function refreshView() {
    if (findBusy()) { findDeferred = true; return; } /* don't wipe a search being typed */
    var y = window.scrollY, active = document.activeElement && document.activeElement.id;
    var searchVal = document.getElementById("hub-search") ? document.getElementById("hub-search").value : null;
    var dialogOpen = dialog && dialog.open && !openMatchId; /* a points breakdown stays as it is */
    var sideways = Array.prototype.map.call(document.querySelectorAll(".hub-bracket, .hub-table-wrap"), function (el) { return el.scrollLeft; });
    render(false);
    /* keep brackets and wide tables where the visitor had scrolled them */
    Array.prototype.forEach.call(document.querySelectorAll(".hub-bracket, .hub-table-wrap"), function (el, i) { if (sideways[i]) el.scrollLeft = sideways[i]; });
    if (searchVal != null && document.getElementById("hub-search")) { var s = document.getElementById("hub-search"); s.value = searchVal; s.dispatchEvent(new Event("input")); }
    if (active && document.getElementById(active) && !dialogOpen) document.getElementById(active).focus();
    window.scrollTo(0, y);
  }

  /* The last data this browser saw, so the Hub appears instantly on the next
     visit while fresh data loads in the background. */
  /* v2: copies saved before event fingerprints ("rev") could miss team merges, so they're dropped. */
  var CACHE_KEY = "hub-cache-v2";
  try { localStorage.removeItem("hub-cache-v1"); } catch (e) {}
  /* Saving is heavy (all the data as text), so during live events it happens at
     most once a minute, plus when the visitor leaves or switches tabs. */
  var savedAt = 0, saveDue = false;
  function saveCache(force) {
    if (state.status !== "ok" || !state.index || state.buildError || renderFailed) return;
    if (!force && Date.now() - savedAt < 60000) { saveDue = true; return; }
    savedAt = Date.now(); saveDue = false;
    try {
      var keep = {};
      state.index.events.forEach(function (s) { if (state.docs[s.id]) keep[s.id] = state.docs[s.id]; });
      localStorage.setItem(CACHE_KEY, JSON.stringify({ index: state.index, docs: keep }));
    } catch (e) { try { localStorage.removeItem(CACHE_KEY); } catch (e2) {} }
  }
  window.addEventListener("pagehide", function () { if (saveDue) saveCache(true); });
  function readCache() {
    try {
      var c = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
      if (!c || !c.index || !Array.isArray(c.index.events) || !c.docs || typeof c.docs !== "object") throw new Error("no usable saved data");
      state.index = c.index; state.docs = c.docs; state.status = "ok";
      safeBuild();
      if (state.buildError || !state.model) throw state.buildError || new Error("saved data unreadable");
      return true;
    } catch (e) {
      /* start clean: unreadable saved data is thrown away */
      state.index = null; state.docs = {}; state.status = "loading"; state.model = null; state.buildError = null;
      try { localStorage.removeItem(CACHE_KEY); } catch (e2) {}
      return false;
    }
  }

  var timer = null, checking = false;
  function tick() {
    if (checking) return;
    if (document.hidden) return schedule();
    checking = true;
    var before = stamp();
    /* whatever happens, the next check is always booked (live scores never freeze) */
    loadAll(false).then(function () {
      if (stamp() !== before || renderFailed) { saveCache(); refreshView(); }
    }).then(function () { checking = false; schedule(); }, function (e) { checking = false; if (window.console) console.error(e); schedule(); });
  }
  function schedule() { clearTimeout(timer); timer = setTimeout(tick, anyLive() ? 5000 : 30000); }
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { if (saveDue) saveCache(true); return; }
    clearTimeout(timer);
    tick(); /* back on the tab: check for new results straight away */
  });

  /* Server use only (api/_hub-engine.js): hand the same ranking and rating maths to the
     website's server (rankings for stream overlays, the Discord update, casting notes)
     instead of drawing pages. Never set in a browser. */
  if (typeof window.HUB_HEADLESS === "function") {
    window.HUB_HEADLESS({
      build: function (index, docs) { state.index = index; state.docs = docs || {}; state.status = "ok"; return buildModel(); },
      boards: BOARDS, defMonths: DEF_MONTHS, inactiveMonths: INACTIVE_MONTHS, newSeries: E_NEWN,
      boardEvents: boardEvents, computeRanking: computeRanking, rankActive: rankActive, samePts: samePts, inBoard: inBoard,
      ratingOf: ratingOf, ratingRows: ratingRows, ratedFormats: ratedFormats, ratingShown: ratingShown, winChance: winChance,
      evDate: evDate, isInactive: isInactive, lastPlayed: lastPlayed, safeImg: safeImg, score: score, fmtPts: fmtPts, ordinal: ordinal,
      /* schedule, live matches, profiles and links (Discord commands, the assistant, the sitemap) */
      isPublic: isPublic, isLive: isLive, onStream: onStream, regState: regState, matchUrl: matchUrl, sideName: sideName, safeLink: safeLink, streams: streams
    });
    return;
  }

  if (readCache()) {
    render(false);
    var before = stamp();
    loadAll(false).then(function () { saveCache(); if (stamp() !== before || renderFailed) refreshView(); }).then(schedule, schedule);
  } else {
    loadAll(true).then(function () { saveCache(); render(false); }).then(schedule, schedule);
  }
})();
