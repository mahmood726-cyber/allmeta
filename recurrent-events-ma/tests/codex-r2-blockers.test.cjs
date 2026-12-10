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

// Second Codex review of #795
test("a between-study SD above 6 is estimated, not called unidentified (direct integration: tau 11.2602, ll -8.81346)", () => {
  const r = E.fitCMEL([[0, 100], [100, 0], [50, 50]].map(([eT, eC], i) => ({ label: "s" + i, eT, tT: 100, nT: null, eC, tC: 100, nC: null })));
  assert.ok(r.ok, r.error);
  // independent check of the log-likelihood at the reported estimate: trapezoid integration of binomial x normal
  const lf = (n) => { let s = 0; for (let i = 2; i <= n; i++) s += Math.log(i); return s; };
  const ll = (mu, tau) => [[0, 100], [100, 100], [50, 100]].reduce((a, [x, m]) => {
    let S = 0; const N = 40000, L = 9, h = 2 * L / N;
    for (let i = 0; i <= N; i++) { const z = -L + i * h, e = mu + tau * z, lp = -Math.log1p(Math.exp(-Math.abs(e))) + Math.min(e, 0), lq = lp - e;
      S += Math.exp(x * lp + (m - x) * lq + lf(m) - lf(x) - lf(m - x) - z * z / 2); }
    return a + Math.log(S * h / Math.sqrt(2 * Math.PI)); }, 0);
  const tau = Math.sqrt(r.tau2), got = ll(r.mu, tau);
  assert.ok(Math.abs(tau - 11.2602) < 0.02, "tau " + tau); assert.ok(Math.abs(r.mu) < 1e-3, "mu " + r.mu);
  assert.ok(Math.abs(r.loglik - got) < 1e-3, `ll ${r.loglik} vs ${got}`);
  assert.ok(got >= ll(0, 10.5) && got >= ll(0, 12), "not a maximum");
});

test("a reported NB rate ratio is shown beside its SE, not only the ratio from the counts", () => {
  const p = loadPage();
  p.el("src").value = "A,10,100,50,20,100,50,,2,1,4\nB,10,100,50,20,100,50,,2,1,4";
  p.fire("btn-run", "click");
  const s = p.el("per-study").querySelector("tbody").innerHTML;
  assert.match(s, /0\.500 from counts; 2\.000 reported/);
});
