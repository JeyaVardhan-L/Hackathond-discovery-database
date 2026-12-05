import { format } from "date-fns";
import { readHackathons } from "@/lib/db";
import { HackVaultApp } from "@/components/HackVaultApp";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const initialHackathons = await readHackathons();
  const initialMonthIso = format(new Date(), "yyyy-MM-01");
  return (
    <HackVaultApp
      initialHackathons={initialHackathons}
      initialMonthIso={initialMonthIso}
    />
  );
}
