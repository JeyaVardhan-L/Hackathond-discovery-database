import { NextRequest, NextResponse } from "next/server";
import { listDiscovered, refreshDiscover } from "@/lib/discover";
import { intake } from "@/lib/pipeline/intake";
import { getStore } from "@/lib/store";
import type { DiscoveredHackathon } from "@/lib/types";

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  // First visit (or ?refresh=1): fill the feed now instead of waiting for the cron.
  const force = req.nextUrl.searchParams.get("refresh") === "1";
  const items = await listDiscovered();
  let errors: string[] = [];
  if (force || items.length === 0) {
    const r = await refreshDiscover({ force, minHours: 1 });
    errors = r.errors;
    return NextResponse.json({ items: await listDiscovered(), errors });
  }
  return NextResponse.json({ items, errors });
}

/** { id } → send a discovered hackathon to the Inbox for full research. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const id = typeof body?.id === "string" ? body.id : null;
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  const store = await getStore();
  const item = await store.get<DiscoveredHackathon>("discovered", id);
  if (!item) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (item.captureId) return NextResponse.json({ item });
  const capture = await intake({ url: item.url, text: item.title, source: "discover" });
  const updated = await store.update<DiscoveredHackathon>("discovered", id, (cur) => (cur ? { ...cur, captureId: capture.id } : null));
  return NextResponse.json({ item: updated, capture });
}
