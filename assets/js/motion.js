// Movement for the home sections. Everything is tied to arriving at a section or to scrolling,
// nothing loops, and none of it runs for people who ask for reduced motion.

const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const seen = new Set(); // sections already played, so saving a card does not replay them
let watcher;

function countUp(el) {
  const to = Number(el.dataset.count);
  const start = performance.now();
  const tick = (now) => {
    const t = Math.min(1, (now - start) / 900);
    el.textContent = Math.round(to * (1 - (1 - t) ** 3));
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// How far an element has travelled up the screen: 0 as it enters, 1 once it is near the top.
const progress = (el, from = 1, to = 0.25) => {
  const top = el.getBoundingClientRect().top / innerHeight;
  return Math.max(0, Math.min(1, (from - top) / (from - to)));
};

let queued = false;
function onScroll() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    const rows = document.querySelector("[data-names]");
    if (rows) {
      const p = progress(rows, 1, 0);
      [...rows.children].forEach((row, i) => {
        const range = Math.min(720, row.scrollWidth - rows.clientWidth);
        row.style.translate = `${-Math.max(0, range) * (i % 2 ? 1 - p : p)}px 0`;
      });
    }
    const how = document.querySelector(".how");
    if (how) {
      // The line has to be able to finish even when this is the last thing before the footer.
      const p = progress(how, 0.95, 0.5);
      how.style.setProperty("--p", p);
      [...how.children].forEach((step, i) => step.classList.toggle("is-on", p >= i / 2 - 0.01));
    }
  });
}

export function animateHome(root) {
  if (calm || !("IntersectionObserver" in window)) return;
  document.documentElement.classList.add("motion");
  if (!watcher) {
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);
    watcher = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        watcher.unobserve(e.target);
        seen.add(e.target.getAttribute("aria-labelledby"));
        e.target.classList.add("in");
        e.target.querySelectorAll("[data-count]").forEach(countUp);
      }
    }, { threshold: 0.2 });
  }
  watcher.disconnect();
  for (const part of root.querySelectorAll(".home-part")) {
    part.querySelectorAll("li").forEach((li, i) => li.style.setProperty("--i", i));
    if (seen.has(part.getAttribute("aria-labelledby"))) part.classList.add("in", "done");
    else watcher.observe(part);
  }
  onScroll();
}
