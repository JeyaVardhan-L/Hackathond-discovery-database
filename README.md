# HackHub

A hackathon list that only keeps events run or backed by companies, universities and names people recognise. Save the ones you want to enter and see their dates on a calendar.

**[Open the site](https://jeyavardhan-l.github.io/Hackathond-discovery-database/)**

[![Checks](https://github.com/JeyaVardhan-L/Hackathond-discovery-database/actions/workflows/check.yml/badge.svg)](https://github.com/JeyaVardhan-L/Hackathond-discovery-database/actions/workflows/check.yml)
[![Refresh hackathons](https://github.com/JeyaVardhan-L/Hackathond-discovery-database/actions/workflows/scrape.yml/badge.svg)](https://github.com/JeyaVardhan-L/Hackathond-discovery-database/actions/workflows/scrape.yml)

![HackHub home page with a vinyl record on a mossy stump under a blue sky](docs/home-light.png)

| Dark theme | Phone |
| --- | --- |
| ![The same page at night, with stars](docs/home-dark.png) | <img src="docs/home-phone.png" alt="The home page on a phone" width="240"> |

![The database: a grid of record sleeves with search and filter buttons](docs/database.png)

## What it does

- Shows each hackathon as a record sleeve with its prize, format, organiser and days left. Tap one for the details and the official page.
- Searches, filters by format or tier in one tap, and sorts by deadline, prize or name.
- Saves hackathons to a pass, with a code and a file you can move to another device.
- Draws saved hackathons on a month calendar, with a list of what is coming up.
- Imports a JSON file written by an AI assistant from your own links and screenshots.
- Refreshes itself every six hours from Devpost, Unstop, Devfolio, MLH, Kaggle, Zindi and ETHGlobal.
- Shows what closes next, where listings come from and what gets in, below the home screen.
- Works on phones, including ones set to "Desktop site", and has a dark theme.

## How hackathons get in

### Scrapers

A GitHub Action reads the open listings on each platform and keeps the ones whose organiser or name matches [data/brands.json](data/brands.json). Edit that file to change who counts.

| Source | What it reads | Note |
| --- | --- | --- |
| Devpost | The JSON behind its listing page | Undocumented, so it can change |
| Unstop | The JSON behind its listing page | Mostly college events, so most are dropped |
| Devfolio | The search API its site uses | Rarely has a listing that passes the filter |
| MLH | The event data in its season page | Only well-known events are kept |
| Kaggle | The public API | Needs a `KAGGLE_API_TOKEN` repo secret |
| Zindi | The public competitions API | Only challenges whose title names a sponsor on the list |
| ETHGlobal | The event data in its events page | Blockchain hackathons |

To turn Kaggle on, create a token on Kaggle under Settings, API Tokens. Add it to the repo under Settings, Secrets and variables, Actions, with the name `KAGGLE_API_TOKEN`.

### Your own finds

1. Collect links, screenshots and posts.
2. Give them to Claude, ChatGPT or Gemini along with [instruction.md](instruction.md), with web search on.
3. Drop the JSON file it returns on the Import page, check the rows and add them.

Imports stay in your browser. To publish them, press **Download the database** on the Import page, replace `data/hackathons.json` with the file and commit it. The scrapers never overwrite an imported entry.

If a source errors or returns nothing, the run keeps what the others found and then fails, so GitHub tells you.

## Run it locally

There is nothing to build or install. Any static server works:

```
python -m http.server 8000
```

Then open http://localhost:8000. Opening `index.html` from disk does not load the data, because browsers block `fetch` on `file://`.

To preview what the scrapers would change, with Node 22 or newer:

```
node scripts/scrape.mjs --dry-run
```

To run the tests:

```
node --test tests/*.test.mjs
```

## Layout

```
index.html              the page
assets/css/             tokens.css holds every colour and font
assets/js/app.js        routing, theme, the two video scenes
assets/js/views/        database, calendar, pass, import
assets/js/schema.js     the "hackhub/1" format, shared by the site and the scrapers
assets/media/           the record loop and its still frames
data/hackathons.json    the database
data/brands.json        who counts as a backer
scripts/                the scraper, its sources and the brand filter
tests/                  dates, prizes, the brand filter and the data file
instruction.md          the brief for the AI assistant
```

Plain HTML, CSS and JavaScript, hosted on GitHub Pages.

## Limits

- No accounts. The pass and imports live in one browser.
- No reminders. You have to open the site to see a deadline.
- Scraped listings carry only what the platform publishes, so some have no prize or closing date.
- The filter matches names, so it can let in or miss an event. Check the official page before you enter.
- DoraHacks is left out, because its API asks automated requests to prove they are human.
- HackerEarth is left out, because its event feed does not say who runs each event.
- A scraped hackathon that gets cancelled stays listed until its end date passes.
- The footer video and the font load from other people's servers, so either can disappear.

## Next

1. Deadline reminders by Telegram or email.
2. Accounts, so the pass follows you across devices.
3. A calendar feed (.ics) for Google Calendar and phone calendars.
4. A page and a shareable link for each hackathon.
5. Tags for themes, location and who can enter.

## Licence

The code is under the [MIT licence](LICENSE). It does not cover the video clips and still frames in `assets/media/`, the footer video and poster, or the web font, which come from other people and keep whatever terms they have. Hackathon details belong to their organisers.
