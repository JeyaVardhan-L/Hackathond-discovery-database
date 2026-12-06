import { NextResponse, type NextRequest } from "next/server";
import { authConfigured, isPublicPath, SESSION_COOKIE, verifyBearer, verifySessionValue } from "./lib/auth";

/**
 * Keeps a deployed HackVault private. With no APP_PASSWORD / APP_TOKEN set
 * (running on your own computer) everything stays open.
 */
export function proxy(req: NextRequest) {
  if (!authConfigured()) return NextResponse.next();
  const { pathname, search } = req.nextUrl;
  if (isPublicPath(pathname)) return NextResponse.next();

  if (verifySessionValue(req.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  if (verifyBearer(req.headers.get("authorization"))) return NextResponse.next();

  if (pathname.startsWith("/api/") || req.method !== "GET") {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  const login = new URL("/login", req.url);
  login.searchParams.set("next", pathname + search);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
