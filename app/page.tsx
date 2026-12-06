import { Suspense } from "react";
import { connection } from "next/server";
import { format } from "date-fns";
import { readHackathons } from "@/lib/db";
import { listInboxCaptures } from "@/lib/pipeline/captures";
import { HackVaultApp } from "@/components/HackVaultApp";

type SearchParams = Promise<{ view?: string; shared?: string }>;

async function HackVaultLoader({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const { view, shared } = await searchParams;
  const [initialHackathons, initialCaptures] = await Promise.all([readHackathons(), listInboxCaptures()]);
  const initialMonthIso = format(new Date(), "yyyy-MM-01");
  return (
    <HackVaultApp
      initialHackathons={initialHackathons}
      initialCaptures={initialCaptures}
      initialView={view === "inbox" || view === "agenda" || view === "discover" ? view : "calendar"}
      initialToast={shared === "1" ? "Shared to Inbox — researching now" : shared === "0" ? "Could not read what was shared" : null}
      initialMonthIso={initialMonthIso}
    />
  );
}

export default function HomePage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen w-screen items-center justify-center bg-[#FFFDF7] font-mono text-sm font-bold">
          LOADING HACKVAULT...
        </div>
      }
    >
      <HackVaultLoader searchParams={searchParams} />
    </Suspense>
  );
}
