// The database tab: every hackathon as a record sleeve, with search, chips and a details panel.

import * as store from "../store.js";
import * as pass from "../pass.js";
import { esc, safeUrl, getParams, setParams, toast } from "../dom.js";

// Rough rates, only for sorting by prize across currencies. Never shown.
const TO_USD = { USD: 1, INR: 1 / 85, EUR: 1.08, GBP: 1.27, CAD: 0.73, AUD: 0.66, SGD: 0.74, JPY: 0.0067 };
const prizeUsd = (h) => (h.prize?.amount ? h.prize.amount * (TO_USD[h.prize.currency] ?? 1) : 0);


const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const modeText = (m) => (m === "in-person" ? "In person" : m[0].toUpperCase() + m.slice(1));
const shortDate = (d) => `${Number(d.slice(8, 10))} ${MONTH_SHORT[Number(d.slice(5, 7)) - 1]}`;

// The letters on the record label: the organiser's own short form if it gives one.
function initials(name) {
  const short = name.match(/\(([A-Z]{2,4})\)/)?.[1];
  if (short) return short;
  const words = name.split(/[^\p{L}\p{N}]+/u).filter((w) => w && !/^(of|the|and|for)$/i.test(w));
  return (words.length > 1 ? words.slice(0, 3).map((w) => w[0]).join("") : (words[0] || "?").slice(0, 2)).toUpperCase();
}
const disc = (h) => `<span class="hk-disc"><b>${esc(initials(h.organizer))}</b></span>`;

// The date that matters on a card: when registration closes, or failing that, when it starts.
const keyDate = (h) => (h.registration_deadline ? { date: h.registration_deadline, closes: true } : { date: h.start_date || h.end_date, closes: false });

function leftText(left, closes) {
  if (!closes) return left < 0 ? "Started" : left === 0 ? "Starts today" : left === 1 ? "Starts tomorrow" : `Starts in ${left} days`;
  if (left < 0) return "Closed";
  if (left === 0) return "Closes today";
  if (left === 1) return "Closes tomorrow";
  return `${left} days left`;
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
    <div class="hk-details">
      <div class="detail-main">
        ${h.summary ? `<p class="detail-summary">${esc(h.summary)}</p>` : ""}
        <dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
      </div>
      <div class="detail-side">
        ${sources ? `<p class="muted">Sources</p><ul class="sources">${sources}</ul>` : ""}
        ${h.origin === "local" ? `<p class="muted">Imported in this browser.</p>` : ""}
      </div>
    </div>`;
}

const saveLabel = (h, on) => `aria-pressed="${on}" aria-label="${on ? "Remove" : "Save"} ${esc(h.title)} ${on ? "from" : "to"} your pass">${on ? "Saved" : "Save"}`;

// Details open in a panel over the list: a bottom sheet on phones, a centred card on a desktop.
let dialog;
let shown = null;
let refresh = () => {};

function drawDialog() {
  const h = store.all().find((x) => x.id === shown);
  if (!h) return dialog.close();
  dialog.innerHTML = `
    <header class="dialog-head${h.tier === "flagship" ? " is-flagship" : ""}">
      ${disc(h)}
      <div>
        <h2 id="dialog-title">${esc(h.title)}</h2>
        <p>${esc(h.organizer)}</p>
      </div>
      <button class="dialog-close" type="button" data-close aria-label="Close">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
      </button>
    </header>
    <div class="dialog-body">${details(h)}</div>
    <footer class="dialog-foot">
      <button class="button button-quiet" type="button" data-save ${saveLabel(h, pass.has(h.id))}</button>
      <a class="button" href="${esc(safeUrl(h.url))}" target="_blank" rel="noopener noreferrer">Official page</a>
    </footer>`;
}

function showDetails(id) {
  if (!dialog) {
    dialog = document.createElement("dialog");
    dialog.className = "hk-dialog";
    dialog.setAttribute("aria-labelledby", "dialog-title");
    document.body.append(dialog);
    dialog.addEventListener("click", (e) => {
      // A click on the dialog itself is a click on the dimmed page around it.
      if (e.target === dialog || e.target.closest("[data-close]")) return dialog.close();
      if (e.target.closest("[data-save]")) {
        pass.toggle(shown);
        drawDialog();
        dialog.querySelector("[data-save]").focus();
        refresh();
      }
    });
    dialog.addEventListener("close", () => document.querySelector(`[data-open="${CSS.escape(shown)}"]`)?.focus());
    window.addEventListener("hashchange", () => dialog.close());
  }
  shown = id;
  drawDialog();
  dialog.showModal();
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
        <p>Tap a record to see the details.</p>
      </div>
      <p class="count num" aria-live="polite">${rows.length} of ${everything.length}</p>
    </div>

    ${error ? `
      <div class="notice notice-error" role="alert">
        <h2>The list did not load</h2>
        <p>${esc(error.message)}. Your imports are still shown below.</p>
        <div class="actions"><button class="button button-quiet" type="button" data-action="retry">Try again</button></div>
      </div>` : ""}

    <form class="filters" role="search" data-filters>
      <input class="search" type="search" name="q" value="${esc(q)}" placeholder="Search hackathons" aria-label="Search" autocomplete="off">
      <div class="chips" role="group" aria-label="Format">
        ${[["", "All"], ["online", "Online"], ["in-person", "In person"], ["hybrid", "Hybrid"]]
          .map(([v, label]) => `<label class="chip"><input type="radio" name="mode" value="${v}"${mode === v ? " checked" : ""}><span>${label}</span></label>`)
          .join("")}
      </div>
      <div class="chips" role="group" aria-label="More">
        <label class="chip"><input type="checkbox" name="tier" value="flagship"${tier === "flagship" ? " checked" : ""}><span>Flagship only</span></label>
        <label class="chip"><input type="checkbox" name="show" value="all"${show === "all" ? " checked" : ""}><span>Show closed</span></label>
      </div>
      <select class="sort" name="sort" aria-label="Sort by">
        <option value="deadline"${sort === "deadline" ? " selected" : ""}>Closing soon</option>
        <option value="prize"${sort === "prize" ? " selected" : ""}>Biggest prize</option>
        <option value="name"${sort === "name" ? " selected" : ""}>Name</option>
      </select>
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
          const on = saved.has(h.id);
          const key = keyDate(h);
          const left = key.date ? store.daysBetween(now, key.date) : null;
          // The bar fills over the last 30 days, like the one on the home screen.
          const filled = left === null ? 0 : Math.max(4, Math.min(100, Math.round((1 - left / 30) * 100)));
          return `
          <li class="hk${h.tier === "flagship" ? " is-flagship" : ""}${st === "ended" ? " is-ended" : ""}">
            <div class="hk-cover" aria-hidden="true">
              ${disc(h)}
              <span class="hk-cover-name">${esc(h.organizer)}</span>
            </div>
            <div class="hk-body">
              <h3 class="hk-title">
                <button class="row-toggle" type="button" aria-haspopup="dialog" data-open="${esc(h.id)}">${esc(h.title)}</button>
              </h3>
              <p class="hk-org">${esc(h.organizer)}</p>
              ${h.prize ? `<p class="hk-prize num">${esc(store.formatPrize(h.prize))}</p>` : ""}
              <p class="hk-meta">
                ${h.tier === "flagship" ? `<span class="tag tag-flagship">Flagship</span>` : ""}
                <span>${esc(modeText(h.mode))}${h.mode !== "online" && h.location ? `, ${esc(h.location)}` : ""}</span>
                ${st === "running" && h.registration_deadline ? "<span>Registration closed</span>" : ""}
              </p>
            </div>
            <div class="hk-foot">
              <div class="hk-when">
                ${left === null ? "<span>Date to be announced</span>" : `
                <span class="hk-left num${left >= 0 && left <= 7 ? " is-soon" : ""}">${leftText(left, key.closes)}</span>
                <span class="hk-close num">${key.closes ? "Closes" : "Starts"} ${shortDate(key.date)}</span>
                <span class="hk-bar" aria-hidden="true"><i style="width:${filled}%"></i></span>`}
              </div>
              <button class="button button-quiet pass-toggle" type="button" data-pass="${esc(h.id)}" ${saveLabel(h, on)}</button>
            </div>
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
    const active = form.contains(document.activeElement) ? document.activeElement : null;
    const caret = form.q.selectionStart;
    rerender();
    if (!active) return;
    const same = active.type === "radio" || active.type === "checkbox" ? `[name="${active.name}"][value="${active.value}"]` : `[name="${active.name}"]`;
    const input = root.querySelector(same);
    input?.focus();
    if (active.name === "q") input.setSelectionRange(caret, caret);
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
    const card = e.target.closest("[data-open]");
    if (card) return showDetails(card.dataset.open);
    const action = e.target.closest("[data-action]")?.dataset.action;
    if (action === "clear") {
      setParams(new URLSearchParams());
      rerender();
    } else if (action === "retry") {
      store.load().then(rerender);
    }
  };
  refresh = rerender;
}
