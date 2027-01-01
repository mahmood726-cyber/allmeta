/* shared/project-save.js — single-file cross-app project save/restore.
 *
 * Ahmadmeta apps persist their state in localStorage (autosave, url-state, the ma-studies-v1
 * bus, per-app keys). Because localStorage is shared across all same-origin app pages, a
 * snapshot taken on ANY page captures the whole review workspace, and restoring it makes
 * that state available to every app. This gives RevMan-style project portability while
 * staying fully offline and single-file (one .json you can email or archive).
 *
 * snapshot()      → { _schema, savedAt, app, entries:{key:value,…} } of all localStorage.
 * download(name)  → save the snapshot as a .json file.
 * restore(obj)    → write the entries back to localStorage; returns the count restored. All or nothing: when the
 *                   browser refuses a write (storage full or blocked) the earlier entries are put back and it throws.
 * leftOver(obj)   → keys in this browser that are not in the file (an earlier review's data, which a load keeps).
 * importFile(f)   → parse an uploaded .json and restore it (Promise<count>).
 * install({target}) → mount "Save project" / "Load project" controls into an element.
 *
 * No external dependency; no network.
 */
(function (global) {
  "use strict";
  var SCHEMA = "allmeta-project-v1";

  function _now() { try { return new Date().toISOString(); } catch (e) { return null; } }

  // Secrets that must NEVER ride out in (or be overwritten by) an emailable
  // project file: the TruthCert HMAC signing key (its whole point is to prove
  // authorship — leaking it lets anyone forge receipts under your identity),
  // and any stored API/LLM/auth token.
  // Also living-meta's HMAC signing key, and the account session of shared/alm-auth.js (access and refresh tokens).
  var SECRET = /(^truthcert-hmac-key$)|(^living-meta-sign-key$)|(^alm-auth-session)|(-ai-key$)|(-api-key$)|(_token$)|(^.*apikey.*$)/i;

  function snapshot() {
    var entries = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (SECRET.test(k)) continue;   // never export secrets
        entries[k] = localStorage.getItem(k);
      }
    } catch (e) {}
    var app = "";
    try { app = (location.pathname.split("/").filter(Boolean).slice(-2, -1)[0]) || ""; } catch (e) {}
    return { _schema: SCHEMA, savedAt: _now(), app: app, count: Object.keys(entries).length, entries: entries };
  }

  function download(filename) {
    var snap = snapshot();
    if (typeof document === "undefined") return snap;
    var blob = new Blob([JSON.stringify(snap, null, 2)], { type: "application/json" });
    var url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = filename || ("ahmadmeta-project-" + (snap.savedAt || "").replace(/[:.]/g, "-").slice(0, 19) + ".json");
    document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 0);
    return snap;
  }

  // Restore. opts.clear=true wipes existing keys first (full replace); default merges.
  function restore(obj, opts) {
    opts = opts || {};
    if (!obj || obj._schema !== SCHEMA || !obj.entries || typeof obj.entries !== "object" || Array.isArray(obj.entries)) {
      throw new Error("Not a valid Ahmadmeta project file (expected _schema=\"" + SCHEMA + "\").");
    }
    var keys = Object.keys(obj.entries).filter(function (k) { return !SECRET.test(k); });   // never let a project file overwrite local secrets
    keys.forEach(function (k) {
      if (typeof obj.entries[k] !== "string") throw new Error("This project file is damaged: its entry \"" + k + "\" is not text. Nothing was loaded.");
    });
    var before = {}, written = [], k;
    try {
      for (var i = 0; i < localStorage.length; i++) { k = localStorage.key(i); before[k] = localStorage.getItem(k); }
      if (opts.clear) Object.keys(before).forEach(function (k) { if (!SECRET.test(k)) localStorage.removeItem(k); });   // keep the signing key and API keys
      keys.forEach(function (k) { localStorage.setItem(k, obj.entries[k]); written.push(k); });
    } catch (e) {
      // Half a review is worse than none: put back what was here, and say so.
      try {
        // Only what this load wrote: a refused write leaves the old value in place, so it must not be removed.
        written.forEach(function (k) { localStorage.removeItem(k); });
        (opts.clear ? Object.keys(before) : written).forEach(function (k) { if (k in before) localStorage.setItem(k, before[k]); });
      } catch (e2) {}
      throw new Error("the browser's storage is full or blocked, so the project was not loaded and nothing was changed. Free some space (or leave private browsing) and load the file again.");
    }
    return keys.length;
  }

  function leftOver(obj) {
    var out = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!SECRET.test(k) && !Object.prototype.hasOwnProperty.call(obj.entries, k)) out.push(k);
      }
    } catch (e) {}
    return out.sort();
  }

  function importFile(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { try { var obj = JSON.parse(String(r.result)), n = restore(obj); api.kept = leftOver(obj); resolve(n); } catch (e) { reject(e); } };
      r.onerror = function () { reject(new Error("Could not read file.")); };
      r.readAsText(file);
    });
  }

  function install(opts) {
    opts = opts || {};
    if (typeof document === "undefined") return false;
    var host = typeof opts.target === "string" ? document.querySelector(opts.target) : opts.target;
    if (!host) return false;
    var status = function (msg) { var s = host.querySelector(".alm-proj-status"); if (s) s.textContent = msg; };
    host.innerHTML =
      "<div class='alm-proj' style='display:flex;gap:.5rem;align-items:center;flex-wrap:wrap'>" +
      "<button type='button' class='alm-proj-save'>💾 Save project</button>" +
      "<label class='alm-proj-load' style='cursor:pointer;text-decoration:underline'>📂 Load project<input type='file' accept='.json,application/json' style='display:none'></label>" +
      "<span class='alm-proj-status' role='status' aria-live='polite' style='font-size:.8rem;opacity:.8'></span>" +
      "<div class='alm-proj-kept' style='flex-basis:100%;font-size:.85rem' hidden><span></span> <button type='button' class='alm-proj-drop'></button></div></div>";
    // A load adds to what is here. Say which earlier entries stay, or the last review's risk of bias or GRADE table
    // is read as part of the one just loaded.
    var kept = [], keptBox = host.querySelector(".alm-proj-kept"), drop = host.querySelector(".alm-proj-drop");
    function showKept(keys) {
      kept = keys || []; keptBox.hidden = !kept.length;
      if (!kept.length) return;
      keptBox.querySelector("span").textContent = kept.length + (kept.length === 1 ? " item that was" : " items that were") + " already in this browser " +
        (kept.length === 1 ? "is" : "are") + " not in this file and " + (kept.length === 1 ? "was" : "were") + " kept: " +
        kept.slice(0, 8).join(", ") + (kept.length > 8 ? " and " + (kept.length - 8) + " more" : "") +
        ". If they belong to another review, the apps will show them together with this one.";
      drop.textContent = "Remove " + (kept.length === 1 ? "that item" : "those " + kept.length + " items");
    }
    drop.addEventListener("click", function () {
      if (!window.confirm("Remove " + kept.length + " saved item" + (kept.length === 1 ? "" : "s") + " that " + (kept.length === 1 ? "is" : "are") + " not in the loaded file? This cannot be undone.")) return;
      var n = kept.length;
      kept.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
      showKept([]); status("Removed " + n + " earlier item" + (n === 1 ? "" : "s") + ".");
      if (opts.onRestore) opts.onRestore(0);
    });
    host.querySelector(".alm-proj-save").addEventListener("click", function () { var s = download(opts.filename); status("Saved " + s.count + " items."); });
    host.querySelector(".alm-proj-load input").addEventListener("change", function (e) {
      var f = e.target.files && e.target.files[0]; if (!f) return;
      e.target.value = ""; // Allow choosing the same file again to fire change.
      importFile(f).then(function (n) { status("Loaded " + n + " items — reopen apps to see restored state."); showKept(api.kept); if (opts.onRestore) opts.onRestore(n); })
        .catch(function (err) { showKept([]); status("Error: " + (err.message || err)); });
    });
    return true;
  }

  var api = { snapshot: snapshot, download: download, restore: restore, leftOver: leftOver, importFile: importFile, install: install, SCHEMA: SCHEMA };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmProject = api;
})(typeof window !== "undefined" ? window : globalThis);
