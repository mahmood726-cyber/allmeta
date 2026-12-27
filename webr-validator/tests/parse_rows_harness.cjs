// Node harness for webr-validator/index.html: runs the page's own main script in a vm with a minimal DOM and the
// real shared/stats-qt.js and shared/ma-core.js, types each dataset into the studies box and reports the parse
// warnings shown and the R script generated. Used by test_parse_rows.py. argv[2]: JSON {name: text}.
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.resolve(__dirname, "..", "..");
const html = fs.readFileSync(path.join(ROOT, "webr-validator", "index.html"), "utf8");
const els = {};
function el(id) {
  if (els[id]) return els[id];
  const e = { id, value: "", checked: false, hidden: false, disabled: false, className: "", _t: "", _h: {},
    classList: { add() {}, remove() {} }, style: {}, scrollTop: 0, scrollHeight: 0,
    get textContent() { return this._t; }, set textContent(v) { this._t = String(v); },
    get innerHTML() { return this._t; }, set innerHTML(v) { this._t = String(v); },
    addEventListener(t, f) { (this._h[t] = this._h[t] || []).push(f); },
    fire(t) { (this._h[t] || []).forEach(f => f.call(this, {})); }, click() {}, appendChild() {}, removeChild() {} };
  return (els[id] = e);
}
for (const [k, v] of Object.entries({ "f-method": "PM", "f-test": "z", "f-webr-url": "../r-shiny/shinylive/webr/webr.mjs" })) el(k).value = v;
const sb = {
  console, Math, JSON, Promise, setTimeout, URLSearchParams, TextEncoder, crypto: globalThis.crypto,
  document: { getElementById: el, createElement: () => el("_a" + Math.random()), body: el("body") },
  localStorage: { getItem: () => null, setItem() {} },
  location: { search: "", href: "http://127.0.0.1/webr-validator/", protocol: "http:" },
  navigator: {}, Toast: { show() {} }, confirm: () => true,
  URL: { createObjectURL: () => "blob:", revokeObjectURL() {} }, Blob: function () {},
};
sb.window = sb; sb.addEventListener = () => {};
vm.createContext(sb);
for (const f of ["shared/stats-qt.js", "shared/ma-core.js"]) vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), sb, { filename: f });
const main = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes("function browserFit"));
vm.runInContext(main, sb, { filename: "webr-validator/index.html" });
const out = {};
for (const [name, text] of Object.entries(JSON.parse(process.argv[2]))) {
  el("f-data").value = text; el("f-data").fire("input");
  const yi = /yi\s+<- c\(([^)]*)\)/.exec(el("rscript-host").textContent);
  out[name] = { warnings: el("warn-banner").innerHTML, yi: yi ? yi[1] : null, script: el("rscript-host").textContent };
}
process.stdout.write(JSON.stringify(out));
