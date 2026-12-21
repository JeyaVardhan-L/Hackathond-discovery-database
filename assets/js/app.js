// The page shell: loads the data once, then draws whichever tab the hash points at.

import * as store from "./store.js";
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
  for (const a of document.querySelectorAll(".tabs a")) {
    if (a.dataset.route === route) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  document.title = `${titles[route]} – HackHub`;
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
  if (focus) main.focus({ preventScroll: true });
}

let lastRoute = currentRoute();
window.addEventListener("hashchange", () => {
  const route = currentRoute();
  const changed = route !== lastRoute;
  lastRoute = route;
  render({ focus: changed });
  if (changed) window.scrollTo(0, 0);
});

// Another tab changed the pass or the imports: stay in step.
window.addEventListener("storage", () => render());

renderLoading();
markTab(currentRoute());
await store.load();
ready = true;
render();
