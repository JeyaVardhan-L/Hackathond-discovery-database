import { NextRequest, NextResponse } from "next/server";
import { verifyCron } from "@/lib/auth";
import { JOB_NAMES, runJobs, type JobName } from "@/lib/jobs";

export const maxDuration = 60;

/**
 * Background jobs. Called by Vercel Cron, the GitHub Action in
 * .github/workflows/cron.yml, or by hand:
 *   curl -H "Authorization: Bearer $CRON_SECRET" https://<app>/api/cron?jobs=discover
 */
export async function GET(req: NextRequest) {
  if (!verifyCron(req.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const wanted = req.nextUrl.searchParams.get("jobs")?.split(",").filter((j): j is JobName => (JOB_NAMES as readonly string[]).includes(j));
  const report = await runJobs(wanted?.length ? wanted : JOB_NAMES);
  return NextResponse.json({ report });
}
