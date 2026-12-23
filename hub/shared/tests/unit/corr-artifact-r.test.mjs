// correlation-ma/artifact-core.js against psychmeta 2.7.0 (ma_r_ic, correct_r).
// Reference: correlation-ma/validate/artifact-reference.json (artifact-reference.R + artifact-reference-build.mjs).
//   asR = true  -> must equal what the shipped package returns
//   asR = false -> must equal what the package returns once its slips are corrected ("fix"), else the same
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..", "..", "..");
const A = require(path.join(root, "correlation-ma", "artifact-core.js"));
const REF = JSON.parse(fs.readFileSync(path.join(root, "correlation-ma", "validate", "artifact-reference.json"), "utf8"));
const TOL = 2e-12;

const un = v => (v === "Inf" ? Infinity : v === "-Inf" ? -Infinity : v);
function rel(a, b) {
  a = un(a); b = un(b);
  if (a == null) return (b == null || Number.isNaN(b)) ? 0 : Infinity;
  if (b == null || Number.isNaN(b)) return Infinity;
  if (a === b) return 0;
  return Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-8);
}
function jsOpts(o, asR) {
  const c = o.control || {};
  return {
    asR, correctRxx: o.correct_rxx !== false, correctRyy: o.correct_ryy !== false,
    rrX: o.correct_rr_x === false ? "none" : (o.indirect_rr_x === false ? "direct" : "indirect"),
    rrY: o.correct_rr_y === false ? "none" : (o.indirect_rr_y === false ? "direct" : "indirect"),
    rxxRestricted: o.rxx_restricted !== false, ryyRestricted: o.ryy_restricted !== false, uxObserved: o.ux_observed !== false, uyObserved: o.uy_observed !== false,
    rxxType: o.rxx_type || "alpha", ryyType: o.ryy_type || "alpha", signRxz: o.sign_rxz ?? 1, signRyz: o.sign_ryz ?? 1,
    wtType: o.wt_type || "sample_size", errorType: c.error_type || "mean", correctBias: o.correct_bias !== false,
    confLevel: c.conf_level, credLevel: c.cred_level, confMethod: c.conf_method, credMethod: c.cred_method, varUnbiased: c.var_unbiased, hsOverride: c.hs_override
  };
}
function studiesOf(c) {
  const d = REF.sets[c.set], cols = c.cols.split(",").filter(Boolean);
  return d.r.map((r, i) => { const s = { label: "S" + (i + 1), r, n: d.n[i] }; for (const col of cols) s[col] = d[col][i]; return s; });
}
const tab = t => [t.mean, t.var_obs, t.var_e, t.var_true, t.sd_obs, t.se, t.sd_e, t.sd_true, t.ci_lo, t.ci_hi, t.cr_lo, t.cr_hi];
function stJs(res, c) {
  const k = res.k, n = c.st.yi.length, idx = n === k ? [...Array(k).keys()] : [0, 1, k - 1];
  const sw = res.studies.reduce((s, x) => s + x.weight, 0), o = {};
  const f = { yi: j => res.studies[j].rtpa, vi: j => res.studies[j].vi, n_adj: j => res.studies[j].n_adj, w: j => res.studies[j].weight / sw, A: j => res.studies[j].A, a: j => res.studies[j].a,
    rxxa: j => res.studies[j].rxxa_est, ryya: j => res.studies[j].ryya_est, xvi: j => res.escalc.vgx[j].vi, xn: j => res.escalc.vgx[j].n_adj, yvi: j => res.escalc.vgy[j].vi, yn: j => res.escalc.vgy[j].n_adj };
  for (const key of Object.keys(f)) o[key] = idx.map(f[key]);
  return o;
}
// Weights from metafor's iterative estimators: psychmeta halves every step and stops at metafor's default tolerance,
// so the shipped package is short of the estimate (README, slip 10). With the iterations carried to convergence
// (the corrected run) the page and R agree closely.
const ITER = new Set(["ML", "REML", "EB", "PM"]);
// the data set with 8 to 30 people per study has near-cancelling variances: 1e-11 there
const tolOf = (c, asR) => (ITER.has(c.opts.wt_type) ? (asR ? 5e-3 : 5e-9) : c.set === "smalln" ? 1e-11 : TOL);

function sweep(asR) {
  const out = { n: 0, worst: 0, worstIter: 0, rErr: 0, rErrPageValue: [], pageRefuses: {}, typeBad: 0, changed: 0 };
  for (const c of REF.ma) {
    const res = A.ma(studiesOf(c), jsOpts(c.opts, asR));
    if (c.error) { out.rErr++; if (!res.refused) out.rErrPageValue.push(c.set + " " + JSON.stringify(c.opts)); continue; }
    if (res.refused) { const key = res.reason.replace(/^Study S\d+: /, "").slice(0, 90); out.pageRefuses[key] = (out.pageRefuses[key] || 0) + 1; continue; }
    out.n++;
    if (A.TYPE_LABEL[res.type] !== c.type || c.ntype !== 1) out.typeBad++;
    const fix = asR ? {} : (c.fix || {}); if (!asR && c.fix) out.changed++;
    let w = 0;
    const cmp = (r, js) => r.forEach((v, i) => { w = Math.max(w, rel(v, js[i])); });
    cmp(fix.bb || c.bb, [res.k, res.N, ...tab(res.barebones)]);
    cmp(fix.ts || c.ts, tab(res.true_score)); cmp(fix.vgx || c.vgx, tab(res.vgx)); cmp(fix.vgy || c.vgy, tab(res.vgy));
    const js = stJs(res, c);
    for (const key of Object.keys(c.st)) cmp((fix.st && fix.st[key]) || c.st[key], js[key]);
    if (ITER.has(c.opts.wt_type)) out.worstIter = Math.max(out.worstIter, w); else out.worst = Math.max(out.worst, w);
    assert.ok(w <= tolOf(c, asR), `${asR ? "asR" : "default"} ${c.part} ${c.set} [${c.cols}] ${JSON.stringify(c.opts)}: ${w}`);
  }
  return out;
}

test("reference file: counts and versions", () => {
  assert.equal(REF.meta.psychmeta, "2.7.0");
  assert.equal(REF.ma.length, REF.meta.counts.ma);
  assert.equal(REF.cr.length, REF.meta.counts.cr);
  assert.ok(REF.ma.length > 2500 && REF.cr.length > 400);
  assert.equal(Object.keys(REF.sets).length, 20);
});

let SW_R = null, SW_D = null;
test("ma(asR = true) equals psychmeta::ma_r_ic as shipped, table by table and study by study", () => {
  SW_R = sweep(true);
  console.log("asR sweep:", JSON.stringify(SW_R));
  assert.equal(SW_R.typeBad, 0);
  assert.deepEqual(SW_R.rErrPageValue, []);              // where R stops, the page refuses too
  assert.ok(SW_R.worst <= 1e-11);
});
test("ma() by default equals the package with its slips corrected", () => {
  SW_D = sweep(false);
  console.log("default sweep:", JSON.stringify(SW_D));
  assert.deepEqual(SW_D.rErrPageValue, []);
  assert.ok(SW_D.worst <= 1e-11);
  assert.ok(SW_D.changed > 100);
});
test("the page refuses only for the stated reasons", () => {
  const allowed = [/zero or negative/, /true-score u ratio is not defined/, /observed-score u ratio .* is not defined/, /cannot be worked out/, /^Nothing to correct/];
  for (const key of Object.keys(SW_R.pageRefuses)) assert.ok(allowed.some(re => re.test(key)), key);
});

function crSweep(asR) {
  const out = { n: 0, worst: 0, rErr: 0, changed: 0 };
  const G = REF.grid;
  for (const c of REF.cr) {
    if (c.error) { out.rErr++; continue; }
    const op = c.opts;
    const jo = { asR, rxxRestricted: op.rxx_restricted !== false, ryyRestricted: op.ryy_restricted !== false, uxObserved: op.ux_observed !== false, uyObserved: op.uy_observed !== false,
      correctBias: op.correct_bias === true, confLevel: op.conf_level, rxxType: op.rxx_type || "alpha", ryyType: op.ryy_type || "alpha", signRxz: op.sign_rxz ?? 1, signRyz: op.sign_ryz ?? 1 };
    if (!asR && c.fix) out.changed++;
    c.rows.forEach((row, q) => {
      const i = row - 1, v = { r: G.r[i], rxx: G.rxx[i], ryy: G.ryy[i], ux: G.ux[i], uy: G.uy[i] };
      if (c.with_n) v.n = G.n[i];
      if (op.k_items_x) { v.kx = G.kx[i]; v.ky = G.ky[i]; }
      const res = A.correctR(c.type, v, jo);
      assert.equal(res.refused, false, JSON.stringify(c.opts) + " row " + row);
      for (const nm of Object.keys(c.cors)) {
        const e = (!asR && c.fix && c.fix[nm]) || c.cors[nm], js = res.correlations[nm];
        assert.ok(js, nm);
        let w = rel(e.v[q], js.value);
        if (e.ne) w = Math.max(w, rel(e.ne[q], js.n_effective));
        if (e.lo) w = Math.max(w, rel(e.lo[q], js.lo), rel(e.hi[q], js.hi));
        out.worst = Math.max(out.worst, w);
        assert.ok(w <= TOL, `${asR ? "asR" : "default"} correct_r ${c.type} ${JSON.stringify(op)} row ${row} ${nm}: ${w}`);
      }
      for (const nm of Object.keys(c.art)) assert.ok(rel(c.art[nm][q], res.artifacts[nm]) <= TOL, "artifact " + nm);
      out.n++;
    });
  }
  return out;
}
test("correctR(asR = true) equals psychmeta::correct_r as shipped", () => {
  const s = crSweep(true); console.log("correct_r asR:", JSON.stringify(s));
  assert.ok(s.n > 1000 && s.worst <= TOL);
});
test("correctR() by default equals the corrected package", () => {
  const s = crSweep(false); console.log("correct_r default:", JSON.stringify(s));
  assert.ok(s.worst <= TOL && s.changed > 50);
});

const ex = (key, extra = {}) => { const e = A.EXAMPLES[key]; return e.r.map((r, i) => { const s = { label: "S" + (i + 1), r, n: e.n[i] }; for (const c of ["rxx", "ryy", "ux", "uy"]) if (e[c]) s[c] = e[c][i]; return Object.assign(s, extra); }); };

test("slip 1: in Case V psychmeta adjusts the sampling variance of the first study only", () => {
  const st = ex("bvirr"), r = A.ma(st, { rrX: "indirect", rrY: "indirect", asR: true }), d = A.ma(st, { rrX: "indirect", rrY: "indirect" });
  assert.ok(r.studies[0].A < 0.9);
  assert.ok(r.studies.slice(1).every(s => s.A === 1));
  assert.ok(d.studies.every(s => s.A < 0.95));
  assert.ok(d.true_score.var_e > 2 * r.true_score.var_e);              // the package's error variance is far too small
  assert.ok(d.true_score.sd_true < r.true_score.sd_true);
  // putting the first study last changes the package's answer, not the corrected one
  const rot = st.slice(1).concat(st.slice(0, 1));
  assert.ok(Math.abs(A.ma(rot, { rrX: "indirect", rrY: "indirect", asR: true }).true_score.mean - r.true_score.mean) > 1e-4);
  assert.ok(Math.abs(A.ma(rot, { rrX: "indirect", rrY: "indirect" }).true_score.mean - d.true_score.mean) < 1e-13);
});
test("slip 2: correct_r for direct restriction returns rxpi under the name rtyi", () => {
  const v = { r: 0.3, n: 100, rxx: 0.8, ryy: 0.7, ux: 0.8 };
  const r = A.correctR("uvdrr_x", v, { asR: true }).correlations, d = A.correctR("uvdrr_x", v, {}).correlations;
  assert.equal(r.rtyi.value, r.rxpi.value);
  assert.ok(Math.abs(d.rtyi.value - 0.3 / Math.sqrt(0.8)) < 1e-15);
  assert.ok(Math.abs(d.rxpi.value - 0.3 / Math.sqrt(0.7)) < 1e-15);
});
test("slip 3: after a correction in Y the names are exchanged only when n is not given", () => {
  const v = { r: 0.3, rxx: 0.8, ryy: 0.7, uy: 0.8 };
  const noN = A.correctR("uvirr_y", v, { asR: true }).correlations, withN = A.correctR("uvirr_y", Object.assign({ n: 100 }, v), { asR: true }).correlations;
  assert.ok(Math.abs(noN.rxpi.value - withN.rtyi.value) < 1e-15);       // same number, other name
  assert.ok(Math.abs(noN.rxpi.value - withN.rxpi.value) > 1e-3);
  const fixed = A.correctR("uvirr_y", Object.assign({ n: 100 }, v), {}).correlations;
  assert.ok(Math.abs(fixed.rxpi.value - noN.rxpi.value) < 1e-15);
  assert.ok(Math.abs(fixed.rxpi.value - 0.3 / Math.sqrt(0.7)) < 1e-15);  // rxpi: Y free of measurement error
});
test("slip 4: the study variances of the X-as-measured table are scaled by the square root", () => {
  const st = ex("uvirr"), r = A.ma(st, { rrX: "indirect", asR: true }), d = A.ma(st, { rrX: "indirect" });
  const m = r.vgx.mean_rel;
  assert.ok(Math.abs(r.escalc.vgx[0].vi - r.studies[0].vi * Math.sqrt(m)) < 1e-15);
  assert.ok(Math.abs(d.escalc.vgx[0].vi - d.studies[0].vi * m) < 1e-15);
  assert.ok(Math.abs(d.vgx.var_e - r.vgx.var_e) < 1e-15);                // the pooled table itself is right in the package
  const w = d.studies.map(s => s.weight), pooled = d.escalc.vgx.reduce((s, e, i) => s + e.vi * w[i], 0) / w.reduce((s, x) => s + x, 0);
  assert.ok(Math.abs(pooled - d.vgx.var_e) < 1e-15);                     // corrected study variances average to the table's value
});
test("slip 5: the reliability of Y is converted with the kind of reliability of X", () => {
  const st = ex("bvdrr"), o = { rrX: "direct", rrY: "direct", rxxType: "alpha", ryyType: "retest" };
  const r = A.ma(st, Object.assign({ asR: true }, o)), d = A.ma(st, o), same = A.ma(st, Object.assign({}, o, { ryyType: "alpha", asR: true }));
  assert.ok(Math.abs(r.true_score.mean - same.true_score.mean) < 1e-15);  // the package ignores the kind given for Y
  assert.ok(Math.abs(r.true_score.mean - d.true_score.mean) > 1e-4);
});

test("independent checks of the formulas", () => {
  // no artifacts: perfect reliabilities and u = 1 leave the bare-bones analysis unchanged
  const st = ex("uvirr").map(s => Object.assign({}, s, { rxx: 1, ryy: 1, ux: 1 }));
  for (const rr of ["direct", "indirect"]) {
    const m = A.ma(st, { rrX: rr });
    assert.ok(Math.abs(m.true_score.mean - m.barebones.mean) < 1e-14);
    assert.ok(Math.abs(m.true_score.var_e - m.barebones.var_e) < 1e-14);
  }
  // each correction undoes its attenuation formula (psychmeta's .attenuate_r_* written out here)
  const r0 = 0.45, qx = 0.9, qy = 0.8, u = 0.7, u2 = 0.6;
  const attU = (rho, q1, q2, uu) => { const x = rho * q1; return uu * x / Math.sqrt((uu * uu - 1) * x * x + 1) * q2; };
  assert.ok(Math.abs(A._cUvdrr(attU(r0, qx, qy, u), qx, qy, u) - r0) < 1e-14);
  const attI = (rho, q1, q2, ut) => ut * rho / Math.sqrt((ut * ut - 1) * rho * rho + 1) * (q1 * q2);
  assert.ok(Math.abs(A._cUvirr(attI(r0, qx, qy, u), qx, qy, u) - r0) < 1e-14);
  const lam = A._lambdaBvirr(u, u2, 1, 1), attV = (r0 * qx * qy - lam * Math.sqrt(Math.abs(1 - u * u) * Math.abs(1 - u2 * u2))) / (u * u2);
  assert.ok(Math.abs(A._cBvirr(attV, qx, qy, u, u2, 1, 1) - r0) < 1e-14);
  const attD = (Math.sqrt((1 / (qy * qx) - r0 * r0 * qy * qx) ** 2 + 4 * r0 * r0 * u * u * u2 * u2) + r0 * r0 * qy * qx - 1 / (qy * qx)) / (2 * r0 * u * u2);
  assert.ok(Math.abs(A._cBvdrr(attD, qx, qy, u, u2) - r0) < 1e-13);
  // conversions between observed-score and true-score u ratios are inverses
  assert.ok(Math.abs(A._uxFromUt(A._utFromUx(0.7, 0.8, true), 0.8, true) - 0.7) < 1e-15);
  assert.ok(Math.abs(A._uxFromUt(A._utFromUx(0.7, 0.8, false), 0.8, false) - 0.7) < 1e-15);
  assert.ok(Math.abs(A._estRxxi(A._estRxxa(0.75, 0.7, true, true, "alpha"), 0.7, true, true, "alpha") - 0.75) < 1e-15);
  assert.ok(Math.abs(A._estRxxi(A._estRxxa(0.75, 0.7, true, false, "retest"), 0.7, true, false, "retest") - 0.75) < 1e-15);
  // X and Y are interchangeable: a correction in Y is the correction in X of the mirrored data
  const a = ex("uvirr"), b = a.map(s => ({ label: s.label, r: s.r, n: s.n, rxx: s.ryy, ryy: s.rxx, uy: s.ux }));
  const mx = A.ma(a, { rrX: "indirect" }), my = A.ma(b, { rrY: "indirect" });
  assert.ok(Math.abs(mx.true_score.mean - my.true_score.mean) < 1e-15);
  assert.ok(Math.abs(mx.vgx.mean - my.vgy.mean) < 1e-15);
  // quantiles
  assert.ok(Math.abs(A._qnorm(0.975) - 1.959963984540054) < 1e-14);
  assert.ok(Math.abs(A._qt(0.975, 19) - 2.093024054408263) < 1e-13);
});

test("order of the studies does not matter; scale of the weights does not matter", () => {
  for (const [key, o] of [["meas", {}], ["uvdrr", { rrX: "direct" }], ["bvirr", { rrX: "indirect", rrY: "indirect" }], ["bvdrr", { rrX: "direct", rrY: "direct", wtType: "REML" }]]) {
    const st = ex(key), a = A.ma(st, o), b = A.ma(st.slice().reverse(), o);
    assert.ok(Math.abs(a.true_score.mean - b.true_score.mean) < 1e-13, key);
    assert.ok(Math.abs(a.true_score.var_true - b.true_score.var_true) < 1e-13, key);
  }
});

test("refusals", () => {
  const st = ex("uvirr");
  assert.match(A.ma([], {}).reason, /at least one study/);
  assert.match(A.ma(st.map(s => ({ label: s.label, r: s.r, n: s.n })), {}).reason, /Nothing to correct/);
  assert.match(A.ma(st.map((s, i) => Object.assign({}, s, i === 2 ? { rxx: null } : {})), { rrX: "indirect" }).reason, /does not impute/);
  assert.match(A.ma(st.map((s, i) => Object.assign({}, s, i === 2 ? { r: 1.2 } : {})), {}).reason, /between −1 and 1/);
  assert.match(A.ma(st.map((s, i) => Object.assign({}, s, i === 2 ? { n: 2 } : {})), {}).reason, /3 or more/);
  assert.match(A.ma(st.map((s, i) => Object.assign({}, s, i === 2 ? { rxx: 1.2 } : {})), {}).reason, /above 0 and at most 1/);
  assert.match(A.ma(st.map((s, i) => Object.assign({}, s, i === 2 ? { ux: 0 } : {})), {}).reason, /u ratios must be above 0/);
  assert.match(A.ma(st, { rxxType: "nonsense" }).reason, /Unknown reliability type/);
  assert.match(A.ma(st, { wtType: "nonsense" }).reason, /Unknown weight/);
  assert.match(A.ma(st.map((s, i) => Object.assign({}, s, i === 2 ? { ux: 2.2, rxx: 0.5 } : {})), { rrX: "indirect" }).reason, /zero or negative|not defined/);
  const z = ex("bvdrr"); z[1].r = 0;
  assert.match(A.ma(z, { rrX: "direct", rrY: "direct" }).reason, /correlation of zero/);
  assert.equal(A.ma(z, { rrX: "indirect", rrY: "indirect" }).refused, false);
  assert.match(A.correctR("bvdrr", { r: 0, n: 50, ux: 0.8, uy: 0.8 }, {}).reason, /zero/);
  assert.match(A.correctR("nope", { r: 0.2 }, {}).reason, /Unknown correction/);
});

test("one study: interval from the sampling error, no credibility interval", () => {
  const m = A.ma(ex("bvirr").slice(6, 7), { rrX: "indirect", rrY: "indirect" });
  assert.equal(m.refused, false);
  assert.ok(Number.isNaN(m.true_score.var_true) && Number.isNaN(m.true_score.cr_lo));
  assert.ok(Math.abs((m.true_score.ci_hi - m.true_score.ci_lo) / 2 - A._qnorm(0.975) * m.true_score.sd_e) < 1e-14);
});

test("data box: heading line, default order, separators, decimal commas, rejected lines", () => {
  let p = A.parse("label, r, n, rxx, ryy, ux\nA, .3, 100, .8, .7, .8\nB, 0.4, 200, 0.8, 0.9, 0.7");
  assert.equal(p.error, null); assert.equal(p.studies.length, 2); assert.deepEqual(p.columns, ["label", "r", "n", "rxx", "ryy", "ux"]);
  assert.equal(p.studies[0].r, 0.3);
  p = A.parse("A, .3, 100, .8, .7\nB, 0.4, 200, 0.8, 0.9");
  assert.deepEqual(p.columns, ["label", "r", "n", "rxx", "ryy"]);
  p = A.parse("study;rxyi;n;rxxi;ut\nA;0,3;100;0,8;0,7");
  assert.equal(p.studies.length, 0); assert.match(p.rejected[0].reason, /comma between digits/);
  p = A.parse("study\trxyi\tn\tux\nA\t0.3\t100\t0.8\n# note\n\nB\t0.5\t90\tNA");
  assert.equal(p.studies.length, 2); assert.equal(p.studies[1].ux, null);
  p = A.parse("label, r, n\nA, 0.3, 100\nA, 0.4, 50\nC, 2, 50\nD, 0.1, 2\nE, x, 5\nF, 0.1");
  assert.equal(p.studies.length, 1); assert.equal(p.rejected.length, 5);
  assert.match(A.parse("label, r, n, zzz\nA, 1, 2, 3").error, /not a column/);
  assert.match(A.parse("label, r, r, n\nA, 1, 2, 3").error, /twice/);
  assert.match(A.parse("label, rxx\nA, 1").error, /r and n/);
  assert.match(A.parse("").error, /heading line/);
});

test("R code and CSV", () => {
  const st = ex("bvirr", {}), m = A.ma(st, { rrX: "indirect", rrY: "direct", signRxz: -1, wtType: "REML", confLevel: 0.9 });
  const code = A.rCode(st, m);
  assert.match(code, /ma_r_ic\(/); assert.match(code, /indirect_rr_x = TRUE/); assert.match(code, /indirect_rr_y = FALSE/);
  assert.match(code, /sign_rxz = -1/); assert.match(code, /wt_type = "REML"/); assert.match(code, /conf_level = 0\.9/);
  assert.match(code, /correct_r\(correction = "bvirr"/);
  assert.equal((code.match(/rxyi = c\(/g) || []).length, 1);
  const lab = A.rCode([{ label: 'a "q" \\ b', r: 0.2, n: 30, rxx: 0.8 }, { label: "c", r: 0.3, n: 40, rxx: 0.7 }], A.ma([{ label: "x", r: 0.2, n: 30, rxx: 0.8 }, { label: "c", r: 0.3, n: 40, rxx: 0.7 }], {}));
  assert.ok(lab.includes('"a \\"q\\" \\\\ b"'));
  const csv = A.csv(m, st.map(s => ({ label: s.label, result: A.correctR(m.type, s, {}) })));
  const lines = csv.trim().split("\n");
  assert.ok(lines.includes("study,correlation,value,ci_lower,ci_upper,effective_n"));
  assert.equal(lines.filter(l => l.startsWith('"S1",')).length, 1 + 8);
  assert.ok(csv.includes('"true-score correlation",' + m.true_score.mean + ","));
});

test("examples are the package's data sets", () => {
  assert.deepEqual(Object.keys(A.EXAMPLES).sort(), ["bvdrr", "bvirr", "gonzalez", "meas", "uvdrr", "uvirr"]);
  assert.deepEqual(A.EXAMPLES.uvirr.r, REF.sets.uvirr.r);
  assert.deepEqual(A.EXAMPLES.bvirr.ux, REF.sets.bvirr12.ux);
  assert.equal(A.EXAMPLES.gonzalez.label.length, REF.sets.gonzalez.r.length);
  assert.ok(A.EXAMPLES.gonzalez.label.every(l => !/[,;]/.test(l)));
});
