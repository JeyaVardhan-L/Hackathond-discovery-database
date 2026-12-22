// The import tab: drop the file an LLM wrote from instruction.md, check it, add it.

import * as store from "../store.js";
import { parseImportText } from "../schema.js";
import { esc, toast } from "../dom.js";

// What was dropped, kept between renders until it is added or cleared.
let pending = null; // { files: [names], results, rejected, warnings, error, generatedBy }
let chosen = new Set();
let justSaved = 0;

const CHANGE_TEXT = { new: "New", updated: "Updates a listing", same: "Already listed, no change" };

async function readFiles(fileList) {
  const files = [...fileList];
  const out = { files: files.map((f) => f.name), results: [], rejected: [], warnings: [], error: null, generatedBy: null };
  for (const file of files) {
    if (file.size > 5 * 1024 * 1024) {
      out.warnings.push(`${file.name} is over 5 MB and was skipped.`);
      continue;
    }
    const parsed = parseImportText(await file.text());
    if (!parsed.ok) {
      out.warnings.push(`${file.name}: ${parsed.error}`);
      continue;
    }
    out.results.push(...parsed.results);
    out.rejected.push(...parsed.rejected);
    out.warnings.push(...parsed.warnings.map((w) => `${file.name}: ${w}`));
    out.generatedBy = out.generatedBy || parsed.generatedBy;
  }
  if (!out.results.length && !out.rejected.length) out.error = out.warnings.join(" ") || "No hackathons were found in that file.";
  return out;
}

function readText(text) {
  const parsed = parseImportText(text);
  return {
    files: ["pasted text"],
    results: parsed.results,
    rejected: parsed.rejected,
    warnings: parsed.warnings || [],
    error: parsed.ok ? null : parsed.error,
    generatedBy: parsed.generatedBy || null,
  };
}

function stage(next) {
  pending = next;
  justSaved = 0;
  // Two entries with the same id in one file: the later one wins.
  const seen = new Map();
  for (const r of pending.results) if (r.ok) seen.set(r.item.id, r);
  pending.results = pending.results.filter((r) => !r.ok || seen.get(r.item.id) === r);
  const preview = store.previewImport(pending.results.filter((r) => r.ok).map((r) => r.item));
  const changes = new Map(preview.map((p) => [p.item.id, p.change]));
  for (const r of pending.results) if (r.ok) r.change = changes.get(r.item.id);
  chosen = new Set(pending.results.filter((r) => r.ok && r.change !== "same").map((r) => r.item.id));
}

function previewTable() {
  const rows = pending.results;
  const counts = { new: 0, updated: 0, same: 0, bad: 0 };
  for (const r of rows) counts[r.ok ? r.change : "bad"]++;
  const parts = [
    counts.new && `${counts.new} new`,
    counts.updated && `${counts.updated} updated`,
    counts.same && `${counts.same} unchanged`,
    counts.bad && `${counts.bad} with problems`,
  ].filter(Boolean);

  return `
    <section class="panel" aria-labelledby="preview-title">
      <div class="panel-head">
        <div>
          <h2 id="preview-title">Check these before adding</h2>
          <p class="muted">${esc(pending.files.join(", "))}${pending.generatedBy ? `, written by ${esc(pending.generatedBy)}` : ""}. ${rows.length} hackathon${rows.length === 1 ? "" : "s"}: ${parts.join(", ") || "none"}.</p>
        </div>
        <div class="panel-actions">
          <button class="button button-quiet" type="button" data-action="discard">Discard</button>
          <button class="button" type="button" data-action="save"${chosen.size ? "" : " disabled"}>Add ${chosen.size} to the database</button>
        </div>
      </div>

      ${pending.warnings.length ? `<ul class="warnings">${pending.warnings.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>` : ""}

      ${rows.length ? `
      <div class="table-wrap">
        <table class="db preview">
          <thead>
            <tr>
              <th scope="col"><span class="visually-hidden">Add</span></th>
              <th scope="col">Hackathon</th>
              <th scope="col">Tier</th>
              <th scope="col">Dates</th>
              <th scope="col">Result</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((r, i) => {
              if (!r.ok) {
                const title = r.raw && typeof r.raw === "object" && r.raw.title ? r.raw.title : `Entry ${i + 1}`;
                return `
                <tr class="row is-bad">
                  <td></td>
                  <th scope="row"><span class="row-title">${esc(title)}</span></th>
                  <td colspan="2"></td>
                  <td><span class="bad-label">Cannot add</span><ul class="problems">${r.errors.map((e) => `<li>${esc(e)}</li>`).join("")}</ul></td>
                </tr>`;
              }
              const h = r.item;
              return `
              <tr class="row">
                <td><input type="checkbox" data-pick="${esc(h.id)}" aria-label="Add ${esc(h.title)}"${chosen.has(h.id) ? " checked" : ""}></td>
                <th scope="row"><span class="row-title">${esc(h.title)}</span><span class="cell-note">${esc(h.organizer)}</span></th>
                <td><span class="tag tag-${esc(h.tier)}">${h.tier === "flagship" ? "Flagship" : "Major"}</span></td>
                <td class="num">${esc(store.formatRange(h.start_date, h.end_date))}${h.registration_deadline ? `<span class="cell-note">Register by ${esc(store.formatDate(h.registration_deadline))}</span>` : ""}</td>
                <td>${esc(CHANGE_TEXT[r.change])}<span class="cell-note">${esc(h.tier_reason)}</span></td>
              </tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>` : ""}

      ${pending.rejected.length ? `
      <details class="rejected">
        <summary>The model skipped ${pending.rejected.length} that did not meet the brand rules</summary>
        <ul>${pending.rejected.map((r) => `<li><span>${esc(r?.title || "Untitled")}</span> <span class="muted">${esc(r?.reason || "No reason given")}</span></li>`).join("")}</ul>
      </details>` : ""}
    </section>`;
}

function localPanel() {
  const local = store.getImported();
  if (!local.length) return "";
  return `
    <section class="notice local" aria-labelledby="local-title">
      <h2 id="local-title">${local.length} imported hackathon${local.length === 1 ? " is" : "s are"} only in this browser</h2>
      <p>To keep ${local.length === 1 ? "it" : "them"} and see ${local.length === 1 ? "it" : "them"} on other devices, download the database and replace <code>data/hackathons.json</code> in the repo with it.</p>
      <div class="actions">
        <button class="button" type="button" data-action="export">Download the database</button>
        <button class="button button-quiet" type="button" data-action="clear-local">Delete these imports</button>
      </div>
    </section>`;
}

export function renderImport(root, { rerender }) {
  root.innerHTML = `
    <div class="view-head">
      <div>
        <h1>Import</h1>
        <p>Drop the file your LLM returned. You check every row before anything is added.</p>
      </div>
    </div>

    ${justSaved ? `<div class="notice saved" role="status"><p>Added ${justSaved} hackathon${justSaved === 1 ? ". It is" : "s. They are"} in the <a href="#/database">database</a> now.</p></div>` : ""}

    ${pending?.error ? `
      <div class="notice notice-error" role="alert">
        <h2>That file could not be read</h2>
        <p>${esc(pending.error)}</p>
        <p class="muted">Ask the model to answer again with only the JSON described in instruction.md.</p>
      </div>` : ""}

    ${pending && !pending.error ? previewTable() : ""}

    <div class="import-grid">
      <div class="dropzone" data-dropzone>
        <input class="visually-hidden" type="file" id="import-file" accept=".json,application/json,text/plain" multiple>
        <p class="drop-title">Drop the .json file here</p>
        <p class="muted">You can drop several at once.</p>
        <label class="button" for="import-file">Choose a file</label>
        <details class="paste">
          <summary>Or paste the model's answer</summary>
          <label class="visually-hidden" for="import-text">The model's answer</label>
          <textarea id="import-text" placeholder="Paste the JSON, with or without its code fence"></textarea>
          <button class="button button-quiet" type="button" data-action="read-text">Check the text</button>
        </details>
      </div>

      <ol class="steps">
        <li>
          <h3>Collect</h3>
          <p>Save screenshots, links and posts about hackathons when you see them.</p>
        </li>
        <li>
          <h3>Ask</h3>
          <p>Send them to Claude, ChatGPT or Gemini with instruction.md attached, and turn on web search so it can check each one.</p>
          <a class="button button-quiet button-small" href="instruction.md" download="instruction.md">Get instruction.md</a>
        </li>
        <li>
          <h3>Drop</h3>
          <p>Drop the file it returns here, check the rows, then add them.</p>
        </li>
      </ol>
    </div>

    ${localPanel()}
  `;

  const zone = root.querySelector("[data-dropzone]");
  const input = root.querySelector("#import-file");

  input.addEventListener("change", async () => {
    if (!input.files.length) return;
    stage(await readFiles(input.files));
    rerender();
  });

  zone.addEventListener("dragover", (e) => {
    e.preventDefault();
    zone.dataset.over = "true";
  });
  zone.addEventListener("dragleave", (e) => {
    if (!zone.contains(e.relatedTarget)) zone.dataset.over = "false";
  });
  zone.addEventListener("drop", async (e) => {
    e.preventDefault();
    zone.dataset.over = "false";
    if (!e.dataTransfer.files.length) return;
    stage(await readFiles(e.dataTransfer.files));
    rerender();
    root.querySelector("#preview-title, .notice-error")?.scrollIntoView({ block: "start" });
  });

  root.onchange = (e) => {
    const pick = e.target.closest("[data-pick]");
    if (!pick) return;
    if (pick.checked) chosen.add(pick.dataset.pick);
    else chosen.delete(pick.dataset.pick);
    const save = root.querySelector('[data-action="save"]');
    save.textContent = `Add ${chosen.size} to the database`;
    save.disabled = !chosen.size;
  };

  root.onclick = (e) => {
    const action = e.target.closest("[data-action]")?.dataset.action;
    if (!action) return;

    if (action === "read-text") {
      const text = root.querySelector("#import-text").value;
      if (!text.trim()) return toast("Paste the model's answer first.");
      stage(readText(text));
      rerender();
    } else if (action === "discard") {
      pending = null;
      rerender();
    } else if (action === "save") {
      const items = pending.results.filter((r) => r.ok && chosen.has(r.item.id)).map((r) => r.item);
      store.saveImported(items);
      pending = null;
      justSaved = items.length;
      rerender();
      toast(`Added ${items.length} to the database.`);
    } else if (action === "export") {
      store.downloadJson("hackathons.json", store.exportDatabase());
    } else if (action === "clear-local") {
      if (!confirm("Delete every hackathon imported in this browser? Ones already in the repo stay.")) return;
      store.clearImported();
      justSaved = 0;
      rerender();
      toast("Imports deleted.");
    }
  };
}
