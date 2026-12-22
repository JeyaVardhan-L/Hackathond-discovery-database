// Below the hero: what closes next, where the list comes from, what gets in and how to add your own.

import * as store from "../store.js";
import * as pass from "../pass.js";
import { esc, toast } from "../dom.js";
import { sleeve, showDetails } from "./database.js";

const SOURCES = [
  ["Devpost", "https://devpost.com/hackathons", "Open challenges from its listing page"],
  ["Unstop", "https://unstop.com/hackathons", "India, filtered hard for known names"],
  ["Devfolio", "https://devfolio.co/hackathons", "Hackathons from its search"],
  ["MLH", "https://mlh.io/events", "Well-known events from the season page"],
  ["Kaggle", "https://www.kaggle.com/competitions", "Machine learning competitions"],
];

// The names the filter looks for. Fetched once; the section reads fine without it.
let brands;
function loadBrands() {
  brands ??= fetch("data/brands.json").then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return brands;
}

export function renderHome(root, { rerender }) {
  const now = store.today();
  const saved = new Set(pass.ids());
  const open = store.all().filter((h) => store.status(h, now) !== "ended");
  const due = (h) => h.registration_deadline || h.end_date;
  const soon = open.filter((h) => due(h) && due(h) >= now).sort((a, b) => due(a).localeCompare(due(b))).slice(0, 4);
  const count = (name) => open.filter((h) => h.platform === name).length;

  root.innerHTML = `
    ${soon.length ? `
    <section class="home-part" aria-labelledby="soon-title">
      <div class="part-head">
        <h2 id="soon-title">Closing soon</h2>
        <a class="button button-quiet" href="#/database">See all ${open.length}</a>
      </div>
      <ol class="hk-list">${soon.map((h) => sleeve(h, saved.has(h.id), now)).join("")}</ol>
    </section>` : ""}

    <section class="home-part" aria-labelledby="sources-title">
      <div class="part-head">
        <div>
          <h2 id="sources-title">Where the list comes from</h2>
          <p>A script reads these every six hours.</p>
        </div>
      </div>
      <ul class="source-grid">
        ${SOURCES.map(([name, url, note]) => `
          <li><a href="${url}" target="_blank" rel="noopener noreferrer">
            <span class="source-name">${name}</span>
            <span class="source-note">${note}</span>
            <span class="source-count num">${count(name) ? `${count(name)} open now` : "None open now"}</span>
          </a></li>`).join("")}
      </ul>
    </section>

    <section class="home-part home-split" aria-labelledby="rule-title">
      <div>
        <h2 id="rule-title">What gets listed</h2>
        <p>Only hackathons run or backed by a company, university or event people recognise. Small college fests are left out.</p>
        <p class="muted">The names below are what the filter looks for. They are not partners of this site.</p>
        <a class="button button-quiet" href="data/brands.json">Full list of names</a>
      </div>
      <ul class="name-wall" data-names></ul>
    </section>

    <section class="home-part" aria-labelledby="add-title">
      <div class="part-head">
        <div>
          <h2 id="add-title">Found one we missed?</h2>
          <p>An AI assistant can turn your links and screenshots into a file this site reads.</p>
        </div>
      </div>
      <ol class="how">
        <li><h3>Collect</h3><p>Save the links, posts and screenshots you come across.</p></li>
        <li><h3>Convert</h3><p>Give them to Claude, ChatGPT or Gemini with instruction.md.</p></li>
        <li><h3>Import</h3><p>Drop the file on the Import page and check the rows.</p></li>
      </ol>
      <div class="part-actions">
        <a class="button" href="#/import">Import a file</a>
        <a class="button button-quiet" href="instruction.md" download="instruction.md">Get instruction.md</a>
      </div>
    </section>`;

  loadBrands().then((b) => {
    const wall = root.querySelector("[data-names]");
    if (!wall || !b?.flagship) return;
    const shown = b.flagship.slice(0, 24);
    const rest = b.flagship.length - shown.length;
    wall.innerHTML = shown.map((n) => `<li>${esc(n)}</li>`).join("") + (rest > 0 ? `<li class="muted num">${rest} more</li>` : "");
  });

  root.onchange = null;
  root.onclick = (e) => {
    const passId = e.target.closest("[data-pass]")?.dataset.pass;
    if (passId) {
      toast(pass.toggle(passId) ? "Saved to your pass." : "Removed from your pass.");
      rerender();
      root.querySelector(`[data-pass="${CSS.escape(passId)}"]`)?.focus({ preventScroll: true });
      return;
    }
    const card = e.target.closest("[data-open]");
    if (card) showDetails(card.dataset.open, rerender);
  };
}
