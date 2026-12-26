// Node harness for webr-validator/index.html: runs the page's own main script in a vm with a minimal DOM and the
// real shared/stats-qt.js and shared/ma-core.js, pastes R output into "Parse & compare" and reports the verdict.
// Used by test_incomplete_r_output.py. argv[2]: JSON list of {name, drop: [fields], replace: {field: text}}.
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
  navigator: {}, Toast: { show(m) { sb.__toasts.push(m); } }, __toasts: [], confirm: () => true,
  URL: { createObjectURL: () => "blob:", revokeObjectURL() {} }, Blob: function () {},
};
sb.window = sb; sb.addEventListener = () => {};
vm.createContext(sb);
for (const f of ["shared/stats-qt.js", "shared/ma-core.js"]) vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), sb, { filename: f });
const main = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes("function browserFit"));
vm.runInContext(main, sb, { filename: "webr-validator/index.html" });
// The example's R output exactly as the page's own script prints it (built from the browser fit, so it matches).
const studies = el("f-data").value.split("\n").filter(l => l.trim() && l[0] !== "#").map(l => { const p = l.split(/\s*,\s*/); return { est: +p[1], se: +p[2], v: p[2] * p[2] }; });
const fit = sb.__almValidatorFit(studies, "PM", "z");
const FIELDS = [["estimate", "estimate"], ["se", "se"], ["ci_lb", "ci.lb"], ["ci_ub", "ci.ub"], ["tau2", "tau^2"], ["I2", "I^2"], ["QE", "QE"]]
  // main also compares the prediction interval when the page computes one; R prints it as pi.lb / pi.ub
  .concat(fit.pi_lb != null ? [["pi_lb", "pi.lb"], ["pi_ub", "pi.ub"]] : []);
const out = {};
for (const c of JSON.parse(process.argv[2])) {
  const text = FIELDS.filter(([k]) => !(c.drop || []).includes(k))
    .map(([k, name]) => ((c.rename || {})[k] || name) + "=" + (c.replace && k in c.replace ? c.replace[k] : fit[k].toFixed(10))).join("\n") + "\n" + (c.append || "").replace("%QE%", fit.QE.toFixed(10));
  sb.__toasts.length = 0;
  el("f-r-output").value = text; el("btn-parse-r").fire("click");
  out[c.name] = { status: el("status").textContent, compare: el("compare-host").textContent, toasts: sb.__toasts.slice() };
}
process.stdout.write(JSON.stringify(out));
