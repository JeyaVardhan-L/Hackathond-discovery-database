// The database tab: every hackathon as a card, with search, filters and details opened in place.

import * as store from "../store.js";
import * as pass from "../pass.js";
import { esc, safeUrl, getParams, setParams, toast } from "../dom.js";

// Rough rates, only for sorting by prize across currencies. Never shown.
const TO_USD = { USD: 1, INR: 1 / 85, EUR: 1.08, GBP: 1.27, CAD: 0.73, AUD: 0.66, SGD: 0.74, JPY: 0.0067 };
const prizeUsd = (h) => (h.prize?.amount ? h.prize.amount * (TO_USD[h.prize.currency] ?? 1) : 0);


const open = new Set();
let moreFilters = false; // phones only: the four choices stay folded until asked for

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const modeText = (m) => (m === "in-person" ? "In person" : m[0].toUpperCase() + m.slice(1));

// The date that matters on a card: when registration closes, or failing that, when it starts.
const keyDate = (h) => (h.registration_deadline ? { date: h.registration_deadline, closes: true } : { date: h.start_date || h.end_date, closes: false });

function leftText(left, closes) {
  if (!closes) return left < 0 ? "Started" : left === 0 ? "Starts today" : left === 1 ? "Starts tomorrow" : `Starts in ${left} days`;
  if (left < 0) return "Closed";
  if (left === 0) return "Closes today";
  if (left === 1) return "Closes tomorrow";
  return `${left} days left`;
}

// The date block on the left of each card: the day it closes, set large.
function dateBlock(h) {
  const d = keyDate(h).date;
  if (!d) return `<div class="hk-date is-empty"><span class="hk-day">TBA</span></div>`;
  return `
    <div class="hk-date" aria-hidden="true">
      <span class="hk-day num">${Number(d.slice(8, 10))}</span>
      <span class="hk-mon">${MONTH_SHORT[Number(d.slice(5, 7)) - 1]}</span>
    </div>`;
}

function details(h) {
  const facts = [
    ["Organiser", esc(h.organizer)],
    ["Backed by", esc(h.backers.join(", "))],
    ["Why it is listed", esc(h.tier_reason)],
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
    <div class="hk-details" id="detail-${esc(h.id)}">
      <div class="detail-main">
        ${h.summary ? `<p class="detail-summary">${esc(h.summary)}</p>` : ""}
        <dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
      </div>
      <div class="detail-side">
        <a class="button" href="${esc(safeUrl(h.url))}" target="_blank" rel="noopener noreferrer">Official page</a>
        ${sources ? `<p class="muted">Sources</p><ul class="sources">${sources}</ul>` : ""}
        ${h.origin === "local" ? `<p class="muted">Imported in this browser.</p>` : ""}
      </div>
    </div>`;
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
  const saved = new Set(pass.ids());
  const error = store.getLoadError();

  root.innerHTML = `
    <div class="view-head">
      <div>
        <h2>Hackathons</h2>
        <p>Open one to see the details.</p>
      </div>
      <p class="count num" aria-live="polite">${rows.length} of ${everything.length}</p>
    </div>

    ${error ? `
      <div class="notice notice-error" role="alert">
        <h2>The list did not load</h2>
        <p>${esc(error.message)}. Your imports are still shown below.</p>
        <div class="actions"><button class="button button-quiet" type="button" data-action="retry">Try again</button></div>
      </div>` : ""}

    <form class="filters${moreFilters ? " is-expanded" : ""}" role="search" data-filters>
      <label class="field field-grow">Search
        <input type="search" name="q" value="${esc(q)}" placeholder="Search hackathons" autocomplete="off">
      </label>
      <button class="button button-quiet filters-toggle" type="button" data-action="filters" aria-expanded="${moreFilters}">Filters${tier || mode || show !== "current" || sort !== "deadline" ? " (on)" : ""}</button>
      <label class="field">Tier
        <select name="tier">
          <option value="">All</option>
          <option value="flagship"${tier === "flagship" ? " selected" : ""}>Flagship</option>
          <option value="major"${tier === "major" ? " selected" : ""}>Major</option>
        </select>
      </label>
      <label class="field">Format
        <select name="mode">
          <option value="">Any</option>
          <option value="online"${mode === "online" ? " selected" : ""}>Online</option>
          <option value="in-person"${mode === "in-person" ? " selected" : ""}>In person</option>
          <option value="hybrid"${mode === "hybrid" ? " selected" : ""}>Hybrid</option>
        </select>
      </label>
      <label class="field">Show
        <select name="show">
          <option value="current"${show === "current" ? " selected" : ""}>Open</option>
          <option value="all"${show === "all" ? " selected" : ""}>All</option>
        </select>
      </label>
      <label class="field">Sort by
        <select name="sort">
          <option value="deadline"${sort === "deadline" ? " selected" : ""}>Closing soon</option>
          <option value="prize"${sort === "prize" ? " selected" : ""}>Biggest prize</option>
          <option value="name"${sort === "name" ? " selected" : ""}>Name</option>
        </select>
      </label>
    </form>

    ${!everything.length && !error ? `
      <div class="notice">
        <h2>No hackathons yet</h2>
        <p>New ones are added every six hours. You can also import a file.</p>
        <div class="actions">
          <a class="button" href="#/import">Import a file</a>
          <a class="button button-quiet" href="instruction.md" download="instruction.md">Get instruction.md</a>
        </div>
      </div>` : ""}

    ${everything.length && !rows.length ? `
      <div class="notice">
        <h2>No hackathons match</h2>
        <p>Try a different search or filter.</p>
        <div class="actions"><button class="button button-quiet" type="button" data-action="clear">Clear filters</button></div>
      </div>` : ""}

    ${rows.length ? `
      <ol class="hk-list">
        ${rows.map((h) => {
          const st = store.status(h, now);
          const expanded = open.has(h.id);
          const on = saved.has(h.id);
          const key = keyDate(h);
          const left = key.date ? store.daysBetween(now, key.date) : null;
          const meta = [
            `<span class="tag tag-${esc(h.tier)}">${h.tier === "flagship" ? "Flagship" : "Major"}</span>`,
            `<span>${esc(modeText(h.mode))}${h.mode !== "online" && h.location ? `, ${esc(h.location)}` : ""}</span>`,
            h.prize ? `<span class="num">${esc(store.formatPrize(h.prize))}</span>` : "",
            h.start_date || h.end_date ? `<span class="num">${esc(store.formatRange(h.start_date, h.end_date))}</span>` : "",
          ].filter(Boolean).join("");
          return `
          <li class="hk${st === "ended" ? " is-ended" : ""}${expanded ? " is-open" : ""}" data-id="${esc(h.id)}">
            ${dateBlock(h)}
            <div class="hk-body">
              <h3 class="hk-title">
                <button class="row-toggle" type="button" aria-expanded="${expanded}" aria-controls="detail-${esc(h.id)}" data-toggle="${esc(h.id)}">${esc(h.title)}</button>
              </h3>
              <p class="hk-org">${esc(h.organizer)}${st === "running" && h.registration_deadline ? ", registration closed" : ""}</p>
              <div class="hk-meta">${meta}</div>
            </div>
            <div class="hk-side">
              ${left === null ? "" : `<span class="hk-left num${left >= 0 && left <= 7 ? " is-soon" : ""}">${leftText(left, key.closes)}</span>`}
              <button class="button button-quiet button-small pass-toggle" type="button" data-pass="${esc(h.id)}" aria-pressed="${on}" aria-label="${on ? "Remove" : "Save"} ${esc(h.title)} ${on ? "from" : "to"} your pass">${on ? "Saved" : "Save"}</button>
            </div>
            ${expanded ? details(h) : ""}
          </li>`;
        }).join("")}
      </ol>` : ""}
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
      toast(added ? "Saved to your pass." : "Removed from your pass.");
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
    if (action === "filters") {
      moreFilters = !moreFilters;
      rerender();
      root.querySelector(".filters-toggle")?.focus();
    } else if (action === "clear") {
      setParams(new URLSearchParams());
      rerender();
    } else if (action === "retry") {
      store.load().then(rerender);
    }
  };
}
