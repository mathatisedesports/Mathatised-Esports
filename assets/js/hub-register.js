/* =============================================================================
   MATHATISED ESPORTS — TOURNAMENT HUB: SIGN UP AND CHECK IN
   /hub/register/<event>  the sign-up form (when the organizers open it)
   /hub/checkin/<event>   check in with the team's check-in code
   hub.js draws these pages through window.HUB_SIGNUP; the answers go to /api/register.
   ========================================================================== */
(function () {
  "use strict";

  var BASE = "/hub";
  var MAX_PLAYERS = 10;
  var done = {}; /* page address -> what to show after sending (kept while the Hub refreshes) */

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  /* "20 Dec 2026, 6:00 PM" in the visitor's own time; a plain date stays a date */
  function when(s) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(s))) { var p = s.split("-"); return +p[2] + " " + MONTHS[+p[1] - 1] + " " + p[0]; }
    var d = new Date(s);
    if (isNaN(d)) return "";
    var t; try { t = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); } catch (e) { t = d.getHours() + ":" + String(d.getMinutes()).padStart(2, "0"); }
    return d.getDate() + " " + MONTHS[d.getMonth()] + " " + d.getFullYear() + ", " + t;
  }
  function startMs(s) { return Date.parse(s); }
  function endMs(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s)) ? Date.parse(s) + 86399999 : Date.parse(s); }

  function teamsIn(ev) { return (ev.doc.teams || []).filter(function (t) { return t.status !== "withdrawn" && t.status !== "disqualified"; }); }

  /* Same rules as api/register.js */
  function signupState(ev) {
    var e = ev.doc.event || {}, reg = e.registration, now = Date.now();
    if (!reg || !reg.formEnabled) return "off";
    if (e.phase === "past" || e.cancelled) return "closed";
    if (reg.opensAt && now < startMs(reg.opensAt)) return "soon";
    if (reg.closesAt && now > endMs(reg.closesAt)) return "closed";
    if (reg.teamSlots && teamsIn(ev).length >= reg.teamSlots) return "full";
    return "open";
  }
  function checkinState(ev) {
    var c = (ev.doc.event || {}).checkin, now = Date.now();
    if (!c || (!c.opensAt && !c.closesAt)) return "off";
    if (c.opensAt && now < startMs(c.opensAt)) return "soon";
    if (c.closesAt && now > endMs(c.closesAt)) return "closed";
    return "open";
  }

  function findEvent(model, key) {
    if (!key) return null;
    if (model.bySlug[key]) return model.bySlug[key];
    return model.events.filter(function (e) { return e.id === key; })[0] || null;
  }

  var ERRORS = {
    too_many: "Too many tries from your connection. Please wait a little and try again.",
    invalid_team: "Please type your team name.",
    invalid_captain: "Please type the captain's Discord name.",
    invalid_contact: "Please tell us how we can reach you.",
    invalid_logo: "The logo link must be a full web address starting with https://",
    invalid_players: "Please add at least one player.",
    name_taken: "A team with this name has already signed up. If that's you, there's nothing more to do. If not, please pick another name.",
    signup_off: "Sign-ups for this tournament are not open on this website.",
    signup_soon: "Sign-ups are not open yet.",
    signup_closed: "Sign-ups are closed.",
    signup_full: "All team places are taken.",
    not_found: "This tournament can't be found.",
    checkin_closed: "Check-in is not open right now.",
    team_not_found: "We couldn't find that team in this tournament.",
    no_code: "This team has no check-in code. Your captain can type /checkin in our Discord, or ask the organizers.",
    bad_code: "That check-in code is not right. Check it and try again.",
    storage_not_configured: "This doesn't work right now. Please try again later."
  };

  function send(body) {
    return fetch("/api/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store" })
      .then(function (r) { return r.json().catch(function () { return { ok: false, error: "server_error" }; }); })
      .catch(function () { return { ok: false, error: "offline" }; });
  }
  function errorText(code) {
    if (code === "offline") return "Can't reach the website. Check your connection and try again.";
    return ERRORS[code] || "Something went wrong. Please try again in a moment.";
  }

  /* --------------------------------------------------------------- styles */
  function addStyle() {
    if (document.getElementById("su-style")) return;
    var s = document.createElement("style");
    s.id = "su-style";
    s.textContent =
      ".su-box{max-width:720px;padding:22px;border:1px solid var(--border);border-radius:var(--radius);background:var(--surface);box-shadow:var(--shadow)}" +
      ".su-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px 16px}" +
      ".su-field{display:flex;flex-direction:column;gap:6px}.su-field--wide{grid-column:1/-1}" +
      ".su-field label,.su-players legend{font-weight:700;font-size:.92rem}" +
      ".su-field input,.su-field select,.su-player input{font:inherit;color:var(--text);background:var(--surface);border:1px solid var(--border-strong);border-radius:var(--radius-sm);padding:10px 12px;width:100%;min-width:0}" +
      ".su-field input:focus,.su-field select:focus,.su-player input:focus{outline:0;border-color:var(--gold);box-shadow:0 0 0 3px var(--gold-soft)}" +
      ".su-hint{color:var(--muted);font-size:.85rem}" +
      ".su-players{grid-column:1/-1;border:0;padding:0;margin:4px 0 0}" +
      ".su-player{display:grid;grid-template-columns:28px 1fr 1fr;gap:8px;align-items:center;margin-top:8px}" +
      ".su-player span{color:var(--muted);font-weight:700;text-align:right}" +
      ".su-trap{position:absolute!important;left:-9999px!important;width:1px;height:1px;overflow:hidden}" +
      ".su-actions{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:18px}" +
      ".su-msg{margin-top:14px;padding:12px 14px;border-radius:var(--radius-sm);font-weight:600}" +
      ".su-msg--err{background:rgba(220,60,60,.12);color:var(--text);border:1px solid rgba(220,60,60,.45)}" +
      ".su-code{display:inline-block;font:700 1.6rem/1.2 monospace;letter-spacing:.18em;padding:10px 16px;border:2px dashed var(--gold);border-radius:var(--radius-sm);margin:6px 0 10px}" +
      ".su-cta{display:flex;flex-wrap:wrap;gap:10px;align-items:center}" +
      "@media (max-width:640px){.su-grid{grid-template-columns:1fr}.su-player{grid-template-columns:22px 1fr}.su-player input+input{grid-column:2}}";
    document.head.appendChild(s);
  }

  /* ------------------------------------------------------------ sign up */
  function playerRow(n) {
    return '<div class="su-player"><span>' + n + '</span><input name="pname" maxlength="30" placeholder="In-game name" aria-label="Player ' + n + ' in-game name">' +
      '<input name="puid" maxlength="40" placeholder="Player ID (optional)" aria-label="Player ' + n + ' player ID"></div>';
  }

  function registerPage(ev, h) {
    var path = location.pathname.replace(/\/+$/, "");
    var reg = ev.doc.event.registration || {};
    var state = signupState(ev);
    var crumbs = [{ label: "Tournaments", href: BASE + "/tournaments" }, { label: ev.name, href: ev.url }, { label: "Sign up" }];
    h.setTitle("Sign up: " + ev.name, "Sign your team up for " + ev.name + ".");
    var body;
    if (done[path]) {
      body = '<div class="su-box"><h2>You\'re signed up!</h2><p>Thanks, <b>' + esc(done[path].team) + "</b>. The organizers will look at your sign-up soon.</p>" +
        (done[path].code ? '<p>Your check-in code is:</p><div class="su-code">' + esc(done[path].code) + "</div><p class=\"su-hint\">Keep this code safe. You need it to check your team in before the tournament starts. Take a screenshot or write it down.</p>" : "") +
        '<div class="su-actions"><a class="btn btn-gold" href="' + esc(ev.url) + '">Back to ' + esc(ev.name) + "</a></div></div>";
    } else if (state !== "open") {
      var why = state === "soon" ? "Sign-ups open on " + esc(when(reg.opensAt)) + "."
        : state === "full" ? "All team places are taken."
        : state === "closed" ? "Sign-ups are closed."
        : "Sign-ups for this tournament are not open on this website.";
      body = '<div class="su-box"><p>' + why + '</p><div class="su-actions"><a class="btn btn-outline" href="' + esc(ev.url) + '">Back to ' + esc(ev.name) + "</a></div></div>";
    } else {
      var facts = [];
      if (reg.closesAt) facts.push("Sign-ups close on " + esc(when(reg.closesAt)) + ".");
      if (reg.teamSlots) facts.push("There are " + reg.teamSlots + " team places. " + teamsIn(ev).length + " " + (teamsIn(ev).length === 1 ? "team is" : "teams are") + " confirmed so far.");
      var rows = "";
      for (var i = 1; i <= 3; i++) rows += playerRow(i);
      body = '<form id="su-form" class="su-box" data-path="' + esc(path) + '" novalidate>' +
        (facts.length ? '<p class="su-hint" style="margin-top:0">' + facts.join(" ") + "</p>" : "") +
        '<div class="su-grid">' +
        '<div class="su-field"><label for="su-team">Team name</label><input id="su-team" name="team" required maxlength="40" autocomplete="off"></div>' +
        '<div class="su-field"><label for="su-short">Short name <span class="su-hint">(optional)</span></label><input id="su-short" name="short" maxlength="6" placeholder="e.g. NOWL" autocomplete="off"><span class="su-hint">Up to 6 letters.</span></div>' +
        '<div class="su-field"><label for="su-captain">Captain\'s Discord name</label><input id="su-captain" name="captain" required maxlength="40" placeholder="e.g. owlcaptain" autocomplete="off"><span class="su-hint">Your captain can use it to check in on Discord.</span></div>' +
        '<div class="su-field"><label for="su-contact">How can we reach you?</label><input id="su-contact" name="contact" required maxlength="80" placeholder="Discord, email or phone"></div>' +
        '<div class="su-field"><label for="su-country">Country <span class="su-hint">(optional)</span></label><input id="su-country" name="country" maxlength="40" autocomplete="country-name"></div>' +
        '<div class="su-field"><label for="su-logo">Logo link <span class="su-hint">(optional)</span></label><input id="su-logo" name="logo" maxlength="300" placeholder="https://…" inputmode="url"></div>' +
        '<fieldset class="su-players"><legend>Players</legend><span class="su-hint">In-game name for each player. The player ID helps us find them in the game.</span><div id="su-rows">' + rows + "</div>" +
        '<button type="button" class="btn btn-outline" id="su-add" style="margin-top:10px">Add a player</button></fieldset>' +
        "</div>" +
        '<div class="su-trap" aria-hidden="true"><label for="su-website">Leave this empty</label><input id="su-website" name="website" tabindex="-1" autocomplete="off"></div>' +
        '<div class="su-actions"><button type="submit" class="btn btn-gold" id="su-send">Send sign-up</button><a href="' + esc(ev.url) + '">Cancel</a></div>' +
        '<div id="su-msg" role="alert"></div></form>';
    }
    return {
      html: h.subnav("tournaments") + h.head({ crumbs: crumbs, title: "Sign up", lead: esc(ev.name) }) + '<div class="container hub-body"><section class="hub-section">' + body + "</section></div>",
      after: function () { wireRegister(ev, path); }
    };
  }

  function showError(form, text) {
    var m = form.querySelector("#su-msg");
    m.className = "su-msg su-msg--err";
    m.textContent = text;
  }

  function wireRegister(ev, path) {
    var form = document.getElementById("su-form");
    if (!form) return;
    var add = document.getElementById("su-add"), rows = document.getElementById("su-rows");
    add.addEventListener("click", function () {
      var n = rows.querySelectorAll(".su-player").length;
      if (n >= MAX_PLAYERS) return;
      rows.insertAdjacentHTML("beforeend", playerRow(n + 1));
      if (n + 1 >= MAX_PLAYERS) add.hidden = true;
      rows.lastElementChild.querySelector("input").focus();
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var f = form.elements;
      var names = form.querySelectorAll('input[name="pname"]'), uids = form.querySelectorAll('input[name="puid"]');
      var players = [];
      for (var i = 0; i < names.length; i++) if (names[i].value.trim()) players.push({ name: names[i].value.trim(), uid: uids[i].value.trim() });
      var body = { action: "signup", event: ev.id, team: f.team.value.trim(), short: f.short.value.trim(), captain: f.captain.value.trim(), contact: f.contact.value.trim(), country: f.country.value.trim(), logo: f.logo.value.trim(), players: players, website: f.website.value };
      if (body.team.length < 2) return showError(form, ERRORS.invalid_team), f.team.focus();
      if (body.captain.length < 2) return showError(form, ERRORS.invalid_captain), f.captain.focus();
      if (body.contact.length < 3) return showError(form, ERRORS.invalid_contact), f.contact.focus();
      if (body.logo && !/^https:\/\/\S+$/i.test(body.logo)) return showError(form, ERRORS.invalid_logo), f.logo.focus();
      if (!players.length) return showError(form, ERRORS.invalid_players), names[0].focus();
      var btn = document.getElementById("su-send");
      btn.disabled = true; btn.textContent = "Sending…";
      send(body).then(function (r) {
        if (r && r.ok) {
          done[path] = { team: body.team, code: r.code || "" };
          form.removeAttribute("id"); /* let the Hub draw the "signed up" page */
          window.dispatchEvent(new PopStateEvent("popstate"));
          window.scrollTo(0, 0);
          return;
        }
        btn.disabled = false; btn.textContent = "Send sign-up";
        showError(form, errorText(r && r.error));
      });
    });
  }

  /* ------------------------------------------------------------- check in */
  function checkinPage(ev, h) {
    var path = location.pathname.replace(/\/+$/, "");
    var c = ev.doc.event.checkin || {};
    var state = checkinState(ev);
    var crumbs = [{ label: "Tournaments", href: BASE + "/tournaments" }, { label: ev.name, href: ev.url }, { label: "Check in" }];
    h.setTitle("Check in: " + ev.name, "Check your team in for " + ev.name + ".");
    var body, teams = teamsIn(ev).slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
    if (done[path]) {
      body = '<div class="su-box"><h2>' + esc(done[path].team) + " is checked in</h2><p>" + (done[path].already ? "Your team was already checked in. You're all set." : "Thanks! Good luck in the tournament.") + "</p>" +
        '<div class="su-actions"><a class="btn btn-gold" href="' + esc(ev.url) + '">Back to ' + esc(ev.name) + "</a></div></div>";
    } else if (state !== "open") {
      var why = state === "soon" ? "Check-in opens on " + esc(when(c.opensAt)) + (c.closesAt ? " and closes on " + esc(when(c.closesAt)) : "") + "."
        : state === "closed" ? "Check-in is closed."
        : "Check-in is not open for this tournament.";
      body = '<div class="su-box"><p>' + why + '</p><div class="su-actions"><a class="btn btn-outline" href="' + esc(ev.url) + '">Back to ' + esc(ev.name) + "</a></div></div>";
    } else if (!teams.length) {
      body = '<div class="su-box"><p>No teams are confirmed for this tournament yet.</p></div>';
    } else {
      body = '<form id="su-form" class="su-box" data-path="' + esc(path) + '" novalidate>' +
        (c.closesAt ? '<p class="su-hint" style="margin-top:0">Check-in closes on ' + esc(when(c.closesAt)) + ".</p>" : "") +
        '<div class="su-grid">' +
        '<div class="su-field"><label for="su-cteam">Your team</label><select id="su-cteam" name="team" required><option value="">Choose your team</option>' +
        teams.map(function (t) { return '<option value="' + esc(t.name) + '">' + esc(t.name) + "</option>"; }).join("") + "</select></div>" +
        '<div class="su-field"><label for="su-ccode">Check-in code</label><input id="su-ccode" name="code" required maxlength="12" autocomplete="off" autocapitalize="characters" placeholder="e.g. K7P2QX"><span class="su-hint">You got this code when you signed up.</span></div>' +
        "</div>" +
        '<div class="su-actions"><button type="submit" class="btn btn-gold" id="su-send">Check in</button></div>' +
        '<p class="su-hint">No code? Your captain can type <b>/checkin</b> in our Discord, or ask the organizers.</p>' +
        '<div id="su-msg" role="alert"></div></form>';
    }
    return {
      html: h.subnav("tournaments") + h.head({ crumbs: crumbs, title: "Check in", lead: esc(ev.name) }) + '<div class="container hub-body"><section class="hub-section">' + body + "</section></div>",
      after: function () { wireCheckin(ev, path); }
    };
  }

  function wireCheckin(ev, path) {
    var form = document.getElementById("su-form");
    if (!form) return;
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var team = form.elements.team.value, code = form.elements.code.value.replace(/\s+/g, "").toUpperCase();
      if (!team) return showError(form, "Please choose your team."), form.elements.team.focus();
      if (!code) return showError(form, "Please type your check-in code."), form.elements.code.focus();
      var btn = document.getElementById("su-send");
      btn.disabled = true; btn.textContent = "Checking in…";
      send({ action: "checkin", event: ev.id, team: team, code: code }).then(function (r) {
        if (r && r.ok) {
          done[path] = { team: r.team || team, already: !!r.already };
          form.removeAttribute("id");
          window.dispatchEvent(new PopStateEvent("popstate"));
          window.scrollTo(0, 0);
          return;
        }
        btn.disabled = false; btn.textContent = "Check in";
        showError(form, errorText(r && r.error));
      });
    });
  }

  /* ------------------------------------------------------------ for hub.js */
  window.HUB_SIGNUP = {
    /* bits: ["register" | "checkin", "<event>"]; h: hub.js helpers (head, subnav, setTitle, notFound) */
    page: function (model, bits, h) {
      addStyle();
      var form = document.getElementById("su-form");
      /* the Hub refreshes its data every few seconds: never wipe a form someone is filling in */
      if (form && form.getAttribute("data-path") === location.pathname.replace(/\/+$/, "")) return { keep: true };
      var ev = findEvent(model, bits[1]);
      if (!ev || ev.archive || bits[2]) return { html: h.notFound("tournament") };
      return bits[0] === "checkin" ? checkinPage(ev, h) : registerPage(ev, h);
    },
    /* The check-in button on a tournament's page while check-in is open (hub.js shows the sign-up button itself) */
    section: function (ev) {
      if (!ev || ev.archive || !ev.doc || !ev.doc.event) return "";
      addStyle();
      var c = checkinState(ev), ci = ev.doc.event.checkin || {};
      var key = encodeURIComponent(ev.slug || ev.id);
      if (c === "open") return '<section class="hub-section"><h2>Check-in</h2><div class="su-cta"><a class="btn btn-gold" href="' + BASE + "/checkin/" + key + '">Check in your team</a>' + (ci.closesAt ? '<span class="hub-muted">Check-in closes on ' + esc(when(ci.closesAt)) + ".</span>" : "") + "</div></section>";
      if (c === "soon") return '<section class="hub-section"><h2>Check-in</h2><p class="hub-muted">Check-in opens on ' + esc(when(ci.opensAt)) + (ci.closesAt ? " and closes on " + esc(when(ci.closesAt)) : "") + ".</p></section>";
      return "";
    },
    _test: { signupState: signupState, checkinState: checkinState }
  };
})();
