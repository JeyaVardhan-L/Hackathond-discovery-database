# HackVault

Save hackathons you come across while scrolling. Give HackVault a screenshot, a link, a pasted post or just a name. It finds the official page, reads the real dates and puts them on your calendar. It runs on free tiers, with no paid service anywhere.

## What it does

- **Capture from anywhere**
  - **Browser:** `Ctrl+V` a screenshot, link or text anywhere in the app, or use the input bar.
  - **Android:** use Share → HackVault. The app is an installable PWA with a share target.
  - **Telegram:** forward a post or screenshot to your bot.
  - **iPhone:** use an iOS Shortcut (see below).
- **Researches for you.** Every capture goes to the **Inbox**, where it is processed in the background:
  1. **Read the post.** In-browser OCR runs first. A vision model is used only when needed.
  2. **Find the official page.** HackVault checks Devpost's public API first, then free web search. If several pages fit, it asks you to pick.
  3. **Read the page.** It uses platform APIs, JSON-LD and the sections of the page that mention dates.
  4. **Merge into one record.** A free AI model combines everything into one record.
  5. **Check the result in code.** Each date needs a verbatim quote from the source and gets a high, medium or low confidence. Invalid dates are dropped. Links that appear in no source are dropped. Duplicates are found and can be merged.
- **You stay in control.** Nothing is saved until you press **Review → Save**. Low-confidence dates are flagged.
- **Timetable**
  - Month calendar, and an **Agenda** grouped as Missed, Today, Next 7 days and Later.
  - Filters and a warning when hackathons you've joined overlap.
- **Track your progress.** Each hackathon has a status: Interested → Registered → Team formed → Building → Submitted → Result → Archived. It also has notes, team members, your project idea and a repo link.
- **Calendar subscription.** A private `.ics` link for Google, Apple or Outlook calendars. Deadlines come with reminders.
- **Reminders on Telegram.** Sent 3 days before, 1 day before, and on the day.
- **Change watch.** HackVault re-reads official pages every day. If dates move, you approve or ignore the new ones. It never overwrites your data silently.
- **Discover.** A feed of open hackathons from Devpost and MLH. One click sends one to your Inbox.
- **Settings.** Shows which free providers are set up, today's usage against each free limit, and cooldowns.

## The $0 stack

| Need | Free option | Notes |
|---|---|---|
| AI (text) | Groq, Cerebras, Gemini, Mistral, OpenRouter `:free`, GitHub Models, Cloudflare Workers AI, NVIDIA NIM | Used as a waterfall; per-key daily quotas, cooldowns on 429/402, multi-key rotation |
| AI (screenshots) | Gemini, Mistral, OpenRouter, GitHub Models, NVIDIA | Browser OCR (tesseract.js) runs first, so a cheap text model is often enough |
| Search | Devpost API (no key), Tavily, Exa, Jina, Serper, Brave, SearXNG | Waterfall as well |
| Hosting | Vercel Hobby | or any Node host / your own computer |
| Database | Supabase or Neon free Postgres | Not needed locally: data is kept in files |
| Scheduler | GitHub Actions (every 30 min), Vercel Cron (daily), or built-in when self-hosting | |
| Notifications | Telegram bot, `.ics` calendar alarms | |

HackVault identifies itself honestly when it fetches pages (`User-Agent: HackVault/1.0 …`). When a site refuses automated access, HackVault does not try to get around it. It uses that platform's public API, or asks you for the details.

## Run it on your computer

```bash
npm install
cp .env.local.example .env.local   # add at least one free AI key, e.g. GEMINI_API_KEY or GROQ_API_KEY
npm run dev                         # http://localhost:3000
```

Locally, the app needs no database and no password. Background jobs run inside the app. Data is stored in `data/` and `public/uploads/`.

For a production build use `npm run build`, then `npm start`.

## Put it online for free (Vercel + Supabase/Neon)

1. Create a free Postgres database on [Supabase](https://supabase.com) or [Neon](https://neon.tech) and copy its connection string. HackVault creates its tables itself.
2. Import this repo on [Vercel](https://vercel.com) and set these environment variables:
   - `DATABASE_URL`: the connection string.
   - `APP_PASSWORD`: your sign-in password.
   - `AUTH_SECRET` and `CRON_SECRET`: two long random strings.
   - `APP_URL`: your app's address, e.g. `https://your-app.vercel.app`.
   - Your AI and search keys (see `.env.local.example`).
3. Background jobs:
   - `vercel.json` runs `/api/cron` daily. That's the Hobby-plan limit.
   - For runs every 30 minutes, add the repository secrets `APP_URL` and `CRON_SECRET` on GitHub. The workflow in `.github/workflows/cron.yml` then calls the app.
4. Open the app on your phone and use **Add to Home Screen**. On Android, HackVault then appears in the share menu.

### Telegram bot (optional)

1. Message [@BotFather](https://t.me/BotFather) and send `/newbot`. Set the token it gives you as `TELEGRAM_BOT_TOKEN`.
2. Send `/start` to your bot. It replies with your chat id. Set that as `TELEGRAM_CHAT_ID`. The bot ignores everyone else.
3. Pick a mode:
   - **Online:** set `TELEGRAM_WEBHOOK_SECRET`, then press **Settings → Register webhook**.
   - **Locally:** leave it empty and the app polls Telegram.
4. Forward posts, links or screenshots to the bot. `/upcoming` lists the next 7 days. Reminders arrive in the same chat.

### Calendar subscription

**Settings → Calendar subscription** shows your private feed URL. Add it in Google Calendar under *Other calendars → From URL*, or the equivalent in Apple Calendar or Outlook.

### iOS Shortcut (share sheet on iPhone)

Create a shortcut that appears in the Share Sheet and accepts Images, URLs and Text. Give it one action: **Get Contents of URL**, set up as follows.

- **URL:** `https://<your-app>/api/capture`
- **Method:** POST
- **Header:** `Authorization: Bearer <APP_TOKEN>`
- **Request body:** Form
  - `images`: the Shortcut Input (when it's an image)
  - `text`: the Shortcut Input (when it's text or a URL)

The item lands in your Inbox.

## API

| Route | Purpose |
|---|---|
| `POST /api/capture` | Add a screenshot, link, text or name. Accepts JSON or multipart. |
| `GET /api/capture` | List the Inbox. |
| `PATCH /api/capture/:id` | `choose` / `retry` / `dismiss` / `accept` (with an optional `mergeIntoId`). |
| `GET, POST /api/hackathons` | List or create hackathons. |
| `PATCH, DELETE /api/hackathons/:id` | Edit or delete a hackathon. Edits include status, notes, team, and `pendingChangeAction`. |
| `GET /api/calendar.ics?token=` | Calendar feed. |
| `GET, POST /api/discover` | The Discover feed, and sending an item to the Inbox. |
| `GET /api/cron?jobs=` | Background jobs. Requires `Bearer CRON_SECRET`. |
| `POST /api/telegram` | Telegram webhook. Checked with the secret header. |
| `GET /api/settings` | Provider status and quota. |
| `POST /api/extract` | One-shot extraction, used by the Scan Screenshot dialog. |

## Development

```bash
npm test           # unit + integration tests (fake AI/search/Telegram servers, PGlite for Postgres)
npm run typecheck
npm run lint
node --import tsx tests/live-research.ts   # optional live check against Devpost/MLH
```

## Limits

- Images must be PNG, JPEG or WebP, up to 8 MB each and 10 per capture. The browser shrinks them to about 1600 px before upload.
- Free AI tiers have daily limits. When every provider is resting, captures wait and retry automatically.
