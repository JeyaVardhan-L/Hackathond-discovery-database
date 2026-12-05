import fs from "fs/promises";
import path from "path";
import { addDays, format, startOfMonth, addMonths } from "date-fns";
import type { Hackathon } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "hackathons.json");
const UPLOADS_DIR = path.join(process.cwd(), "public", "uploads");

async function ensureDirs(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
}

function createSeedHackathons(): Hackathon[] {
  const now = new Date();
  const thisMonthStart = startOfMonth(now);
  const nextMonthStart = startOfMonth(addMonths(now, 1));

  const fmt = (d: Date) => format(d, "yyyy-MM-dd");
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  return [
    {
      id: "seed-hack-1",
      title: "NeoBrutal AI Buildathon",
      organizer: "OpenBuild Collective",
      summary:
        "48-hour global AI engineering sprint focused on local-first developer tools, multimodal agents, and creative web interfaces.",
      mode: "Online",
      prizePool: "$25,000 + Cloud Credits",
      teamSize: "1-4 members",
      color: "#FFDE00",
      links: [
        { label: "Website", url: "https://example.com/neobrutal-ai" },
        { label: "Discord", url: "https://discord.com" },
        { label: "Devpost", url: "https://devpost.com" },
      ],
      events: [
        {
          id: "seed-1-e1",
          label: "Early Bird Registration Closes",
          startDate: fmt(addDays(today, 3)),
          type: "registration_deadline",
        },
        {
          id: "seed-1-e2",
          label: "Main Hackathon Weekend",
          startDate: fmt(addDays(today, 7)),
          endDate: fmt(addDays(today, 9)),
          type: "hackathon_date",
        },
        {
          id: "seed-1-e3",
          label: "Final Project & Video Submission",
          startDate: fmt(addDays(today, 9)),
          type: "submission",
        },
        {
          id: "seed-1-e4",
          label: "Winners Demo Day",
          startDate: fmt(addDays(today, 14)),
          type: "other",
        },
      ],
      createdAt: new Date(now.getTime() - 86400000 * 3).toISOString(),
    },
    {
      id: "seed-hack-2",
      title: "ETH & Systems Zero-Knowledge Jam",
      organizer: "ZK Foundry Labs",
      summary:
        "In-person & hybrid cryptography and distributed systems hackathon building verifiable compute and privacy-preserving apps.",
      mode: "Hybrid",
      prizePool: "$50,000",
      teamSize: "2-5 members",
      color: "#4ECDC4",
      links: [
        { label: "Register", url: "https://example.com/zk-jam" },
        { label: "Docs", url: "https://example.com/zk-docs" },
      ],
      events: [
        {
          id: "seed-2-e1",
          label: "Team Formation Mixer",
          startDate: fmt(addDays(thisMonthStart, 18)),
          type: "other",
        },
        {
          id: "seed-2-e2",
          label: "Application Deadline",
          startDate: fmt(addDays(thisMonthStart, 21)),
          type: "registration_deadline",
        },
        {
          id: "seed-2-e3",
          label: "Hacking Sprint",
          startDate: fmt(addDays(nextMonthStart, 2)),
          endDate: fmt(addDays(nextMonthStart, 4)),
          type: "hackathon_date",
        },
        {
          id: "seed-2-e4",
          label: "Code Freeze & Judging",
          startDate: fmt(addDays(nextMonthStart, 4)),
          type: "submission",
        },
      ],
      createdAt: new Date(now.getTime() - 86400000 * 2).toISOString(),
    },
    {
      id: "seed-hack-3",
      title: "Climate Hardware & IoT Hack",
      organizer: "GreenGrid University",
      summary:
        "Build low-power sensor networks, solar microgrid dashboards, and open climate monitoring hardware over one intense weekend.",
      mode: "Offline",
      prizePool: "$12,000 + Hardware Kits",
      teamSize: "2-4 members",
      color: "#C4B5FD",
      links: [
        { label: "Portal", url: "https://example.com/climate-hack" },
        { label: "Rules", url: "https://example.com/climate-rules" },
      ],
      events: [
        {
          id: "seed-3-e1",
          label: "Registration Cutoff",
          startDate: fmt(addDays(nextMonthStart, 8)),
          type: "registration_deadline",
        },
        {
          id: "seed-3-e2",
          label: "On-Site Build Weekend",
          startDate: fmt(addDays(nextMonthStart, 15)),
          endDate: fmt(addDays(nextMonthStart, 17)),
          type: "hackathon_date",
        },
        {
          id: "seed-3-e3",
          label: "Hardware Pitch & Demo",
          startDate: fmt(addDays(nextMonthStart, 17)),
          type: "submission",
        },
      ],
      createdAt: new Date(now.getTime() - 86400000).toISOString(),
    },
  ];
}

export async function readHackathons(): Promise<Hackathon[]> {
  await ensureDirs();
  try {
    const raw = await fs.readFile(DATA_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed as Hackathon[];
    }
    return [];
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT") {
      const seed = createSeedHackathons();
      await writeHackathons(seed);
      return seed;
    }
    throw err;
  }
}

export async function writeHackathons(hackathons: Hackathon[]): Promise<void> {
  await ensureDirs();
  await fs.writeFile(DATA_FILE, JSON.stringify(hackathons, null, 2), "utf-8");
}

export async function saveScreenshotFromDataUrl(
  filenameBase: string,
  dataUrl: string
): Promise<string | undefined> {
  await ensureDirs();
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return undefined;

  const mime = match[1].toLowerCase();
  const base64Data = match[2];

  let ext = "png";
  if (mime.includes("jpeg") || mime.includes("jpg")) ext = "jpg";
  else if (mime.includes("webp")) ext = "webp";
  else if (mime.includes("gif")) ext = "gif";

  const filename = `${filenameBase}.${ext}`;
  const filePath = path.join(UPLOADS_DIR, filename);
  const buffer = Buffer.from(base64Data, "base64");
  await fs.writeFile(filePath, buffer);
  return `/uploads/${filename}`;
}

export async function saveMultipleScreenshotsFromDataUrls(
  id: string,
  dataUrls: string[],
  startIndex = 0
): Promise<string[]> {
  const saved: string[] = [];
  for (let i = 0; i < dataUrls.length; i++) {
    const url = await saveScreenshotFromDataUrl(
      `${id}-${startIndex + i}`,
      dataUrls[i]
    );
    if (url) saved.push(url);
  }
  return saved;
}

export async function saveScreenshotBuffer(
  filenameBase: string,
  buffer: Buffer,
  mimeType: string
): Promise<string> {
  await ensureDirs();
  let ext = "png";
  const mime = mimeType.toLowerCase();
  if (mime.includes("jpeg") || mime.includes("jpg")) ext = "jpg";
  else if (mime.includes("webp")) ext = "webp";
  else if (mime.includes("gif")) ext = "gif";

  const filename = `${filenameBase}.${ext}`;
  const filePath = path.join(UPLOADS_DIR, filename);
  await fs.writeFile(filePath, buffer);
  return `/uploads/${filename}`;
}

export async function deleteScreenshotFile(
  screenshotUrl?: string
): Promise<void> {
  if (!screenshotUrl || !screenshotUrl.startsWith("/uploads/")) return;
  const filename = path.basename(screenshotUrl);
  const filePath = path.join(UPLOADS_DIR, filename);
  try {
    await fs.unlink(filePath);
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
      console.error("Failed to delete screenshot:", err);
    }
  }
}

export async function deleteScreenshotFiles(
  urls: (string | undefined)[]
): Promise<void> {
  const unique = Array.from(new Set(urls.filter((u): u is string => Boolean(u))));
  await Promise.all(unique.map((u) => deleteScreenshotFile(u)));
}
