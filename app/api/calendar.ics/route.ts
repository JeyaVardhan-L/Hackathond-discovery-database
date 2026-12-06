import { NextRequest, NextResponse } from "next/server";
import { verifyIcsToken } from "@/lib/auth";
import { readHackathons } from "@/lib/db";
import { buildCalendar } from "@/lib/ics";

/**
 * Subscribe from Google Calendar / Apple Calendar / Outlook:
 *   https://<your-app>/api/calendar.ics?token=<shown in Settings>
 */
export async function GET(req: NextRequest) {
  if (!verifyIcsToken(req.nextUrl.searchParams.get("token"))) {
    return NextResponse.json({ error: "Invalid calendar token" }, { status: 401 });
  }
  const body = buildCalendar(await readHackathons(), { baseUrl: req.nextUrl.origin });
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="hackvault.ics"',
      "Cache-Control": "private, max-age=300",
    },
  });
}
