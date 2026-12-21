// The pass tab: the pass itself and everything on it.

import * as store from "../store.js";
import * as pass from "../pass.js";
import { esc, safeUrl, toast } from "../dom.js";

/** The next date that matters for a hackathon, from today. */
export function nextMoment(h, now = store.today()) {
  const moments = [
    ["Registration closes", h.registration_deadline],
    ["Starts", h.start_date],
    ["Ends", h.end_date],
  ].filter(([, d]) => d && d >= now);
  moments.sort((a, b) => a[1].localeCompare(b[1]));
  return moments[0] || null;
}

export function renderPass(root, { rerender }) {
  const now = store.today();
  const exists = pass.hasPass();
  const p = exists ? pass.getPass() : null;
  const entries = (p?.items || []).map((i) => ({ ...i, h: store.byId(i.id) }));
  const known = entries.filter((e) => e.h);
  const missing = entries.filter((e) => !e.h);

  known.sort((a, b) => {
    const na = nextMoment(a.h, now)?.[1] || "9999";
    const nb = nextMoment(b.h, now)?.[1] || "9999";
    return na.localeCompare(nb);
  });
  const next = known.map((e) => ({ e, m: nextMoment(e.h, now) })).find((x) => x.m);

  root.innerHTML = `
    <div class="view-head">
      <div>
        <h1>Pass</h1>
        <p>The hackathons you plan to enter. Everything here shows on the calendar.</p>
      </div>
    </div>

    <div class="pass-layout">
      <section class="pass-card" aria-label="Your pass">
        <p class="muted">Pass</p>
        <p class="pass-code num">${p ? esc(p.code) : "Not issued yet"}</p>
        <dl class="pass-facts">
          <div><dt>Hackathons</dt><dd class="num">${known.length}</dd></div>
          <div><dt>Issued</dt><dd class="num">${p ? esc(store.formatDate(store.localDay(p.created_at))) : "When you add the first one"}</dd></div>
          <div class="pass-next"><dt>Next date</dt><dd>${next ? `${esc(next.e.h.title)}<span class="cell-note">${esc(next.m[0])} <span class="num">${esc(store.formatDate(next.m[1]))}</span></span>` : "Nothing coming up"}</dd></div>
        </dl>
        <div class="pass-actions">
          <button class="button button-quiet button-small" type="button" data-action="export"${p ? "" : " disabled"}>Download pass</button>
          <label class="button button-quiet button-small" for="pass-file">Load a pass file</label>
          <input class="visually-hidden" type="file" id="pass-file" accept=".json,application/json">
        </div>
        <p class="pass-note muted">Kept in this browser. Download it to move it to another one.</p>
      </section>

      <section class="pass-list" aria-labelledby="pass-list-title">
        <h2 id="pass-list-title" class="visually-hidden">On your pass</h2>
        ${!known.length && !missing.length ? `
          <div class="notice">
            <h2>Your pass is empty</h2>
            <p>Open the database and press Add to pass on the hackathons you want to enter.</p>
            <div class="actions"><a class="button" href="#/database">Go to the database</a></div>
          </div>` : ""}

        ${known.length ? `<ul class="entries">${known.map(({ h }) => {
          const m = nextMoment(h, now);
          const st = store.status(h, now);
          return `
          <li class="entry${st === "ended" ? " is-ended" : ""}">
            <div class="entry-main">
              <h3><a href="${esc(safeUrl(h.url))}" target="_blank" rel="noopener noreferrer">${esc(h.title)}</a></h3>
              <p class="muted">${esc(h.organizer)}, ${esc(store.formatRange(h.start_date, h.end_date))}</p>
            </div>
            <p class="entry-next">${m ? `${esc(m[0])}<span class="num">${esc(store.formatDate(m[1]))}</span>` : `Ended<span class="num">${esc(store.formatDate(h.end_date || h.registration_deadline))}</span>`}</p>
            <button class="button button-quiet button-small" type="button" data-remove="${esc(h.id)}">Remove</button>
          </li>`;
        }).join("")}</ul>` : ""}

        ${missing.length ? `
          <div class="notice">
            <h2>${missing.length} saved hackathon${missing.length === 1 ? " is" : "s are"} no longer in the database</h2>
            <p>${missing.length === 1 ? "It was" : "They were"} probably imported in another browser or removed from the repo.</p>
            <div class="actions"><button class="button button-quiet" type="button" data-action="drop-missing">Remove ${missing.length === 1 ? "it" : "them"} from the pass</button></div>
          </div>` : ""}
      </section>
    </div>
  `;

  root.querySelector("#pass-file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const added = pass.importPass(JSON.parse(await file.text()));
      toast(added ? `Added ${added} from that pass.` : "Nothing new in that pass.");
    } catch (err) {
      toast(err.message.startsWith("That is not") ? err.message : "That file could not be read.");
    }
    rerender();
  });

  root.onchange = null;
  root.onclick = (e) => {
    const removeId = e.target.closest("[data-remove]")?.dataset.remove;
    if (removeId) {
      pass.remove(removeId);
      toast("Removed from your pass.");
      return rerender();
    }
    const action = e.target.closest("[data-action]")?.dataset.action;
    if (action === "export") {
      store.downloadJson(`hackhub-pass-${pass.getPass().code}.json`, pass.exportPass());
    } else if (action === "drop-missing") {
      for (const m of missing) pass.remove(m.id);
      rerender();
    }
  };
}
