import { readHackathons } from "@/lib/db";
import { HackVaultApp } from "@/components/HackVaultApp";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const initialHackathons = await readHackathons();
  return <HackVaultApp initialHackathons={initialHackathons} />;
}
