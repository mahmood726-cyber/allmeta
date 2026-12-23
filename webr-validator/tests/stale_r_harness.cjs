// Node harness for webr-validator/index.html: runs the page's own main script in a vm with a minimal DOM, the
// real shared/stats-qt.js and shared/ma-core.js, and a stub WebR runner whose answer the test releases. Used by
// test_stale_r_result.py. Prints one JSON object of observations.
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
const defaults = { "f-method": "PM", "f-test": "z", "f-webr-url": "../r-shiny/shinylive/webr/webr.mjs" };
for (const [k, v] of Object.entries(defaults)) el(k).value = v;
el("f-acknowledge").checked = true;
let release = null;
const sb = {
  console, Math, JSON, Promise, setTimeout, URLSearchParams, TextEncoder, crypto: globalThis.crypto,
  document: { getElementById: el, createElement: () => el("_a" + Math.random()), body: el("body") },
  localStorage: { getItem: () => null, setItem() {} },
  location: { search: "", href: "http://127.0.0.1/webr-validator/", protocol: "http:" },
  navigator: {}, Toast: { show(m) { sb.__toasts.push(m); } }, __toasts: [],
  confirm: () => true, URL: { createObjectURL: () => "blob:", revokeObjectURL() {} }, Blob: function (parts) { sb.__blob = parts[0]; },
  // The runner answers only when the test calls release(stdout).
  AlmWebR: { runR: () => new Promise(res => { release = (stdout) => res({ ok: true, stdout, versions: { R: "x", webR: "x", metafor: "x" } }); }) },
};
sb.window = sb; sb.addEventListener = () => {};
vm.createContext(sb);
for (const f of ["shared/stats-qt.js", "shared/ma-core.js"]) vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), sb, { filename: f });
const main = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes("function browserFit"));
vm.runInContext(main, sb, { filename: "webr-validator/index.html" });

// R output exactly as the page's own script prints it, built from the browser fit (so it matches it exactly).
function rOut(method, test) {
  const s = sb.__almValidatorFit(sb.__studies(), method, test), f = x => x.toFixed(10);
  return "estimate=" + f(s.estimate) + "\nse=" + f(s.se) + "\nci.lb=" + f(s.ci_lb) + "\nci.ub=" + f(s.ci_ub) +
    "\ntau^2=" + f(s.tau2) + "\nI^2=" + f(s.I2) + "\nQE=" + f(s.QE) + "\n"
    // the page also compares the prediction interval whenever it computes one (random effects, k >= 2): R prints it as pi.lb / pi.ub
    + (s.pi_lb != null ? "pi.lb=" + f(s.pi_lb) + "\npi.ub=" + f(s.pi_ub) + "\n" : "");
}
sb.__studies = () => el("f-data").value.split("\n").filter(l => l.trim() && l[0] !== "#").map(l => { const p = l.split(/\s*,\s*/); return { est: +p[1], se: +p[2], v: p[2] * p[2] }; });
function setSel(id, v) { el(id).value = v; el(id).fire("input"); el(id).fire("change"); }
const obs = {};
const snap = () => ({ status: el("status").textContent, compare: el("compare-host").textContent });
(async () => {
  // 1. Paste R output for the example (PM, z) and compare: a match.
  el("f-r-output").value = rOut("PM", "z"); el("btn-parse-r").fire("click");
  obs.pasted = snap();
  // 2. Change the test to Knapp-Hartung: R has not been run for this model.
  setSel("f-test", "knha");
  obs.afterTest = snap();
  // 3. Back to the pasted model, re-paste (match), then change the estimator to REML. The example has tau^2 = 0,
  //    so every number is unchanged, but R ran PM, not REML.
  setSel("f-test", "z"); el("btn-parse-r").fire("click");
  setSel("f-method", "REML");
  obs.afterMethod = snap();
  sb.__toasts.length = 0;
  await el("btn-cert")._h.click[0]();
  obs.certToasts = sb.__toasts.slice();
  // 4. A WebR run for PM, z; the data are edited while R runs; R then answers for the earlier data.
  setSel("f-method", "PM");
  const runFor = rOut("PM", "z");
  const p = el("btn-run-webr")._h.click[0]();
  el("f-data").value = el("f-data").value.replace("-0.22, 0.11", "-0.62, 0.11"); el("f-data").fire("input");
  release(runFor); await p;
  obs.afterRun = snap();
  // 5. Codex review of #845: studies the browser cannot fit (numerical range) after a match.
  el("btn-example")._h.click[0](); el("f-r-output").value = rOut("PM", "z"); el("btn-parse-r").fire("click");
  obs.beforeThrow = snap();
  try { el("f-data").value = "A, 1, 1e-100\nB, 2, 1e-100"; el("f-data").fire("input"); } catch (e) { obs.threw = e.message; }
  sb.__toasts.length = 0; sb.__blob = null; await el("btn-cert")._h.click[0]();
  obs.afterThrow = Object.assign(snap(), { blob: sb.__blob });
  // 6. The estimator changes while the receipt is being hashed.
  el("btn-example")._h.click[0](); el("btn-parse-r").fire("click");
  sb.__blob = null; const dl = el("btn-cert")._h.click[0](); setSel("f-method", "REML"); await dl;
  obs.receipt = JSON.parse(sb.__blob); setSel("f-method", "PM");
  // 7. Every study is removed after a match.
  el("btn-parse-r").fire("click"); obs.beforeEmpty = snap();
  el("f-data").value = ""; el("f-data").fire("input"); obs.afterEmpty = snap();
  // Claude API review of #845 @554fd8d4: Compare again, without touching the textarea, after the estimator changed.
  setSel("f-method", "PM"); el("btn-example")._h.click[0](); el("f-r-output").value = rOut("PM", "z"); el("btn-parse-r").fire("click");
  setSel("f-method", "REML"); sb.__toasts.length = 0; el("btn-parse-r").fire("click");
  obs.recompareStale = snap(); sb.__blob = null; await el("btn-cert")._h.click[0](); obs.recompareStaleBlob = sb.__blob;
  setSel("f-method", "PM"); el("btn-parse-r").fire("click"); obs.recompareBack = snap();
  // Codex review of #845 @c50a4f16: a fresh R run for the new inputs can print the same text (REML and PM with
  // tau^2 = 0 on the example; FE no longer prints the same text because only random-effects fits print a prediction interval). Re-pasting it into the box (an input event) after the inputs changed must be accepted.
  setSel("f-method", "PM"); el("btn-example")._h.click[0](); el("f-r-output").value = rOut("PM", "z"); el("btn-parse-r").fire("click");
  setSel("f-method", "REML");
  obs.feSameText = rOut("REML", "z") === el("f-r-output").value;
  el("f-r-output").value = rOut("REML", "z"); el("f-r-output").fire("paste"); el("f-r-output").fire("input");
  el("btn-parse-r").fire("click"); obs.repastedFresh = snap();
  sb.__blob = null; await el("btn-cert")._h.click[0](); obs.repastedFreshBlob = sb.__blob ? JSON.parse(sb.__blob) : null;
  process.stdout.write(JSON.stringify(obs));
})().catch(e => { console.error(e); process.exit(1); });
