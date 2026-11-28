# Mathatised Esports — Website

Multi-page website for Mathatised Esports and the Mathatised Esports Championship Series (MECS).

It's a plain static site: HTML, CSS and vanilla JavaScript. There's **no build step and nothing to install**, so it runs on Vercel, GitHub Pages, Netlify or any static host.

---

## Deploy to Vercel (via GitHub)

1. Create a new GitHub repository and upload **the contents of this folder** (so `index.html` sits at the repo root).
2. Go to [vercel.com/new](https://vercel.com/new) and import the repository.
3. When Vercel asks for settings, use:
   - **Framework Preset:** `Other`
   - **Build Command:** leave empty
   - **Output Directory:** leave empty (the repo root)
4. Click **Deploy**.

`vercel.json` turns on clean URLs, so `/contact` serves `contact.html`. The custom `404.html` handles unknown paths.

### Right after your first deploy

1. **Activate the forms (one-time).** Submit any form on the live site once (for example, the Contact form). FormSubmit then emails an **"Activate Form"** link to `mathatisedesports@gmail.com`. Click it. Messages only start arriving after this step. Also check the spam folder.
2. **Link previews.** Each page's `<head>` points its share image, `og:url` and canonical link at `https://mathatised-esports.vercel.app`. If you move to a custom domain, find-and-replace that address in all `.html` files.

---

## Where to edit things

Almost everything you'll want to change is in **`assets/js/config.js`**:

| What | Key in `config.js` |
|---|---|
| Contact email (shown on the site, mailto links, form delivery) | `email` |
| Social links (Discord, YouTube, Twitch, Kick, TikTok, Instagram, Facebook) | `socials` |
| MECS Regionals schedule (also used by the AI assistant) | `regionals` |
| Google Form links for applications | `forms` |
| Navigation menu | `nav` |
| Competition cards (MECS, SPL) — including an optional `game` field | `competitions` |
| SPL tournaments, match days, placements, stats | `spl` |
| Countries shown in "global participation" | `countries` |
| Team members (name, role, bio, photo, region, socials) | `team` |
| Open roles on Team / Join Us pages | `roles` |
| Contact form topics | `contactTopics` |
| Footer tagline ("Competition · Growth · Opportunity · Recognition") | `pillars` |

The header, footer, social icons, competition cards, team cards, role cards and SPL results are all generated from this file, so a change here updates every page.

Page text (headlines, section copy) lives in each `.html` file.

### Homepage background video

1. Put the file in `assets/video/` (for example, `assets/video/hero.mp4`).
2. In `config.js`, set `heroVideo.mp4` to that path. Optionally, also set `poster` to a still image and `mobile` to a smaller file for phones.

Recommended file: MP4 (H.264), 1920×1080, 10–20 seconds, loops cleanly, no audio, **under 6 MB**. Without a `mobile` file, phones show the still artwork instead, which keeps the page fast on mobile data.

### Official documents

The MECS rulebook and format guide live in `assets/docs/` and are listed under `docs` in `config.js`. To update one, replace the PDF using the same filename. They open in the browser's PDF viewer.

### Placeholders to replace

- **Open roles:** each role in `roles` points to a Google Form link in `forms`. To add a role, add a form link and a matching entry in `roles`. To close a role, delete its entry. If a form link is ever left empty, that role's button falls back to the contact form.
- **Team members:** replace the `[Team Member Name]` entries in `team`. Put photos in `assets/img/team/` (square images work best) and point `image` at them.
- **SPL statistics:** add confirmed figures to `spl.stats`. While it's empty, the SPL page shows a clearly marked placeholder.
- **Game title:** add `game: "…"` to a competition and it appears on its card.
- **Broadcast artwork:** replace `assets/img/broadcast-placeholder.svg` with match footage or a thumbnail, and remove the caption in `index.html`.

---

## How the forms work

The Contact, Host Your Event and Sponsorship forms send email through [FormSubmit](https://formsubmit.co). It's a free service that forwards submissions to the address in `config.js`, with no server or API key needed.

- Each email arrives with a clear subject, such as `Mathatised website — Event enquiry — Host an event with us — Name`, and the fields laid out as a table.
- Replying to the email goes straight to the sender.
- A hidden honeypot field filters out basic spam bots.
- If a send fails, the visitor sees a message pointing them to the email address instead.
- **Optional privacy upgrade:** after activation, FormSubmit gives you a random alias. Set `formEndpoint: "https://formsubmit.co/ajax/YOUR_ALIAS"` in `config.js` so the address isn't visible in the page source.

---

## The assistant (chat button)

Every page has an "Ask us" button that opens a chat assistant.

- **Suggested questions** are answered instantly from `QUICK_ANSWERS` in `assets/js/assistant.js`.
- **Typed questions** go to `api/chat.js`, a Vercel function that asks Google Gemini (free tier). It answers only from the files in `api/knowledge/`: `site.md` (website facts), `format.md` and `rules.md` (the two PDFs as text).
- The key is the Vercel environment variable `GEMINI_API_KEY`. It's never in the code. Without it, or when the free daily limit is reached, the chat falls back to the quick answers and the Discord link.
- Optional: set `GEMINI_MODEL` in Vercel to force a specific Gemini model.
- **When the site changes** (new edition, dates, a champion, new rules PDF), update `api/knowledge/site.md` (and `rules.md` / `format.md` for new PDFs) and the matching quick answers, or the assistant will give old information.
- **Discord announcements:** the assistant also reads the latest posts in the staff channels listed in `api/knowledge/discord.json` (live, refreshed every 5 minutes). Pinned posts are always included; other posts from the last 90 days. If an announcement disagrees with the website, the newest announcement wins. Only list channels where staff alone can post.

### Discord bot (`/ask`)

The same assistant answers `/ask` in the Discord server. Code: `api/discord.mjs` (endpoint) and `api/_discord.js` (logic); the shared answering code is `api/_assistant.js`.

- Vercel environment variables: `DISCORD_APPLICATION_ID`, `DISCORD_PUBLIC_KEY`, `DISCORD_BOT_TOKEN` (plus `GEMINI_API_KEY`). Optional: `SETUP_KEY` (a long random password, at least 16 characters) to unlock the setup page.
- Discord Developer Portal: **Bot → Message Content Intent** must be on; **Interactions Endpoint URL** is `https://mathatised-esports.vercel.app/api/discord`.
- After any change to the command, open `https://mathatised-esports.vercel.app/api/discord?setup=<SETUP_KEY>` once. It registers `/ask` and checks every connection (keys, channels, permissions). Without a matching `SETUP_KEY` the page is locked, so nobody else can run it.
- Choose where `/ask` can be used in Discord: **Server Settings → Integrations → the bot → Commands**.
- `package.json` only exists to install `@vercel/functions` for the bot. There is still no build step.

**Strikes and blocks** (`api/_moderation.js`): off-topic, abusive or trick questions get a private refusal and a strike; so does spamming (once per 10 minutes). Strikes 1 and 2 = private warning (saying how many strikes are left), 3 = blocked from the bot for 30 minutes, 4 = 1 hour, 5+ = 6 hours. Strikes older than 7 days don't count. Staff (members with "Timeout Members") get `/bot-block`, `/bot-unblock` (also clears strikes) and `/bot-strikes`. Everything is recorded in the private staff channel set as `logChannel` in `api/knowledge/discord.json`; the bot reads those records back, so don't delete recent bot messages there.

---

## Tournament Hub (`/hub`)

The Liquipedia-style section: organizer page, series pages, tournament pages (overview, bracket/groups/ties, matches, teams), team pages and player pages. All of the data — tournaments, brackets, scores, teams, players, prizes, champions — is published automatically by the **Mathatised Tournament Platform** (the desktop tool, *Public Site* screen), within a few seconds of every change.

- Page: `hub.html` serves every `/hub/...` address (`vercel.json` rewrite). Code: `assets/js/hub.js`, styles: `assets/css/hub.css`.
- Data API (the tool writes, everyone reads): `api/site.js` (list of events), `api/event.js` (one event), `api/logo.js` (images), shared helpers in `api/_store.js`. Storage is an Upstash Redis database.
- Vercel environment variables: `KV_REST_API_URL` and `KV_REST_API_TOKEN` (added automatically when the Upstash database is connected to this project) and `PUBLISH_KEY` (the same key as in the tool's *Public Site* screen).
- In the tool, *Public Site → Site address* is `https://mathatised-esports.vercel.app`.
- Grouping into series, official names and extra dates: `hub` in `assets/js/config.js`. New tournaments from the tool sort themselves into a series by name.
- Who is who across tournaments comes from the tool's **Profiles** (tool v1.11.0+): every player/team carries `profileId`, `profileName` and other names, so merges, alternate IDs and team rebrands made in the tool show up here automatically, and old addresses (former names) forward to the current page.
- The **Player & team pages** rule (tool: Public Site page) arrives as `visibility` in `/api/site`: below the minimum number of tournaments, a page shows a short "not public yet" notice and is left out of the Teams/Players lists.
- Old links (`/<tournament>`, `/<tournament>/teams/<team>`, from the old live-bracket site or the tool's *Copy link*) are sent to the right Hub page by `404.html` and `/hub/e/...`.

---

## Pages

| Page | File |
|---|---|
| Home | `index.html` |
| About (Who We Are + the team; `/team` redirects to `#team`) | `who-we-are.html` |
| MECS (the series + MECS Regionals; `/mecs` and `/mecs-apac` redirect here) | `mecs-regionals.html` |
| Tournament Hub (every `/hub/...` address; `/competitions`, `/mecs-middle-east` and `/spl` redirect into it) | `hub.html` |
| Join Us | `join-us.html` |
| Host Your Event | `host-your-event.html` |
| Become a Sponsor | `sponsor.html` |
| Contact (with form) | `contact.html` |
| Not found | `404.html` |

## Project structure

```
├── *.html                 pages
├── vercel.json            clean URLs + security headers + assistant function settings
├── robots.txt
├── package.json           installs @vercel/functions (used by the Discord bot); no build step
├── api/
│   ├── _assistant.js      shared assistant brain (knowledge, announcements, Gemini)
│   ├── chat.js            website chat endpoint
│   ├── discord.mjs        Discord /ask endpoint (+ ?setup=<SETUP_KEY>)
│   ├── _discord.js        Discord bot logic
│   └── knowledge/         site.md, format.md, rules.md, discord.json (announcement channels)
└── assets/
    ├── css/styles.css     all styling (light + dark theme tokens at the top)
    ├── js/config.js       ← edit links, email, forms, content data here
    ├── js/site.js         shared header/footer/components + interactions
    ├── js/assistant.js    chat window + quick answers
    └── img/               logos, favicons, share image, placeholders
```

## Previewing locally

Pages load their shared header and footer with JavaScript, and internal links use clean addresses (`/mecs`, `/contact`), so open the site through a local server rather than double-clicking the files. For example, with Node installed:

```
npx serve .
```

Or with Python: `python -m http.server`, then open http://localhost:8000.

## Features

- Light theme by default, with an optional dark mode toggle (the visitor's choice is remembered)
- Responsive from 320px phones up to wide desktops; hamburger menu below 1180px
- Interactive MECS stage explorer (keyboard accessible, with arrow keys)
- Subtle scroll-reveal animations, turned off for visitors who prefer reduced motion
- Page titles and meta descriptions on every page, semantic HTML, alt text, visible focus states, and a skip link
