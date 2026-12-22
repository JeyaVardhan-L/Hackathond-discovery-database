// The page shell: loads the data once, then draws whichever tab the hash points at.

import * as store from "./store.js";
import * as pass from "./pass.js";
import { esc, toast } from "./dom.js";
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
  document.title = route === "database" ? "HackHub: hackathons backed by companies you know" : `${titles[route]} – HackHub`;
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

// The record plays forward, then back and forth for good, as in the reference: each frame is kept
// as it plays, then drawn in reverse on a canvas so the loop never jumps. Phones just loop the video.
const scene = document.querySelector(".scene");
const heroClip = document.querySelector(".scene-clip");
const heroCanvas = document.querySelector(".scene-canvas");
let heroStarted = false;
function playHero() {
  if (still || heroStarted) return;
  heroStarted = true;
  heroClip.src = heroClip.dataset.src;
  if (small) {
    heroClip.loop = true;
    heroClip.play().catch(() => {});
    return;
  }
  const frames = [];
  const MAX_W = 640;
  let done = false;
  const keep = () => {
    if (done || !heroClip.videoWidth) return;
    const k = Math.min(1, MAX_W / heroClip.videoWidth);
    const c = document.createElement("canvas");
    c.width = Math.round(heroClip.videoWidth * k);
    c.height = Math.round(heroClip.videoHeight * k);
    c.getContext("2d").drawImage(heroClip, 0, 0, c.width, c.height);
    frames.push(c);
  };
  const perFrame = "requestVideoFrameCallback" in HTMLVideoElement.prototype;
  const tick = () => {
    if (done) return;
    keep();
    if (perFrame) heroClip.requestVideoFrameCallback(tick);
    else requestAnimationFrame(tick);
  };
  heroClip.addEventListener("play", tick, { once: true });
  heroClip.addEventListener("ended", () => {
    done = true;
    if (frames.length < 2) { heroClip.loop = true; heroClip.play().catch(() => {}); return; }
    heroCanvas.width = frames[0].width;
    heroCanvas.height = frames[0].height;
    const g = heroCanvas.getContext("2d");
    let i = frames.length - 1, dir = -1, last = 0;
    g.drawImage(frames[i], 0, 0);
    scene.dataset.mirror = "true";
    (function draw(t) {
      if (t - last >= 1000 / 30) {
        last = t;
        g.drawImage(frames[i], 0, 0);
        if (i + dir >= frames.length || i + dir < 0) dir = -dir;
        i += dir;
      }
      requestAnimationFrame(draw);
    })(0);
  }, { once: true });
  heroClip.play().catch(() => {});
}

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
  card.querySelector("[data-next-when]").textContent = `${h.registration_deadline ? "Register by" : "Ends"} ${store.formatDate(due)}`;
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
    toast(added ? "Saved to your pass and added to the calendar." : "Removed from your pass.");
    render();
  }
});

renderLoading();
markTab(currentRoute());
if (currentRoute() === "database") playHero();
await store.load();
ready = true;
render();
