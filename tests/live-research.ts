// Manual live check (not part of npm test): node --import tsx tests/live-research.ts
import { gatherSource } from "../lib/research/sources";
import { webSearch } from "../lib/research/search";
import { resolveOfficialPage } from "../lib/research/resolve";
import os from "os";
process.chdir(os.tmpdir());
(async () => {
  const b = await gatherSource("https://codegeist2026.devpost.com/");
  console.log("pages:", b.pages.map((p) => `${p.finalUrl} (${p.text.length} chars, via ${p.via})`));
  console.log("structured:", b.structured.length);
  console.log(b.text.match(/Submissions[^\n]{0,120}/)?.[0] ?? b.text.slice(0, 400));
  const mlh = await gatherSource("https://www.mlh.com/seasons/2027/events");
  console.log("mlh structured:", mlh.structured.length, mlh.structured[0]);
  const s = await webSearch("Codegeist 2026 Atlassian hackathon");
  console.log("search:", s.provider, s.attempts, s.results.slice(0, 3).map((r) => r.url));
  const r = await resolveOfficialPage({ title: "Codegeist 2026", organizer: "Atlassian", year: 2026 });
  console.log("resolve best:", r.best?.url, r.best?.score, "candidates:", r.candidates.map((c) => `${c.host} ${c.score}`));
})();
