// The database tab: every hackathon in one table, with search, filters and details.

import * as store from "../store.js";
import * as pass from "../pass.js";
import { esc, safeUrl, getParams, setParams, toast } from "../dom.js";

// Rough rates, only for sorting by prize across currencies. Never shown.
const TO_USD = { USD: 1, INR: 1 / 85, EUR: 1.08, GBP: 1.27, CAD: 0.73, AUD: 0.66, SGD: 0.74, JPY: 0.0067 };
const prizeUsd = (h) => (h.prize?.amount ? h.prize.amount * (TO_USD[h.prize.currency] ?? 1) : 0);

const STATUS_TEXT = { open: "Open", running: "Registration closed", upcoming: "Opens soon", ended: "Ended" };

const open = new Set();

function deadlineCell(h, now) {
  const d = h.registration_deadline || h.end_date;
  if (!d) return `<span class="muted">Not published</span>`;
  const left = store.daysBetween(now, d);
  let note = "";
  if (left < 0) note = "passed";
  else if (left === 0) note = "today";
  else if (left === 1) note = "tomorrow";
  else note = `in ${left} days`;
  const soon = left >= 0 && left <= 7;
  return `<span class="num">${esc(store.formatDate(d))}</span><span class="cell-note${soon ? " is-soon" : ""}">${note}</span>`;
}

function detailsRow(h, cols) {
  const facts = [
    ["Organiser", esc(h.organizer)],
    ["Backed by", esc(h.backers.join(", "))],
    ["Why it is here", esc(h.tier_reason)],
    ["Platform", h.platform ? esc(h.platform) : null],
    ["Where", h.location ? esc(h.location) : null],
    ["Registration closes", h.registration_deadline ? esc(store.formatDate(h.registration_deadline)) : null],
    ["Runs", h.start_date || h.end_date ? esc(store.formatRange(h.start_date, h.end_date)) : null],
    ["Prize", h.prize ? esc(h.prize.text || store.formatPrize(h.prize)) : null],
    ["Who can enter", h.eligibility ? esc(h.eligibility) : null],
    ["Team size", h.team_size ? esc([h.team_size.min, h.team_size.max].filter(Boolean).join(" to ")) : null],
    ["Themes", h.themes.length ? esc(h.themes.join(", ")) : null],
    ["Last checked", h.checked_at ? esc(store.formatDate(h.checked_at)) : null],
  ].filter(([, v]) => v);

  const sources = h.sources
    .map((s) => `<li><a href="${esc(safeUrl(s))}" target="_blank" rel="noopener noreferrer">${esc(new URL(safeUrl(s), location.href).hostname || s)}</a></li>`)
    .join("");

  return `
    <tr class="detail-row" id="detail-${esc(h.id)}">
      <td colspan="${cols}">
        <div class="detail">
          <div class="detail-main">
            ${h.summary ? `<p class="detail-summary">${esc(h.summary)}</p>` : ""}
            <dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
          </div>
          <div class="detail-side">
            <a class="button" href="${esc(safeUrl(h.url))}" target="_blank" rel="noopener noreferrer">Open the official page</a>
            ${sources ? `<p class="muted">Checked against</p><ul class="sources">${sources}</ul>` : ""}
            ${h.origin === "local" ? `<p class="muted">Imported in this browser only.</p>` : ""}
          </div>
        </div>
      </td>
    </tr>`;
}

export function renderDatabase(root, { rerender }) {
  const params = getParams();
  const q = params.get("q") || "";
  const tier = params.get("tier") || "";
  const mode = params.get("mode") || "";
  const show = params.get("show") || "current";
  const sort = params.get("sort") || "deadline";
  const now = store.today();

  const everything = store.all();
  const needle = q.trim().toLowerCase();

  let rows = everything.filter((h) => {
    if (tier && h.tier !== tier) return false;
    if (mode && h.mode !== mode) return false;
    if (show === "current" && store.status(h, now) === "ended") return false;
    if (needle) {
      const hay = [h.title, h.organizer, ...h.backers, ...h.themes, h.location, h.platform].join(" ").toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });

  const key = (h) => h.registration_deadline || h.end_date || h.start_date || "9999";
  if (sort === "prize") rows.sort((a, b) => prizeUsd(b) - prizeUsd(a));
  else if (sort === "name") rows.sort((a, b) => a.title.localeCompare(b.title));
  else rows.sort((a, b) => key(a).localeCompare(key(b)));

  const filtered = q || tier || mode || show !== "current";
  const cols = 7;
  const saved = new Set(pass.ids());
  const error = store.getLoadError();

  root.innerHTML = `
    <div class="view-head">
      <div>
        <h2>All hackathons</h2>
        <p>Open a row to see who backs it, why it made the cut and the pages it was checked against.</p>
      </div>
      <p class="count num" aria-live="polite">${rows.length} of ${everything.length} shown</p>
    </div>

    ${error ? `
      <div class="notice notice-error" role="alert">
        <h2>The site's data file did not load</h2>
        <p>${esc(error.message)}. Anything you imported in this browser still shows below.</p>
        <div class="actions"><button class="button button-quiet" type="button" data-action="retry">Try again</button></div>
      </div>` : ""}

    <form class="filters" role="search" data-filters>
      <label class="field field-grow">Search
        <input type="search" name="q" value="${esc(q)}" placeholder="Name, company, theme or city" autocomplete="off">
      </label>
      <label class="field">Tier
        <select name="tier">
          <option value="">All tiers</option>
          <option value="flagship"${tier === "flagship" ? " selected" : ""}>Flagship</option>
          <option value="major"${tier === "major" ? " selected" : ""}>Major</option>
        </select>
      </label>
      <label class="field">Format
        <select name="mode">
          <option value="">Any format</option>
          <option value="online"${mode === "online" ? " selected" : ""}>Online</option>
          <option value="in-person"${mode === "in-person" ? " selected" : ""}>In person</option>
          <option value="hybrid"${mode === "hybrid" ? " selected" : ""}>Hybrid</option>
        </select>
      </label>
      <label class="field">Show
        <select name="show">
          <option value="current"${show === "current" ? " selected" : ""}>Not ended yet</option>
          <option value="all"${show === "all" ? " selected" : ""}>Everything</option>
        </select>
      </label>
      <label class="field">Sort by
        <select name="sort">
          <option value="deadline"${sort === "deadline" ? " selected" : ""}>Deadline, soonest first</option>
          <option value="prize"${sort === "prize" ? " selected" : ""}>Prize, largest first</option>
          <option value="name"${sort === "name" ? " selected" : ""}>Name</option>
        </select>
      </label>
    </form>

    ${!everything.length && !error ? `
      <div class="notice">
        <h2>The database is empty</h2>
        <p>Give instruction.md to an LLM along with the hackathons you collected, then drop the file it returns on the Import tab. The scrapers also fill this in every few hours once they run.</p>
        <div class="actions">
          <a class="button" href="#/import">Import a file</a>
          <a class="button button-quiet" href="instruction.md" download="instruction.md">Get instruction.md</a>
        </div>
      </div>` : ""}

    ${everything.length && !rows.length ? `
      <div class="notice">
        <h2>Nothing matches these filters</h2>
        <p>${show === "current" ? "Ended hackathons are hidden. " : ""}Try a shorter search or another tier.</p>
        <div class="actions"><button class="button button-quiet" type="button" data-action="clear">Clear filters</button></div>
      </div>` : ""}

    ${rows.length ? `
      <div class="table-wrap">
        <table class="db">
          <thead>
            <tr>
              <th scope="col">Hackathon</th>
              <th scope="col">Tier</th>
              <th scope="col">Register by</th>
              <th scope="col">Runs</th>
              <th scope="col" class="right">Prize</th>
              <th scope="col">Format</th>
              <th scope="col"><span class="visually-hidden">Pass</span></th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((h) => {
              const st = store.status(h, now);
              const expanded = open.has(h.id);
              return `
              <tr class="row${st === "ended" ? " is-ended" : ""}" data-id="${esc(h.id)}">
                <th scope="row">
                  <button class="row-toggle" type="button" aria-expanded="${expanded}" aria-controls="detail-${esc(h.id)}" data-toggle="${esc(h.id)}">
                    <span class="row-title">${esc(h.title)}</span>
                    <span class="cell-note">${esc(h.organizer)}${st !== "open" ? `, ${STATUS_TEXT[st].toLowerCase()}` : ""}</span>
                  </button>
                </th>
                <td data-label="Tier"><span class="tag tag-${esc(h.tier)}">${h.tier === "flagship" ? "Flagship" : "Major"}</span></td>
                <td data-label="Register by">${deadlineCell(h, now)}</td>
                <td data-label="Runs" class="num">${esc(store.formatRange(h.start_date, h.end_date))}</td>
                <td data-label="Prize" class="right num">${h.prize ? esc(store.formatPrize(h.prize)) : `<span class="muted">None listed</span>`}</td>
                <td data-label="Format">${esc(h.mode === "in-person" ? "In person" : h.mode[0].toUpperCase() + h.mode.slice(1))}${h.mode !== "online" && h.location ? `<span class="cell-note">${esc(h.location)}</span>` : ""}</td>
                <td class="right"><button class="button button-quiet button-small pass-toggle" type="button" data-pass="${esc(h.id)}" aria-pressed="${saved.has(h.id)}" aria-label="${saved.has(h.id) ? "Remove" : "Add"} ${esc(h.title)} ${saved.has(h.id) ? "from" : "to"} your pass">${saved.has(h.id) ? "On your pass" : "Add to pass"}</button></td>
              </tr>
              ${expanded ? detailsRow(h, cols) : ""}`;
            }).join("")}
          </tbody>
        </table>
      </div>` : ""}
  `;

  const form = root.querySelector("[data-filters]");
  form.addEventListener("submit", (e) => e.preventDefault());
  const apply = () => {
    const next = new URLSearchParams();
    const data = new FormData(form);
    for (const [k, v] of data) {
      const defaults = { show: "current", sort: "deadline" };
      if (v && v !== defaults[k]) next.set(k, v);
    }
    setParams(next);
    const caret = form.q.selectionStart;
    const typing = document.activeElement === form.q;
    rerender();
    if (typing) {
      const input = root.querySelector('input[name="q"]');
      input.focus();
      input.setSelectionRange(caret, caret);
    }
  };
  form.addEventListener("change", apply);
  let t;
  form.q.addEventListener("input", () => {
    clearTimeout(t);
    t = setTimeout(apply, 180);
  });

  // One handler per render: main is reused across renders, so assign instead of adding.
  root.onchange = null;
  root.onclick = (e) => {
    const passId = e.target.closest("[data-pass]")?.dataset.pass;
    if (passId) {
      const added = pass.toggle(passId);
      toast(added ? "Added to your pass. It shows on the calendar now." : "Removed from your pass.");
      rerender();
      root.querySelector(`[data-pass="${CSS.escape(passId)}"]`)?.focus();
      return;
    }
    const toggle = e.target.closest("[data-toggle]");
    if (toggle) {
      const id = toggle.dataset.toggle;
      if (open.has(id)) open.delete(id);
      else open.add(id);
      rerender();
      root.querySelector(`[data-toggle="${CSS.escape(id)}"]`)?.focus();
      return;
    }
    const action = e.target.closest("[data-action]")?.dataset.action;
    if (action === "clear") {
      setParams(new URLSearchParams());
      rerender();
    } else if (action === "retry") {
      store.load().then(rerender);
    }
  };
}
