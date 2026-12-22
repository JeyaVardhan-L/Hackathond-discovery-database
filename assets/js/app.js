// The page shell: loads the data once, then draws whichever tab the hash points at.

import * as store from "./store.js";
import * as pass from "./pass.js";
import { esc, toast } from "./dom.js";
import { renderCalendar } from "./views/calendar.js";
import { renderPass } from "./views/pass.js";
import { renderImport } from "./views/import.js";
import { renderDatabase } from "./views/database.js";
import { renderHome } from "./views/home.js";

const views = {
  home: renderHome,
  calendar: renderCalendar,
  pass: renderPass,
  import: renderImport,
  database: renderDatabase,
};

const titles = {
  home: "Home",
  database: "Database",
  calendar: "Calendar",
  pass: "Pass",
  import: "Import",
};

const main = document.getElementById("main");
let ready = false;

function currentRoute() {
  const route = location.hash.replace(/^#\/?/, "").split("?")[0];
  return titles[route] ? route : "home";
}

function markTab(route) {
  document.body.dataset.route = route;
  for (const a of document.querySelectorAll("[data-route], .stub")) {
    const r = a.dataset.route || "pass";
    if (r === route) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  document.title = route === "home" ? "HackHub: find hackathons worth entering" : `${titles[route]} – HackHub`;
}

// The signature stub in the top bar always shows how many hackathons are on the pass.
function countPass() {
  const n = pass.ids().length;
  document.querySelector("[data-pass-count]").textContent = n;
  document.querySelector(".stub").setAttribute("aria-label", `Your pass, ${n} hackathon${n === 1 ? "" : "s"}`);
}

function renderLoading() {
  main.innerHTML = `
    <div class="view-head"><div><h1>Loading hackathons</h1></div></div>
    <div aria-busy="true" aria-label="Loading">${'<div class="skeleton"></div>'.repeat(6)}</div>`;
}

function render({ focus = false } = {}) {
  const route = currentRoute();
  markTab(route);
  if (!ready) return renderLoading();

  const view = views[route];
  if (view) {
    view(main, { rerender: () => render() });
  } else {
    main.innerHTML = `
      <div class="view-head"><div><h1>${esc(titles[route])}</h1></div></div>
      <div class="notice"><p>This part is not built yet.</p></div>`;
  }
  countPass();
  drawNext();
  if (focus) main.focus({ preventScroll: true });
}

let lastRoute = currentRoute();
window.addEventListener("hashchange", () => {
  const route = currentRoute();
  const changed = route !== lastRoute;
  lastRoute = route;
  render({ focus: changed });
  if (changed) window.scrollTo(0, 0);
  if (route === "home") playHero();
});

// Another tab changed the pass or the imports: stay in step.
window.addEventListener("storage", () => render());

// The skip link must not change the hash, which is the router's.
document.querySelector(".skip").addEventListener("click", (e) => {
  e.preventDefault();
  (currentRoute() === "home" ? document.querySelector(".hero a") : main).focus();
});

// ---- light and dark ----
const root = document.documentElement;
const themeButton = document.querySelector("[data-theme-toggle]");
let starsDrawn = false;
// A fixed, seeded field of stars, drawn once into an image the CSS repeats. Nothing twinkles.
function drawStars() {
  if (starsDrawn) return;
  starsDrawn = true;
  const c = document.createElement("canvas");
  c.width = 1200; c.height = 900;
  const g = c.getContext("2d");
  let seed = 20261222;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  g.fillStyle = getComputedStyle(root).getPropertyValue("--color-star").trim() || "#dfe8ff";
  for (let i = 0; i < 520; i++) {
    const big = rand() < 0.04;
    g.globalAlpha = big ? 0.95 : 0.25 + rand() * 0.6;
    g.beginPath();
    g.arc(rand() * 1200, rand() * 900, big ? 1.1 + rand() * 0.6 : 0.35 + rand() * 0.55, 0, Math.PI * 2);
    g.fill();
  }
  root.style.setProperty("--stars", `url(${c.toDataURL()})`);
}
function setTheme(theme, save) {
  root.dataset.theme = theme;
  themeButton.setAttribute("aria-pressed", String(theme === "dark"));
  document.querySelector('meta[name="theme-color"]').content = theme === "dark" ? "#08122e" : "#0050c4";
  if (theme === "dark") drawStars();
  if (save) try { localStorage.setItem("hackhub.theme.v1", theme); } catch {}
}
setTheme(root.dataset.theme === "dark" ? "dark" : "light", false);
themeButton.addEventListener("click", () => setTheme(root.dataset.theme === "dark" ? "light" : "dark", true));

// ---- the two scenes ----
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = matchMedia("(max-width: 900px)").matches;

// The record. The file already runs forward and then backward, so the browser can simply loop it
// at full resolution. Phones get a smaller cut, framed on the disc. It rests while out of sight.
const heroClip = document.querySelector(".scene-clip");
const phone = matchMedia("(max-width: 52rem), (orientation: portrait) and (max-width: 68rem)");
let heroSeen = true;
function playHero() {
  const name = phone.matches ? "Phone" : "";
  const src = heroClip.dataset[`src${name}`];
  heroClip.poster = heroClip.dataset[`poster${name}`];
  if (still) return;
  if (heroClip.getAttribute("src") !== src) heroClip.src = src;
  if (heroSeen && currentRoute() === "home") heroClip.play().catch(() => {});
}
phone.addEventListener("change", playHero);
new IntersectionObserver(([entry]) => {
  heroSeen = entry.isIntersecting;
  if (!heroSeen) heroClip.pause();
  else playHero();
}).observe(heroClip);

// The computer switches on, the sky turns to night and it switches off, once, as the footer comes
// into view. It then holds on the night frame. The poster stands in until the clip is playing.
const footClip = document.querySelector(".foot-clip");
if (!still) {
  new IntersectionObserver((entries, obs) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    obs.disconnect();
    footClip.src = small ? footClip.dataset.srcSd : footClip.dataset.srcHd;
    footClip.addEventListener("playing", () => { footClip.dataset.ready = "true"; }, { once: true });
    footClip.play().catch(() => {});
  }, { threshold: 0.35 }).observe(document.querySelector(".site-foot"));
}

// ---- the next-deadline card on the hero ----
const card = document.querySelector("[data-next]");
let nextIndex = 0;
function upcoming() {
  const now = store.today();
  const saved = new Set(pass.ids());
  const due = (h) => h.registration_deadline || h.end_date;
  return store.all()
    .filter((h) => due(h) && due(h) >= now)
    .sort((a, b) => (saved.has(b.id) - saved.has(a.id)) || due(a).localeCompare(due(b)));
}
function drawNext() {
  const list = upcoming();
  card.hidden = !list.length;
  if (!list.length) return;
  nextIndex = (nextIndex + list.length) % list.length;
  const h = list[nextIndex];
  const due = h.registration_deadline || h.end_date;
  const left = store.daysBetween(store.today(), due);
  const on = pass.has(h.id);
  // The bar fills over the last 30 days before the deadline.
  const filled = Math.max(4, Math.min(100, Math.round((1 - left / 30) * 100)));
  card.querySelector("[data-next-title]").textContent = `${h.organizer}: ${h.title}`;
  card.querySelector("[data-next-bar]").style.width = `${filled}%`;
  card.querySelector("[data-next-when]").textContent = `${h.registration_deadline ? "Closes" : "Ends"} ${store.formatDate(due)}`;
  card.querySelector("[data-next-left]").textContent = left === 0 ? "today" : left === 1 ? "tomorrow" : `in ${left} days`;
  const btn = card.querySelector("[data-next-pass]");
  btn.setAttribute("aria-pressed", String(on));
  btn.setAttribute("aria-label", `${on ? "Remove" : "Add"} ${h.title} ${on ? "from" : "to"} your pass`);
  btn.dataset.id = h.id;
}
card.addEventListener("click", (e) => {
  const step = e.target.closest("[data-next-step]");
  if (step) { nextIndex += Number(step.dataset.nextStep); return drawNext(); }
  const btn = e.target.closest("[data-next-pass]");
  if (btn?.dataset.id) {
    const added = pass.toggle(btn.dataset.id);
    toast(added ? "Saved to your pass." : "Removed from your pass.");
    render();
  }
});

renderLoading();
markTab(currentRoute());
if (currentRoute() === "home") playHero();
await store.load();
ready = true;
render();
