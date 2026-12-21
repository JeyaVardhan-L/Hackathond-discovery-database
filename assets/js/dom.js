// Small DOM helpers. Everything that came from a file goes through esc() before it
// reaches innerHTML, because import files are written by an LLM, not by me.

export function esc(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Only http(s) links are allowed out of an import file. */
export function safeUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : "#";
  } catch {
    return "#";
  }
}

let toastTimer;
export function toast(message) {
  let el = document.querySelector(".toast");
  if (!el) {
    el = document.createElement("div");
    el.className = "toast";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    document.body.append(el);
  }
  el.textContent = message;
  el.dataset.show = "true";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.dataset.show = "false"), 2600);
}

/** Read and write the query part of the hash: #/database?q=ai&tier=flagship */
export function getParams() {
  const hash = location.hash.replace(/^#\/?/, "");
  const [, query = ""] = hash.split("?");
  return new URLSearchParams(query);
}

export function setParams(params) {
  const route = location.hash.replace(/^#\/?/, "").split("?")[0] || "database";
  const query = params.toString();
  history.replaceState(null, "", `#/${route}${query ? `?${query}` : ""}`);
}
