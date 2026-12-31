# Ward 4 Faith Leaders: Living Community Hub

This repository holds the complete **Ward 4 Faith Leaders (Clergy United for Peace)** website, rebuilt as a fast, living community hub on **Cloudflare Pages** + **Cloudflare Workers + KV**.

## How Updates Work

Daegan manages the website, hosting, and Mailchimp updates so Ward 4 Faith Leaders never has to wrestle with WordPress plugins or technical maintenance. Just send a note, new flyer, or event date, and updates go live in under a minute.

## Live Architecture

- **Frontend:** Pure static HTML + `assets/css/styles.css` + `assets/js/site.js` (hosted on Cloudflare Pages: `https://ward4faithleaders.pages.dev`).
- **Community Hub API:** `worker/worker.js` deployed to `https://ward4-hub-api.daegansmith.workers.dev` backed by Cloudflare KV (`WARD4_HUB`):
  - `GET /api/hub` returns public RSVP counts, live community voices, partner-posted events, and hand-raise count (never returns private emails).
  - `POST /api/rsvp` saves event RSVPs with 10-minute duplicate protection.
  - `POST /api/voices` posts neighbor excitement notes and post-event recaps.
  - `POST /api/community-events` lets member churches and community groups post their own events directly to the hub.
  - `POST /api/join` saves Join Us hand-raises cleanly into KV.
  - `POST /api/moderate` requires `X-Admin-Key` (stored only as a Cloudflare Worker binding, never in GitHub) to remove spam or test entries.

## Folder Guide

| Path | What it is |
| --- | --- |
| `index.html` | Living homepage hub (hero, funder proof bar, featured events with RSVP and calendar buttons, live Voices from Ward 4 feed, partner events, Peace Camp flyers, Call to Prayer and Fasting) |
| `join-us/index.html` | Persuasive Join Us page and live Raise Your Hand form |
| `events/index.html` | Full events calendar, 1-click Google Calendar and `.ics` downloads, live RSVPs, and the Post Your Event form for partner congregations |
| `events/<slug>/index.html` | Individual event detail pages with flyer zoom, RSVP, calendar buttons, and event-specific community voices |
| `peace-camp/index.html` | Peace Camp (English) + registration PDF + Google Form link |
| `campamento-de-paz/index.html` | Campamento de Paz (Spanish) + registration PDF + Google Form link |
| `peace-vigils/index.html` | Peace Vigils page and photo gallery |
| `peace-walks/index.html` | Peace Walks page |
| `about-us/index.html` | About Us page |
| `blog/index.html` | Blog index and stories |
| `contact/index.html` | Contact page (`info@ward4faithleaders.com`, `peacecamp@ward4faithleaders.com`) |
| `worker/worker.js` | Cloudflare Worker source for the Community Hub API (no secrets stored here) |
| `assets/css/styles.css` | Shared responsive stylesheet |
| `assets/js/site.js` | Mobile menu, lightbox, calendar generator, and live Hub API client |
| `assets/images/` | All photos, flyers, and logo |
| `assets/docs/` | English and Spanish Peace Camp registration PDFs |

## Email & DNS Notes

- **Email hosting:** `info@ward4faithleaders.com` and `peacecamp@ward4faithleaders.com` use Hostinger Titan Email (`mx1.titan.email`, `mx2.titan.email`, SPF `v=spf1 include:spf.titan.email ~all`). Keep those MX and SPF records intact when pointing DNS to Cloudflare.
- **Mailchimp:** Existing Mailchimp list stays intact so email reputation is preserved. Invite `daegansmith@me.com` as an Admin/Manager inside Mailchimp so campaigns can be drafted and sent directly.
