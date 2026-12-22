// The calendar tab: one month, with a bar for each saved hackathon across the days it runs.

import * as store from "../store.js";
import * as pass from "../pass.js";
import { esc, safeUrl, getParams, setParams } from "../dom.js";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const KIND_TEXT = { deadline: "Closes", start: "Starts", end: "Ends" };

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

const addDays = (date, n) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** The pieces to draw on the month: one bar per running span, one mark per closing day. */
function pieces(items) {
  const out = [];
  for (const h of items) {
    const start = h.start_date || h.registration_deadline || h.end_date;
    const end = h.end_date || h.start_date || h.registration_deadline;
    if (start && end && start < end) out.push({ kind: "run", h, from: start, to: end });
    if (h.registration_deadline) out.push({ kind: "deadline", h, from: h.registration_deadline, to: h.registration_deadline });
    else if (start && start === end) out.push({ kind: "run", h, from: start, to: end });
  }
  return out;
}

/** Lay one week's pieces into rows so none overlap. */
function lanes(weekStart, all) {
  const weekEnd = addDays(weekStart, 6);
  const here = all
    .filter((p) => p.from <= weekEnd && p.to >= weekStart)
    .map((p) => ({
      ...p,
      a: Math.max(0, store.daysBetween(weekStart, p.from)),
      b: Math.min(6, store.daysBetween(weekStart, p.to)),
      cutLeft: p.from < weekStart,
      cutRight: p.to > weekEnd,
    }))
    .sort((x, y) => x.a - y.a || (y.b - y.a) - (x.b - x.a));
  const rows = [];
  for (const p of here) {
    let r = rows.findIndex((row) => row.every((q) => p.a > q.b || p.b < q.a));
    if (r < 0) { rows.push([]); r = rows.length - 1; }
    rows[r].push(p);
    p.lane = r;
  }
  return { list: here, count: rows.length };
}

export function renderCalendar(root, { rerender }) {
  const now = store.today();
  const here = { y: Number(now.slice(0, 4)), m: Number(now.slice(5, 7)) - 1 };
  const shown = parseMonth(getParams().get("m"), here);
  const items = pass.ids().map(store.byId).filter(Boolean);
  const all = moments(items);
  const bars = pieces(items);

  const daysInMonth = new Date(Date.UTC(shown.y, shown.m + 1, 0)).getUTCDate();
  const firstDay = iso(shown.y, shown.m, 1);
  const lead = (new Date(`${firstDay}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday first
  const weeks = Math.ceil((lead + daysInMonth) / 7);
  const prefix = monthKey(shown);
  const gridStart = addDays(firstDay, -lead);

  let grid = "";
  for (let w = 0; w < weeks; w++) {
    const weekStart = addDays(gridStart, w * 7);
    let cells = "";
    for (let d = 0; d < 7; d++) {
      const date = addDays(weekStart, d);
      const outside = !date.startsWith(prefix);
      cells += `<div class="day${outside ? " is-outside" : ""}${date === now ? " is-today" : ""}${date < now ? " is-past" : ""}"><span class="day-num num">${Number(date.slice(8))}</span></div>`;
    }
    const { list, count } = lanes(weekStart, bars);
    const marks = list.map((p) => {
      const label = p.kind === "deadline" ? `Closes: ${p.h.title}` : `${p.h.title}, ${store.formatRange(p.h.start_date, p.h.end_date)}`;
      return `<a class="bar bar-${p.kind}${p.cutLeft ? " cut-left" : ""}${p.cutRight ? " cut-right" : ""}" href="${esc(safeUrl(p.h.url))}" target="_blank" rel="noopener noreferrer" style="grid-column: ${p.a + 1} / ${p.b + 2}; grid-row: ${p.lane + 1}" title="${esc(label)}"><span>${p.kind === "deadline" ? "Closes" : esc(p.h.title)}</span><span class="visually-hidden">: ${esc(label)}</span></a>`;
    }).join("");
    grid += `<div class="week" style="--lanes: ${Math.max(count, 1)}"><div class="week-days">${cells}</div><div class="week-bars">${marks}</div></div>`;
  }

  const upcoming = all.filter((x) => x.date >= now).slice(0, 8);

  root.innerHTML = `
    <div class="view-head">
      <div>
        <h1>Calendar</h1>
        <p>Your saved hackathons by date.</p>
      </div>
    </div>

    ${!items.length ? `
      <div class="notice cal-empty">
        <h2>Nothing saved yet</h2>
        <p>Save a hackathon from the list and its dates appear here.</p>
        <div class="actions"><a class="button" href="#/database">Browse hackathons</a></div>
      </div>` : ""}

    <div class="cal-layout">
      <section class="cal" aria-labelledby="cal-title">
        <div class="cal-bar">
          <h2 id="cal-title" aria-live="polite">${MONTHS.at(shown.m)} <span class="num">${shown.y}</span></h2>
          <div class="cal-nav">
            <button class="button button-quiet button-small" type="button" data-month="${monthKey(shift(shown, -1))}" aria-label="Previous month">Previous</button>
            <button class="button button-quiet button-small" type="button" data-month="${monthKey(here)}"${monthKey(here) === prefix ? " disabled" : ""}>Today</button>
            <button class="button button-quiet button-small" type="button" data-month="${monthKey(shift(shown, 1))}" aria-label="Next month">Next</button>
          </div>
        </div>
        <div class="month">
          <div class="weekdays" aria-hidden="true">${WEEKDAYS.map((d) => `<span>${d}</span>`).join("")}</div>
          ${grid}
        </div>
        <ul class="legend" aria-label="Key">
          <li><span class="key key-run"></span>Running</li>
          <li><span class="key key-deadline"></span>Registration closes</li>
        </ul>
      </section>

      <aside class="agenda" aria-labelledby="agenda-title">
        <h2 id="agenda-title">Coming up</h2>
        ${upcoming.length ? `<ol>${upcoming.map((x) => {
          const left = store.daysBetween(now, x.date);
          return `
          <li>
            <span class="agenda-date" aria-hidden="true"><span class="num">${Number(x.date.slice(8))}</span><span>${MONTHS[Number(x.date.slice(5, 7)) - 1].slice(0, 3)}</span></span>
            <span class="agenda-what">
              <a href="${esc(safeUrl(x.h.url))}" target="_blank" rel="noopener noreferrer">${esc(x.h.title)}</a>
              <span class="agenda-kind kind-${x.kind}">${esc(KIND_TEXT[x.kind])} ${esc(store.formatDate(x.date, false))}${left === 0 ? ", today" : left === 1 ? ", tomorrow" : `, in ${left} days`}</span>
            </span>
          </li>`;
        }).join("")}</ol>` : `<p class="muted">Nothing coming up.</p>`}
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
