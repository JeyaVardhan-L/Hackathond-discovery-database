import { createHmac, timingSafeEqual } from "crypto";

/**
 * Single-user protection for a deployed HackVault.
 *
 * - APP_PASSWORD: sign in once in the browser (signed cookie, 60 days).
 * - APP_TOKEN: "Authorization: Bearer <token>" for scripts / iOS Shortcuts.
 * - Neither set: the app is open (fine on your own machine, not online).
 */

export const SESSION_COOKIE = "hv_session";
export const SESSION_DAYS = 60;

export function authConfigured(): boolean {
  return Boolean(process.env.APP_PASSWORD || process.env.APP_TOKEN);
}

function secret(): string {
  return process.env.AUTH_SECRET || process.env.APP_PASSWORD || process.env.APP_TOKEN || "";
}

function sign(value: string): string {
  return createHmac("sha256", secret()).update(value).digest("base64url");
}

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function checkPassword(input: string): boolean {
  const pw = process.env.APP_PASSWORD;
  return Boolean(pw) && safeEqual(input, pw!);
}

export function createSessionValue(now = Date.now()): string {
  const expires = now + SESSION_DAYS * 86_400_000;
  return `${expires}.${sign(`session:${expires}`)}`;
}

export function verifySessionValue(value: string | undefined, now = Date.now()): boolean {
  if (!value || !secret()) return false;
  const dot = value.indexOf(".");
  if (dot < 1) return false;
  const expires = Number(value.slice(0, dot));
  if (!Number.isFinite(expires) || expires < now) return false;
  return safeEqual(value.slice(dot + 1), sign(`session:${expires}`));
}

export function verifyBearer(header: string | null): boolean {
  const token = process.env.APP_TOKEN;
  if (!token || !header?.startsWith("Bearer ")) return false;
  return safeEqual(header.slice(7).trim(), token);
}

/**
 * Secret for the calendar feed URL (calendar apps cannot log in). ICS_TOKEN
 * if set, otherwise derived from the auth secret so it stays stable.
 */
export function icsToken(): string | null {
  if (process.env.ICS_TOKEN) return process.env.ICS_TOKEN;
  if (!secret()) return null;
  return sign("ics-feed").slice(0, 32);
}

export function verifyIcsToken(token: string | null): boolean {
  const expected = icsToken();
  if (!expected) return !authConfigured(); // open app → open feed
  return Boolean(token) && safeEqual(token!, expected);
}

/** For /api/cron: Vercel and the GitHub Action send "Bearer <CRON_SECRET>". */
export function verifyCron(header: string | null): boolean {
  const s = process.env.CRON_SECRET;
  if (!s) return !authConfigured();
  return Boolean(header?.startsWith("Bearer ")) && safeEqual(header!.slice(7).trim(), s);
}

/** Paths reachable without signing in (each checks its own secret if needed). */
export function isPublicPath(pathname: string): boolean {
  return (
    pathname === "/login" ||
    pathname === "/api/login" ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/sw.js" ||
    pathname.startsWith("/icon") ||
    pathname === "/apple-touch-icon.png" ||
    pathname === "/favicon.ico" ||
    pathname.startsWith("/_next/") ||
    pathname === "/api/telegram" ||
    pathname === "/api/cron" ||
    pathname === "/api/calendar.ics"
  );
}

/** Only allow redirects back into this app after login. */
export function safeNextPath(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  return next;
}
