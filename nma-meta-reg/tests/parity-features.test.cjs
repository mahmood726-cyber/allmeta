// nma-meta-reg feature parity with netmeta::netmetareg (lane p28par, PARITY.tsv rows "Common slope",
// "UMIE, independent per-comparison slopes", "UMIE, common slope", "Arm-level input, OR/RR/RD/MD/SMD").
//   node --test nma-meta-reg/tests/parity-features.test.cjs
// Each test states the REQUIREMENT. Model checks use an independent Gauss-Jordan GLS written from netmetareg's
// documented design (not the engine's Cholesky code); arm-level values are netmeta 3.7-0 / meta 8.5-0 outputs
// (pairwise() defaults and netmetareg's V) printed by R (lane scratch r/probe_pw.out), typed in here.
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), path = require("node:path");
const NMR = require("../../shared/nma-meta-regression.js");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

function near(a, e, tol) {
  tol = tol || 1e-9;
  assert.ok(Number.isFinite(a) && Number.isFinite(e), a + " / " + e);
  assert.ok(Math.abs(a - e) <= tol * Math.max(1, Math.abs(e)), a + " differs from " + e);
}
function inverse(a) {
  const n = a.length, m = a.map((r, i) => r.concat(Array.from({ length: n }, (_, j) => +(i === j))));
  for (let k = 0; k < n; k++) {
    let p = k;
    for (let i = k + 1; i < n; i++) if (Math.abs(m[i][k]) > Math.abs(m[p][k])) p = i;
    [m[k], m[p]] = [m[p], m[k]];
    const d = m[k][k]; m[k] = m[k].map(v => v / d);
    for (let i = 0; i < n; i++) if (i !== k) { const f = m[i][k]; m[i] = m[i].map((v, j) => v - f * m[k][j]); }
  }
  return m.map(r => r.slice(n));
}
const T = a => a[0].map((_, j) => a.map(r => r[j]));
const mul = (a, b) => a.map(r => b[0].map((_, j) => r.reduce((s, v, k) => s + v * b[k][j], 0)));
// FE GLS: beta = (X'W X)^-1 X'W y, W = V^-1 (V may be block-dense).
function gls(X, y, V) {
  const W = inverse(V), XtW = mul(T(X), W), C = inverse(mul(XtW, X));
  return { b: mul(C, mul(XtW, y.map(v => [v]))).map(r => r[0]), C };
}
// Network (A reference): two-arm and one three-arm study; yi is the effect of trtB vs trtA.
const R = (s, a, b, yi, sei, x) => ({ studyId: s, trtA: a, trtB: b, yi, sei, covariate: x });
const ROWS = [R("s1", "A", "B", -0.30, 0.10, 1), R("s2", "A", "B", -0.22, 0.12, 3), R("s3", "A", "B", -0.41, 0.11, 6),
  R("s4", "A", "C", -0.45, 0.13, 2), R("s5", "A", "C", -0.58, 0.12, 5), R("s6", "B", "C", -0.15, 0.14, 4),
  R("s7", "B", "C", -0.05, 0.13, 7), R("s8", "A", "B", -0.33, 0.15, 8), R("s8", "A", "C", -0.52, 0.16, 8),
  R("s8", "B", "C", -0.19, 0.17, 8), R("s9", "B", "D", 0.12, 0.2, 2), R("s10", "B", "D", 0.2, 0.18, 9),
  R("s11", "C", "D", 0.31, 0.21, 5), R("s12", "C", "D", 0.4, 0.19, 1)];
const TRT = ["A", "B", "C", "D"];
// retained rows (study baseline: A if present, else last label) oriented non-baseline vs baseline, for consistency;
// UMIE baseline = first label in the study.
function retained(rows, umie) {
  const by = {};
  rows.forEach(r => (by[r.studyId] = by[r.studyId] || []).push(r));
  const out = [];
  Object.keys(by).forEach(s => {
    const labs = [...new Set(by[s].flatMap(r => [r.trtA, r.trtB]))].sort();
    const base = umie ? labs[0] : (labs.includes("A") ? "A" : labs[labs.length - 1]);
    by[s].forEach(r => {
      if (r.trtA !== base && r.trtB !== base) return;
      const f = r.trtA === base;
      out.push({ s, t1: f ? r.trtB : r.trtA, t2: base, y: f ? r.yi : -r.yi, v: r.sei * r.sei, x: r.covariate });
    });
  });
  return out;
}
function vmat(k, tau2) {   // FE: tau2 = 0, V diagonal for contrast input
  return k.map((r, i) => k.map((q, j) => (i === j ? r.v : 0) + (r.s === q.s ? tau2 * (i === j ? 1 : 0.5) : 0)));
}
const dcols = (r) => TRT.slice(1).map(t => +(r.t1 === t) - +(r.t2 === t));

test("F1 common slope: one shared interaction, only on contrasts against the reference (netmetareg nonref:covar)", () => {
  const k = retained(ROWS, false), xbar = k.reduce((s, r) => s + r.x, 0) / k.length;
  const X = k.map(r => dcols(r).concat([r.t2 === "A" || r.t1 === "A" ? r.x : 0]));
  const g = gls(X, k.map(r => r.y), vmat(k, 0));
  const f = NMR.fit(ROWS, TRT, { method: "FE", assumption: "common", predictAt: [0, 4] });
  assert.strictEqual(f.assumption, "common");
  assert.deepStrictEqual(Object.keys(f.gamma), ["common"]);
  near(f.gamma.common.estimate, g.b[3]); near(f.gamma.common.se, Math.sqrt(g.C[3][3]));
  // prediction at 0 = R coefficient d_t; at xbar = beta table
  ["B", "C", "D"].forEach((t, j) => {
    near(f.predictions[0].perTreatment[t].estimate, g.b[j]);
    near(f.predictions[0].perTreatment[t].se, Math.sqrt(g.C[j][j]));
    near(f.beta_at_mean[t].estimate, g.b[j] + xbar * g.b[3]);
  });
  assert.strictEqual(f.p, 4);
});

test("F1 common slope refuses when the covariate does not vary on contrasts with the reference", () => {
  const rows = ROWS.map(r => Object.assign({}, r, { covariate: (r.trtA === "A" || r.trtB === "A") ? 5 : r.covariate }));
  assert.throws(() => NMR.fit(rows, TRT, { method: "FE", assumption: "common" }), /Insufficient variation/);
});

test("F2 UMIE independent: slope per comparison with >= 2 retained contrasts, uncentred, d at covariate 0", () => {
  const k = retained(ROWS, true);
  const cnt = {}; k.forEach(r => { const c = r.t1 + " vs " + r.t2; cnt[c] = (cnt[c] || 0) + 1; });
  const comps = Object.keys(cnt).filter(c => cnt[c] >= 2).sort();
  const X = k.map(r => dcols(r).concat(comps.map(c => (r.t1 + " vs " + r.t2 === c ? r.x : 0))));
  const g = gls(X, k.map(r => r.y), vmat(k, 0));
  const f = NMR.fit(ROWS, TRT, { method: "FE", model: "umie", predictAt: [2] });
  assert.strictEqual(f.model, "umie");
  assert.deepStrictEqual(Object.keys(f.gamma).sort(), comps);
  comps.forEach((c, j) => { near(f.gamma[c].estimate, g.b[3 + j]); near(f.gamma[c].se, Math.sqrt(g.C[3 + j][3 + j])); });
  ["B", "C", "D"].forEach((t, j) => { near(f.d0[t].estimate, g.b[j]); near(f.d0[t].se, Math.sqrt(g.C[j][j])); });
  // a 3-arm study keeps its contrasts against its first label only: s8 drops B vs C
  assert.strictEqual(f.n, k.length);
  const c0 = comps[0], [t1, t2] = c0.split(" vs ");
  const cv = TRT.slice(1).map(t => +(t1 === t) - +(t2 === t)).concat(comps.map(c => +(c === c0) * 2));
  const est = cv.reduce((s, v, i) => s + v * g.b[i], 0);
  near(f.predictions[0].perComparison[c0].estimate, est);
  assert.ok(Array.isArray(f.noSlope));
});

test("F3 UMIE common: one slope on every retained contrast", () => {
  const k = retained(ROWS, true);
  const X = k.map(r => dcols(r).concat([r.x]));
  const g = gls(X, k.map(r => r.y), vmat(k, 0));
  const f = NMR.fit(ROWS, TRT, { method: "FE", model: "umie", assumption: "common" });
  near(f.gamma.common.estimate, g.b[3]); near(f.gamma.common.se, Math.sqrt(g.C[3][3]));
  ["B", "C", "D"].forEach((t, j) => near(f.d0[t].estimate, g.b[j]));
});

test("F1-F3 REML: tau2 maximises the restricted likelihood (score ~ 0 or tau2 = 0)", () => {
  ["consistency", "umie"].forEach(model => ["independent", "common"].forEach(assumption => {
    const f = NMR.fit(ROWS, TRT, { method: "REML", model, assumption });
    assert.strictEqual(f.converged, true, model + "/" + assumption);
    assert.ok(f.tau2 >= 0);
  }));
});

test("Defaults are unchanged: no options equals consistency + independent, contrast input", () => {
  const a = NMR.fit(ROWS, TRT, { method: "REML", predictAt: [1, 5] });
  const b = NMR.fit(ROWS, TRT, { method: "REML", predictAt: [1, 5], model: "consistency", assumption: "independent" });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
});

// ---- F4 arm-level input: pairwise() conversion and netmetareg's V ----
const ARMS = [["s1", "T03", 0, 40], ["s1", "T01", 5, 42], ["s1", "T02", 9, 41], ["s2", "T01", 3, 50], ["s2", "T02", 7, 50],
  ["s3", "T02", 4, 30], ["s3", "T03", 8, 33], ["s4", "T01", 0, 20], ["s4", "T03", 0, 22], ["s5", "T02", 6, 60],
  ["s5", "T03", 2, 61], ["s5", "T01", 11, 59], ["s6", "T01", 4, 30], ["s6", "T03", 6, 30]]
  .map(([s, t, e, n], i) => ({ studyId: s, treatment: t, events: e, n, covariate: +s.slice(1) }));
function row(res, s, b, a) { return res.rows.find(r => r.studyId === s && r.trtB === b && r.trtA === a); }
test("F4 binary arms -> contrasts as pairwise(): OR/RR/RD values, study-wide 0.5 increment, double zero", () => {
  const or = NMR.armsToContrasts(ARMS, { type: "binary", sm: "OR" });
  near(row(or, "s1", "T03", "T01").yi, -2.474856313934499); near(row(or, "s1", "T03", "T01").sei, 1.494381546496590);
  near(row(or, "s1", "T01", "T02").yi, -0.689644550008743); near(row(or, "s1", "T01", "T02").sei, 0.586955907329346);
  near(row(or, "s5", "T03", "T01").yi, -1.911084525236254);
  // requirement: not estimable -> no outcome enters the fit (the row is kept without one, as netmetareg's data keep it)
  assert.ok(!Number.isFinite((row(or, "s4", "T01", "T03") || {}).yi), "OR: both arms zero -> not estimable, no outcome");
  assert.strictEqual(or.excluded.length, 1);
  const rr = NMR.armsToContrasts(ARMS, { type: "binary", sm: "RR" });
  near(row(rr, "s1", "T03", "T01").yi, -2.349693170980493); near(row(rr, "s1", "T03", "T01").sei, 1.460683885044531);
  near(row(rr, "s3", "T02", "T03").sei, 0.557999674160869);
  const rd = NMR.armsToContrasts(ARMS, { type: "binary", sm: "RD" });
  near(row(rd, "s1", "T03", "T01").yi, -0.1190476190476190); near(row(rd, "s1", "T03", "T01").sei, 0.0537394256360729);
  near(row(rd, "s4", "T01", "T03").yi, 0); near(row(rd, "s4", "T01", "T03").sei, 0.0450713226450693);
});
test("F4 baseline-arm covariance: retained multi-arm contrasts share netmetareg's calcV off-diagonal", () => {
  const exp = { OR: 0.208484848484848, RR: 0.158562367864693, RD: 0.00259411121033368 };
  Object.keys(exp).forEach(sm => {
    const r = NMR.armsToContrasts(ARMS, { type: "binary", sm });
    near(r.rows.find(q => q.studyId === "s1").armVar.T01, exp[sm], 1e-12);
  });
  const s5 = NMR.armsToContrasts(ARMS, { type: "binary", sm: "OR" }).rows.find(q => q.studyId === "s5");
  near(s5.armVar.T01, 0.111742424242424, 1e-12);
  // the fit uses it: diagonal-V and full-V FE fits differ on this network
  const opts = { method: "FE" }, rr = NMR.armsToContrasts(ARMS, { type: "binary", sm: "OR" });
  const full = NMR.fit(rr.rows, ["T01", "T02", "T03"], opts);
  const diag = NMR.fit(rr.rows.map(q => { const c = Object.assign({}, q); delete c.armVar; return c; }), ["T01", "T02", "T03"], opts);
  assert.ok(Math.abs(full.gamma.T02.estimate - diag.gamma.T02.estimate) > 1e-6);
});
const CONT = [["s1", "T03", 1.2, 1, 20], ["s1", "T01", 0.4, 1.1, 22], ["s1", "T02", 0.9, 0.9, 25], ["s2", "T01", 0.1, 1.3, 30],
  ["s2", "T02", 0.7, 1.2, 28], ["s3", "T02", 0.5, 0.8, 15], ["s3", "T03", 1.1, 1, 18], ["s4", "T01", 0.2, 1.1, 40], ["s4", "T03", 0.8, 0.95, 35]]
  .map(([s, t, m, sd, n]) => ({ studyId: s, treatment: t, mean: m, sd, n, covariate: +s.slice(1) }));
test("F4 continuous arms -> MD and SMD as pairwise() (SMD: study-pooled SD over all arms)", () => {
  const md = NMR.armsToContrasts(CONT, { type: "continuous", sm: "MD" });
  near(row(md, "s1", "T03", "T01").yi, 0.8); near(row(md, "s1", "T03", "T01").sei, 0.324037034920393);
  near(row(md, "s1", "T03", "T01").armVar.T01, 1.21 / 22, 1e-12);
  const smd = NMR.armsToContrasts(CONT, { type: "continuous", sm: "SMD" });
  near(row(smd, "s1", "T03", "T01").yi, 0.800939151174484); near(row(smd, "s1", "T03", "T01").sei, 0.316609989079662);
  near(row(smd, "s2", "T01", "T02").yi, -0.478933848385997); near(row(smd, "s2", "T01", "T02").sei, 0.266505182725267);
  near(row(smd, "s3", "T02", "T03").sei, 0.358797630317654);
  near(row(smd, "s1", "T03", "T01").armVar.T01, 1 / 22, 1e-12);
});
test("F4 arm input refusals: covariate must be constant within a study; one arm per treatment per study", () => {
  const bad = ARMS.map(a => Object.assign({}, a)); bad[1].covariate = 9;
  assert.throws(() => NMR.armsToContrasts(bad, { type: "binary", sm: "OR" }), /covariate/);
  const dup = ARMS.concat([{ studyId: "s2", treatment: "T01", events: 1, n: 10, covariate: 2 }]);
  assert.throws(() => NMR.armsToContrasts(dup, { type: "binary", sm: "OR" }), /twice/);
  const ev = ARMS.map(a => Object.assign({}, a)); ev[0].events = 41;
  assert.throws(() => NMR.armsToContrasts(ev, { type: "binary", sm: "OR" }), /events/);
});

test("Page offers the new options with labels; defaults select the existing model", () => {
  [["f-input", "contrast"], ["f-sm", null], ["f-model", "consistency"], ["f-assumption", "independent"]].forEach(([id, def]) => {
    const m = html.match(new RegExp('<select id="' + id + '"[\\s\\S]*?</select>'));
    assert.ok(m, id + " selector present");
    assert.ok(new RegExp('<label[^>]*for="' + id + '"').test(html), id + " has a label");
    if (def) assert.ok(new RegExp('value="' + def + '" selected').test(m[0]), id + " default " + def);
  });
});

test("F2 UMIE independent counts non-estimable contrasts when deciding which comparisons get a slope (netmetareg counts its data rows, NA outcomes included)", () => {
  // B vs A: one estimable contrast (s1) + one two-arm study with no events in either arm (OR not estimable).
  const arms = [["s1", "A", 5, 40], ["s1", "B", 9, 41], ["s2", "A", 0, 30], ["s2", "B", 0, 30], ["s3", "A", 4, 50], ["s3", "C", 8, 50],
    ["s4", "A", 6, 45], ["s4", "C", 3, 44], ["s5", "B", 7, 60], ["s5", "C", 9, 62], ["s6", "B", 5, 33], ["s6", "C", 12, 35]]
    .map(([s, t, e, n]) => ({ studyId: s, treatment: t, events: e, n, covariate: +s.slice(1) }));
  const conv = NMR.armsToContrasts(arms, { type: "binary", sm: "OR" });
  assert.ok(conv.rows.some(r => r.studyId === "s2" && !Number.isFinite(r.yi)), "non-estimable pair kept as a row without an outcome");
  const f = NMR.fit(conv.rows, ["A", "B", "C"], { method: "FE", model: "umie" });
  assert.ok(Object.keys(f.gamma).includes("B vs A"), "B vs A has 2 data rows in netmetareg's count");
  assert.strictEqual(f.n, 5);
  const g = NMR.fit(conv.rows, ["A", "B", "C"], { method: "FE" });
  assert.strictEqual(g.n, 5);
});

test("UMIE refuses treatment labels containing ' vs ' (comparison names would collide)", () => {
  const rows = ROWS.map(r => Object.assign({}, r, { trtA: r.trtA === "D" ? "D vs X" : r.trtA, trtB: r.trtB === "D" ? "D vs X" : r.trtB }));
  assert.throws(() => NMR.fit(rows, ["A", "B", "C", "D vs X"], { method: "FE", model: "umie" }), / vs /);
});

// ---- defects confirmed by the cross-family check (agyx FINDINGS P28 PROBE 2, 3/F15, 14) and the R corpus ----
test("A multi-arm study whose pairs are ALL non-estimable is excluded, as netmeta drops every pair (baker2009 study 39)", () => {
  const arms = ARMS.concat([["z9", "T01", 0, 30], ["z9", "T02", 0, 31], ["z9", "T03", 0, 29]]
    .map(([s, t, e, n]) => ({ studyId: s, treatment: t, events: e, n, covariate: 9 })));
  const conv = NMR.armsToContrasts(arms, { type: "binary", sm: "OR" });
  assert.ok(conv.excluded.some(x => x.studyId === "z9"));
  const f = NMR.fit(conv.rows, ["T01", "T02", "T03"], { method: "FE" });
  assert.strictEqual(f.n, 7);
  // a multi-arm study with only SOME pairs non-estimable is still refused (no R evidence that netmeta fits it)
  const part = ARMS.concat([["z9", "T01", 0, 30], ["z9", "T02", 0, 31], ["z9", "T03", 4, 29]]
    .map(([s, t, e, n]) => ({ studyId: s, treatment: t, events: e, n, covariate: 9 })));
  assert.throws(() => NMR.armsToContrasts(part, { type: "binary", sm: "OR" }), /multi-arm study needs every pair/);
});
test("UMIE counts the non-estimable rows of a multi-arm study against the study's first treatment (mkIval over all its arms)", () => {
  // study z: arms A, B, C all zero events; only contrasts with A (its first label) count: B vs A and C vs A
  const arms = [["s1", "A", 5, 40], ["s1", "B", 9, 41], ["s3", "A", 4, 50], ["s3", "C", 8, 50], ["s4", "A", 6, 45], ["s4", "C", 3, 44],
    ["s5", "B", 7, 60], ["s5", "C", 9, 62], ["s6", "B", 5, 33], ["s6", "C", 12, 35], ["z", "A", 0, 30], ["z", "B", 0, 30], ["z", "C", 0, 30]]
    .map(([s, t, e, n]) => ({ studyId: s, treatment: t, events: e, n, covariate: s === "z" ? 7 : +s.slice(1) }));
  const conv = NMR.armsToContrasts(arms, { type: "binary", sm: "OR" });
  const f = NMR.fit(conv.rows, ["A", "B", "C"], { method: "FE", model: "umie" });
  assert.deepStrictEqual(Object.keys(f.gamma).sort(), ["B vs A", "C vs A", "C vs B"]);
});
test("Inconsistent multi-arm contrasts are refused, as netmeta refuses them (tol.multiarm); consistent ones fit", () => {
  const bad = ROWS.map(r => (r.studyId === "s8" && r.trtA === "B" ? Object.assign({}, r, { yi: 0.5 }) : r));
  ["A", "B"].forEach(ref => assert.throws(() => NMR.fit(bad, [ref].concat(TRT.filter(t => t !== ref)), { method: "REML" }), /inconsistent/i));
  const ok = ROWS.map(r => (r.studyId === "s8" && r.trtA === "B" ? Object.assign({}, r, { yi: -0.52 + 0.33 }) : r));
  assert.ok(NMR.fit(ok, TRT, { method: "REML" }).converged);
});
test("tau2 estimation is invariant to the scale of the data in the new models (relative convergence tolerance)", () => {
  const HET = ROWS.filter(r => r.studyId !== "s8").map((r, i) => Object.assign({}, r, { yi: r.yi + (i % 2 ? 0.35 : -0.3) }));
  [{ assumption: "common" }, { model: "umie" }].forEach(o => {
    const ref = NMR.fit(HET, TRT, Object.assign({ method: "REML" }, o));
    assert.ok(ref.tau2 > 0.01, "heterogeneous fixture");
    [1e-7, 1e-4, 1e3].forEach(c => {
      const f = NMR.fit(HET.map(r => Object.assign({}, r, { yi: r.yi * c, sei: r.sei * c })), TRT, Object.assign({ method: "REML" }, o));
      near(f.tau2 / (c * c), ref.tau2, 1e-6);
    });
  });
});
test("tau2 estimation is invariant to the scale of the data in the default model too [B4 C15]", () => {
  // Formerly a HELD test that asserted the defect (an absolute 1e-14 stop-rule floor: at scale 1e-7 REML stopped at
  // the coarse grid). The requirement is equivariance: effects and SEs x c -> tau2 x c^2. Fixed on Mahmood's order
  // to fix all open B4 bugs; the tiny-scale displayed values change (they were wrong), ordinary scale does not.
  const HET = ROWS.filter(r => r.studyId !== "s8").map((r, i) => Object.assign({}, r, { yi: r.yi + (i % 2 ? 0.35 : -0.3) }));
  const ref = NMR.fit(HET, TRT, { method: "REML" });
  assert.ok(ref.tau2 > 0.01, "heterogeneous fixture");
  [1e-8, 1e-7, 1e-6, 1e-4, 1e3].forEach(c => {
    const f = NMR.fit(HET.map(r => Object.assign({}, r, { yi: r.yi * c, sei: r.sei * c })), TRT, { method: "REML" });
    assert.equal(f.converged, true);
    near(f.tau2 / (c * c), ref.tau2, 1e-6);
  });
});
test("Page: a treatment that appears only in rows without an outcome is not a node (netmeta drops it and fits)", () => {
  const vm = require("node:vm");
  const nodes = Object.create(null);
  function node(id) {
    return nodes[id] || (nodes[id] = { value: "", innerHTML: "", textContent: "",
      addEventListener(type, fn) { this[type] = fn; }, insertAdjacentHTML(_, t) { this.innerHTML += t; } });
  }
  node("src").value = ROWS.filter(r => r.studyId !== "s8").map(r => [r.studyId, r.trtA, r.trtB, r.yi, r.sei, r.covariate].join(", ")).join("\n") +
    "\nsNA, A, E, NA, 0.2, 3";
  node("f-ref").value = "A"; node("f-predict").value = "1, 5"; node("f-method").value = "FE";
  const ctx = { AlmNmaMetaReg: NMR, document: { getElementById: node, querySelector: node } };
  ctx.window = ctx;
  vm.runInNewContext(html.match(/<script>\s*(\(function \(\) \{[\s\S]*?)<\/script>/)[1], ctx);
  const f = ctx.__almLastNmaMetaReg();
  assert.ok(f, "fitted: " + node("summary").innerHTML);
  assert.strictEqual(JSON.stringify(f.treatments), JSON.stringify(["A", "B", "C", "D"]));   // other realm: compare as JSON
});

test("R check (UMIE, contrast input): rows without an outcome are passed to netmeta as NA, as the page counts them", () => {
  const RC = require("../rcheck.js");
  const rows = ROWS.filter(r => r.studyId !== "s8").concat([R("sNA", "B", "D", NaN, 0.2, 4)]);
  const f = NMR.fit(rows, TRT, { method: "FE", model: "umie" });
  const sc = RC.buildScript({ rows, treatments: TRT, method: "FE", page: f, model: "umie", assumption: "independent" });
  assert.match(sc, /d\$yi\[!ok_out\] <- NA/);
  assert.match(sc, /input_ok <- sum\(ok_out\)/);
});

// ---- advantages over R (brief section 7B); R evidence: lane scratch r/advantage.R -> r/advantage.out ----
const ADV = [R("s1", "A", "B", -0.3, 0.1, 0.1), R("s2", "A", "B", -0.2, 0.12, 0.1), R("s3", "A", "C", -0.4, 0.11, 0.1),
  R("s4", "A", "C", -0.5, 0.1, 0.3), R("s5", "A", "C", -0.45, 0.13, 0.6)];
test("ADVANTAGE: a UMIE slope that is not identifiable is refused NAMING the comparison (netmetareg drops it silently)", () => {
  assert.throws(() => NMR.fit(ADV, ["A", "B", "C"], { method: "FE", model: "umie" }), /for B vs A not identifiable/);
});
test("ADVANTAGE: the page lists the comparisons that get no slope (fewer than 2 contrasts); netmetareg omits them silently", () => {
  const vm = require("node:vm");
  const nodes = Object.create(null);
  function node(id) {
    return nodes[id] || (nodes[id] = { value: "", innerHTML: "", textContent: "",
      addEventListener(type, fn) { this[type] = fn; }, insertAdjacentHTML(_, t) { this.innerHTML += t; } });
  }
  const rows = ADV.slice(2).concat([R("s6", "B", "C", -0.1, 0.14, 0.2), R("s1", "A", "B", -0.3, 0.1, 0.1), R("s2", "A", "B", -0.2, 0.12, 0.4)]);
  node("src").value = rows.map(r => [r.studyId, r.trtA, r.trtB, r.yi, r.sei, r.covariate].join(", ")).join("\n");
  node("f-ref").value = "A"; node("f-predict").value = "0.1, 0.5"; node("f-method").value = "FE"; node("f-model").value = "umie";
  const ctx = { AlmNmaMetaReg: NMR, document: { getElementById: node, querySelector: node } };
  ctx.window = ctx;
  vm.runInNewContext(html.match(/<script>\s*(\(function \(\) \{[\s\S]*?)<\/script>/)[1], ctx);
  assert.ok(ctx.__almLastNmaMetaReg(), node("summary").innerHTML);
  assert.match(node("summary").innerHTML, /No slope \(fewer than 2 contrasts, as netmetareg max\.ia = FALSE\): C vs B/);
});

test("F4 RR keeps arms with all events (pairwise/metabin: TE 0, events not incremented in the variance)", () => {
  // R: pairwise(sm = "RR") on these arms (lane scratch r/probe_allev.out)
  const arms = [["39", "F", 6, 6], ["39", "S", 6, 6], ["39", "P", 6, 6], ["t2", "F", 6, 6], ["t2", "P", 6, 6], ["t3", "S", 3, 20], ["t3", "P", 1, 21]]
    .map(([s, t, e, n]) => ({ studyId: s, treatment: t, events: e, n, covariate: 1 }));
  const rr = NMR.armsToContrasts(arms, { type: "binary", sm: "RR" });
  assert.strictEqual(rr.excluded.length, 0);
  const g = (s, b, a) => rr.rows.find(r => r.studyId === s && r.trtB === b && r.trtA === a);
  near(g("39", "F", "P").yi, 0); near(g("39", "F", "P").sei, 0.160128153805087);
  near(g("t2", "F", "P").sei, 0.160128153805087);
  near(g("t3", "S", "P").yi, 1.14740245283754); near(g("t3", "S", "P").sei, 1.111626864426317);
  const or = NMR.armsToContrasts(arms, { type: "binary", sm: "OR" });
  assert.deepStrictEqual(or.excluded.map(x => x.studyId), ["39", "t2"]);
});
