# HackHub

A personal database of hackathons worth entering: ones run or backed by companies and names people recognise. Hackathons you plan to enter go on your pass, and the calendar shows only those.

Live site: https://jeyavardhan-l.github.io/Hackathond-discovery-database/

## How hackathons get in

**1. Import files written by an LLM (the main way).** Collect screenshots, links and posts as you come across them. Give them to Claude, ChatGPT or Gemini together with [instruction.md](instruction.md), with web search turned on. The model researches each one, drops the small ones, and returns a JSON file. Drop that file on the Import tab, check the rows, and add them.

instruction.md can be downloaded from the top bar on every page of the site.

**2. Scrapers.** A GitHub Action runs every six hours, reads the open hackathons on Devpost, Unstop, Devfolio and MLH (and Kaggle, if you add its key), and keeps only the ones whose organiser or name matches [data/brands.json](data/brands.json). Edit that file to change who counts.

## Where the data lives

| What | Where |
| --- | --- |
| The shared database | `data/hackathons.json` in this repo |
| Imports you added in the browser | That browser's local storage, until you commit them |
| Your pass | That browser's local storage, with a download to move it |

GitHub Pages has no server, so an import can't write to the repo by itself. After importing, open the Import tab, press **Download the database**, and replace `data/hackathons.json` with the file. Commit it and every device sees it. The scrapers never overwrite an entry that came from an import.

## Files

```
index.html               the page
assets/css/              tokens.css holds every colour and font
assets/js/schema.js      the "hackhub/1" format, used by the site and the scrapers
assets/js/views/         database, import, pass, calendar
instruction.md           the brief for the LLM
data/hackathons.json     the database
data/brands.json         who counts as a real backer
scripts/scrape.mjs       the scraper (node scripts/scrape.mjs --dry-run to preview)
```

This repo was rebuilt from scratch in December 2026. The old Next.js version lives in the git history.

## Running it locally

Any static server works, for example:

```
python -m http.server 8000
```

then open http://localhost:8000. Opening `index.html` straight from disk won't load the data, because browsers block `fetch` on `file://`.

## Not built yet

- Accounts. The pass is per browser for now; its code is meant to carry over once logins exist.
- DoraHacks. Its API answers automated requests with a human check, so it is left out.
- Kaggle runs only once a `KAGGLE_API_TOKEN` repo secret exists. Make the token on Kaggle under Settings, API Tokens, then add it in the repo under Settings, Secrets and variables, Actions.
- Deadline alerts by email or Telegram.
