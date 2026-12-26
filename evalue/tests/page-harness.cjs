// Drive the E-value page's own scripts in a Node vm with a minimal document
// (the same approach as the paper-22 validation archive's analysis/replay.cjs).
// Usage: node page_driver.cjs <cases.json>   -> prints JSON rows to stdout.
// Each case: {measure, point, lo, hi, rare, se, sd, delta, truev, n11, n10, n01, n00}.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
module.exports = function loadPage(options = {}) {
const page = path.resolve(__dirname, "..", "index.html");
const html = options.html || fs.readFileSync(page, "utf8");
const els = new Map();
function element(id) {
  return { id, value: "", checked: false, hidden: false, validity: { badInput: false }, innerHTML: "",
    textContent: "", dataset: {}, style: {}, listeners: {}, children: [],
    addEventListener(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); },
    replaceChildren() { this.innerHTML = ""; this.children = []; },
    setAttribute() {}, removeAttribute() {}, closest() { return null; },
    appendChild(e) { this.children.push(e); }, insertBefore() {}, parentNode: { insertBefore() {} } };
}
for (const m of html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)) {
  const e = element(m[1]);
  const v = m[0].match(/\bvalue="([^"]*)"/);
  e.value = v ? v[1] : "";
  els.set(e.id, e);
}
els.get("measure").value = "RR";
const document = { readyState: "complete",
  getElementById(id) { if (!els.has(id)) throw Error("Unknown DOM id " + id); return els.get(id); },
  querySelectorAll(sel) { if (sel !== ".footer-note") throw Error("Unknown selector " + sel); return []; },
  createElement: element, addEventListener() {} };
const ctx = { document, console };
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
  const src = (m[1].match(/\bsrc="([^"]+)"/i) || [])[1];
  const file = src ? path.resolve(path.dirname(page), src) : page + "#inline";
  vm.runInContext(src ? ((options.scripts || {})[src] || fs.readFileSync(file, "utf8")) : m[2], ctx, { filename: file });
}
return { ctx, els, html, run(values) { for (const [id, value] of Object.entries(values)) { if (!els.has(id)) els.set(id, element(id)); els.get(id).value = String(value); } els.get("btn-run").listeners.click[0](); return ctx.__almLastEValue(); } };
};
