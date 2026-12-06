# HackVault — Neobrutalist Hackathon Tracker

A local-first Next.js (App Router, TypeScript) app. Paste or drop a screenshot of a hackathon post. HackVault reads it with a vision AI model, searches the web for the official page, and fills in dates, links and details for your calendar. Everything is stored on your own disk.

## Features

- **Screenshot scanner (`/api/extract`)**: drag-and-drop, the file picker, or `Ctrl+V` / `⌘V` anywhere on the page. One or many screenshots of the same hackathon. The extraction runs in three passes:
  1. **Vision pass:** reads the title, organizer and any visible URLs.
  2. **Web research:** searches with Tavily if you have a key, otherwise DuckDuckGo. It then fetches the top 3 pages as text through [Jina Reader](https://jina.ai/reader).
  3. **Synthesis pass:** combines the screenshots and the research into one validated JSON record.
- **AI providers:** Google Gemini or NVIDIA NIM. Both have free tiers.
- **Interactive monthly calendar**: colour-coded event pills (`Registration`, `Hackathon`, `Submission`, `Milestone`) with multi-day spans.
- **Draggable floating windows**: open several hackathons at once, view saved screenshots and the milestone timeline, and edit or delete entries.
- **Local disk persistence**: data lives in `data/hackathons.json` and screenshots in `public/uploads/`. Writes are atomic and serialised, so concurrent saves can't corrupt or lose data. The app starts empty.

## Tech Stack

- **Framework**: Next.js (App Router, TypeScript)
- **Styling**: Tailwind CSS
- **AI**: `@google/genai` (Gemini) or the NVIDIA NIM OpenAI-compatible API, validated with `zod`
- **UI & Motion**: `framer-motion`, `lucide-react`, `date-fns`

## Setup & Local Run

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Add at least one AI key**
   ```bash
   cp .env.local.example .env.local
   ```
   In `.env.local`, set `GEMINI_API_KEY` (free at https://aistudio.google.com/apikey) **or** `NVIDIA_API_KEY` (free at https://build.nvidia.com).
   - If you leave `AI_PROVIDER` empty, the app picks whichever key is set.
   - `TAVILY_API_KEY` is optional. It gives more reliable web search.
   - Restart the dev server after changing `.env.local`.

3. **Start the dev server**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

## Limits

- Images must be PNG, JPEG or WebP. The limits are 8 MB per image and 10 images per request.
- Link URLs must be `http(s)`. Anything else is dropped.
- Each AI call times out after 45 s.

## Scripts

- `npm run dev` — Start local development server
- `npm run lint` — Run ESLint checks
- `npm run build` — Build for production
- `npm run start` — Start production server
