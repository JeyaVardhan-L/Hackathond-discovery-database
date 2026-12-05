# HackVault — Neobrutalist Hackathon Tracker

A local-first Next.js (App Router, TypeScript) web application that extracts hackathon details, deadlines, and links from uploaded or pasted screenshots using Google Gemini Vision (`gemini-2.5-flash`) and stores everything locally on disk.

## Features

- **Neobrutalist UI**: High-contrast `#FFFDF7` canvas, crisp black borders, hard offset shadows, Space Grotesk + Space Mono typography, and physical button press animations.
- **Screenshot Scanner (`/api/extract`)**: Drag-and-drop, file picker, or global `Ctrl+V` / `⌘V` clipboard paste anywhere on the page. Uses `@google/genai` (`gemini-2.5-flash`) with Zod schema validation to extract titles, organizers, modes, prize pools, links, and multi-day event dates.
- **Interactive Monthly Calendar**: 7-column grid with color-coded event pills (`Registration`, `Hackathon`, `Submission`, `Milestone`) supporting multi-day spans.
- **Draggable macOS-Style Floating Windows**: Open multiple hackathons simultaneously, drag by the title bar, click to focus (`z-index`), minimize/expand, view full-resolution saved screenshots, inspect the chronological milestone timeline diagram, and edit or delete entries.
- **100% Local Disk Persistence**: Stores metadata in `data/hackathons.json` (auto-seeded with 3 sample hackathons on first run) and screenshots in `public/uploads/`.

## Tech Stack

- **Framework**: Next.js (App Router, TypeScript)
- **Styling**: Tailwind CSS
- **AI Extraction**: `@google/genai` (`gemini-2.5-flash`) + `zod`
- **UI & Motion**: `framer-motion`, `lucide-react`, `date-fns`

## Setup & Local Run

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure Gemini API Key**:
   Copy `.env.local.example` to `.env.local` and add your Google Gemini API key:
   ```bash
   cp .env.local.example .env.local
   ```
   Edit `.env.local`:
   ```env
   GEMINI_API_KEY=your_actual_gemini_api_key
   ```

3. **Start the development server**:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.

## Scripts

- `npm run dev` — Start local development server
- `npm run lint` — Run ESLint checks
- `npm run build` — Build for production
- `npm run start` — Start production server
