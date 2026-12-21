// The calendar tab: one month on blueprint paper, showing only what is on the pass.

import * as store from "../store.js";
import * as pass from "../pass.js";
import { esc, safeUrl, getParams, setParams } from "../dom.js";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const KIND_TEXT = { deadline: "Register by", start: "Starts", end: "Ends" };

const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

function parseMonth(value, fallback) {
  const m = /^(\d{4})-(\d{2})$/.exec(value || "");
  if (!m) return fallback;
  const month = Number(m[2]) - 1;
  return month >= 0 && month < 12 ? { y: Number(m[1]), m: month } : fallback;
}

function shift({ y, m }, by) {
  const d = new Date(Date.UTC(y, m + by, 1));
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() };
}

const monthKey = ({ y, m }) => `${y}-${String(m + 1).padStart(2, "0")}`;

/** Every dated moment of the pass hackathons, as { date, kind, h }. */
function moments(items) {
  const out = [];
  for (const h of items) {
    if (h.registration_deadline) out.push({ date: h.registration_deadline, kind: "deadline", h });
    if (h.start_date) out.push({ date: h.start_date, kind: "start", h });
    if (h.end_date && h.end_date !== h.registration_deadline) out.push({ date: h.end_date, kind: "end", h });
  }
  const order = { deadline: 0, start: 1, end: 2 };
  return out.sort((a, b) => a.date.localeCompare(b.date) || order[a.kind] - order[b.kind]);
}

export function renderCalendar(root, { rerender }) {
  const now = store.today();
  const here = { y: Number(now.slice(0, 4)), m: Number(now.slice(5, 7)) - 1 };
  const shown = parseMonth(getParams().get("m"), here);
  const items = pass.ids().map(store.byId).filter(Boolean);
  const all = moments(items);

  const first = new Date(Date.UTC(shown.y, shown.m, 1));
  const daysInMonth = new Date(Date.UTC(shown.y, shown.m + 1, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7; // Monday first
  const cells = Math.ceil((lead + daysInMonth) / 7) * 7;
  const prefix = monthKey(shown);
  const inMonth = all.filter((x) => x.date.startsWith(prefix));
  const byDate = Map.groupBy ? Map.groupBy(inMonth, (x) => x.date) : inMonth.reduce((map, x) => map.set(x.date, [...(map.get(x.date) || []), x]), new Map());

  // Days on which at least one pass hackathon is running.
  const running = (date) => items.some((h) => h.start_date && h.end_date && h.start_date <= date && date <= h.end_date);

  let grid = "";
  for (let i = 0; i < cells; i++) {
    const day = i - lead + 1;
    if (day < 1 || day > daysInMonth) {
      grid += `<div class="day is-outside" aria-hidden="true"></div>`;
      continue;
    }
    const date = iso(shown.y, shown.m, day);
    const list = byDate.get(date) || [];
    grid += `
      <div class="day${date === now ? " is-today" : ""}${running(date) ? " is-running" : ""}${date < now ? " is-past" : ""}">
        <span class="day-num num">${day}</span>
        ${list.map((x) => `<span class="chip chip-${x.kind}" title="${esc(KIND_TEXT[x.kind])}: ${esc(x.h.title)}"><span class="visually-hidden">${esc(KIND_TEXT[x.kind])}: </span>${esc(x.h.title)}</span>`).join("")}
      </div>`;
  }

  const upcoming = all.filter((x) => x.date >= now).slice(0, 8);

  root.innerHTML = `
    <div class="view-head">
      <div>
        <h1>Calendar</h1>
        <p>Only the hackathons on your pass. Add more from the database.</p>
      </div>
    </div>

    ${!items.length ? `
      <div class="notice cal-empty">
        <h2>Nothing on your pass yet</h2>
        <p>The calendar fills in when you press Add to pass on a hackathon in the database.</p>
        <div class="actions"><a class="button" href="#/database">Go to the database</a></div>
      </div>` : ""}

    <div class="cal-layout">
      <section class="cal" aria-labelledby="cal-title">
        <div class="cal-bar">
          <h2 id="cal-title" aria-live="polite">${MONTHS.at(shown.m)} <span class="num">${shown.y}</span></h2>
          <div class="cal-nav">
            <button class="button button-quiet button-small" type="button" data-month="${monthKey(shift(shown, -1))}" aria-label="Previous month">Previous</button>
            <button class="button button-quiet button-small" type="button" data-month="${monthKey(here)}"${monthKey(here) === prefix ? " disabled" : ""}>This month</button>
            <button class="button button-quiet button-small" type="button" data-month="${monthKey(shift(shown, 1))}" aria-label="Next month">Next</button>
          </div>
        </div>
        <ul class="legend" aria-label="Key">
          <li><span class="chip chip-deadline">Register by</span></li>
          <li><span class="chip chip-start">Starts</span></li>
          <li><span class="chip chip-end">Ends</span></li>
          <li><span class="legend-run"></span>Running</li>
        </ul>
        <div class="weekdays" aria-hidden="true">${WEEKDAYS.map((d) => `<span>${d}</span>`).join("")}</div>
        <div class="grid">${grid}</div>
      </section>

      <aside class="agenda" aria-labelledby="agenda-title">
        <h2 id="agenda-title">Coming up</h2>
        ${upcoming.length ? `<ol>${upcoming.map((x) => `
          <li>
            <span class="agenda-date num">${esc(store.formatDate(x.date, false))}</span>
            <span class="agenda-what">
              <span class="agenda-kind kind-${x.kind}">${esc(KIND_TEXT[x.kind])}</span>
              <a href="${esc(safeUrl(x.h.url))}" target="_blank" rel="noopener noreferrer">${esc(x.h.title)}</a>
            </span>
          </li>`).join("")}</ol>` : `<p class="muted">No dates ahead on your pass.</p>`}
      </aside>
    </div>
  `;

  root.onchange = null;
  root.onclick = (e) => {
    const month = e.target.closest("[data-month]")?.dataset.month;
    if (!month) return;
    const params = getParams();
    if (month === monthKey(here)) params.delete("m");
    else params.set("m", month);
    setParams(params);
    rerender();
    root.querySelector(`[data-month="${month}"]:not([disabled])`)?.focus();
  };
}
