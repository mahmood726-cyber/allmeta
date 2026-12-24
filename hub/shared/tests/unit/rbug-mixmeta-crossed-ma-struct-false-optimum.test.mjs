// mixmeta 1.2.2 register row 1 (a structured between-study covariance stops at a false optimum and says
// "converged"), checked on the covariance-structure panel of crossed-ma (crossed-ma/struct.js).
//
// What main did, on simulated sets with little or no heterogeneity (6 to 20 studies, 3 or 4 levels):
//   - CS, AR, CAR: stopped at tau2 = 0 with converged = true although the likelihood rises along another
//     correlation. With every variance at 0 the correlation is not in the likelihood, so its gradient is 0.
//     Set A below: CAR REML 19.169980 where the ID structure on the same page (CAR with rho = 0) gives
//     19.184370; AR ML 22.114995 against 22.143661; CS ML 22.114995 against 22.266188.
//   - HCS, HAR: stopped at a lower local maximum. Seed 93, HAR ML: -1.514668 against 0.838458.
//     Seed 144, HCS REML: 1.312258 against 2.418722. Seed 5, AR REML: 36.739817 against 36.767794.
// Independent checks: (1) metafor 4.8-0 (webR, R 4.5.1) rma.mv(..., random = ~ inner | outer, struct = ...)
// reaches the higher values (set A: 19.1843703881, 22.1436612421, 22.2661884461 from its default start;
// seeds 93, 144, 5: 0.838458357786, 2.41872161201, 36.7677940376 when started near that point, and the lower
// values -1.5146681464, 1.31225828826, 36.7398172842 from its default start, so R stops where main stopped);
// (2) a separate multistart Nelder-Mead optimiser of a dense likelihood agrees to 1e-9;
// (3) in this file, a dense likelihood written here is evaluated at the fitted parameters.
//
// Decision applied 24 Dec 2026 (second): the DEFAULT result stays exactly what main gives (the fit from the standard
// starting values). The wider search runs as a check; when it finds a higher log-likelihood, fit() returns
// `higherMaximum` (both log-likelihoods and the gap) and the panel shows a warning with an opt-in control;
// `restarts: true` (the opt-in) returns the higher fit, marked `restarted`.
// metafor 4.8-0 default start, re-run 24 Dec in webR (default control): seeds 93, 144 and 5 stop where main stops
// (-1.5146681464, 1.312258288264, 36.73981728423); on set A metafor's default start reaches the HIGHER values
// (19.18437038812, 22.14366124206, 22.26618844609), so there main's default does not equal metafor's.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const G = require("../../../../crossed-ma/struct.js");

// seeded generator of the simulated sets (mulberry32 + Box-Muller), as in the scratch battery
function rng(seed) {
  let s = seed >>> 0;
  const u = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const n = () => { let a = 0; while (a === 0) a = u(); return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * u()); };
  return { u, n };
}
function simulated(seed) {
  const R = rng(9000 + seed), m = 3 + (seed % 2), nO = 6 + Math.floor(R.u() * 14), t = [0, 0, 0.002, 0.02][seed % 4], miss = seed % 2 === 0 ? 0.3 : 0;
  const d = { yi: [], vi: [], inner: [], outer: [], fixed: seed % 3 ? "levels" : "intercept", rhoW: 0 };
  for (let o = 0; o < nO; o++) for (let a = 0; a < m; a++) {
    if (R.u() < miss) continue;
    const v = 0.005 + 0.045 * R.u();
    d.yi.push(0.2 * a + Math.sqrt(t) * R.n() + Math.sqrt(v) * R.n()); d.vi.push(v); d.inner.push(String(a + 1)); d.outer.push("s" + o);
  }
  return d;
}
const A = {
  yi: [0.0018, 0.2211, 0.2505, 0.1364, 0.3164, 0.0113, 0.4036, 0.1569, -0.0676, -0.136, 0.3628, -0.0529, 0.0301, 0.4186, 0.0958, 0.1328, 0.599, 0.4332, 0.0171, -0.0335, 0.411, 0.3425, -0.077, 0.1231, 0.0163, 0.324, 0.0922, 0.2648, 0.1871, -0.2194, 0.2453, 0.2974, 0.1481, 0.0541, 0.2606, 0.2665, 0.208, 0.4886, -0.1004, 0.3982, 0.46, -0.0204, 0.1022],
  vi: [0.0406, 0.0172, 0.0273, 0.0236, 0.034, 0.0311, 0.0434, 0.0328, 0.0321, 0.0284, 0.0351, 0.0489, 0.0302, 0.0065, 0.0301, 0.0223, 0.028, 0.0171, 0.0471, 0.0105, 0.0172, 0.0473, 0.0381, 0.0344, 0.0359, 0.0111, 0.0168, 0.04, 0.0075, 0.0252, 0.0221, 0.0063, 0.0211, 0.0444, 0.0303, 0.0135, 0.0232, 0.0106, 0.0488, 0.0393, 0.0161, 0.0393, 0.0322],
  inner: "1212312312312312331231231312312311232312313".split(""),
  outer: "0,0,1,1,1,2,2,2,4,4,4,5,5,5,6,6,6,7,8,8,8,9,9,9,10,10,11,11,11,12,12,12,13,14,14,14,15,15,16,16,16,17,17".split(",").map((x) => "s" + x),
  fixed: "levels", rhoW: 0,
};
const K = require("../../../../crossed-ma/page-kit.js");
const fit = (d, struct, method, more) => G.fit({ ...d, struct, method, ...more });
const wide = (d, struct, method) => fit(d, struct, method, { restarts: true });      // the opt-in
const near = (a, b, tol) => Math.abs(a - b) < tol;

// Dense ML log-likelihood of an intercept-only model with G_ab = tau_a tau_b rho^|a-b| (HAR), written here.
function denseHarML(d, tau2, rho) {
  const n = d.yi.length, M = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    if (i === j) M[i][j] = d.vi[i];
    if (d.outer[i] === d.outer[j]) { const a = +d.inner[i] - 1, b = +d.inner[j] - 1; M[i][j] += Math.sqrt(tau2[a] * tau2[b]) * Math.pow(rho, Math.abs(a - b)); }
  }
  const L = Array.from({ length: n }, () => new Array(n).fill(0)); let logdet = 0;
  for (let j = 0; j < n; j++) {
    let s = M[j][j]; for (let k = 0; k < j; k++) s -= L[j][k] * L[j][k];
    L[j][j] = Math.sqrt(s); logdet += 2 * Math.log(L[j][j]);
    for (let i = j + 1; i < n; i++) { let t = M[i][j]; for (let k = 0; k < j; k++) t -= L[i][k] * L[j][k]; L[i][j] = t / L[j][j]; }
  }
  const solve = (b) => { const x = new Array(n); for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i][k] * x[k]; x[i] = s / L[i][i]; } return x; };
  const z1 = solve(new Array(n).fill(1)), zy = solve(d.yi); let S = 0, Sy = 0, Syy = 0;
  for (let i = 0; i < n; i++) { S += z1[i] * z1[i]; Sy += z1[i] * zy[i]; Syy += zy[i] * zy[i]; }
  return -0.5 * (n * Math.log(2 * Math.PI) + logdet + Syy - Sy * Sy / S);
}

// Main's numbers (origin/main 10e1d8970, crossed-ma/struct.js), pinned as the default.
const MAIN = {
  "A CAR REML": { ll: 19.16997968244166, tau2: [0] },
  "A AR ML": { ll: 22.114995116115004, tau2: [0] },
  "A CS ML": { ll: 22.114995116115004, tau2: [0] },
  "93 HAR ML": { ll: -1.5146681463996607, tau2: [0.059015011215416746, 0.04631298670316355, 0.001248621929419248, 0.13478108081620274], rho: 0.2561835816577211 },
  "144 HCS REML": { ll: 1.31225828826538 },
  "5 AR REML": { ll: 36.739817287310295, tau2: [0] },
};
const HIGH = { "A CAR REML": 19.1843703881, "A AR ML": 22.1436612421, "A CS ML": 22.2661884461, "93 HAR ML": 0.838458357786, "144 HCS REML": 2.41872161201, "5 AR REML": 36.7677940376 };   // metafor
const CASES = { "A CAR REML": [A, "CAR", "REML"], "A AR ML": [A, "AR", "ML"], "A CS ML": [A, "CS", "ML"], "93 HAR ML": [simulated(93), "HAR", "ML"], "144 HCS REML": [simulated(144), "HCS", "REML"], "5 AR REML": [simulated(5), "AR", "REML"] };

test("default: the numbers are main's (the fit from the standard starting values), on all six examples", () => {
  for (const [name, [d, struct, method]] of Object.entries(CASES)) {
    const f = fit(d, struct, method), m = MAIN[name];
    assert.ok(near(f.logLik, m.ll, 1e-10), `${name}: default logLik ${f.logLik}, main ${m.ll}`);
    assert.equal(f.restarted, false, name);
    assert.equal(f.converged, true, name);
    if (m.tau2) m.tau2.forEach((t, i) => assert.ok(near(f.tau2[i], t, 1e-12), `${name}: tau2 ${f.tau2}`));
    if (m.rho != null) assert.ok(near(f.rho[0], m.rho, 1e-10), name);
    // and identical to a fit with the check switched off: the check changes no reported number
    const off = fit(d, struct, method, { check: false });
    assert.equal(off.higherMaximum, null);
    assert.deepEqual({ ...f, higherMaximum: null }, off, name);
  }
});

test("default: a fit below a higher maximum carries higherMaximum with both log-likelihoods and the gap", () => {
  for (const [name, [d, struct, method]] of Object.entries(CASES)) {
    const h = fit(d, struct, method).higherMaximum;
    assert.ok(h, `${name}: no higherMaximum on a fit that is below the maximum`);
    assert.ok(near(h.defaultLogLik, MAIN[name].ll, 1e-10) && near(h.logLik, HIGH[name], 1e-6), `${name}: ${h.defaultLogLik} -> ${h.logLik}`);
    assert.ok(near(h.gap, HIGH[name] - MAIN[name].ll, 1e-6) && h.gap > 0.01, `${name}: gap ${h.gap}`);
  }
  // the gaps: 0.0144, 0.0287, 0.1512, 2.3531, 1.1065, 0.0280
  assert.ok(near(fit(simulated(93), "HAR", "ML").higherMaximum.gap, 2.353126504, 1e-6));
  // CS ML on set A: the higher point is not a possible covariance matrix, and the warning must be able to say so
  assert.equal(fit(A, "CS", "ML").higherMaximum.indefiniteG, true);
  assert.equal(fit(A, "AR", "ML").higherMaximum.indefiniteG, false);
});

test("opt-in (restarts: true), set A: the higher maxima that metafor reports", () => {
  const id = fit(A, "ID", "REML"), car = wide(A, "CAR", "REML"), ar = wide(A, "AR", "ML"), cs = wide(A, "CS", "ML");
  assert.ok(Math.abs(id.logLik - 19.1843703905) < 1e-7, `ID REML ${id.logLik}`);
  assert.equal(id.higherMaximum, null);
  // CAR contains ID (rho = 0): its maximum cannot be lower. Default (main): 19.169980 with tau2 = 0, converged.
  assert.ok(car.restarted && car.logLik >= id.logLik - 1e-9, `CAR ${car.logLik} below ID ${id.logLik}`);
  assert.ok(Math.abs(car.logLik - 19.1843703881) < 1e-6);                 // metafor
  assert.ok(Math.abs(car.tau2[0] - 0.0005868886) < 1e-7 && car.rho[0] < 1e-6 && car.converged);
  // AR ML: metafor 22.1436612421 (tau2 0.000566121, rho -1). Default (main): 22.114995, tau2 0.
  assert.ok(Math.abs(ar.logLik - 22.1436612421) < 1e-6, `AR ML ${ar.logLik}`);
  assert.ok(Math.abs(ar.tau2[0] - 0.000566121) < 1e-6 && ar.rho[0] < -0.999 && ar.converged && !ar.indefiniteG);
  // CS ML: metafor 22.2661884461 (tau2 0.00166657, rho -1; G is not positive semidefinite there, and the page says so)
  assert.ok(Math.abs(cs.logLik - 22.2661884461) < 1e-6, `CS ML ${cs.logLik}`);
  assert.ok(cs.converged && cs.indefiniteG === true && cs.restarted === true);
  // the opt-in fit still names the default it replaced
  assert.ok(near(cs.higherMaximum.defaultLogLik, 22.114995116115004, 1e-10) && near(cs.higherMaximum.logLik, cs.logLik, 1e-12));
});

test("opt-in, seed 93, HAR ML: the higher maximum (0.838458, metafor when started there); the default is main's and metafor's default-start -1.514668", () => {
  const d = simulated(93), f = wide(d, "HAR", "ML"), def = fit(d, "HAR", "ML");
  assert.equal(d.yi.length, 24);
  assert.ok(f.converged && !f.indefiniteG && f.restarted);
  assert.ok(Math.abs(f.logLik - 0.838458357786) < 1e-6, `HAR ML ${f.logLik}`);
  // independent dense likelihood at the fitted parameters, and at the point where main stopped
  assert.ok(Math.abs(denseHarML(d, f.tau2, f.rho[0]) - f.logLik) < 1e-8);
  const atMain = denseHarML(d, def.tau2, def.rho[0]);
  assert.ok(Math.abs(atMain - (-1.5146681464)) < 1e-8);                   // metafor 4.8-0, default start
  assert.ok(Math.abs(def.logLik - atMain) < 1e-8);
  assert.ok(f.logLik > atMain + 2.3);
});

test("opt-in, seed 144, HCS REML and seed 5, AR REML: the higher maxima that metafor confirms", () => {
  const h = wide(simulated(144), "HCS", "REML");
  assert.ok(h.converged && !h.indefiniteG && Math.abs(h.logLik - 2.41872161201) < 1e-6, `HCS REML ${h.logLik}`);   // default 1.312258
  const a = wide(simulated(5), "AR", "REML");
  assert.ok(a.converged && Math.abs(a.logLik - 36.7677940376) < 1e-6, `AR REML ${a.logLik}`);                       // default 36.739817, tau2 0
  assert.ok(a.tau2[0] > 3e-4 && a.rho[0] < -0.999);
});

test("opt-in: HCS is never reported below CS, nor HAR below AR, when both fits converged (12 simulated sets); the opt-in is never below the default", () => {
  let compared = 0, warned = 0;
  for (let seed = 131; seed <= 142; seed++) {
    const d = simulated(seed);
    for (const [big, small] of [["HCS", "CS"], ["HAR", "AR"]]) {
      const b = wide(d, big, "REML"), s = wide(d, small, "REML"), def = fit(d, big, "REML");
      assert.ok(b.logLik >= def.logLik - 1e-9, `seed ${seed} ${big}: opt-in ${b.logLik} below the default ${def.logLik}`);
      assert.equal(b.restarted, !!def.higherMaximum);
      if (def.higherMaximum) { warned++; assert.ok(near(b.logLik, def.higherMaximum.logLik, 1e-12)); } else assert.equal(b.logLik, def.logLik);
      if (!b.converged || !s.converged) continue;
      compared++;
      assert.ok(b.logLik >= s.logLik - 1e-7, `seed ${seed}: ${big} ${b.logLik} below ${small} ${s.logLik}`);
    }
  }
  assert.ok(compared >= 16, `${compared} comparisons`);
  assert.ok(warned >= 1, `${warned} warnings`);
});

test("a search that runs towards a singular covariance is neither announced nor taken (seed 125, HCS REML)", () => {
  const f = wide(simulated(125), "HCS", "REML"), def = fit(simulated(125), "HCS", "REML");
  assert.equal(f.converged, true);
  assert.ok(f.logLik < 30, `logLik ${f.logLik}`);      // the diverging run reaches 71 and beyond, with a gradient that never vanishes
  if (def.higherMaximum) assert.ok(def.higherMaximum.logLik < 30);
});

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
  const context = vm.createContext({ K, G, $, window: {}, last: null, ORDER: ["UN", "CS", "HCS", "ID", "DIAG", "AR", "HAR", "CAR"], SPATIAL: [],
    readInputs: () => ({ input: { ...input, restarts: $("almst-restarts").checked }, issues: [], notes: [] }),
    setStatus: (kind, text) => Object.assign(status, { kind, text }), clearOut: (message) => assert.fail(message) });
  vm.runInContext(renderSrc + scriptSrc + actions + "\nrun();", context);
  return { ...context.window.__almStruct, status, html: $("almst-out").innerHTML, csv: vm.runInContext("csv()", context), r: vm.runInContext("rScript(last.input, last.fit)", context) };
}
const text = (html, id) => (html.match(new RegExp(`id="${id}"[^>]*>([^<]*)<`)) || [])[1];

test("panel, default: main's numbers with a visible warning that gives both log-likelihoods, the gap and the opt-in button", () => {
  const d = simulated(93), p = panelRun(d, "HAR", "ML");
  assert.ok(near(p.fit.logLik, -1.5146681463996607, 1e-10));
  assert.match(p.html, /id="almst-higher"/);
  assert.match(p.html, /not the highest point of the likelihood/);
  assert.equal(text(p.html, "almst-higher-default"), K.fmt(-1.5146681463996607, 7));
  assert.equal(text(p.html, "almst-higher-ll"), K.fmt(p.fit.higherMaximum.logLik, 7));
  assert.equal(text(p.html, "almst-higher-gap"), K.fmt(p.fit.higherMaximum.gap, 4));
  assert.match(text(p.html, "almst-higher-gap"), /^2\.353/);
  assert.match(p.html, /<button type="button" id="almst-higher-show">Show the fit from the wider search<\/button>/);
  assert.match(p.html, /standard starting values/);
  assert.match(p.html, /metafor from its default starting values stopped at this same lower point on some data sets and reached the higher one on others/);
  assert.doesNotMatch(p.html, /id="almst-restarted"/);
  // the fit line shows the default log-likelihood, and the status is a warning, not a plain "Fitted"
  assert.match(p.html, new RegExp(`id="almst-fit">Log-likelihood ${K.fmt(p.fit.logLik, 7).replace(/[-.]/g, "\\$&")} `));
  assert.equal(p.status.kind, "warn");
  assert.match(p.status.text, /wider search reaches a higher log-likelihood/);
  assert.match(p.csv, /NOT THE MAXIMUM/);
  assert.match(p.r, /# NOT THE MAXIMUM/);
  assert.match(p.r, /tau2\.init = c\(/);
});

test("panel, opt-in: the higher fit is shown and labelled as the wider search, with the default it replaces", () => {
  const p = panelRun(simulated(93), "HAR", "ML", { restarts: true });
  assert.ok(near(p.fit.logLik, 0.838458357786, 1e-6) && p.fit.restarted);
  assert.match(p.html, /id="almst-restarted"/);
  assert.match(p.html, /Shown: the fit from the wider search, not the default result\./);
  assert.equal(text(p.html, "almst-higher-default"), K.fmt(-1.5146681463996607, 7));
  assert.doesNotMatch(p.html, /id="almst-higher"/);
  assert.equal(p.status.kind, "warn");
  assert.match(p.status.text, /wider search \(asked for\), not the default/);
  assert.match(p.csv, /wider search \(asked for\)/);
});

test("panel: a zero-variance false optimum (set A, AR ML) names its cause; an invalid higher point (CS ML) is named", () => {
  const ar = panelRun(A, "AR", "ML"), cs = panelRun(A, "CS", "ML");
  assert.match(ar.html, /with every variance at 0 the correlation drops out of the likelihood/);
  assert.equal(text(ar.html, "almst-higher-gap"), K.fmt(ar.fit.higherMaximum.gap, 4));
  assert.match(cs.html, /not a possible covariance matrix of true effects \(metafor allows it/);
});

test("panel: the comparison table marks every row that is below a higher maximum, and the opt-in rows are labelled", () => {
  const p = panelRun(A, "ID", "ML", { compare: true });
  assert.equal(p.fit.higherMaximum, null);
  const row = (html, s) => html.match(new RegExp(`<tr[^>]*>\\s*<t[dh][^>]*>${s}[\\s\\S]*?</tr>`))?.[0];
  assert.match(row(p.html, "AR"), /not the maximum: a wider search reaches 22\.14366/);
  assert.match(row(p.html, "CS"), /not the maximum: a wider search reaches 22\.26619/);
  assert.doesNotMatch(row(p.html, "DIAG"), /wider search/);
  assert.match(p.html, /id="almst-compare-higher"/);
  assert.equal(p.status.kind, "warn");
  const q = panelRun(A, "ID", "ML", { compare: true, restarts: true });
  assert.match(row(q.html, "AR"), /wider search; the standard starting values stop at 22\.115/);
  assert.doesNotMatch(q.html, /id="almst-compare-higher"/);
});

test("the three built-in examples: no warning, no change, with or without the opt-in (72 fits; AR, HAR and CAR need numeric levels)", () => {
  let n = 0;
  for (const key of ["berkey", "ishak", "hasselblad"]) {
    const L = EX[key].text.split("\n"), H = L[0].split(","), col = (c) => L.slice(1).map((l) => l.split(",")[H.indexOf(c)]);
    const d = { yi: col("yi").map(Number), vi: col("vi").map(Number), inner: col(EX[key].inner), outer: col(EX[key].outer), rhoW: 0 };
    for (const struct of ["UN", "CS", "HCS", "ID", "DIAG", "AR", "HAR", "CAR"]) for (const method of ["REML", "ML"]) for (const fixed of ["levels", "intercept"]) {
      let def; try { def = G.fit({ ...d, struct, method, fixed }); } catch (e) { continue; }
      n++;
      assert.equal(def.higherMaximum, null, `${key} ${struct} ${method} ${fixed}`);
      if (struct === EX[key].struct && fixed === "levels") assert.deepEqual(G.fit({ ...d, struct, method, fixed, restarts: true }), def);
    }
  }
  assert.equal(n, 72);
  const p = panelRun({ yi: [0.47, -0.32, 0.2, -0.6, 0.4, -0.12, 0.26, -0.31, 0.56, -0.39], vi: [0.0075, 0.0077, 0.0057, 0.0008, 0.0021, 0.0014, 0.0029, 0.0015, 0.0148, 0.0304], inner: ["PD", "AL", "PD", "AL", "PD", "AL", "PD", "AL", "PD", "AL"], outer: ["1", "1", "2", "2", "3", "3", "4", "4", "5", "5"], fixed: "levels", rhoW: 0 }, "UN", "REML");
  assert.doesNotMatch(p.html, /almst-higher|almst-restarted/);
  assert.deepEqual({ kind: p.status.kind, text: p.status.text }, { kind: "ok", text: "Fitted for the current input." });
});

// Second review (review-d): the sentence about how the default fit stopped must agree with the convergence message.
// Own simulated set (24 rows, 8 studies, 4 levels), HCS REML: the default fit is NOT converged (the panel prints
// "The optimiser did not bring the gradient below 1e-10") and the wider search reaches 9.810179 (metafor 4.8-0
// evaluates the same value at that point). The warning must not say there that the optimiser stopped with a
// gradient of zero. Where every variance is 0 the stopping point is called a lower point, not a local maximum.
test("panel: the warning does not claim a zero gradient when the default fit did not converge", () => {
  const d = { yi: [-0.0307, 0.1361, 0.2945, -0.116, -0.1026, 0.3418, 0.4173, 0.0197, 0.3373, 0.3777, 0.1231, 0.413, 0.3197, -0.135, 0.1808, 0.1498, 0.1299, 0.3014, -0.124, 0.1184, 0.5224, 0.5728, -0.2024, 0.3836],
    vi: [0.0043, 0.0041, 0.014, 0.0048, 0.0235, 0.0068, 0.0161, 0.0139, 0.0272, 0.0055, 0.0096, 0.0231, 0.0071, 0.0095, 0.0226, 0.0094, 0.0092, 0.0044, 0.0062, 0.005, 0.026, 0.0227, 0.027, 0.0053],
    inner: "1,2,3,1,2,3,4,1,2,3,1,2,3,1,2,1,2,3,1,2,3,4,2,4".split(","), outer: "0,0,0,1,1,1,1,2,2,2,3,3,3,4,4,5,5,5,6,6,6,6,7,7".split(",").map((x) => "o" + x), fixed: "intercept", rhoW: 0 };
  const p = panelRun(d, "HCS", "REML");
  assert.equal(p.fit.converged, false);
  assert.equal(p.fit.higherMaximum.defaultConverged, false);
  assert.ok(Math.abs(p.fit.higherMaximum.logLik - 9.810178933) < 1e-7);
  assert.match(p.html, /id="almst-notconv"/);
  assert.match(p.html, /id="almst-higher"/);
  assert.doesNotMatch(p.html, /stopped with a gradient of zero/);
  assert.match(p.html, /The optimiser did not converge at that lower point/);
  const zero = panelRun(A, "AR", "ML");
  assert.match(zero.html, /stopped with a gradient of zero at a lower point \(with every variance at 0/);
  assert.doesNotMatch(zero.html, /lower local maximum/);
  const reg = panelRun(simulated(93), "HAR", "ML");
  assert.match(reg.html, /stopped with a gradient of zero, but at a lower local maximum;/);
  assert.match(reg.r, /metafor's default start may give either, or another value\./);
});
