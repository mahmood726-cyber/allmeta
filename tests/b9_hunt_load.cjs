// Shared loader for the tests/b9_hunt_*.test.cjs files (citation-dedup bug hunt).
// Runs the page's inline <script> as-is in a Node vm with a permissive DOM stub, so the tests exercise the
// shipped code (parseInput, dedup, the real Run / export button handlers), not a copy of it.
"use strict";
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");

const HTML_PATH = path.resolve(__dirname, "..", "citation-dedup", "index.html");

function makeElement(id) {
  const listeners = {};
  return {
    id, value: "", textContent: "", innerHTML: "", style: {}, children: [], className: "",
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    click() { (listeners.click || []).forEach(fn => fn({})); },
    appendChild(c) { this.children.push(c); return c; },
    setAttribute() {}, remove() {}, querySelector() { return makeElement(); }, querySelectorAll() { return []; },
    classList: { add() {}, remove() {}, toggle() {} },
  };
}

// values: initial .value of form controls by id. Returns helpers; `downloads` collects every downloadFile() payload.
function loadPage(values) {
  const html = fs.readFileSync(HTML_PATH, "utf8");
  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  if (!m) throw new Error("inline <script> not found in citation-dedup/index.html");
  const els = new Map();
  const downloads = [];
  const document = {
    getElementById(id) {
      if (!els.has(id)) {
        const e = makeElement(id);
        if (values && id in values) e.value = values[id];
        els.set(id, e);
      }
      return els.get(id);
    },
    createElement() { return makeElement(); },
    body: makeElement("body"),
    addEventListener() {},
  };
  function Blob(parts) { this.text = parts.join(""); }
  let lastBlob = null;
  const ctx = vm.createContext({
    document, window: {}, console, setTimeout() {}, clearTimeout() {},
    URL: { createObjectURL(b) { lastBlob = b; return "blob:x"; }, revokeObjectURL() {} },
    Blob,
  });
  // capture downloads: the page's <a download> click is a stub, so record the blob instead
  const origCreate = document.createElement;
  document.createElement = function () {
    const e = origCreate();
    e.click = function () { if (this.download) downloads.push({ name: this.download, text: lastBlob && lastBlob.text }); };
    return e;
  };
  vm.runInContext(m[1], ctx);
  const get = expr => vm.runInContext(expr, ctx);
  return {
    ctx, els, downloads, get,
    el: id => document.getElementById(id),
    run(input, opts) {
      const o = Object.assign({ format: "csv", threshold: "0.85", "year-tol": "1", "req-author": "yes" }, opts || {});
      document.getElementById("input").value = input;
      for (const k of Object.keys(o)) document.getElementById(k).value = o[k];
      document.getElementById("btn-run").click();
      return get("LAST_STATE");
    },
    exportClean() {
      document.getElementById("btn-export-clean").click();
      return downloads[downloads.length - 1].text;
    },
  };
}

module.exports = { loadPage, HTML_PATH };
