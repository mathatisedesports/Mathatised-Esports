/* =============================================================================
   MATHATISED ESPORTS — SITE CONFIGURATION
   -----------------------------------------------------------------------------
   This is the ONE file to edit for links, email, forms, competitions,
   team members and open roles. Every page reads from here.
   ========================================================================== */

window.SITE = {
  name: "Mathatised Esports",
  tagline: "Building competitive platforms where players can compete, perform, and be seen.",
  pillars: ["Competition", "Growth", "Opportunity", "Recognition"],

  /* ---------------------------------------------------------------------------
     CONTACT
     `email` is shown on the site and used for mailto: links.
     Every on-site form (Contact, Host Your Event, Sponsorship) is delivered
     to `email` through FormSubmit (https://formsubmit.co) — no server or API
     key needed.
     IMPORTANT: the very first submission sends an "Activate Form" email to
     this inbox. Click it once and all future submissions are delivered.
     Optional: after activation FormSubmit gives you a random alias. Put
     "https://formsubmit.co/ajax/<alias>" in `formEndpoint` to keep the
     address out of the page source. Leave it empty to use `email`.
  --------------------------------------------------------------------------- */
  email: "mathatisedesports@gmail.com",
  formEndpoint: "",

  /* ---------------------------------------------------------------------------
     SOCIAL LINKS (order here = order of icons on the site)
  --------------------------------------------------------------------------- */
  socials: [
    { key: "discord",   label: "Discord",   url: "https://discord.gg/EbATfBadDv" },
    { key: "youtube",   label: "YouTube",   url: "https://www.youtube.com/@Mathatised" },
    { key: "twitch",    label: "Twitch",    url: "https://twitch.tv/mathatised" },
    { key: "kick",      label: "Kick",      url: "https://kick.com/mathatised" },
    { key: "tiktok",   label: "TikTok",    url: "https://www.tiktok.com/@mathatised.esports" },
    { key: "instagram", label: "Instagram", url: "https://www.instagram.com/mathatisedesports/" },
    { key: "facebook",  label: "Facebook",  url: "https://www.facebook.com/MathatisedEsports" }
  ],

  /* ---------------------------------------------------------------------------
     APPLICATION FORMS (Google Forms) — one per open role (see `roles` below).
     If a link is ever left empty, that role's button opens the on-site
     contact form with the role pre-selected instead, so no link is dead.
  --------------------------------------------------------------------------- */
  forms: {
    caster:              "https://forms.gle/8bPbAscxanyp86b26",
    matchAdmin:          "https://forms.gle/X1AtwqMQ2FNMRsAKA",
    tournamentAssistant: "https://forms.gle/6dCq2mY6kbLt3Q9BA",
    socialMediaManager:  "https://forms.gle/VLC8og4AKHaGxkfr5",
    videoEditor:         "https://forms.gle/LkLpSLoVTQkeAdCt9",
    graphicDesigner:     "https://forms.gle/SeEJgsEmhUpKaYsn7"
  },

  /* ---------------------------------------------------------------------------
     MECS TEAM REGISTRATION
     Every "Register Your Team" button uses this link. It points to Discord for
     now — paste a registration form link here when you have one.
  --------------------------------------------------------------------------- */
  registrationUrl: "https://discord.gg/EbATfBadDv",

  /* ---------------------------------------------------------------------------
     ANNOUNCEMENT BAR (thin bar above the header on every page).
     Set show: false to hide it. link can be "register", "discord" or a page
     like "/mecs#editions".
  --------------------------------------------------------------------------- */
  announcement: {
    show: false,
    label: "MECS Regionals",
    text: "MECS APAC I kicks off 7 November. Get your team registered.",
    textShort: "APAC I · 7–8 Nov",   // shown on phones
    cta: "Register now",
    link: "register"
  },

  /* ---------------------------------------------------------------------------
     FEATURED VIDEO (Home page, "Matches are made to be watched")
     Any YouTube link works (youtu.be/…, youtube.com/watch?v=…).
  --------------------------------------------------------------------------- */
  featuredVideo: {
    url: "https://www.youtube.com/watch?v=g3ZCgIPvI9U",
    title: "SPL 2v2 Championship Grand Final: KL Banana vs Fury X BomX"
  },

  /* ---------------------------------------------------------------------------
     HOME HERO BACKGROUND VIDEO
     Put the video file(s) in assets/video/ and fill these in, e.g.
       mp4: "assets/video/hero.mp4"
     `mobile` is an optional smaller file for phones; without it, phones show
     the still image instead of the video (faster and saves their data).
     `poster` is the still shown while the video loads.
     Leave `mp4` empty to show the brand artwork instead of a video.
  --------------------------------------------------------------------------- */
  heroVideo: {
    mp4: "",
    webm: "",
    mobile: "",
    poster: ""
  },

  /* ---------------------------------------------------------------------------
     OFFICIAL DOCUMENTS (MECS pages + footer). PDFs live in assets/docs/ and
     open in the browser's PDF viewer in a new tab.
     A document with an empty `file` shows as "Coming soon" (no button), so it
     can be listed before the PDF exists. To publish it, add the PDF to
     assets/docs/ and put its path in `file`.
  --------------------------------------------------------------------------- */
  docs: [
    { key: "rules", title: "Rules & Regulations", short: "Rulebook", file: "assets/docs/mathatised-esports-rules-and-regulations.pdf", meta: "PDF · 30 pages",
      text: "One official rulebook for SPL, MECS and MECS Regionals: eligibility, rosters, match procedures, disconnects, disputes, conduct and prizes." },
    { key: "regionals-format", title: "MECS Regionals Format & Competition Structure", short: "Regionals Format", file: "assets/docs/mecs-regionals-format.pdf", meta: "PDF · 11 pages",
      text: "The Regionals in full: the monthly schedule and servers, registration, MMR eligibility, the bracket, the weekend schedule and the champion title." },
    { key: "format", title: "MECS Championship Format & Competition Structure", short: "Championship Format", file: "assets/docs/mecs-format-and-competition-structure.pdf", meta: "PDF · 13 pages",
      text: "The four-week MECS Championship format: groups, qualification, the Championship Bracket and seeding." }
  ],

  /* ---------------------------------------------------------------------------
     MECS REGIONALS SCHEDULE
     Used by the MECS Regionals page AND by the AI assistant (website + Discord),
     so this is the one place to edit the schedule.

     events:   one-off weekends (the Saturday's date) before the monthly pattern
               starts. type: "showdown" marks a MECS Middle East Showdown, and
               format: "1v1" or "3v3" says which one it is.
     monthly:  from that month on, every month follows the same pattern:
               weekend 1, 2, 3 = the Regionals in `weekends` (in order), and the
               LAST weekend of the month = the Showdown. In a month with five
               weekends, the 4th weekend is left open (announced separately) and
               isn't shown on the website.
     showdownFormats: the Showdown is 1v1 or 3v3 depending on the month. Once a
               month's format is announced, add it here, e.g. "2026-12": "3v3".
               Until then that month shows as "1v1 or 3v3".
     changes:  one-off changes to a single weekend, e.g. the Showdown held in EU
               instead of the Middle East one month (see below).
     Numbering is automatic: MECS APAC I, II…; MECS Middle East 1v1 Showdown I,
     MECS Middle East 3v3 Showdown I… (1v1 and 3v3 are counted separately; a
     month whose format isn't set yet shows without a number). The winner
     is "<event name> Champion", e.g. MECS APAC I Champion.
  --------------------------------------------------------------------------- */
  regionals: {
    events: [
      { date: "2026-11-07", region: "APAC" },
      { date: "2026-11-14", region: "Middle East", type: "showdown", format: "1v1" },
      { date: "2026-11-21", region: "EU" },
      { date: "2026-11-28", region: "Middle East", type: "showdown", format: "3v3" }
    ],
    monthly: { from: "2026-12", weekends: ["Middle East", "APAC", "EU"], lastWeekend: { region: "Middle East", type: "showdown" } },
    showdownFormats: {
      /* "2026-12": "3v3", */
    },
    /* One-off changes to a weekend of the monthly pattern (key = the Saturday's date).
       Only that weekend changes; the months after it follow the pattern as usual. */
    changes: {
      "2026-12-26": { region: "EU", type: "showdown", format: "3v3" }
    },
    show: 6   /* how many upcoming weekends the MECS Regionals page lists */
  },

  /* ---------------------------------------------------------------------------
     TOURNAMENT HUB  (/hub)
     The tournaments, brackets, teams, players, scores and prizes all come from
     the tournament tool automatically. This block only decides how they are
     grouped and named on the site, plus a few things the tool doesn't have.

     series:  the series pages. A new tournament from the tool joins the first
              series whose `match` words appear in its name (lower case), so new
              events sort themselves. Anything that matches nothing goes to
              "Other Tournaments".
     events:  per tournament (key = its address in the tool, e.g.
              "mecs-regionals-eu-i"): series, short address (path) and the
              official name to show. Optional: about, watch (a VOD/stream link),
              start / end ("YYYY-MM-DD", only used when the tool has no dates).
              Events not listed here still appear, named as in the tool.
     players / teams: no longer needed. Since tool v1.11.0, alternate IDs,
              merges and team rebrands are managed in the tool (Profiles) and
              sent with the data. These lists only help older data without
              profiles: "MainName": ["OtherName", "OldName"].
  --------------------------------------------------------------------------- */
  hub: {
    series: [
      /* short: the one line shown on the Hub's series cards; about: the series page intro */
      { key: "mecs-regionals", name: "MECS Regionals", match: ["regionals", "/^mecs (apac|eu|europe|middle east|me) [ivxlc]+\\b/"], page: "/mecs-regionals",
        short: "Weekend 2v2 tournaments in the Middle East, APAC and EU.",
        about: "Eight-team 2v2 tournaments across the Middle East, APAC and EU, played over a single weekend in a double-elimination bracket." },
      { key: "mecs-showdown", name: "MECS Showdown", match: ["showdown"], page: "/mecs-regionals#schedule",
        short: "A monthly 1v1 or 3v3 event.",
        about: "A separate monthly event on the last weekend of the month, played as 1v1 or 3v3 depending on the month." },
      { key: "mecs", name: "MECS Championship", match: ["championship series", "mecs"],
        short: "The original four-week MECS championship.",
        about: "The original Mathatised Esports Championship Series: a four-week championship with a group stage, a two-legged qualification round and a double-elimination championship bracket." },
      { key: "spl", name: "South Asia Premier League", match: ["spl", "premier league"],
        short: "Our first championship: a 3v3 and a 2v2 tournament.",
        about: "Mathatised Esports' first championship (August–September 2026): a 3v3 and a 2v2 tournament, 16 teams each, double elimination on Middle East servers, broadcast live with dedicated casting. Players came from Pakistan, India, Saudi Arabia, Jordan, Singapore, Malaysia, Australia and more.",
        facts: [["Viewers", "50,000+"], ["Players", "120+"], ["Prize pools", "~$250"]] }
    ],
    events: {
      "mecs-regionals-apac-i": { series: "mecs-regionals", path: "apac-i", name: "MECS APAC I" },
      "mecs-regionals-eu-i": { series: "mecs-regionals", path: "eu-i", name: "MECS EU I" },
      "mecs-1v1-showdown": { series: "mecs-showdown", path: "1v1-showdown-i", name: "MECS Middle East 1v1 Showdown I" },
      "mecs-3v3-showdown": { series: "mecs-showdown", path: "3v3-showdown-i", name: "MECS Middle East 3v3 Showdown I" },
      "mathatised-esports-championship-series": { series: "mecs", path: "middle-east", name: "MECS Middle East", start: "2026-10-10", end: "2026-11-01",
        about: "The first edition of the Mathatised Esports Championship Series, on Middle East servers over four weekends. 24 teams (Platinum rank or above) played eight round-robin groups of three; group winners went straight to the Championship Bracket, runners-up played a two-legged qualification round (ten matches per tie, decided on match wins, then total goals), and the final 12 teams played a double-elimination bracket with a Grand Final bracket reset. Nothing won the title on 1 November.",
        docs: [["Format (PDF)", "/assets/docs/mecs-format-and-competition-structure.pdf"]] },
      "spl-2v2": { series: "spl", path: "spl-2v2", name: "SPL 2v2 Championship",
        about: "The second SPL tournament: 16 teams in a 2v2 double-elimination bracket over two weekends on Middle East servers, with an international field." }
    },
    /* Past tournaments that aren't in the tool. Shown in the Hub with their
       podium; add one the same way if you want an older event on record. */
    archive: [
      { slug: "spl-3v3", series: "spl", path: "spl-3v3", name: "SPL 3v3 Championship", start: "2026-08-29", end: "2026-09-06",
        region: "Middle East", teams: 16, players: 70, prize: "~$150", format: "3v3 · Double elimination", logo: "/assets/img/spl-logo.webp",
        about: "The first SPL tournament: 16 teams in a 3v3 double-elimination bracket over two weekends (29–30 August and 5–6 September) on Middle East servers, with players from multiple regions.",
        podium: ["Team Top Five", "Team Pigeon Lovers", "Team Revenant"] }
    ],
    players: {
      /* "FNSi": ["FNSi_alt"], */
    },
    teams: {
      /* "Team Turkiye": ["Turkiye"], */
    },

    /* -------------------------------------------------------------------------
       RANKINGS  (/hub/rankings)
       Worked out automatically from the finished tournaments in the tool.
       Fix a name or result in the tool and the rankings follow.

       months:     the time window people see first. 0 = all time; 12 = only
                   tournaments from the last 12 months, and so on.
       windows:    the time-window buttons visitors can switch between.
       points:     points for each finishing place ("5-6" = 5th to 6th place,
                   "17+" = 17th place and below).
       bigEvents:  bigger tournaments are worth more. "9-16": 1.5 means a
                   tournament with 9 to 16 teams gives 1.5 times the points.
       substitute: share of the team's points a substitute gets (0.5 = half).
                   A substitute marked "Did not play" in the tool gets nothing.
       inactiveAfter: months without a tournament before a player or team
                   shows as "Inactive" (2 = two months). Inactive ones keep
                   their points and history but get no place number, and are
                   hidden from the rankings until a visitor shows them. They
                   are active again as soon as they play. 0 = switch this off.
       boards:     the ranking tables. `series` = which Hub series count
                   (see `series` above); `format` = only 1v1, 2v2 or 3v3.
                   Leave both out to count every tournament.
       awards:     monthly cycle awards (planned for later). show: false keeps
                   them hidden; change it to true to switch them on. They
                   start from the month in `from` and count the series
                   listed. `consistentMin` = how many tournaments in the
                   month someone needs for "Most consistent".
       rating:     the Elo skill rating, one per format (1v1, 2v2, 3v3).
                   Everyone starts at `start`. After every series both sides
                   move by up to `k` points (`newK` for someone's first
                   `newSeries` series, so newcomers settle quickly). A team's
                   rating is the average of its starting players' ratings.
                   field:  a tournament's points are multiplied by its field
                           strength: 1 + (average rating - start) / scale,
                           kept between min and max.
                   upset:  bonus points for each series won: upset × the
                           chance the winner had of losing (an even series
                           gives half of it, a big upset nearly all of it).
                   points: false = the rating is shown but doesn't change
                           ranking points.
                   Whether visitors SEE the rating is a switch in the tool:
                   Public site → Skill rating. Off = rankings only (the rating
                   is still worked out and still changes ranking points).
    ------------------------------------------------------------------------- */
    rankings: {
      months: 0,
      windows: [0, 12, 6, 3],
      points: { "1": 100, "2": 70, "3": 50, "4": 40, "5-6": 25, "7-8": 15, "9-12": 10, "13-16": 5, "17+": 2 },
      bigEvents: { "9-16": 1.5, "17+": 2 },
      substitute: 0.5,
      inactiveAfter: 2,
      boards: [
        { key: "overall", name: "Overall", about: "Every Mathatised tournament in every format: 1v1, 2v2 and 3v3." },
        { key: "regionals", name: "MECS Regionals", series: ["mecs-regionals"], about: "The weekend 2v2 MECS Regionals, with the Middle East, APAC and EU together." },
        { key: "1v1-showdown", name: "1v1 Showdown", series: ["mecs-showdown"], format: "1v1", about: "The MECS 1v1 Showdown." },
        { key: "3v3-showdown", name: "3v3 Showdown", series: ["mecs-showdown"], format: "3v3", about: "The MECS 3v3 Showdown." }
      ],
      rating: { start: 1000, k: 32, newK: 48, newSeries: 5, field: { scale: 200, min: 0.75, max: 1.5 }, upset: 10, points: true },
      awards: { show: false, from: "2026-11", series: ["mecs-regionals", "mecs-showdown"], consistentMin: 2 }
    }
  },

  /* Regions shown where we talk about who can compete (everywhere except the SPL page). */
  openRegions: ["North America", "Europe", "MENA", "South America", "Oceania", "APAC", "Sub-Saharan Africa"],

  /* ---------------------------------------------------------------------------
     NAVIGATION
  --------------------------------------------------------------------------- */
  nav: [
    { page: "home",        label: "Home",        href: "/" },
    { page: "mecs-regionals", label: "MECS",     href: "/mecs-regionals" },
    { page: "hub",         label: "Tournament Hub", href: "/hub" },
    { page: "who-we-are",  label: "About",       href: "/who-we-are" },
    { page: "join-us",     label: "Join Us",     href: "/join-us" },
    {
      label: "Partner",
      children: [
        { page: "host-your-event", label: "Host Your Event",  href: "/host-your-event", text: "We build, run and broadcast it for you." },
        { page: "sponsor",         label: "Become a Sponsor", href: "/sponsor",         text: "Put your brand where the competition is." }
      ]
    },
    { page: "contact",     label: "Contact",     href: "/contact" }
  ],

  /* ---------------------------------------------------------------------------
     KEY NUMBERS (band under the Home hero).
     Numbers with a `stat` are worked out automatically from the tournament
     tool's data (plus hub.archive below); `value` is only shown until that
     loads. Broadcast viewers aren't in the tool, so update that one by hand.
  --------------------------------------------------------------------------- */
  highlights: [
    { value: "50,000+", label: "Broadcast viewers" },
    { value: "$450+",   label: "In prize pools", stat: "prize" },
    { value: "170+",    label: "Players competed", stat: "players" },
    { value: "6",       label: "Tournaments run", stat: "tournaments" }
  ],

  /* ---------------------------------------------------------------------------
     COMPETITIONS (shown on Home and Competitions pages)
     `game`, `eligibility` and `prize` are optional; fill them in and they appear on the cards.
     Entries with series: "MECS" are also listed as editions on the MECS page.
     Status: "live", "current" (e.g. registration open) or "completed".
  --------------------------------------------------------------------------- */
  competitions: [
    {
      series: "MECS",
      code: "MECS",
      name: "MECS Regionals",
      status: "current",
      statusLabel: "Every weekend",
      logo: "assets/img/mecs-logo.webp",
      game: "Rocket League",
      description: "Weekend tournaments rotating between the Middle East, APAC and EU every month. Eight teams, two days, and a MECS champion crowned every weekend.",
      format: "2v2 · 8 teams · Double elimination · Sat & Sun",
      dates: "Every month: Middle East, APAC, EU",
      eligibility: "2,800 combined peak MMR",
      result: "",
      href: "/mecs-regionals"
    },    {
      series: "MECS",
      code: "MECS",
      name: "MECS Middle East",
      status: "completed",
      statusLabel: "Completed",
      logo: "assets/img/mecs-logo.webp",
      game: "Rocket League",
      description: "The original four-week Mathatised Esports Championship Series, played on Middle East servers.",
      format: "24 teams · Group stage · Two-legged qualification · Double elimination",
      dates: "10 October – 1 November",
      eligibility: "Platinum rank or above",
      prize: "$150",
      result: "Champion — Nothing · 2nd Fury X BomX · 3rd 7",
      href: "/hub/mecs/middle-east"
    },    {
      code: "SPL",
      name: "South Asia Premier League",
      status: "completed",
      statusLabel: "Completed",
      logo: "assets/img/spl-logo.webp",
      game: "",
      description: "A successful Mathatised Esports championship: two double-elimination tournaments with prize pools and international fields, broadcast live with dedicated casting.",
      format: "3v3 and 2v2 · 16 teams each · Double elimination · Middle East servers",
      dates: "29 August – 20 September",
      prize: "3v3: ~$150 · 2v2: $100",
      result: "3v3 Champion — Team Top Five · 2v2 Champion — Fury X BomX",
      href: "/hub/spl"
    }
  ],

  /* ---------------------------------------------------------------------------
     SPL DETAIL (SPL page)
  --------------------------------------------------------------------------- */
  spl: {
    tournaments: [
      {
        name: "SPL 3v3 Tournament",
        prize: "~$150",
        facts: ["16 participating teams", "Players from multiple regions around the world", "Middle East servers", "Double-elimination format", "Played across two weekends"],
        matchDays: ["29 August", "30 August", "5 September", "6 September"],
        placements: [
          { place: "1st", team: "Team Top Five" },
          { place: "2nd", team: "Team Pigeon Lovers" },
          { place: "3rd", team: "Team Revenant" }
        ]
      },
      {
        name: "SPL 2v2 Tournament",
        prize: "$100",
        facts: ["16 participating teams", "Players from multiple regions around the world", "Middle East servers", "Double-elimination format", "Played across two weekends"],
        matchDays: ["12 September", "13 September", "19 September", "20 September"],
        placements: [
          { place: "1st", team: "Fury X BomX" },
          { place: "2nd", team: "Kl Banana" },
          { place: "3rd", team: "UncsWhoDunc" }
        ]
      }
    ],
    /* SPL headline figures shown on the SPL page. Edit or add as needed. */
    stats: [
      { value: "50,000+", label: "Viewers tuned in" },
      { value: "120+",    label: "Players competed" },
      { value: "~$250",   label: "Total prize pool" }
    ]
  },

  /* Countries represented at the SPL (shown on the SPL page only; not an exhaustive list). */
  countries: ["Pakistan", "India", "Saudi Arabia", "Jordan", "Singapore", "Malaysia", "Australia"],

  /* ---------------------------------------------------------------------------
     TEAM (Team page)
     To add someone, copy a line and change it. Photos live in assets/img/team/
     (square images work best; assets/img/team-placeholder.svg is a spare
     placeholder). `tag` is the label on the photo. `socials` is optional — e.g.
       socials: [{ key: "twitch", url: "https://twitch.tv/name" }]
  --------------------------------------------------------------------------- */
  team: [
    { name: "Wali Hassan", role: "Head of Broadcast", tag: "Competition & Broadcast", bio: "Leads competition design, format structure, and the overall direction of Mathatised Esports events, while also overseeing broadcast production and stream operations.", region: "Pakistan", image: "assets/img/team/wali.webp", socials: [] },
    { name: "Yasar Amad", role: "Player Relations Manager", tag: "Player Relations", bio: "Oversees communication with players and teams, keeping information flowing smoothly throughout the tournament.", region: "Pakistan", image: "assets/img/team/yasar.webp", socials: [] },
    { name: "Ali Hassan", role: "Lead Caster", tag: "Play-by-Play", bio: "Calls play-by-play and analysis, turning matches into moments the audience remembers.", region: "Pakistan", image: "assets/img/team/ali.webp", socials: [] }
  ],

  /* ---------------------------------------------------------------------------
     OPEN ROLES (Team and Join Us pages), shown in this order.
     `form` points to a key in `forms` above. `needs` is a short list of
     what we look for (keep it to 2–3 points); `topic` is only used if the
     form link is ever empty.
  --------------------------------------------------------------------------- */
  roles: [
    { title: "Caster", icon: "mic", form: "caster", topic: "Caster application", cta: "Apply as a Caster",
      text: "The voice of our live broadcasts. Bring play-by-play excitement or deep analysis to tournament matches and showmatches.",
      needs: ["Clear microphone and a stable connection", "In-depth game knowledge", "High energy and vocal clarity on stream"] },
    { title: "Rocket League Match Admin & Referee", icon: "shield", form: "matchAdmin", topic: "Match Admin & Referee application", cta: "Apply as a Match Admin",
      text: "Oversee live matches, set up private lobbies, enforce the rules and make quick, fair calls that keep the event on track.",
      needs: ["Deep knowledge of Rocket League competitive rules", "Available during match timings", "Calm, clear decision-making"] },
    { title: "Tournament Assistant", icon: "users", form: "tournamentAssistant", topic: "Tournament Assistant application", cta: "Apply as a Tournament Assistant",
      text: "Be the point of contact for teams from registration to the final match, keeping players informed, supported and ready to compete.",
      needs: ["Strong communication and a player-first mindset", "Reliable on match days", "Comfortable with Discord and tournament workflows"] },
    { title: "Social Media Manager", icon: "share", form: "socialMediaManager", topic: "Social Media Manager application", cta: "Apply as Social Media Manager",
      text: "Drive engagement across TikTok, YouTube, Instagram and Discord, covering tournament action and connecting with fans.",
      needs: ["Strong written English and copywriting", "Up to date with esports trends", "Scheduling and working with designers and editors"] },
    { title: "Video Editor", icon: "video", form: "videoEditor", topic: "Video Editor application", cta: "Apply as a Video Editor",
      text: "Bring our content to life, from tournament highlight reels and hype trailers to short-form clips for Shorts, Reels and TikTok.",
      needs: ["CapCut, Premiere Pro, After Effects, DaVinci or similar", "A portfolio of gaming or esports edits", "Delivers on schedule"] },
    { title: "Graphic Designer", icon: "layers", form: "graphicDesigner", topic: "Graphic Designer application", cta: "Apply as a Graphic Designer",
      text: "Build our visual brand: broadcast assets, thumbnails, match cards, roster reveals and tournament graphics.",
      needs: ["Photoshop, Illustrator, Figma, Picsart or similar", "A feel for esports branding and typography", "Past thumbnail, banner or poster work"] }
  ],

  /* Topics offered in the Contact form's dropdown. */
  contactTopics: [
    "General enquiry",
    "Tournament or registration question",
    "Host an event with us",
    "Sponsorship or partnership",
    "Media or broadcast",
    "Joining the team",
    "Something else"
  ]
};
