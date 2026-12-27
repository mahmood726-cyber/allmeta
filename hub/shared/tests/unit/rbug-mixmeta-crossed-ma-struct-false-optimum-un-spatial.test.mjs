// The wider-search check of the covariance-structure panel, extended to UN and the spatial structures.
// Before this, the page reported these fits as converged with no warning although the likelihood is higher
// elsewhere. Found by comparing with a separate dense likelihood and multistart Nelder-Mead on 2,000 random data
// sets; the fixture holds six of them (generated, not research data). metaforAtHigher is metafor 4.8-0 (webR,
// R 4.5.1) with tau2 and rho fixed at the higher point; metaforDefault is its fit from its own starting values.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const require = createRequire(import.meta.url);
const G = require("../../../../crossed-ma/struct.js");
const K = require("../../../../crossed-ma/page-kit.js");

const CASES = JSON.parse(readFileSync(new URL("./rbug-mixmeta-crossed-ma-struct-false-optimum-un-spatial.json", import.meta.url), "utf8"));
// ---- the panel: warning, labels and the opt-in control (the real render/run code, DOM stubbed) ----
const panel = readFileSync(new URL("../../../../crossed-ma/struct-panel.js", import.meta.url), "utf8");
const renderSrc = panel.slice(panel.indexOf("  function meansPlot("), panel.indexOf("  function rName("));
const scriptSrc = panel.slice(panel.indexOf("  function rName("), panel.indexOf("  function csv("));
const actions = panel.slice(panel.indexOf("  function csv("), panel.indexOf('  $("almst-run").addEventListener'));
const EX = JSON.parse(panel.match(/\/\*EXAMPLES\*\/(\{.*?\})\/\*END-EXAMPLES/s)[1]);
function panelRun(d, struct, method, { restarts = false, compare = false } = {}) {
  const input = { ...d, struct, method, innerName: "inner", outerName: "outer", test: "z", level: 0.95, restarts };
  const elements = {}, status = {};
  const $ = (id) => elements[id] ||= { checked: id === "almst-compare" ? compare : id === "almst-restarts" ? restarts : false, classList: { remove() {} } };
  const context = vm.createContext({ K, G, $, window: {}, last: null, ORDER: ["UN", "CS", "HCS", "ID", "DIAG", "AR", "HAR", "CAR"], SPATIAL: ["SPEXP", "SPGAU", "SPLIN", "SPRAT", "SPSPH"],
    readInputs: () => ({ input: { ...input, restarts: $("almst-restarts").checked }, issues: [], notes: [] }),
    setStatus: (kind, text) => Object.assign(status, { kind, text }), clearOut: (message) => assert.fail(message) });
  vm.runInContext(renderSrc + scriptSrc + actions + "\nrun();", context);
  return { ...context.window.__almStruct, status, html: $("almst-out").innerHTML, csv: vm.runInContext("csv()", context), r: vm.runInContext("rScript(last.input, last.fit)", context) };
}

for (const c of CASES) {
  test(`${c.id}: the default numbers are main's, and the higher point is announced`, () => {
    const f = G.fit(c.input);
    assert.ok(Math.abs(f.logLik - c.main) < 1e-9, `default ${f.logLik}, main ${c.main}`);
    assert.equal(f.restarted, false);
    assert.ok(f.higherMaximum, "no warning");
    assert.ok(Math.abs(f.higherMaximum.logLik - c.metaforAtHigher) < 2e-5, `${f.higherMaximum.logLik} against metafor ${c.metaforAtHigher}`);
    const g = G.fit({ ...c.input, restarts: true });
    assert.equal(g.restarted, true);
    assert.equal(g.converged, true);
    assert.equal(g.logLik, f.higherMaximum.logLik);
    assert.ok(Number.isFinite(g.AIC) && g.parms === f.parms);
  });
}

test("panel: the warning names the search that was made, and the R code gives starting values", () => {
  for (const c of CASES) {
    const inp = c.input, spatial = !!inp.coords;
    const d = { yi: inp.yi, vi: inp.vi, inner: inp.inner, outer: inp.outer, fixed: inp.fixed, rhoW: 0, ...(spatial ? { coords: inp.coords, coordNames: ["x", "y"], distance: "euclidean" } : {}) };
    const p = panelRun(d, inp.struct, inp.method);
    assert.match(p.html, /id="almst-higher"/, c.id);
    assert.match(p.html, spatial ? /the range held at each value of a grid/ : /further starting values for the whole covariance matrix|the correlation held at each value/, c.id);
    assert.match(p.r, /NOT THE MAXIMUM/, c.id);
    assert.match(p.r, /control = list\(tau2\.init = .*rho\.init = /, c.id);
  }
});
