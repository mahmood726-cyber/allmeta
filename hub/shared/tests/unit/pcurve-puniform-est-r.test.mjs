// p-uniform, all six estimators (p-curve/puniform-est.js) against puniform 0.2.8 and an independent exact solution in R.
// Reference: p-curve/validate/puniform-est-reference.json (puniform-est-reference.R + -build.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const A = require("../../../../p-curve/puniform-est.js");
const REF = require("../../../../p-curve/validate/puniform-est-reference.json");

const un = v => (v === "Inf" ? Infinity : v === "-Inf" ? -Infinity : v === "NaN" ? NaN : v);
const studiesOf = c => REF.sets[c.set].y.map((y, i) => ({ yi: y, vi: REF.sets[c.set].v[i] }));
const scaleOf = c => Math.sqrt(Math.max(...REF.sets[c.set].v));
const METHODS = ["P", "LNP", "LN1MINP", "KS", "AD", "ML"];
// sets whose unit is not the standardised one, or where the significant studies sit on the critical value
const UNUSUAL = /mmHg|tiny units|just significant|barely significant|huge z/;
const page = new Map();
const run = c => { const key = c.set + "|" + c.side + "|" + c.alpha; if (!page.has(key)) page.set(key, A.analyse(studiesOf(c), { side: c.side, alpha: c.alpha, cvP: c.ex && c.ex.P ? c.ex.P.cv : undefined })); return page.get(key); };

test("reference file: versions and counts", () => {
  assert.match(REF.meta.puniform, /^0\.2\.8/);
  assert.equal(REF.meta.counts.sets, 28); assert.equal(REF.cases.length, 45); assert.equal(REF.meta.counts.calls, 270);
});

test("every estimate, limit, statistic and p-value equals the independent exact solution in R", () => {
  const w = { root: 0, stat: 0, p: 0, adEst: 0, fe: 0 }; let n = 0;
  for (const c of REF.cases) {
    const r = run(c);
    if (!c.ex) { assert.equal(r.refused, true, c.set + " " + c.side); assert.match(r.reason, /No study is statistically significant/); continue; }
    assert.equal(r.refused, false, c.set); assert.equal(r.ksig, c.ksig); n++;
    const sg = c.side === "left" ? -1 : 1, X = c.ex, sc = scaleOf(c);
    const d = (a, b) => Math.abs(un(a) - un(b)) / Math.max(sc, Math.abs(un(b)));
    const rel = (a, b) => (un(a) === un(b) ? 0 : Math.abs(un(a) - un(b)) / Math.max(Math.abs(un(b)), 1e-300));
    for (const m of ["P", "LNP", "LN1MINP", "ML"]) {
      const pm = r.methods[m], lb = sg === 1 ? pm.ci_lb : -pm.ci_ub, ub = sg === 1 ? pm.ci_ub : -pm.ci_lb;
      w.root = Math.max(w.root, d(sg * pm.est, X[m].est), d(lb, X[m].lb), d(ub, X[m].ub));
      assert.ok(pm.ci_lb < pm.est && pm.est < pm.ci_ub, `${c.set} ${m} interval order`);
    }
    w.stat = Math.max(w.stat, rel(r.methods.P.stat0, X.P.s0), rel(r.methods.P.statpb, X.P.spb), rel(r.methods.LNP.L0, X.LNP.L0), rel(r.methods.LNP.Lpb, X.LNP.Lpb),
      rel(r.methods.LN1MINP.L0, X.LN1MINP.L0), rel(r.methods.LN1MINP.Lpb, X.LN1MINP.Lpb), rel(r.methods.KS.stat, X.KS.stat),
      Math.abs(r.methods.AD.stat - X.AD.stat) / Math.max(1, X.AD.stat), Math.abs(r.methods.ML.L0 - X.ML.L0) / Math.max(1, X.ML.L0), Math.abs(r.methods.ML.Lpb - X.ML.Lpb) / Math.max(1, X.ML.Lpb));
    w.p = Math.max(w.p, rel(r.methods.LNP.pval0, X.LNP.p0), rel(r.methods.LNP.pvalpb, X.LNP.ppb), rel(r.methods.LN1MINP.pval0, X.LN1MINP.p0), rel(r.methods.LN1MINP.pvalpb, X.LN1MINP.ppb));
    w.root = Math.max(w.root, d(sg * r.methods.KS.est, X.KS.est));
    w.adEst = Math.max(w.adEst, d(sg * r.methods.AD.est, X.AD.est));
    assert.ok(r.methods.AD.stat <= X.AD.stat + 1e-9 * Math.max(1, X.AD.stat), `${c.set}: the page's Anderson-Darling minimum is not above R's`);
    w.fe = Math.max(w.fe, rel(sg * r.fe.est, X.fe.est), rel(r.fe.se, X.fe.se), Math.abs(r.fe.Q - X.fe.Q) / Math.max(1, X.fe.Q));
  }
  console.log("page against exact R:", JSON.stringify(w), n, "cases");
  assert.equal(n, 34);
  assert.ok(w.root < 5e-10, "roots " + w.root); assert.ok(w.stat < 5e-10, "statistics " + w.stat); assert.ok(w.p < 1e-9, "p-values " + w.p);
  assert.ok(w.adEst < 1e-6, "AD location " + w.adEst); assert.ok(w.fe < 1e-13, "fixed effect " + w.fe);
});

test("Irwin-Hall: the exact critical values equal puniform's table to its 7 decimals; exact p-values", () => {
  let w = 0;
  REF.cv.k.forEach((k, i) => { const q = A.irwinHallQuantile(0.025, k); assert.equal(q.exact, true); w = Math.max(w, Math.abs(q.value - REF.cv.cv[i])); assert.ok(Math.abs(A.irwinHallCdf(q.value, k) - 0.025) < 1e-15, "k = " + k); });
  assert.ok(w <= 5.0001e-8, "table " + w);
  // closed forms: one uniform, two uniforms (triangle), three uniforms
  assert.equal(A.irwinHallCdf(0.3, 1), 0.3);
  assert.ok(Math.abs(A.irwinHallCdf(0.5, 2) - 0.125) < 1e-17 && Math.abs(A.irwinHallCdf(1.5, 2) - 0.875) < 1e-16);
  assert.ok(Math.abs(A.irwinHallCdf(1.5, 3) - 0.5) < 1e-16 && Math.abs(A.irwinHallCdf(1, 3) - 1 / 6) < 1e-17);
  // beyond 100 studies puniform switches to the normal approximation; the exact value differs in the third decimal
  assert.ok(Math.abs(A.irwinHallQuantile(0.025, 101).value - REF.cv.cv101) < 5e-3 && Math.abs(A.irwinHallQuantile(0.025, 101).value - REF.cv.cv101) > 1e-3);
  assert.equal(A.irwinHallQuantile(0.025, A.IH_EXACT_MAX + 1).exact, false);
  // symmetry and monotonicity at 250 studies
  assert.ok(Math.abs(A.irwinHallCdf(120, 250) + A.irwinHallCdf(130, 250) - 1) < 1e-15);
});

test("puniform() as shipped, standardised data: estimates within 2e-4, interval limits within 5e-3 (its searches stop at 1e-4 in d or in the statistic)", () => {
  const w = {}; let n = 0, na = 0;
  for (const c of REF.cases) {
    if (!c.ex || UNUSUAL.test(c.set)) continue;
    const r = run(c), sc = scaleOf(c);
    for (const m of METHODS) {
      const p = c.pkg[m], pm = r.methods[m]; if (p.error) continue; n++;
      for (const [f, v] of [["est", pm.est], ["ci.lb", pm.ci_lb], ["ci.ub", pm.ci_ub]]) {
        if (v === undefined) continue;
        if (p[f] === null) { na++; continue; }
        const x = Math.abs(p[f] - v); if (!(w[m + "." + f] >= x)) w[m + "." + f] = x;
      }
    }
  }
  console.log("package against page, standardised sets:", JSON.stringify(w), n, "calls,", na, "NA");
  for (const m of ["P", "LNP", "LN1MINP", "ML"]) { assert.ok(w[m + ".est"] < 2e-4, m + " est " + w[m + ".est"]); assert.ok(w[m + ".ci.lb"] < 5e-3 && w[m + ".ci.ub"] < 5e-3, m + " limits"); }
  assert.ok(w["KS.est"] < 2e-4, "KS " + w["KS.est"]);
  assert.ok(w["P.ci.ub"] > 1e-3 && w["LN1MINP.ci.ub"] > 1e-3);     // where the statistic is flat the search stops early
  assert.ok(w["AD.est"] > 0.03);                                    // Anderson-Darling: see fault 2
  assert.equal(na, 0);
});

const find = (set, side = "right", alpha = 0.05) => REF.cases.find(c => c.set === set && c.side === side && c.alpha === alpha);

test("fault 1: puniform's answers depend on the unit of the effect sizes (searches stop at 1e-4 in absolute terms)", () => {
  const b = find("base"), t = find("base tiny units (x 0.001)"), h = find("base mmHg (x 40)");
  const rb = run(b), rt = run(t), rh = run(h);
  for (const m of METHODS) {
    // the page: the same analysis in other units gives the same answer in those units
    const tol = m === "AD" ? 1e-6 : 1e-9;   // a minimum is located to the square root of the rounding error
    assert.ok(Math.abs(rt.methods[m].est / 0.001 - rb.methods[m].est) < tol, m); assert.ok(Math.abs(rh.methods[m].est / 40 - rb.methods[m].est) < tol, m);
  }
  // R, tiny units: P, LNP and LN1MINP all return the same wrong number (the first midpoint the bisection accepts)
  assert.equal(t.pkg.P.est, t.pkg.LNP.est); assert.equal(t.pkg.P.est, t.pkg.LN1MINP.est);
  assert.ok(Math.abs(t.pkg.P.est / 0.001 - b.pkg.P.est) > 0.05);
  assert.ok(t.pkg.KS.est > 1000 * rt.methods.KS.est);            // KS: 1.5 where the answer is 0.0003
  assert.ok(t.pkg.ML.est > 100 * rt.methods.ML.est);              // ML: grid from -15 to 3 in steps of 0.2
  assert.equal(t.pkg.AD.est, null);
  // R, large units: the ML interval is wrong or missing
  assert.equal(h.pkg.ML["ci.ub"], null); assert.ok(Math.abs(h.pkg.ML["ci.lb"] - rh.methods.ML.ci_lb) > 5);
});

test("fault 2: Anderson-Darling from a single local search (start at 0)", () => {
  const c = find("mccall93", "right", 0.1), r = run(c);
  assert.ok(r.methods.AD.local_minima >= 2);
  assert.ok(Math.abs(c.pkg.AD.est - r.methods.AD.est) > 0.04);   // R stops in another local minimum
  const S = A._makeStats(REF.sets.mccall93.y.filter((y, i) => y / Math.sqrt(REF.sets.mccall93.v[i]) > r.zcv), REF.sets.mccall93.v.filter((v, i) => REF.sets.mccall93.y[i] / Math.sqrt(v) > r.zcv).map(Math.sqrt), r.zcv);
  assert.ok(S.ad(r.methods.AD.est) < S.ad(c.pkg.AD.est) - 1e-3);  // the page's statistic is smaller
  for (const [set, gap] of [["one precise large study among small ones", 0.01], ["hackshaw1998", 0.03]]) { const cc = find(set); assert.ok(Math.abs(cc.pkg.AD.est - run(cc).methods.AD.est) > gap, set); assert.ok(Math.abs(run(cc).methods.AD.est - cc.ex.AD.est) < 1e-6, set); }
  const hz = find("huge z (25 to 45)"); assert.equal(hz.pkg.AD.est, 0); assert.ok(run(hz).methods.AD.est > 0.5);   // R returns its starting value
});

test("fault 3: maximum likelihood fails with many studies (product of densities underflows)", () => {
  const c = find("simulated, k = 900");
  assert.match(c.pkg.ML.error, /argument is of length zero/);
  const r = run(c); assert.ok(Number.isFinite(r.methods.ML.est) && r.methods.ML.ci_lb < r.methods.ML.est && r.methods.ML.est < r.methods.ML.ci_ub);
  assert.ok(Math.abs(r.methods.ML.est - c.ex.ML.est) < 1e-9);
});

test("fault 4: studies on the critical value: R approximates or gives NA, the page solves", () => {
  const j = find("just significant"), rj = run(j);
  assert.equal(j.pkg.P["approx.est"], 1);
  assert.ok(Math.abs(j.pkg.P.est - rj.methods.P.est) > 5e-4 && Math.abs(rj.methods.P.est - j.ex.P.est) < 1e-9);
  const b = find("barely significant (1e-6 above the critical value)"), rb = run(b);
  assert.equal(b.pkg.ML.est, null); assert.ok(rb.methods.ML.est < -70000);
  assert.ok(Math.abs(b.pkg.AD.est - rb.methods.AD.est) > 50000);
  assert.ok(rb.notes.some(n => /far from the observed effects/.test(n)));
});

test("method P: exact p-values beside the normal approximation that puniform prints", () => {
  const c = find("mccall93"), r = run(c), P = r.methods.P;
  assert.ok(Math.abs(P.L0 - c.pkg.P["L.0"]) < 1e-12 && Math.abs(P.pval0 - c.pkg.P["pval.0"]) < 1e-14);
  assert.ok(Math.abs(P.Lpb - c.pkg.P["L.pb"]) < 1e-12 && Math.abs(P.pvalpb - c.pkg.P["pval.pb"]) < 1e-14);
  assert.ok(Math.abs(P.pval0_exact - A.irwinHallCdf(P.stat0, 11)) === 0 && Math.abs(P.pval0_exact - P.pval0) > 1e-3);
  const one = find("one study"), r1 = run(one);
  // one study: sum q is uniform, so the exact p is q itself; the normal approximation is off
  assert.ok(Math.abs(r1.methods.P.pval0_exact - r1.methods.P.stat0) < 1e-16);
  assert.ok(Math.abs(r1.methods.P.pval0 - r1.methods.P.stat0) > 1e-3 || r1.methods.P.stat0 < 1e-3);
  assert.ok(Math.abs(r1.methods.P.est - r1.methods.KS.est) < 1e-12);       // with one study P and KS both put q at 1/2
});

test("tests and statistics of LNP and LN1MINP and the fixed-effect line equal the package where it has no approximation", () => {
  let n = 0, w = 0;
  for (const c of REF.cases) {
    if (!c.ex || UNUSUAL.test(c.set)) continue; const r = run(c);
    for (const m of ["LNP", "LN1MINP"]) { const p = c.pkg[m]; if (p.error || p["approx.pb"] || p["approx.0.imp"]) continue; n++;
      w = Math.max(w, Math.abs(p["L.0"] - r.methods[m].L0) / Math.max(1, p["L.0"]), Math.abs(p["L.pb"] - r.methods[m].Lpb) / Math.max(1, p["L.pb"]),
        Math.abs(p["pval.0"] - r.methods[m].pval0) / Math.max(p["pval.0"], 1e-300), Math.abs(p["pval.pb"] - r.methods[m].pvalpb) / Math.max(p["pval.pb"], 1e-300)); }
    const fe = c.fe; assert.ok(Math.abs(fe["est.fe"] - r.fe.est) < 1e-12 && Math.abs(fe["se.fe"] - r.fe.se) < 1e-13 && Math.abs(fe["zval.fe"] - r.fe.zval) < 1e-9 * Math.max(1, Math.abs(fe["zval.fe"])));
    assert.ok(Math.abs(fe["ci.lb.fe"] - r.fe.ci_lb) < 1e-12 && Math.abs(fe["ci.ub.fe"] - r.fe.ci_ub) < 1e-12 && Math.abs(fe.Qstat - r.fe.Q) < 1e-9 * Math.max(1, fe.Qstat));
    assert.ok(Math.abs(fe["pval.fe"] - r.fe.pval_one) <= 1e-10 * fe["pval.fe"] + 1e-300, c.set + " one-sided p of the fixed effect");
  }
  console.log("LNP / LN1MINP tests against the package:", n, "calls, worst", w);
  assert.ok(n >= 40 && w < 1e-7);    // 8e-9 where the package forms log(1 - q) for q near 1e-48; the page equals the exact solution there
});

test("side = left mirrors the analysis", () => {
  const st = studiesOf(find("base")), a = A.analyse(st, {}), b = A.analyse(st.map(s => ({ yi: -s.yi, vi: s.vi })), { side: "left" });
  for (const m of METHODS) {
    assert.ok(Math.abs(a.methods[m].est + b.methods[m].est) < 1e-13, m);
    if (a.methods[m].ci_lb !== undefined) { assert.ok(Math.abs(a.methods[m].ci_lb + b.methods[m].ci_ub) < 1e-13); assert.ok(Math.abs(a.methods[m].ci_ub + b.methods[m].ci_lb) < 1e-13); assert.equal(a.methods[m].pval0, b.methods[m].pval0); }
  }
  assert.ok(Math.abs(a.fe.est + b.fe.est) < 1e-15 && Math.abs(a.fe.ci_lb + b.fe.ci_ub) < 1e-15 && a.fe.pval_one === b.fe.pval_one);
});

test("order of the studies does not matter", () => {
  const st = studiesOf(find("lehmann2018")), a = A.analyse(st, {}), b = A.analyse(st.slice().reverse(), {});
  for (const m of METHODS) assert.ok(Math.abs(a.methods[m].est - b.methods[m].est) < (m === "AD" ? 1e-6 : 1e-9), m);
});

test("the tail function: continued fraction against the direct value, and no loss far out", () => {
  const T = require("../../../../shared/upper-tail.js");
  for (const x of [-30, -8, -1, 0, 1, 5.9, 6, 6.1, 12, 12.1, 30, 30.1, 37]) assert.ok(Math.abs(A._logQ(x) - Math.log(T.pnormUpper(x))) <= 1e-13 * Math.max(1, Math.abs(Math.log(T.pnormUpper(x)))), "x = " + x);
  assert.ok(Math.abs(A._excess(1e6) - 1e-6) < 1e-17);                      // phi / Q - x is 1 / x far out
  assert.ok(Math.abs(A._hazard(-40)) < 1e-300 || A._hazard(-40) === 0);
  assert.ok(Math.abs(A._logq(1e5 + 1e-6, 1e5, 1e-6) + 0.1 - 1e-6 * 1e-5 - 5e-13) < 1e-9);    // log q = -c (b + c / 2) - log(ratio of Mills terms)
  assert.ok(Math.abs(A.qnormUpper(0.025) - 1.959963984540054) < 1e-14);
  assert.ok(Math.abs(Math.exp(A._log1mq(0.5, -0.5, 1)) - (1 - T.pnormUpper(0.5) / T.pnormUpper(-0.5))) < 1e-15);
});

test("refusals", () => {
  assert.match(A.analyse([], {}).reason, /No studies/);
  assert.match(A.analyse([{ yi: 0.1, vi: 0 }], {}).reason, /variance must be above 0/);
  assert.match(A.analyse([{ yi: NaN, vi: 1 }], {}).reason, /not a number/);
  assert.match(A.analyse([{ yi: 0.1, vi: 1 }], {}).reason, /No study is statistically significant/);
  assert.match(A.analyse([{ yi: 3, vi: 1 }], { alpha: 1.5 }).reason, /significance level/);
  assert.match(A.analyse([{ yi: 3, vi: 1 }], { side: "both" }).reason, /direction/);
});

test("data box: heading line, default order, separators, decimal commas, rejected lines", () => {
  let p = A.parse("label, yi, vi\nA, 0.5, 0.04\nB, 0.3, 0.01");
  assert.equal(p.rows.length, 2); assert.equal(p.rows[1].vi, 0.01); assert.equal(p.header, true);
  p = A.parse("study; effect; se\nA; 0.5; 0.2"); assert.ok(Math.abs(p.rows[0].vi - 0.04) < 1e-17);
  p = A.parse("0.5\t0.04\n0.3\t0.01"); assert.equal(p.rows.length, 2); assert.equal(p.rows[0].label, "Study 1");
  p = A.parse("A; 0,5; 0,04"); assert.equal(p.rows.length, 0); assert.match(p.rejected[0].reason, /not a number/);
  p = A.parse("A, 0,5, 0,04"); assert.equal(p.rows.length, 0); assert.match(p.rejected[0].reason, /decimal commas/);
  p = A.parse("A, 0.5, 0.04\nB, x, 0.01\nC, 0.2, -1\nD, 0.2"); assert.equal(p.rows.length, 1); assert.equal(p.rejected.length, 3);
  assert.match(A.parse("yi, vi, sei\n1,2,3").error, /both vi and sei/);
  assert.match(A.parse("label, vi\nA, 2").error, /needs yi/);
});

test("R code and CSV", () => {
  const st = studiesOf(find("base")), r = A.analyse(st, { side: "right" });
  const code = A.rCode(st, { side: "right", alpha: 0.1 });
  assert.match(code, /puniform\(yi = yi, vi = vi, side = "right", method = m, alpha = 0\.1\)/); assert.ok(code.includes(String(st[0].yi)));
  const csv = A.csv(r), lines = csv.trim().split("\n");
  assert.equal(lines[0].split(",")[0], "method"); assert.equal(lines[1].split(",")[0], "P"); assert.equal(Number(lines[1].split(",")[1]), r.methods.P.est);
  assert.ok(csv.includes("significant_studies," + r.ksig)); assert.ok(lines.some(l => l.startsWith("study,yi,vi,z,q_P")));
  assert.equal(A.csv(A.analyse([], {})), "");
});

test("examples are data sets of the reference", () => {
  const names = Object.keys(A.EXAMPLES); assert.ok(names.length >= 4);
  for (const n of names) { assert.deepEqual(A.EXAMPLES[n].yi, REF.sets[n].y); assert.deepEqual(A.EXAMPLES[n].vi, REF.sets[n].v); const r = A.analyse(A.EXAMPLES[n].yi.map((y, i) => ({ yi: y, vi: A.EXAMPLES[n].vi[i] })), { side: A.EXAMPLES[n].side }); assert.equal(r.refused, false, n); }
});
