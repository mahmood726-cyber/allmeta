// mixmeta 1.2.2 register rows 14-15 (a start value printed as an estimate on a fit the data do not identify),
// checked on crossed-ma. With plain random-intercept terms the engine printed "converged" variance components
// on inputs whose restricted likelihood is flat in some direction of the variance components:
//   (a) 4 rows, 3 coefficients, terms s/e: one residual contrast, two variances. Page: sigma2 = 3.6e-5 and
//       0.0871, converged, I2 by term 0.04% and 88.8%. metafor 4.8-0 rma.mv(y, v, mods=~x+z, random=~1|s/e)
//       from sigma2.init (.01,.01), (.5,.01), (.01,.5) returns (0.0200, 0.0791), (0.1940, 0.0095),
//       (0.0098, 0.0832), each with logLik -0.2575446: only one combination is identified.
//   (b) moderators that are dummies for the levels of the random term (REML): the fixed effects remove every
//       between-level contrast. metafor returns its start value (0.01, 0.5, 3 from those starts; logLik
//       -14.6945 each). The page refused, but with "not positive definite at the start values".
// Decision applied 24 Dec 2026 (second): the engine does NOT refuse. It returns the same numbers as main and
// attaches `unidentified` (names of the terms and a message); the terms are marked `unidentified: true`, and the
// page shows a prominent warning and marks every number that depends on the starting value. Where the fit itself
// fails on such data (as on main), the error now gives the reason.
// metafor 4.8-0 re-run 24 Dec (webR): (a) default start (0.013035452, 0.081885819), logLik -0.257544633; the
// coefficients and their SEs differ by start as well (intercept 0.307 SE 0.864; 0.287 SE 0.860; -0.210 SE 0.571;
// 0.317 SE 0.865), so the warning says so. (b) default start 0.0180678; SEs of the intercept 0.128, 0.156, 0.712,
// 1.734 from starts 0.01, default, 0.5, 3, with identical coefficients.
// Independent check in this file: the restricted log-likelihood is the same number along the direction that the
// warning names (logLikAt), and a dense rank calculation of the matrices H D_j H agrees with the warning on
// random designs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const X = require("../../../../shared/crossed-ma.js");
import { readFileSync } from "node:fs";
const pageHtml = readFileSync(new URL("../../../../crossed-ma/index.html", import.meta.url), "utf8");
const near = (a, b, tol) => Math.abs(a - b) < tol;
const flagged = (inp) => { let f = null, msg = null; try { f = X.fit(inp); } catch (e) { msg = e.message; } return { f, msg, un: f ? f.unidentified || null : null, hit: f ? !!f.unidentified : /cannot be told apart from these data|cannot be estimated under REML/.test(msg) }; };

const y = [0.1, 0.4, 0.2, 0.9, 0.3, 0.5, 0.7, 0.15], v = [0.01, 0.01, 0.012, 0.01, 0.02, 0.02, 0.015, 0.011];
const twoTerms = (method, profile = false) => ({ yi: y.slice(0, 4), vi: v.slice(0, 4), columns: { s: ["a", "a", "b", "b"], e: ["1", "2", "3", "4"] },
  terms: ["s/e"], mods: { x: [1, 2, 3, 4], z: [1, 4, 9, 16] }, method, profile });
const dummies = (method) => ({ yi: y, vi: v, columns: { s: ["a", "a", "b", "b", "c", "c", "d", "d"] }, terms: ["s"],
  mods: { x: [1, 1, 0, 0, 0, 0, 0, 0], z: [0, 0, 1, 1, 0, 0, 0, 0], w: [0, 0, 0, 0, 1, 1, 0, 0] }, method, profile: false });

test("the restricted likelihood of (a) is flat along a line of variance components (the data cannot split them)", () => {
  const at = (s) => X.logLikAt(twoTerms("REML"), s).logLik;
  // the three metafor answers from three starts have the same restricted log-likelihood
  const lls = [[0.02004116, 0.07908351], [0.1940445, 0.009482205], [0.009823537, 0.08317059]].map(at);
  lls.forEach((l) => assert.ok(Math.abs(l - lls[0]) < 1e-6, `${l} vs ${lls[0]}`));
});

test("(a) REML with one residual contrast and two variance terms: main's numbers, with the warning attached", () => {
  const f = X.fit(twoTerms("REML", true));
  // main (origin/main 10e1d8970): sigma2 0.00003604716493947825 and 0.0870855716185034, converged, logLik -0.2575446330485116
  assert.ok(near(f.sigma2[0], 0.00003604716493947825, 1e-12) && near(f.sigma2[1], 0.0870855716185034, 1e-12), `sigma2 ${f.sigma2}`);
  assert.ok(near(f.logLik, -0.2575446330485116, 1e-12) && f.converged === true);
  assert.ok(near(f.beta[0], 0.34453986471288545, 1e-10) && near(f.se[0], 0.8692516809769885, 1e-10));
  assert.ok(near(f.terms[0].I2, 0.03677470887225037, 1e-8) && near(f.terms[1].I2, 88.8432293807549, 1e-8));
  // the profile limits main printed are kept in the result (the page marks them)
  assert.ok(f.terms[0].lower === 0 && near(f.terms[0].upper, 30.756998184618716, 1e-6) && near(f.terms[1].upper, 12.30279927385131, 1e-6));
  const u = f.unidentified;
  assert.ok(u, "no warning on a fit whose variances cannot be told apart");
  assert.deepEqual(u.terms, ["s", "s/e"]);
  assert.equal(f.terms[0].unidentified, true); assert.equal(f.terms[1].unidentified, true);
  assert.match(u.message, /variances of "s" and "s\/e" cannot be told apart from these data under REML/);
  assert.match(u.message, /4 rows leave 1 independent contrast after the 3 fixed effects/);
  assert.match(u.message, /depends on the starting value/);
  assert.match(u.message, /metafor returns a different split from each starting value, with the same log-likelihood/);
  assert.match(u.message, /Only the log-likelihood and the combination of these variances/);
  // metafor's coefficients and SEs differ by start on this input, and the warning says so
  assert.equal(u.fixedAffected, true);
  assert.match(u.message, /standard errors, intervals and p-values of the coefficients also change/);
});

test("(b) REML with moderators that are dummies for every level of the term: main's numbers and the reason", () => {
  const f = X.fit(dummies("REML"));
  assert.ok(near(f.logLik, -14.69449590192972, 1e-10), `logLik ${f.logLik}`);          // main, and metafor -14.6944959
  assert.ok(near(f.beta[0], 0.3826923, 1e-6) && near(f.beta[3], 0.0173077, 1e-6));     // metafor: the same from every start
  assert.deepEqual(f.unidentified.terms, ["s"]); assert.deepEqual(f.unidentified.absorbed, ["s"]);
  assert.match(f.unidentified.message, /variance of "s" cannot be estimated under REML/);
  assert.match(f.unidentified.message, /coefficients do not change with it, but their standard errors, intervals and p-values do/);
  // with profile intervals main fails here ("not positive definite at the start values"); the error now gives the reason first
  assert.throws(() => X.fit({ ...dummies("REML"), profile: true }), (e) => {
    assert.match(e.userMessage, /^The variance of "s" cannot be estimated under REML/);
    assert.match(e.userMessage, /the fit itself also failed \(The marginal covariance matrix is not positive definite at the start values\.\)/);
    assert.match(e.userMessage, /so a value from one search is not an estimate: it depends on the starting value/);
    assert.doesNotMatch(e.userMessage, /shown/);
    return true;
  });
});

test("ML on the same inputs is identified: fitted as before, no warning", () => {
  const a = X.fit(twoTerms("ML")), b = X.fit(dummies("ML"));
  assert.equal(a.converged, true); assert.equal(b.converged, true);
  assert.ok(Math.abs(a.logLik - 1.776913506854) < 1e-8);
  assert.ok(Math.abs(b.logLik - (-9.669194453270)) < 1e-8);
  assert.equal("unidentified" in a, false); assert.equal("unidentified" in b, false);
  assert.ok(a.terms.every((t) => !("unidentified" in t)));
});

test("identified fits are untouched: three-level and crossed fits on 8 rows give the same numbers as before", () => {
  const s = ["a", "a", "b", "b", "c", "c", "d", "d"], e = y.map((_, i) => "e" + i), t = ["p", "q", "p", "q", "q", "p", "p", "q"];
  const f = X.fit({ yi: y, vi: v, columns: { s, e }, terms: ["s/e"], method: "REML", profile: false });
  assert.equal(f.converged, true);
  assert.ok(f.sigma2.every((x) => x >= 0 && Number.isFinite(x)));
  const g = X.fit({ yi: y, vi: v, columns: { s, t }, terms: ["s", "t"], mods: { x: [1, 2, 3, 4, 5, 6, 7, 8] }, method: "REML", profile: false });
  assert.equal(g.converged, true);
  assert.equal("unidentified" in f, false); assert.equal("unidentified" in g, false);
  // the default example of the page (Konstantopoulos 2011, district/school): no warning, metafor's log-likelihood
  const EX = JSON.parse(pageHtml.match(/EX = (\{"konst".*\});?\s*$/m)[1]), L = EX.konst.text.split("\n"), H = L[0].split(","), col = (c) => L.slice(1).map((l) => l.split(",")[H.indexOf(c)]);
  assert.equal(EX.konst.terms, "district/school");
  const k = X.fit({ yi: col("yi").map(Number), vi: col("vi").map(Number), columns: { district: col("district"), school: col("school") }, terms: ["district/school"], method: "REML", profile: false });
  assert.ok(near(k.logLik, -7.95872403371, 1e-8), `default example logLik ${k.logLik}`);
  assert.equal("unidentified" in k, false);
});

test("the warning agrees with a dense rank calculation of H D_j H on 600 random designs: identified fits show none", () => {
  let seed = 77;
  const u = () => { seed = (seed + 0x6D2B79F5) >>> 0; let q = seed; q = Math.imul(q ^ (q >>> 15), q | 1); q ^= q + Math.imul(q ^ (q >>> 7), q | 61); return ((q ^ (q >>> 14)) >>> 0) / 4294967296; };
  const rank = (n, Xm, groups, reml) => {
    const p = Xm[0].length, Q = [];
    for (let a = 0; a < p; a++) {
      const c = Xm.map((r) => r[a]);
      for (let pass = 0; pass < 2; pass++) for (const q of Q) { let d = 0; for (let i = 0; i < n; i++) d += c[i] * q[i]; for (let i = 0; i < n; i++) c[i] -= d * q[i]; }
      const nr = Math.hypot(...c); Q.push(c.map((x) => x / nr));
    }
    const H = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0) - (reml ? Q.reduce((s, q) => s + q[i] * q[j], 0) : 0)));
    const mul = (A, B) => A.map((r) => B[0].map((_, j) => r.reduce((s, x, k) => s + x * B[k][j], 0)));
    const basis = [];
    for (const g of groups) {
      const w = mul(mul(H, g.map((a) => g.map((b) => (a === b ? 1 : 0)))), H).flat();
      for (let pass = 0; pass < 2; pass++) for (const b of basis) { let d = 0; for (let k = 0; k < w.length; k++) d += w[k] * b[k]; for (let k = 0; k < w.length; k++) w[k] -= d * b[k]; }
      const nr = Math.hypot(...w); if (nr > 1e-9) basis.push(w.map((x) => x / nr));
    }
    return basis.length;
  };
  let checked = 0, refused = 0, fitted = 0, warnedFits = 0;
  for (let trial = 0; trial < 600; trial++) {
    const n = 3 + Math.floor(u() * 9), na = 2 + Math.floor(u() * 4), nb = 2 + Math.floor(u() * 4), a = [], b = [];
    for (let i = 0; i < n; i++) { a.push("a" + Math.floor(u() * na)); b.push("b" + Math.floor(u() * nb)); }
    const e = a.map((_, i) => "e" + i), kind = Math.floor(u() * 3);
    const columns = kind === 0 ? { a, b } : kind === 1 ? { a, e } : { a, b, e };
    const terms = kind === 0 ? ["a", "b"] : kind === 1 ? ["a/e"] : ["a", "b", "e"];
    const groups = kind === 0 ? [a, b] : kind === 1 ? [a, e] : [a, b, e];
    const np = Math.floor(u() * 4), mk = Math.floor(u() * 3), mods = {};
    for (let m = 0; m < np; m++) mods["m" + m] = mk === 0 ? a.map(() => u() - 0.5) : mk === 1 ? a.map((x) => (x === "a" + m ? 1 : 0)) : b.map((x) => (x === "b" + m ? 1 : 0));
    const yi = a.map(() => u() - 0.5), vi = a.map(() => 0.01 + 0.1 * u());
    for (const method of ["REML", "ML"]) {
      const r = flagged({ yi, vi, columns, terms, mods, method, profile: false }), msg = r.hit ? "flagged" : null;
      if (r.msg && !r.hit) continue;                                                             // other refusals
      if (r.f) fitted++;
      if (r.un) { warnedFits++; assert.ok(r.un.terms.length >= 1 && r.f.terms.some((t) => t.unidentified)); }
      const Xm = yi.map((_, i) => [1].concat(Object.keys(mods).map((m) => mods[m][i])));
      const deficient = rank(n, Xm, groups, method === "REML") < groups.length;
      assert.equal(!!msg, deficient, `trial ${trial} ${method} ${terms}: warning ${!!msg}, rank deficient ${deficient}`);
      checked++; if (msg) refused++;
    }
  }
  assert.ok(checked > 500 && refused > 30 && warnedFits > 15 && fitted > warnedFits, `${checked} checked, ${refused} flagged, ${warnedFits} of them fitted with the warning, ${fitted} fitted`);
});

// ---- the page: the real runOnce() of crossed-ma/index.html with the DOM stubbed ----
const K = require("../../../../crossed-ma/page-kit.js");
import vm from "node:vm";
function pageRun(input) {
  const script = pageHtml.slice(pageHtml.indexOf("    function clearOutputs("), pageHtml.indexOf("    function rName("));
  const els = {}, $ = (id) => els[id] ||= { innerHTML: "", disabled: false };
  const ctx = vm.createContext({ K, G: X, $, window: {}, last: null, readInputs: () => ({ input, issues: [], notes: [] }) });
  vm.runInContext(script + "\nvar ok = runOnce();", ctx);
  return { result: $("result").innerHTML, components: $("components").innerHTML, plot: $("plot").innerHTML, csv: vm.runInContext("csv()", ctx) };
}
const colsOf = (html, id) => { const t = html.slice(html.indexOf(`id="${id}"`)); return [...t.slice(0, t.indexOf("</table>")).matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((m) => m[1].replace(/<[^>]+>/g, "")); };

test("page, (a): prominent warning; the numbers main printed are kept and marked; the interval is not shown as estimable", () => {
  const p = pageRun({ ...twoTerms("REML", true), test: "z", level: 0.95 });
  assert.match(p.result, /<div class="msg err" id="unidentified" role="alert">/);
  assert.match(p.result, /Warning: variances are not identified by these data\./);
  assert.match(p.result, /cannot be told apart from these data under REML/);
  assert.match(p.result, /id="coef-unidentified"/);
  const cells = colsOf(p.components, "tbl-comp");
  // main printed 0.00003605, 0.006004, "0 to 30.76", 0.0%; and 0.08709, 0.2951, "0 to 12.30", 88.8%
  const row1 = cells.slice(cells.indexOf("s (not identified)"), cells.indexOf("s (not identified)") + 6);
  assert.deepEqual(row1, ["s (not identified)", "2", K.fmt(0.00003604716493947825, 4) + " †", "not estimable † (computed: 0 to " + K.fmt(30.756998184618716, 4) + ")", K.fmt(0.006003929125121169, 4) + " †", "0.0% †"]);
  const row2 = cells.slice(cells.indexOf("s/e (not identified)"), cells.indexOf("s/e (not identified)") + 6);
  assert.equal(row2[2], K.fmt(0.0870855716185034, 4) + " †"); assert.equal(row2[5], "88.8% †");
  assert.match(row2[3], /^not estimable † \(computed: 0 to 12\.30\)$/);
  assert.match(p.components, /id="comp-unidentified"/);
  assert.match(p.plot, /id="plot-unidentified"/);
  assert.match(p.csv, /NOT IDENTIFIED: s; s\/e\./);
  // the coefficient table itself is main's
  assert.equal(colsOf(p.result, "tbl-main")[7], K.fmt(0.34453986471288545, 4));
});

test("page, identified fit: no warning, no mark", () => {
  const s = ["a", "a", "b", "b", "c", "c", "d", "d"], e = y.map((_, i) => "e" + i);
  const p = pageRun({ yi: y, vi: v, columns: { s, e }, terms: ["s/e"], method: "REML", profile: true, test: "z", level: 0.95 });
  assert.doesNotMatch(p.result + p.components + p.plot + p.csv, /unidentified|†|not identified|NOT IDENTIFIED/);
});

test("an unidentified term is found however the moderators are coded (uncentred polynomial = centred)", () => {
  const inp = (mods) => ({ yi: [0.1, 0.4, 0.2, 0.9, 0.3, 0.5], vi: [0.01, 0.01, 0.012, 0.01, 0.02, 0.02], columns: { yr: ["100", "100", "101", "101", "102", "102"] }, terms: ["yr"], mods, method: "REML", profile: false });
  const raw = { y1: [100, 100, 101, 101, 102, 102], y2: [10000, 10000, 10201, 10201, 10404, 10404] };
  const centred = { y1: [-1, -1, 0, 0, 1, 1], y2: [1, 1, 0, 0, 1, 1] };
  for (const mods of [raw, centred]) assert.equal(flagged(inp(mods)).hit, true, JSON.stringify(mods.y1));
});

test("known matrix: two terms that REML cannot tell apart are refused however the moderators are coded", () => {
  const ids = ["1", "2", "3", "4", "5", "6"], w = [1, 1, 0, 0, 1, 1];   // w is in the column space of X, so H(I + ww')H = H
  const R = { t: { labels: ids, matrix: ids.map((_, i) => ids.map((_, j) => (i === j ? 1 : 0) + 1000 * w[i] * w[j])) } };
  const inp = (mods) => ({ yi: [0.1, 0.4, 0.2, 0.9, 0.3, 0.5], vi: [0.01, 0.01, 0.012, 0.01, 0.02, 0.02], columns: { s: ids, t: ids }, terms: ["s", "t"], R, mods, method: "REML", profile: false });
  for (const base of [100, 150]) {
    const raw = [base, base, base + 1, base + 1, base + 2, base + 2];
    assert.throws(() => X.fit(inp({ y1: raw, y2: raw.map((t) => t * t) })), /not identifiable/, String(base));
  }
  assert.throws(() => X.fit(inp({ y1: [-1, -1, 0, 0, 1, 1], y2: [1, 1, 0, 0, 1, 1] })), /not identifiable/);
});
