# Ward 4 Faith Leaders — Website

This repository contains the complete **Ward 4 Faith Leaders (Clergy United for Peace)** website, rebuilt as simple, fast, static HTML pages hosted on **Cloudflare Pages** (free, no WordPress plugins or maintenance required).

## How Publishing Works

Every time a file in this GitHub repository is updated on the `main` branch, Cloudflare Pages automatically rebuilds and publishes the live website in about 30 seconds.

## Folder & File Guide

| Path | What it is |
| --- | --- |
| `index.html` | Homepage (mission, Prayer Walk callout, Peace Camp flyers, Call to Prayer and Fasting) |
| `about-us/index.html` | About Us page |
| `peace-camp/index.html` | Peace Camp (English) page + PDF download + Google Form link |
| `campamento-de-paz/index.html` | Campamento de Paz (Spanish) page + PDF download + Google Form link |
| `peace-vigils/index.html` | Peace Vigils description + photo gallery |
| `peace-walks/index.html` | Peace Walks page |
| `events/index.html` | Events listing page (plus one folder per individual event) |
| `blog/index.html` | Blog listing page |
| `2024/08/09/peace-camp-has-begun/index.html` | Individual blog post |
| `join-us/index.html` | Join Us inquiry form |
| `contact/index.html` | Contact page (`info@ward4faithleaders.com` & `peacecamp@ward4faithleaders.com`) |
| `whats-new/index.html` | Redirect stub to `/events/` (keeps old links working) |
| `news/index.html` | Redirect stub to `/blog/` (keeps old links working) |
| `assets/css/styles.css` | Shared site colors, fonts, layout, and mobile styling |
| `assets/js/site.js` | Mobile menu, image zoom lightbox, and Join Us form script |
| `assets/images/` | All photos, flyers, and logo |
| `assets/docs/` | Downloadable Peace Camp registration PDFs (English & Spanish) |

## 5 Easy Prompts to Update the Site with AI

Just open this repository with your AI assistant (Claude, ChatGPT, or Gemini) and paste a request like these:

1. **Add a new event:**
   > "Add a new Prayer Walk event to `events/index.html` for [DATE] from [TIME] at [LOCATION]. Also create a matching detail page under `events/` using the same style as the other events, and feature it in the Prayer Walk box on `index.html`."
2. **Update Peace Camp dates:**
   > "Update the Peace Camp dates and church locations on `peace-camp/index.html`, `campamento-de-paz/index.html`, and `index.html` to [NEW DATES]."
3. **Post a blog update:**
   > "Create a new blog post titled '[TITLE]' with today's date using the same layout as `2024/08/09/peace-camp-has-begun/index.html`, and add it to the top of `blog/index.html`."
4. **Swap a flyer or photo:**
   > "Replace the Peace Camp flyer on `index.html` with the new image I uploaded to `assets/images/[FILENAME]`."
5. **Update contact info or donation links:**
   > "Change the email address `[OLD]` to `[NEW]` across all HTML pages and verify no old links remain."

## Notes for Later

- **Email hosting:** `info@ward4faithleaders.com` and `peacecamp@ward4faithleaders.com` use Hostinger's Titan Email (`mx1.titan.email`, `mx2.titan.email`). Keep those MX and SPF DNS records intact when switching DNS to Cloudflare.
- **Join Us form:** Currently opens a pre-filled email draft to `info@ward4faithleaders.com` so it works with zero server setup. You can swap it to a Google Form or a form endpoint (Formspree, Web3Forms, or a Cloudflare Worker) anytime by updating the form handler in `assets/js/site.js`.
