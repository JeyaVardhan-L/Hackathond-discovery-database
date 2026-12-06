import { NextRequest, NextResponse } from "next/server";
import { checkPassword, createSessionValue, safeNextPath, SESSION_COOKIE, SESSION_DAYS } from "@/lib/auth";

// Slow down password guessing (per server instance).
const failures = new Map<string, { count: number; until: number }>();

function clientKey(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
}

export async function POST(req: NextRequest) {
  const key = clientKey(req);
  const f = failures.get(key);
  if (f && f.until > Date.now()) {
    return NextResponse.redirect(new URL("/login?error=wait", req.url), 303);
  }

  const form = await req.formData();
  const password = typeof form.get("password") === "string" ? (form.get("password") as string) : "";
  const next = safeNextPath(typeof form.get("next") === "string" ? (form.get("next") as string) : "/");

  if (!checkPassword(password)) {
    const count = (f?.count ?? 0) + 1;
    // After 5 misses, lock for 1, 2, 4 ... minutes (max 1 hour).
    const lockMs = count >= 5 ? Math.min(60, 2 ** (count - 5)) * 60_000 : 0;
    failures.set(key, { count, until: Date.now() + lockMs });
    const url = new URL("/login", req.url);
    url.searchParams.set("error", "1");
    url.searchParams.set("next", next);
    return NextResponse.redirect(url, 303);
  }

  failures.delete(key);
  const res = NextResponse.redirect(new URL(next, req.url), 303);
  res.cookies.set(SESSION_COOKIE, createSessionValue(), {
    httpOnly: true,
    sameSite: "lax",
    secure: req.nextUrl.protocol === "https:",
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
  return res;
}

/** Sign out. */
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
