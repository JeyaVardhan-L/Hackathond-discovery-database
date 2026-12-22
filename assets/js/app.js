// The page shell: loads the data once, then draws whichever tab the hash points at.

import * as store from "./store.js";
import * as pass from "./pass.js";
import { esc } from "./dom.js";
import { renderCalendar } from "./views/calendar.js";
import { renderPass } from "./views/pass.js";
import { renderImport } from "./views/import.js";
import { renderDatabase } from "./views/database.js";

const views = {
  calendar: renderCalendar,
  pass: renderPass,
  import: renderImport,
  database: renderDatabase,
};

const titles = {
  database: "Database",
  calendar: "Calendar",
  pass: "Pass",
  import: "Import",
};

const main = document.getElementById("main");
let ready = false;

function currentRoute() {
  const route = location.hash.replace(/^#\/?/, "").split("?")[0];
  return titles[route] ? route : "database";
}

function markTab(route) {
  document.body.dataset.route = route;
  for (const a of document.querySelectorAll("[data-route], .stub")) {
    const r = a.dataset.route || "pass";
    if (r === route) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  document.title = route === "database" ? "HackHub – hackathons run by names you know" : `${titles[route]} – HackHub`;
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
  if (focus) main.focus({ preventScroll: true });
}

let lastRoute = currentRoute();
window.addEventListener("hashchange", () => {
  const route = currentRoute();
  const changed = route !== lastRoute;
  lastRoute = route;
  closeMenu();
  render({ focus: changed });
  if (changed) window.scrollTo(0, 0);
  if (route === "database") playHero();
});

// Another tab changed the pass or the imports: stay in step.
window.addEventListener("storage", () => render());

// ---- the phone menu ----
const menuButton = document.querySelector("[data-menu]");
const menu = document.getElementById("menu");
function closeMenu() {
  menu.hidden = true;
  menuButton.setAttribute("aria-expanded", "false");
}
menuButton.addEventListener("click", () => {
  menu.hidden = !menu.hidden;
  menuButton.setAttribute("aria-expanded", String(!menu.hidden));
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) { closeMenu(); menuButton.focus(); } });

// "Browse the list" scrolls to the sheet instead of changing the hash.
document.querySelector("[data-scroll-to]").addEventListener("click", (e) => {
  e.preventDefault();
  main.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  main.focus({ preventScroll: true });
});

// ---- the two scenes ----
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = matchMedia("(max-width: 900px)").matches;

// The computer switches on once, then holds on its lit screen. The poster covers it until then.
const heroClip = document.querySelector(".scene-clip");
const SWITCHED_ON = 2.3;
let heroDone = false;
function playHero() {
  if (still || heroDone) return;
  heroDone = true;
  heroClip.src = small ? heroClip.dataset.srcSd : heroClip.dataset.srcHd;
  heroClip.addEventListener("playing", () => { heroClip.dataset.ready = "true"; }, { once: true });
  heroClip.addEventListener("timeupdate", function hold() {
    if (heroClip.currentTime >= SWITCHED_ON) { heroClip.pause(); heroClip.removeEventListener("timeupdate", hold); }
  });
  heroClip.play().catch(() => {});
}

// The record plays once as the footer comes into view, then holds on its last frame.
const footClip = document.querySelector(".foot-clip");
if (!still) {
  new IntersectionObserver((entries, obs) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    obs.disconnect();
    footClip.src = footClip.dataset.src;
    footClip.play().catch(() => {});
  }, { threshold: 0.3 }).observe(document.querySelector(".site-foot"));
}

renderLoading();
markTab(currentRoute());
if (currentRoute() === "database") playHero();
await store.load();
ready = true;
render();
