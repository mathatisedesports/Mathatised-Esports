/* =============================================================================
   MATHATISED ESPORTS — SHARED COMPONENTS & BEHAVIOUR
   Content lives in config.js. This file renders the shared pieces
   (header, footer, cards, icons) and wires up interactions.
   ========================================================================== */
(function () {
  "use strict";

  var SITE = window.SITE;
  var doc = document;
  var page = doc.body.getAttribute("data-page") || "";

  /* ---------------------------------------------------------------------------
     Helpers
  --------------------------------------------------------------------------- */
  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function $all(sel, root) { return Array.prototype.slice.call((root || doc).querySelectorAll(sel)); }
  function isExternal(url) { return /^https?:\/\//i.test(url); }
  function isPlaceholder(url) { return !url || /^\[.*\]$/.test(String(url).trim()); }
  function social(key) {
    for (var i = 0; i < SITE.socials.length; i++) if (SITE.socials[i].key === key) return SITE.socials[i];
    return null;
  }
  function extAttrs(url) { return isExternal(url) ? ' target="_blank" rel="noopener noreferrer"' : ""; }

  /* Resolve a named link: "email", a social key ("discord"…), or "form:<key>". */
  function resolveLink(key, topic) {
    if (key === "email") return "mailto:" + SITE.email;
    if (key === "register") return SITE.registrationUrl || social("discord").url;
    if (key.charAt(0) === "/") return key;
    if (key.indexOf("form:") === 0) {
      var url = SITE.forms[key.slice(5)];
      if (!isPlaceholder(url)) return url;
      return "/contact?topic=" + encodeURIComponent(topic || "General application") + "#contact-form";
    }
    var s = social(key);
    return s ? s.url : "/";
  }

  /* ---------------------------------------------------------------------------
     Icons (24×24 stroke icons; brand glyphs in the same outline style)
  --------------------------------------------------------------------------- */
  var ICONS = {
    discord: '<path d="M8 12a1 1 0 1 0 2 0a1 1 0 0 0-2 0"/><path d="M14 12a1 1 0 1 0 2 0a1 1 0 0 0-2 0"/><path d="M15.5 17c0 1 1.5 3 2 3c1.5 0 2.833-1.667 3.5-3c.667-1.667.5-5.833-1.5-11.5c-1.457-1.015-3-1.34-4.5-1.5l-.972 1.923a11.913 11.913 0 0 0-4.053 0l-.975-1.923c-1.5.16-3.043.485-4.5 1.5c-2 5.667-2.167 9.833-1.5 11.5c.667 1.333 2 3 3.5 3c.5 0 2-2 2-3"/><path d="M7 16.5c3.5 1 6.5 1 10 0"/>',
    youtube: '<path d="M2 8a4 4 0 0 1 4-4h12a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4z"/><path d="M10 9l5 3l-5 3z"/>',
    twitch: '<path d="M4 5v11a1 1 0 0 0 1 1h2v4l4-4h5.584c.266 0 .52-.105.707-.293l2.415-2.414c.187-.188.293-.442.293-.708V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1z"/><path d="M16 8v4"/><path d="M12 8v4"/>',
    tiktok: '<path d="M21 7.917v4.034a9.948 9.948 0 0 1-5-1.951v4.5a6.5 6.5 0 1 1-8-6.326v4.326a2.5 2.5 0 1 0 4 2V3h4.083A6.005 6.005 0 0 0 21 7.917z"/>',
    instagram: '<path d="M4 8a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"/><path d="M9 12a3 3 0 1 0 6 0a3 3 0 0 0-6 0"/><path d="M16.5 7.5v.01"/>',
    facebook: '<path d="M7 10v4h3v7h4v-7h3l1-4h-4V8a1 1 0 0 1 1-1h3V3h-3a5 5 0 0 0-5 5v2H7"/>',
    mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    message: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
    trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
    shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/>',
    broadcast: '<path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"/><path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5"/><circle cx="12" cy="12" r="2"/><path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5"/><path d="M19.1 4.9C23 8.8 23 15.1 19.1 19"/>',
    star: '<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z"/>',
    sparkle: '<path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3z"/>',
    target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20a14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
    calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    pin: '<path d="M20 10c0 4.99-5.54 10.19-7.4 11.8a1 1 0 0 1-1.2 0C9.54 20.19 4 14.99 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
    arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9a9 9 0 1 1-9-9Z"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    monitor: '<rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8M12 17v4"/><path d="m10 7 5 3-5 3z"/>',
    megaphone: '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
    briefcase: '<rect width="20" height="14" x="2" y="7" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/>',
    list: '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8M13 12h8M13 18h8"/>',
    video: '<path d="m16 13 5.22 3.48a.5.5 0 0 0 .78-.42V7.94a.5.5 0 0 0-.76-.43L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98"/>',
    chart: '<path d="M3 3v18h18"/><path d="M18 17V9M13 17V5M8 17v-3"/>',
    bracket: '<rect x="16" y="16" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="9" y="2" width="6" height="6" rx="1"/><path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3M12 12V8"/>',
    zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>',
    flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>',
    gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5"/>',
    send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    growth: '<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
    eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
    enter: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5M15 12H3"/>',
    crosshair: '<circle cx="12" cy="12" r="10"/><path d="M22 12h-4M6 12H2M12 6V2M12 22v-4"/>',
    award: '<circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/>',
    building: '<rect width="16" height="20" x="4" y="2" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M12 6h.01M16 6h.01M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M16 14h.01"/>',
    school: '<path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>',
    heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
    gamepad: '<path d="M6 12h4M8 10v4"/><path d="M15 13h.01M18 11h.01"/><rect width="20" height="12" x="2" y="6" rx="2"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 13h4M10 17h4M8 9h2"/>',
    external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
    play: '<path d="M7 4v16l13-8z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
    kick: '<path d="M4 3h5v6h2V6h2V3h7v6h-3v2h-2v2h2v2h3v6h-7v-3h-2v-3H9v6H4z"/>'
  };
  function icon(name, cls) {
    var body = ICONS[name] || ICONS.sparkle;
    return '<svg class="icon i-' + name + " " + (cls || "") + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + body + "</svg>";
  }

  /* ---------------------------------------------------------------------------
     MECS Regionals schedule (config.js: regionals) -> exact weekends.
     The same logic runs in api/_assistant.js for the AI assistant.
  --------------------------------------------------------------------------- */
  var DAY_MS = 24 * 60 * 60 * 1000;
  function roman(n) {
    var map = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
    var out = "";
    map.forEach(function (p) { while (n >= p[0]) { out += p[1]; n -= p[0]; } });
    return out;
  }
  /* Saturdays (YYYY-MM-DD) in a given UTC year/month */
  function saturdaysOf(year, month) {
    var out = [], d = new Date(Date.UTC(year, month, 1));
    while (d.getUTCDay() !== 6) d = new Date(d.getTime() + DAY_MS);
    while (d.getUTCMonth() === month) { out.push(d.toISOString().slice(0, 10)); d = new Date(d.getTime() + 7 * DAY_MS); }
    return out;
  }
  /* Every event (past and upcoming): { name, region, type: "regional"|"showdown"|"open", status, when… } */
  function regionalsList(weeksAhead) {
    var cfg = SITE.regionals;
    if (!cfg) return [];
    var list = (cfg.events || []).map(function (e) { return { date: e.date, region: e.region, type: e.type || "regional", format: e.format }; });
    var mo = cfg.monthly;
    if (mo && mo.from && mo.weekends) {
      var until = new Date(Date.now() + (weeksAhead || 12) * 7 * DAY_MS).toISOString().slice(0, 7);
      var y = +mo.from.slice(0, 4), m = +mo.from.slice(5, 7) - 1;
      for (var guard = 0; guard < 120; guard++) {
        var key = y + "-" + (m < 9 ? "0" : "") + (m + 1);
        if (key > until) break;
        var sats = saturdaysOf(y, m);
        sats.forEach(function (date, i) {
          if (i === sats.length - 1 && mo.lastWeekend) list.push({ date: date, region: mo.lastWeekend.region, type: mo.lastWeekend.type || "showdown", format: (cfg.showdownFormats || {})[key] });
          else if (i < mo.weekends.length) list.push({ date: date, region: mo.weekends[i], type: "regional" });
          else list.push({ date: date, region: "", type: "open" });
        });
        m++; if (m > 11) { m = 0; y++; }
      }
    }
    /* one-off changes to a single weekend (config: regionals.changes) */
    var ch = cfg.changes || {};
    list = list.map(function (e) {
      var c = ch[e.date];
      return c ? { date: e.date, region: c.region || e.region, type: c.type || e.type, format: c.format || (c.type && c.type !== "showdown" ? undefined : e.format) } : e;
    });
    list.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    var count = {};
    var today = new Date().toISOString().slice(0, 10);
    return list.map(function (e) {
      var sat = Date.parse(e.date + "T00:00:00Z");
      var sun = new Date(sat + DAY_MS).toISOString().slice(0, 10);
      var numeral = "", name = "To be announced";
      if (e.type === "showdown" && !e.format) {
        /* format not announced yet: its number depends on whether it's 1v1 or 3v3 */
        name = "MECS " + e.region + " Showdown";
      } else if (e.type !== "open") {
        /* each Showdown format has its own count: 1v1 Showdown I, II…; 3v3 Showdown I, II… */
        var k = e.type + ":" + e.region + ":" + (e.format || "");
        count[k] = (count[k] || 0) + 1;
        numeral = roman(count[k]);
        name = "MECS " + e.region + (e.type === "showdown" ? " " + e.format + " Showdown " : " ") + numeral;
      }
      return {
        name: name, region: e.region, type: e.type, numeral: numeral, sat: e.date, sun: sun,
        format: e.type === "showdown" ? (e.format || "1v1 or 3v3") : "2v2",
        champion: name + " Champion",
        status: today > sun ? "completed" : today >= e.date ? "live" : "upcoming",
        when: weekendLabel(sat)
      };
    });
  }
  function weekendLabel(sat) {
    var a = new Date(sat), b = new Date(sat + DAY_MS);
    var m = function (d) { return d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }); };
    return a.getUTCDate() + (m(a) === m(b) ? "" : " " + m(a)) + "–" + b.getUTCDate() + " " + m(b);
  }
  SITE.regionalsList = regionalsList;

  /* Headline numbers from the tournament tool's data (/api/stats), plus past
     events that aren't in the tool (config: hub.archive). null if unavailable. */
  var statsPromise = null;
  function hubStats() {
    if (statsPromise) return statsPromise;
    if (location.protocol === "file:" || !window.fetch) return (statsPromise = Promise.resolve(null));
    statsPromise = fetch("/api/stats").then(function (r) { return r.ok ? r.json() : null; }).then(function (s) {
      if (!s || !s.ok) return null;
      var known = {}, starts = {};
      (s.events || []).forEach(function (e) { known[e.slug] = true; if (e.start) starts[e.start] = true; });
      ((SITE.hub && SITE.hub.archive) || []).forEach(function (a) {
        if (known[a.slug] || (a.start && starts[a.start])) return; /* already in the tool */
        s.tournaments += 1;
        s.players += a.players || 0;
        var m = String(a.prize || "").replace(/,/g, "").match(/(\d+(?:\.\d+)?)/);
        if (m) s.prize += Number(m[1]);
      });
      return s;
    }).catch(function () { return null; });
    return statsPromise;
  }
  SITE.icon = icon; /* shared with the Tournament Hub (hub.js) */

  function socialIcons(variant) {
    return '<ul class="social-list ' + (variant ? "social-list--" + variant : "") + '">' +
      SITE.socials.map(function (s) {
        return '<li><a class="social-btn" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(s.label) + ' (opens in a new tab)" title="' + esc(s.label) + '">' + icon(s.key) + "</a></li>";
      }).join("") + "</ul>";
  }

  /* ---------------------------------------------------------------------------
     Header
  --------------------------------------------------------------------------- */
  function brand(extraClass) {
    return '<a class="brand ' + (extraClass || "") + '" href="/" aria-label="Mathatised Esports — home">' +
      '<img class="brand-mark" src="assets/img/logo-160.webp" width="44" height="44" alt="">' +
      '<span class="brand-text"><span class="brand-name">Mathatised</span><span class="brand-sub">Esports</span></span></a>';
  }

  function renderHeader() {
    var mount = doc.getElementById("site-header");
    if (!mount) return;

    var desktop = SITE.nav.map(function (item, i) {
      if (item.children) {
        var active = item.children.some(function (c) { return c.page === page; });
        return '<li class="has-dropdown">' +
          '<button class="nav-link nav-dd-toggle' + (active ? " is-active" : "") + '" type="button" aria-expanded="false" aria-controls="dd-' + i + '">' +
          esc(item.label) + icon("chevron", "chev") + "</button>" +
          '<div class="dropdown" id="dd-' + i + '"><ul>' +
          item.children.map(function (c) {
            return '<li><a href="' + c.href + '"' + (c.page === page ? ' aria-current="page"' : "") + '><span class="dd-title">' + esc(c.label) + '</span><span class="dd-text">' + esc(c.text) + "</span></a></li>";
          }).join("") + "</ul></div></li>";
      }
      return '<li><a class="nav-link' + (item.page === page ? " is-active" : "") + '" href="' + item.href + '"' + (item.page === page ? ' aria-current="page"' : "") + ">" + esc(item.label) + "</a></li>";
    }).join("");

    var mobile = SITE.nav.map(function (item) {
      if (item.children) {
        return '<li class="m-group"><span class="m-group-label">' + esc(item.label) + "</span><ul>" +
          item.children.map(function (c) {
            return '<li><a href="' + c.href + '"' + (c.page === page ? ' aria-current="page"' : "") + ">" + esc(c.label) + "</a></li>";
          }).join("") + "</ul></li>";
      }
      return '<li><a href="' + item.href + '"' + (item.page === page ? ' aria-current="page"' : "") + ">" + esc(item.label) + "</a></li>";
    }).join("");

    /* Optional announcement bar above the header (config: announcement) */
    var ann = SITE.announcement;
    if (ann && ann.show) {
      var annHref = resolveLink(ann.link || "register");
      mount.insertAdjacentHTML("beforebegin", '<div class="announce-bar"><div class="container announce-inner">' +
        '<span class="announce-label">' + esc(ann.label) + '</span><span class="announce-text">' + esc(ann.text) + '</span>' +
        (ann.textShort ? '<span class="announce-text announce-text--short">' + esc(ann.textShort) + '</span>' : '') +
        '<a class="announce-cta" href="' + esc(annHref) + '"' + extAttrs(annHref) + '>' + esc(ann.cta) + icon("arrow") + '</a></div></div>');
    }

    mount.className = "site-header";
    mount.innerHTML =
      '<div class="container header-inner">' + brand() +
      '<nav class="main-nav" aria-label="Main"><ul>' + desktop + "</ul></nav>" +
      '<div class="header-actions">' +
      '<button class="icon-btn theme-toggle" type="button" aria-label="Switch to dark theme">' + icon("moon", "i-moon") + icon("sun", "i-sun") + "</button>" +
      '<a class="btn btn-gold btn-sm header-cta" href="' + esc(social("discord").url) + '" target="_blank" rel="noopener noreferrer">Join the Community</a>' +
      '<button class="icon-btn nav-toggle" type="button" aria-expanded="false" aria-controls="mobile-menu" aria-label="Open menu">' + icon("menu", "i-menu") + icon("close", "i-close") + "</button>" +
      "</div></div>";
    /* The menu sits outside the header: the header's backdrop-filter would
       otherwise become the containing block for this fixed-position panel. */
    mount.insertAdjacentHTML("afterend",
      '<div class="mobile-menu" id="mobile-menu" hidden><div class="container">' +
      '<nav aria-label="Mobile"><ul class="m-list">' + mobile + "</ul></nav>" +
      '<a class="btn btn-gold btn-block" href="' + esc(social("discord").url) + '" target="_blank" rel="noopener noreferrer">Join the Community</a>' +
      socialIcons() + "</div></div>");
  }

  /* ---------------------------------------------------------------------------
     Footer
  --------------------------------------------------------------------------- */
  function renderFooter() {
    var mount = doc.getElementById("site-footer");
    if (!mount) return;
    /* Four short columns. Menu groups (About, Partner) come from config.js; the
       competitions column links MECS and the Tournament Hub's series pages. */
    var explore = [], partner = [];
    var competitions = [
      { label: "MECS Regionals", href: "/mecs-regionals" },
      { label: "Tournament Hub", href: "/hub" },
      { label: "Rankings", href: "/hub/rankings" },
      { label: "MECS Middle East", href: "/hub/mecs/middle-east" },
      { label: "SPL", href: "/hub/spl" }
    ];
    SITE.nav.forEach(function (n) {
      if (n.label === "Partner") n.children.forEach(function (c) { partner.push(c); });
      else if (n.children) n.children.forEach(function (c) { explore.push(c); });
      else if (n.page === "home" || n.page === "who-we-are" || n.page === "contact") explore.push(n);
    });
    explore.splice(2, 0, { label: "Our Team", href: "/who-we-are#team" });
    partner.push({ label: "Join the Team", href: "/join-us" });
    var resources = (SITE.docs || []).filter(function (d) { return d.file; }).map(function (d) { return { label: d.short || d.title, href: d.file, newTab: true }; });
    function links(list) {
      return "<ul>" + list.map(function (l) {
        var href = l.href || l.url;
        var attrs = l.newTab ? ' target="_blank" rel="noopener"' : extAttrs(href);
        return '<li><a href="' + esc(href) + '"' + attrs + ">" + esc(l.label) + "</a></li>";
      }).join("") + "</ul>";
    }
    mount.className = "site-footer";
    mount.innerHTML =
      '<div class="container">' +
      '<div class="footer-grid">' +
      '<div class="footer-brand">' + brand("brand--light") + "<p>" + esc(SITE.tagline) + "</p>" + socialIcons("dark") +
      '<a class="footer-email" href="mailto:' + esc(SITE.email) + '">' + icon("mail") + esc(SITE.email) + "</a></div>" +
      '<div class="footer-col"><h2 class="footer-title">Explore</h2>' + links(explore) + "</div>" +
      '<div class="footer-col"><h2 class="footer-title">Competitions</h2>' + links(competitions) + "</div>" +
      '<div class="footer-col"><h2 class="footer-title">Work With Us</h2>' + links(partner) + "</div>" +
      '<div class="footer-col"><h2 class="footer-title">Documents</h2>' + links(resources) + "</div>" +
      "</div>" +
      '<div class="footer-bottom"><p>&copy; ' + new Date().getFullYear() + " " + esc(SITE.name) + '</p><p class="pillars">' +
      SITE.pillars.map(esc).join(' <span aria-hidden="true">·</span> ') + "</p></div></div>";
  }

  /* ---------------------------------------------------------------------------
     Content renderers  (<div data-render="…">)
  --------------------------------------------------------------------------- */
  var renderers = {
    socials: function (el) { el.innerHTML = socialIcons(el.getAttribute("data-variant")); },

    competitions: function (el) {
      var variant = el.getAttribute("data-variant");
      var series = el.getAttribute("data-filter"); /* e.g. "MECS" lists only that series' editions */
      var label = variant === "edition" ? "View Edition" : variant === "compact" ? "Explore Competition" : "View Competition";
      el.innerHTML = SITE.competitions.filter(function (c) { return !series || c.series === series; }).map(function (c) {
        var rows = [];
        if (c.game) rows.push(["Game", c.game]);
        rows.push(["Format", c.format]);
        rows.push(["Dates", c.dates]);
        if (c.eligibility) rows.push(["Eligibility", c.eligibility]);
        if (c.prize) rows.push(["Prize pool", c.prize]);
        if (c.result) rows.push(["Result", c.result]);
        return '<article class="card comp-card comp-card--' + c.status + '">' +
          '<div class="comp-top">' +
          '<img class="comp-logo" src="' + esc(c.logo) + '" alt="' + esc(c.name) + ' logo" width="72" height="72" loading="lazy">' +
          '<span class="status status--' + c.status + '"><span class="status-dot" aria-hidden="true"></span>' + esc(c.statusLabel) + "</span></div>" +
          '<p class="comp-code">' + esc(c.code) + "</p>" +
          '<h3 class="comp-name">' + esc(c.name) + "</h3>" +
          '<p class="comp-desc">' + esc(c.description) + "</p>" +
          '<dl class="comp-meta">' + rows.map(function (r) { return "<div><dt>" + r[0] + "</dt><dd>" + esc(r[1]) + "</dd></div>"; }).join("") + "</dl>" +
          '<a class="btn btn-outline btn-sm" href="' + c.href + '">' + (c.status === "completed" ? "See Results" : label) + icon("arrow") +
          '<span class="sr-only"> — ' + esc(c.name) + "</span></a></article>";
      }).join("");
    },

    team: function (el) {
      el.innerHTML = SITE.team.map(function (m) {
        var socials = (m.socials || []).map(function (s) {
          var meta = social(s.key) || { label: s.key };
          return '<li><a class="social-btn social-btn--sm" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(m.name + " on " + meta.label) + '">' + icon(s.key) + "</a></li>";
        }).join("");
        return '<article class="card team-card">' +
          '<div class="team-photo"><img src="' + esc(m.image) + '" alt="' + (/^\[/.test(m.name) ? "" : "Portrait of " + esc(m.name)) + '" loading="lazy" width="400" height="400"><span class="team-tag">' + esc(m.tag) + "</span></div>" +
          '<div class="team-body"><h3 class="team-name">' + esc(m.name) + '</h3><p class="team-role">' + esc(m.role) + "</p>" +
          '<p class="team-bio">' + esc(m.bio) + "</p>" +
          (m.region ? '<p class="team-region">' + icon("pin") + esc(m.region) + "</p>" : "") +
          (socials ? '<ul class="social-list team-socials">' + socials + "</ul>" : "") +
          "</div></article>";
      }).join("");
    },

    roles: function (el) {
      var numbered = el.getAttribute("data-variant") === "numbered";
      el.innerHTML = SITE.roles.map(function (r, i) {
        var href = resolveLink("form:" + r.form, r.topic);
        return '<article class="card role-card">' +
          (numbered ? '<p class="eyebrow eyebrow--sm">Role ' + (i + 1) + "</p>" : '<span class="card-icon">' + icon(r.icon) + "</span>") +
          '<h3 class="card-title">' + esc(r.title) + "</h3><p>" + esc(r.text) + "</p>" +
          (r.needs && r.needs.length ? '<p class="mini-label role-needs-label">What we look for</p><ul class="check-list role-needs">' +
            r.needs.map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("") + "</ul>" : "") +
          '<a class="btn btn-gold btn-sm" href="' + esc(href) + '"' + extAttrs(href) + ">" + esc(r.cta) +
          (isExternal(href) ? '<span class="sr-only"> (opens a Google Form in a new tab)</span>' : "") + "</a></article>";
      }).join("");
    },

    countries: function (el) {
      el.innerHTML = '<ul class="chip-list">' + SITE.countries.map(function (c) {
        return '<li class="chip">' + esc(c) + "</li>";
      }).join("") + '<li class="chip chip--muted">and other participating regions</li></ul>';
    },

    "spl-tournaments": function (el) {
      el.innerHTML = SITE.spl.tournaments.map(function (t) {
        return '<article class="card spl-card">' +
          '<h3 class="card-title">' + esc(t.name) + "</h3>" +
          (t.prize ? '<p class="prize-tag">' + icon("trophy") + "<span><strong>" + esc(t.prize) + "</strong> prize pool</span></p>" : "") +
          '<ul class="dot-list">' + t.facts.map(function (f) { return "<li>" + esc(f) + "</li>"; }).join("") + "</ul>" +
          '<h4 class="mini-label">Match days</h4><ul class="chip-list chip-list--sm">' +
          t.matchDays.map(function (d) { return '<li class="chip chip--square">' + esc(d) + "</li>"; }).join("") + "</ul>" +
          '<h4 class="mini-label">Final placements</h4><ol class="placements">' +
          t.placements.map(function (p, i) {
            return '<li class="placement placement--' + (i + 1) + '">' + icon(i === 0 ? "trophy" : "award") + '<span class="place">' + esc(p.place) + '</span><span class="team">' + esc(p.team) + "</span></li>";
          }).join("") + "</ol></article>";
      }).join("");
    },

    /* Official PDFs: open in the browser's viewer in a new tab (no download). */
    docs: function (el) {
      var only = (el.getAttribute("data-docs") || "").split(",").filter(Boolean); /* e.g. "rules" */
      el.innerHTML = (SITE.docs || []).filter(function (d) { return !only.length || only.indexOf(d.key) > -1; }).map(function (d) {
        return '<article class="card doc-card' + (d.file ? "" : " doc-card--soon") + '">' +
          '<span class="card-icon">' + icon("file") + "</span>" +
          '<div class="doc-body"><h3 class="card-title">' + esc(d.title) + '</h3><p class="doc-meta">' + esc(d.meta) + "</p><p>" + esc(d.text) + "</p></div>" +
          (d.file
            ? '<a class="btn btn-outline btn-sm" href="' + esc(d.file) + '" target="_blank" rel="noopener">Open Document' + icon("external") +
              '<span class="sr-only"> — ' + esc(d.title) + " (opens in a new tab)</span></a>"
            : '<span class="doc-soon">' + icon("clock") + "Coming soon</span>") +
          "</article>";
      }).join("");
    },

    /* Upcoming MECS Regionals (config.js: regionals) */
    "regionals-schedule": function (el) {
      var all = regionalsList(16).filter(function (e) { return e.type !== "open"; });
      var lastDone = all.filter(function (e) { return e.status === "completed"; }).slice(-1);
      var ahead = all.filter(function (e) { return e.status !== "completed"; }).slice(0, (SITE.regionals && SITE.regionals.show) || 6);
      var first = true;
      el.innerHTML = lastDone.concat(ahead).map(function (e) {
        var tag = e.status === "completed" ? '<span class="tl-done">Completed</span>'
          : e.status === "live" ? '<span class="tl-tag tl-tag--live">This weekend</span>'
          : first ? '<span class="tl-tag">Next up</span>' : "";
        if (e.status !== "completed") first = false;
        return '<li class="tl-item' + (e.type === "showdown" ? " tl-item--showdown" : "") + (e.status === "completed" ? " tl-item--done" : "") + (e.status === "live" ? " tl-item--live" : "") + '">' +
          '<span class="tl-dot tl-dot--text">' + esc(e.numeral || "★") + "</span>" +
          '<div class="card tl-card"><div><h3>' + esc(e.name) + "</h3><p>" + esc(e.region) + (e.type === "showdown" ? " · " + esc(e.format) + " · monthly Showdown · details in Discord" : " · 2v2 · 8 teams · Saturday &amp; Sunday") + "</p></div>" +
          '<span class="tl-when">' + esc(e.when) + " " + tag + "</span></div></li>";
      }).join("");
    },

    /* MECS Regionals MMR checker: two peaks in, eligible or not out */
    "mmr-check": function (el) {
      var MIN = 2800, TOL = 50;
      el.innerHTML =
        '<div class="mmr-check">' +
        '<div class="mmr-fields">' +
        '<div class="field"><label for="mmr-1">Player 1 peak MMR</label><input class="input" id="mmr-1" type="number" inputmode="numeric" min="0" max="3000" placeholder="e.g. 1460"></div>' +
        '<div class="field"><label for="mmr-2">Player 2 peak MMR</label><input class="input" id="mmr-2" type="number" inputmode="numeric" min="0" max="3000" placeholder="e.g. 1370"></div>' +
        "</div>" +
        '<p class="mmr-hint">Use each player\'s highest peak MMR across all formats (1v1, 2v2, 3v3 and so on). Don\'t include your substitute.</p>' +
        '<div class="mmr-result" aria-live="polite"><span class="mmr-total">Enter both peaks</span><span class="mmr-verdict"></span></div>' +
        "</div>";
      var a = el.querySelector("#mmr-1"), b = el.querySelector("#mmr-2");
      var total = el.querySelector(".mmr-total"), verdict = el.querySelector(".mmr-verdict"), box = el.querySelector(".mmr-result");
      function update() {
        var x = parseInt(a.value, 10), y = parseInt(b.value, 10);
        box.className = "mmr-result";
        if (isNaN(x) || isNaN(y)) { total.textContent = "Enter both peaks"; verdict.textContent = ""; return; }
        var sum = x + y;
        total.textContent = "Combined: " + sum.toLocaleString("en-GB");
        if (sum >= MIN) { box.classList.add("is-ok"); verdict.textContent = "✓ Meets the requirement"; }
        else if (sum >= MIN - TOL) { box.classList.add("is-ok"); verdict.textContent = "✓ Meets the requirement (within the 50 MMR tolerance)"; }
        else { box.classList.add("is-short"); verdict.textContent = (MIN - TOL - sum).toLocaleString("en-GB") + " short of the 2,750 minimum"; }
      }
      a.addEventListener("input", update);
      b.addEventListener("input", update);
    },

    /* "MECS APAC I · 7–8 Nov" for the next (or current) Regional */
    "regionals-next": function (el) {
      var next = regionalsList(8).filter(function (e) { return e.status !== "completed" && e.type !== "open"; })[0];
      if (next) el.textContent = next.name + " · " + next.when;
    },

    highlights: function (el) {
      el.innerHTML = (SITE.highlights || []).map(function (h) {
        return "<div><dt>" + esc(h.label) + '</dt><dd data-stat="' + esc(h.stat || "") + '">' + esc(h.value) + "</dd></div>";
      }).join("");
      /* Live numbers from the tournament data (falls back to the values above) */
      hubStats().then(function (s) {
        if (!s) return;
        $all("[data-stat]", el).forEach(function (dd) {
          var k = dd.getAttribute("data-stat");
          if (k === "prize" && s.prize) dd.textContent = "$" + (Math.floor(s.prize / 50) * 50) + "+";
          else if (k === "players" && s.players) dd.textContent = (s.players >= 20 ? Math.floor(s.players / 10) * 10 : s.players) + "+";
          else if (k === "tournaments" && s.tournaments) dd.textContent = String(s.tournaments);
        });
      });
    },

    /* Latest champions from the Tournament Hub (hidden until the data loads) */
    "hub-recent": function (el) {
      /* The tournament's own Hub address (/hub/<series>/<event>), worked out with the same
         rule as hub.js: its series from config.js, then a short name. */
      function hubEventUrl(slug, name, cfg) {
        var slugify = function (t) { return String(t || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "item"; };
        var text = String(name + " " + slug).toLowerCase().trim(), series = cfg.series || "other";
        if (!cfg.series) {
          (SITE.hub && SITE.hub.series || []).some(function (s) {
            return (s.match || []).some(function (w0) {
              var w = String(w0), hit = w.length > 2 && w.charAt(0) === "/" && w.charAt(w.length - 1) === "/" ? new RegExp(w.slice(1, -1), "i").test(text) : text.indexOf(w.toLowerCase()) > -1;
              if (hit) series = s.key;
              return hit;
            });
          });
        }
        var path = slugify(cfg.path || String(slug).replace(new RegExp("^" + series + "-"), "").replace(/^mecs-(?=.)/, ""));
        return "/hub/" + series + "/" + path;
      }
      hubStats().then(function (s) {
        if (!s || !s.recent || !s.recent.length) return;
        var names = (SITE.hub && SITE.hub.events) || {};
        el.innerHTML = '<h3 class="recent-title">Latest champions</h3><ul class="recent-list">' + s.recent.map(function (r) {
          var cfg = names[r.slug] || {};
          var logo = /^\/api\/logo\?h=[a-f0-9]{16,64}$/.test(r.logo || "") ? '<img src="' + r.logo + '" alt="" width="36" height="36" loading="lazy">' : '<span class="recent-blank" aria-hidden="true">' + icon("trophy") + "</span>";
          return '<li><a href="' + esc(hubEventUrl(r.slug, r.name, cfg)) + '">' + logo + '<span><strong>' + esc(r.champion) + '</strong><span>' + esc(cfg.name || r.name) + "</span></span></a></li>";
        }).join("") + "</ul>";
        el.hidden = false;
      });
    },

    regions: function (el) {
      el.innerHTML = '<ul class="chip-list">' + SITE.openRegions.map(function (r) {
        return '<li class="chip">' + esc(r) + "</li>";
      }).join("") + '<li class="chip chip--gold">' + icon("globe") + "Anywhere you play from</li></ul>";
    },

    /* Featured YouTube video. The HTML placeholder stays if the link can't be read. */
    video: function (el) {
      var v = SITE.featuredVideo || {};
      var m = String(v.url || "").match(/(?:youtu\.be\/|[?&]v=|embed\/|shorts\/|live\/)([\w-]{11})/);
      if (!m) return;
      el.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + m[1] + '?rel=0" title="' + esc(v.title || "Mathatised Esports broadcast") + '"' +
        ' loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"' +
        ' referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>';
      el.classList.add("has-video");
    },

    "spl-stats": function (el) {
      if (SITE.spl.stats && SITE.spl.stats.length) {
        el.innerHTML = '<p class="mini-label">By the numbers</p><dl class="stat-row">' + SITE.spl.stats.map(function (s) {
          return "<div><dt>" + esc(s.label) + "</dt><dd>" + esc(s.value) + "</dd></div>";
        }).join("") + "</dl>";
      } else {
        el.innerHTML = '<p class="placeholder-note">[PLACEHOLDER] Viewership, prize pool and production statistics to be added once confirmed.</p>';
      }
    },

    "contact-topics": function (el) {
      el.innerHTML = '<option value="" disabled selected>Choose a topic</option>' +
        SITE.contactTopics.map(function (t) { return '<option value="' + esc(t) + '">' + esc(t) + "</option>"; }).join("");
    }
  };

  function renderAll() {
    $all("[data-render]").forEach(function (el) {
      var fn = renderers[el.getAttribute("data-render")];
      if (fn) fn(el);
    });
    /* Named links: <a data-link="discord|youtube|email|form:casting"> */
    $all("[data-link]").forEach(function (a) {
      var url = resolveLink(a.getAttribute("data-link"), a.getAttribute("data-topic"));
      a.setAttribute("href", url);
      if (isExternal(url)) { a.setAttribute("target", "_blank"); a.setAttribute("rel", "noopener noreferrer"); }
    });
    $all("[data-email-text]").forEach(function (el) { el.textContent = SITE.email; });
    $all("[data-icon]").forEach(function (el) { el.innerHTML = icon(el.getAttribute("data-icon")); });
  }

  /* ---------------------------------------------------------------------------
     Opening the files straight from disk (file://): clean links such as /mecs
     would point at the drive root, so map them to the local .html files.
     Online (Vercel) nothing changes.
  --------------------------------------------------------------------------- */
  function toLocalFile(href) {
    if (!href || href.charAt(0) !== "/" || href.charAt(1) === "/") return null;
    var m = href.match(/^([^?#]*)(.*)$/);
    var path = m[1], rest = m[2];
    var base = location.href.replace(/[?#].*$/, "").replace(/[^\/]*$/, "");
    if (path === "/") return base + "index.html" + rest;
    path = path.slice(1).replace(/\/$/, "");
    return base + path + (/\.[a-z0-9]+$/i.test(path) ? "" : ".html") + rest;
  }

  function initLocalLinks() {
    if (location.protocol !== "file:") return;
    $all("a[href^='/']").forEach(function (a) {
      var local = toLocalFile(a.getAttribute("href"));
      if (local) a.setAttribute("href", local);
    });
    /* Catch any link added to the page later */
    doc.addEventListener("click", function (e) {
      var a = e.target.closest && e.target.closest("a[href^='/']");
      if (!a) return;
      var local = toLocalFile(a.getAttribute("href"));
      if (local) { e.preventDefault(); location.href = local; }
    });
  }

  /* ---------------------------------------------------------------------------
     Theme toggle (light by default; choice remembered)
  --------------------------------------------------------------------------- */
  function initTheme() {
    var root = doc.documentElement;
    function sync() {
      var dark = root.getAttribute("data-theme") === "dark";
      $all(".theme-toggle").forEach(function (b) {
        b.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
        b.setAttribute("aria-pressed", dark ? "true" : "false");
      });
    }
    $all(".theme-toggle").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
        root.setAttribute("data-theme", next);
        try { localStorage.setItem("mx-theme", next); } catch (e) { /* storage unavailable */ }
        sync();
      });
    });
    sync();
  }

  /* ---------------------------------------------------------------------------
     Navigation: sticky shadow, mobile menu, dropdown
  --------------------------------------------------------------------------- */
  function initNav() {
    var header = doc.querySelector(".site-header");
    if (!header) return;
    var onScroll = function () { header.classList.toggle("is-scrolled", window.scrollY > 8); };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    var toggle = header.querySelector(".nav-toggle");
    var menu = doc.getElementById("mobile-menu");
    function setMenu(open) {
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
      header.classList.toggle("menu-open", open);
      doc.body.classList.toggle("no-scroll", open);
      if (open) { menu.style.top = Math.max(0, header.getBoundingClientRect().bottom) + "px"; menu.hidden = false; requestAnimationFrame(function () { menu.classList.add("is-open"); }); }
      else { menu.classList.remove("is-open"); menu.hidden = true; }
    }
    toggle.addEventListener("click", function () { setMenu(toggle.getAttribute("aria-expanded") !== "true"); });
    $all("a", menu).forEach(function (a) { a.addEventListener("click", function () { setMenu(false); }); });
    window.addEventListener("resize", function () { if (window.innerWidth > 1200 && !menu.hidden) setMenu(false); });

    $all(".nav-dd-toggle", header).forEach(function (btn) {
      var li = btn.parentNode;
      function set(open) { btn.setAttribute("aria-expanded", open ? "true" : "false"); li.classList.toggle("is-open", open); }
      btn.addEventListener("click", function (e) { e.stopPropagation(); set(btn.getAttribute("aria-expanded") !== "true"); });
      li.addEventListener("mouseenter", function () { if (window.matchMedia("(hover: hover)").matches) set(true); });
      li.addEventListener("mouseleave", function () { if (window.matchMedia("(hover: hover)").matches) set(false); });
      li.addEventListener("focusout", function (e) { if (!li.contains(e.relatedTarget)) set(false); });
      doc.addEventListener("click", function () { set(false); });
    });

    doc.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (!menu.hidden) { setMenu(false); toggle.focus(); }
      $all(".has-dropdown.is-open", header).forEach(function (li) {
        li.classList.remove("is-open");
        var b = li.querySelector(".nav-dd-toggle");
        b.setAttribute("aria-expanded", "false");
        b.focus();
      });
    });
  }

  /* ---------------------------------------------------------------------------
     Assistant chat button. The chat itself (assets/js/assistant.js) only loads
     the first time someone opens it, so pages stay light.
  --------------------------------------------------------------------------- */
  function initAssistant() {
    var btn = doc.createElement("button");
    btn.type = "button";
    btn.className = "assistant-launcher";
    btn.setAttribute("aria-controls", "assistant-panel");
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-label", "Ask the Mathatised Esports assistant");
    btn.innerHTML = icon("message") + '<span class="assistant-launcher__text">Ask us</span>';
    doc.body.appendChild(btn);
    function load() {
      btn.removeEventListener("click", load);
      btn.classList.add("is-loading");
      var s = doc.createElement("script");
      s.src = "assets/js/assistant.js";
      s.onload = function () { btn.classList.remove("is-loading"); };
      s.onerror = function () { btn.classList.remove("is-loading"); s.remove(); btn.addEventListener("click", load); };
      doc.body.appendChild(s);
    }
    btn.addEventListener("click", load);
  }

  /* ---------------------------------------------------------------------------
     Scroll reveal (skipped for reduced-motion users)
  --------------------------------------------------------------------------- */
  function initReveal() {
    var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    /* Tab panels are excluded: hidden panels never intersect, so they'd stay invisible. */
    var items = $all("main .section .section-head, main .section .card:not(.tabpanel), main .reveal");
    if (reduce || !("IntersectionObserver" in window)) return;
    items.forEach(function (el) { el.classList.add("will-reveal"); });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add("is-visible"); io.unobserve(en.target); }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    items.forEach(function (el) { io.observe(el); });
  }

  /* Count-up for [data-count] numbers */
  function initCounters() {
    var els = $all("[data-count]");
    if (!els.length) return;
    var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    function run(el) {
      var target = parseInt(el.getAttribute("data-count"), 10), start = null;
      if (reduce) { el.textContent = target; return; }
      function step(ts) {
        if (!start) start = ts;
        var p = Math.min((ts - start) / 900, 1);
        el.textContent = Math.round(target * (1 - Math.pow(1 - p, 3)));
        if (p < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    }
    if (!("IntersectionObserver" in window)) { els.forEach(run); return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { run(en.target); io.unobserve(en.target); } });
    }, { threshold: 0.5 });
    els.forEach(function (el) { io.observe(el); });
  }

  /* ---------------------------------------------------------------------------
     Tabs (MECS stage explorer) — WAI-ARIA tabs pattern
  --------------------------------------------------------------------------- */
  function initTabs() {
    $all("[data-tabs]").forEach(function (wrap) {
      var tabs = $all('[role="tab"]', wrap);
      function select(tab, focus) {
        tabs.forEach(function (t) {
          var on = t === tab;
          t.setAttribute("aria-selected", on ? "true" : "false");
          t.tabIndex = on ? 0 : -1;
          doc.getElementById(t.getAttribute("aria-controls")).hidden = !on;
        });
        if (focus) tab.focus();
      }
      tabs.forEach(function (t, i) {
        t.addEventListener("click", function () { select(t); });
        t.addEventListener("keydown", function (e) {
          var n = null;
          if (e.key === "ArrowRight") n = tabs[(i + 1) % tabs.length];
          if (e.key === "ArrowLeft") n = tabs[(i - 1 + tabs.length) % tabs.length];
          if (e.key === "Home") n = tabs[0];
          if (e.key === "End") n = tabs[tabs.length - 1];
          if (n) { e.preventDefault(); select(n, true); }
        });
      });
      $all("[data-tab-next]", wrap).forEach(function (b) {
        b.addEventListener("click", function () {
          var t = doc.getElementById(b.getAttribute("data-tab-next"));
          if (t) select(t, true);
        });
      });
    });
  }

  /* ---------------------------------------------------------------------------
     Forms → email (FormSubmit AJAX). <form data-form data-subject="…">
  --------------------------------------------------------------------------- */
  function initForms() {
    var endpoint = SITE.formEndpoint || ("https://formsubmit.co/ajax/" + SITE.email);

    /* Pre-select the topic from ?topic=… (used by role buttons & CTAs). */
    var params = new URLSearchParams(window.location.search);
    var wanted = params.get("topic");
    if (wanted) {
      $all("select[name=topic]").forEach(function (sel) {
        var found = $all("option", sel).some(function (o) { if (o.value === wanted) { o.selected = true; return true; } return false; });
        if (!found) { var o = doc.createElement("option"); o.value = o.textContent = wanted; o.selected = true; sel.appendChild(o); }
      });
    }

    /* Topic-specific questions: <fieldset data-topic="…" hidden disabled> shows (and is
       sent / validated) only while that topic is selected. */
    $all("form[data-form]").forEach(function (form) {
      var sel = form.querySelector("select[name=topic]");
      var groups = $all("fieldset[data-topic]", form);
      if (!sel || !groups.length) return;
      function sync() {
        groups.forEach(function (g) {
          var on = g.getAttribute("data-topic") === sel.value;
          g.hidden = !on; g.disabled = !on;
        });
      }
      sel.addEventListener("change", sync);
      sync();
    });

    $all("form[data-form]").forEach(function (form) {
      var status = form.querySelector(".form-status");
      var button = form.querySelector('[type="submit"]');
      var label = button ? button.innerHTML : "";

      function show(type, html, keepFocus) {
        status.className = "form-status form-status--" + type;
        status.innerHTML = html;
        status.hidden = false;
        if (!keepFocus) status.focus();
      }

      /* Group checkboxes need at least one ticked when marked data-required */
      function groupsValid() {
        var ok = true;
        $all("[data-required-group]", form).forEach(function (g) {
          if (g.closest("fieldset[data-topic][disabled]")) { g.classList.remove("is-invalid"); return; } /* question hidden for this topic */
          var any = $all("input[type=checkbox]", g).some(function (c) { return c.checked; });
          g.classList.toggle("is-invalid", !any);
          if (!any) ok = false;
        });
        return ok;
      }

      form.addEventListener("change", function (e) {
        if (form.classList.contains("was-validated") && e.target.closest("[data-required-group]")) groupsValid();
      });

      form.addEventListener("submit", function (e) {
        e.preventDefault();
        form.classList.add("was-validated");
        if (!form.checkValidity() || !groupsValid()) {
          show("error", "Please fill in the highlighted fields.", true);
          var first = form.querySelector("input:invalid, select:invalid, textarea:invalid, .is-invalid input");
          if (first) first.focus();
          return;
        }
        var fd = new FormData(form), data = {};
        fd.forEach(function (v, k) { data[k] = data[k] ? data[k] + ", " + v : v; });
        if (data._honey) return; /* bot */
        data._subject = (form.getAttribute("data-subject") || "Website enquiry") + (data.topic ? " — " + data.topic : "") + (data.name ? " — " + data.name : "");
        data._template = "table";
        data._captcha = "false";
        data["Sent from"] = window.location.href.split("?")[0];

        button.disabled = true;
        button.innerHTML = "Sending…";
        status.hidden = true;

        fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(data)
        })
          .then(function (res) { return res.json().catch(function () { return {}; }).then(function (j) { return { ok: res.ok, body: j }; }); })
          .then(function (r) {
            var success = r.ok && String(r.body.success) === "true";
            if (success) {
              form.reset();
              form.classList.remove("was-validated");
              show("success", "<strong>Message sent.</strong> Thanks — we've received it and will reply to the email you gave us.");
            } else {
              throw new Error(r.body && r.body.message ? r.body.message : "Send failed");
            }
          })
          .catch(function () {
            show("error", 'Sorry, the message couldn\'t be sent right now. Please email us directly at <a href="mailto:' + esc(SITE.email) + '">' + esc(SITE.email) + "</a>.");
          })
          .then(function () { button.disabled = false; button.innerHTML = label; });
      });
    });
  }

  /* ---------------------------------------------------------------------------
     Home hero background video (config: heroVideo)
     Kept light: only injected when a file is configured, skipped for
     reduced-motion / data-saver visitors, phone-sized screens only get a video
     if a `mobile` file exists, and playback pauses whenever the hero is off
     screen or the tab is hidden.
  --------------------------------------------------------------------------- */
  function initHeroVideo() {
    var hero = doc.querySelector("[data-hero-video]");
    var cfg = SITE.heroVideo || {};
    if (!hero) return;
    var small = window.matchMedia("(max-width: 760px)").matches;
    var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var saveData = navigator.connection && navigator.connection.saveData;
    var sources = small ? [[cfg.mobile, "video/mp4"]] : [[cfg.webm, "video/webm"], [cfg.mp4, "video/mp4"]];
    sources = sources.filter(function (s) { return s[0]; });
    if (!sources.length || reduce || saveData) return;

    var v = doc.createElement("video");
    v.className = "hero-media__video";
    v.muted = true; v.defaultMuted = true; v.loop = true; v.playsInline = true; v.autoplay = true;
    ["muted", "playsinline", "autoplay", "loop"].forEach(function (a) { v.setAttribute(a, ""); });
    v.setAttribute("aria-hidden", "true");
    v.preload = "auto";
    if (cfg.poster) v.poster = cfg.poster;
    sources.forEach(function (s) { var el = doc.createElement("source"); el.src = s[0]; el.type = s[1]; v.appendChild(el); });
    v.addEventListener("playing", function () { hero.classList.add("is-playing"); });
    /* Safety net: some files don't loop natively — restart from the top. */
    v.addEventListener("ended", function () { v.currentTime = 0; sync(); });
    hero.querySelector(".hero-media__bg").appendChild(v);

    var btn = hero.querySelector(".hero-media__toggle");
    var userPaused = false, onScreen = true;
    function label() {
      btn.innerHTML = icon(v.paused ? "play" : "pause");
      btn.setAttribute("aria-label", v.paused ? "Play background video" : "Pause background video");
    }
    function sync() {
      if (userPaused) return;
      if (onScreen && !doc.hidden) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
      else v.pause();
    }
    btn.hidden = false;
    btn.addEventListener("click", function () {
      userPaused = !v.paused;
      if (userPaused) v.pause(); else sync();
    });
    v.addEventListener("play", label);
    v.addEventListener("pause", label);
    label();
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (e) { onScreen = e[0].isIntersecting; sync(); }, { threshold: 0.05 }).observe(hero);
    }
    doc.addEventListener("visibilitychange", sync);
  }

  /* ---------------------------------------------------------------------------
     Boot
  --------------------------------------------------------------------------- */
  doc.documentElement.classList.add("js");
  renderHeader();
  renderFooter();
  renderAll();
  initLocalLinks();
  initTheme();
  initNav();
  initTabs();
  initForms();
  initHeroVideo();
  initAssistant();
  initReveal();
  initCounters();
})();
