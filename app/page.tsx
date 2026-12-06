import { Suspense } from "react";
import { connection } from "next/server";
import { format } from "date-fns";
import { readHackathons } from "@/lib/db";
import { listInboxCaptures } from "@/lib/pipeline/captures";
import { HackVaultApp } from "@/components/HackVaultApp";

async function HackVaultLoader() {
  await connection();
  const [initialHackathons, initialCaptures] = await Promise.all([readHackathons(), listInboxCaptures()]);
  const initialMonthIso = format(new Date(), "yyyy-MM-01");
  return (
    <HackVaultApp
      initialHackathons={initialHackathons}
      initialCaptures={initialCaptures}
      initialMonthIso={initialMonthIso}
    />
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen w-screen items-center justify-center bg-[#FFFDF7] font-mono text-sm font-bold">
          LOADING HACKVAULT...
        </div>
      }
    >
      <HackVaultLoader />
    </Suspense>
  );
}
