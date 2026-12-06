import { Suspense } from "react";
import { Terminal } from "lucide-react";
import { safeNextPath } from "@/lib/auth";

export const metadata = { title: "Sign in · HackVault" };

type SearchParams = Promise<{ next?: string; error?: string }>;

export default function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense>
      <LoginForm searchParams={searchParams} />
    </Suspense>
  );
}

async function LoginForm({ searchParams }: { searchParams: SearchParams }) {
  const { next, error } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#FFFDF7] p-4">
      <form
        method="post"
        action="/api/login"
        className="w-full max-w-sm border-[3px] border-black bg-white p-6 shadow-[6px_6px_0px_#000]"
      >
        <div className="mb-5 flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center border-2 border-black bg-[#FFDE00]">
            <Terminal className="h-5 w-5 stroke-[2.5]" />
          </div>
          <h1 className="text-xl font-bold">HACKVAULT</h1>
        </div>
        <input type="hidden" name="next" value={safeNextPath(next)} />
        <label className="block">
          <span className="font-mono text-xs font-bold uppercase">Password</span>
          <input
            type="password"
            name="password"
            required
            autoFocus
            autoComplete="current-password"
            className="mt-1 w-full border-2 border-black px-3 py-2 font-mono text-sm outline-none focus:bg-[#FFFDF7]"
          />
        </label>
        {error && (
          <p className="mt-2 font-mono text-xs font-bold text-red-600">
            {error === "wait" ? "Too many tries. Wait a few minutes." : "Wrong password."}
          </p>
        )}
        <button type="submit" className="nb-btn mt-4 w-full bg-[#FFDE00] px-4 py-2.5 text-sm font-bold uppercase">
          Sign in
        </button>
      </form>
    </main>
  );
}
