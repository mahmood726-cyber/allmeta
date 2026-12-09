// Codex review of #795 (319ceb4c), four blockers. Fail-first on that head.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const ENGINE = path.join(__dirname, "..", "..", "shared", "recurrent-events-ma.js");
const E = require(ENGINE);

const rowsOf = (pairs, t) => pairs.map(([eT, eC], i) => ({ label: "s" + i, eT, tT: t, nT: null, eC, tC: t, nC: null }));

test("one-stage fit uses a converged quadrature mode (SciPy reference: log RR 3.453380, tau2 8.772567, ll -14.850757)", () => {
  const r = E.fitCMEL(rowsOf([[10, 90], [99, 1], [99, 1], [99, 1], [99, 1]], 100));
  assert.ok(r.ok, r.error);
  assert.ok(Math.abs(r.mu - 3.453380) < 1e-4, String(r.mu));
  assert.ok(Math.abs(r.tau2 - 8.772567) < 1e-3, String(r.tau2));
  assert.ok(Math.abs(r.loglik - -14.850757) < 1e-5, String(r.loglik));
});

test("a maximum with tau inside (0, 0.05) is found, not reported as tau2 = 0", () => {
  const r = E.fitCMEL(rowsOf([[49700, 50300], [50300, 49700]], 100000));
  assert.ok(r.ok, r.error);
  const atSmall = E._cmelLL([{ x: 49700, m: 100000, off: 0 }, { x: 50300, m: 100000, off: 0 }], 0, 0.01).ll;
  assert.ok(r.loglik >= atSmall - 1e-9, `reported ${r.loglik} < ${atSmall} at tau = 0.01`);
  assert.ok(r.tau2 > 0);
});

// minimal DOM for the page script
function loadPage() {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const inline = html.slice(html.lastIndexOf("<script>") + 8, html.lastIndexOf("</script>"));
  const els = {}, listeners = {};
  const el = (id) => els[id] || (els[id] = { id, value: "", innerHTML: "", textContent: "", hidden: false, dataset: {},
    querySelector() { return el(id + ">tbody"); }, addEventListener(t, f) { (listeners[id + ":" + t] = listeners[id + ":" + t] || []).push(f); } });
  const window = {};
  const ctx = vm.createContext({ window, document: { getElementById: el, documentElement: { dataset: {} } }, console });
  vm.runInContext(fs.readFileSync(ENGINE, "utf8"), ctx);
  vm.runInContext(inline, ctx);
  return { el, fire: (id, t) => (listeners[id + ":" + t] || []).forEach((f) => f({})) };
}

test("Verify in R keeps reported NB estimates and CIs (rr, lo, hi) and applies them first", () => {
  const p = loadPage();
  p.el("src").value = "A,10,100,50,20,100,50,,2,1,4\nB,10,100,50,20,100,50,,2,1,4";
  p.fire("btn-run", "click");
  p.fire("btn-rscript", "click");
  const s = p.el("rscript").value;
  assert.match(s, /rr = c\(2, 2\)/); assert.match(s, /lo = c\(1, 1\)/); assert.match(s, /hi = c\(4, 4\)/);
  assert.match(s, /ynb <- ifelse\(is\.na\(d\$rr\), .*log\(d\$rr\)\)/);
});

test("editing the input invalidates the cached rows: the R script never shows stale data", () => {
  const p = loadPage();                                          // the example is loaded and run on start
  p.el("src").value = "C,20,100,50,10,100,50\nD,20,100,50,10,100,50";
  p.fire("src", "input");
  p.fire("btn-rscript", "click");
  const s = p.el("rscript").value;
  assert.doesNotMatch(s, /Amsterdam/);
  assert.match(s, /"C", "D"/);
});

test("a first row of NA values is data (refused), not a header", () => {
  const r = E.parseText("A, NA, NA, NA, NA, NA, NA\nB, 1, 10, 5, 2, 10, 5");
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /line 1/);
});
