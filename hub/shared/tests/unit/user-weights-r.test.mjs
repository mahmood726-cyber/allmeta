// "Weights of your own choosing" panel of multiplicative-ma (user-weights.js) against metafor:
// rma(yi, vi, weights = ), predict(), weights(), robust(). Reference: multiplicative-ma/validate/user-weights-reference.json
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../../..");
const U = require(path.join(root, "multiplicative-ma/user-weights.js"));
const ref = JSON.parse(fs.readFileSync(path.join(root, "multiplicative-ma/validate/user-weights-reference.json"), "utf8"));
const sets = Object.fromEntries(ref.sets.map((s) => [s.name, s]));
const val = (x) => (x === "Inf" ? Infinity : x === "-Inf" ? -Infinity : x === "NaN" ? NaN : x);
const ITER = ["REML", "ML", "PM", "EB", "SJ"];
// metafor's iterative estimators stop on an absolute step, so on the 1e-4 scale they are not converged (README)
const TINY = "bcg_tiny";
function close(got, want, tol, scale, msg) {
  want = val(want);
  if (want === null || Number.isNaN(want)) { assert.ok(got === undefined || got === null || Number.isNaN(got), msg + ": R gives NA, page " + got); return 0; }
  if (got === want) return 0;
  const d = Math.abs(got - want) / Math.max(Math.abs(want), scale || 1e-300);
  assert.ok(d <= tol, `${msg}: page ${got}, R ${want}, difference ${d.toExponential(2)} > ${tol}`);
  return d;
}
const fitSet = (s, o) => U.fit(s.yi, s.vi, Object.assign({ ni: s.ni, weights: s.cw }, o));

test("reference has the expected size", () => {
  assert.equal(ref.sets.length, 24);
  assert.ok(ref.fits.length > 4000, "fits " + ref.fits.length);
  assert.equal(ref.fits.filter((f) => f.error).length, 0);
  assert.ok(ref.rob.length >= 90 && ref.fix.length >= 180);
});

test("every fit agrees with metafor rma(weights = )", () => {
  let n = 0;
  for (const f of ref.fits) {
    const s = sets[f.set], h = ref.hs[f.h], id = `${f.set} ${f.scheme} ${f.method} ${f.test} ${f.level}`;
    const r = fitSet(s, { scheme: f.scheme, method: f.method, test: f.test, level: f.level });
    const sc = Math.max(...s.yi.map(Math.abs));
    const tol = f.set === TINY && ITER.includes(f.method) ? 5e-6 : ITER.includes(f.method) ? 5e-9 : 2e-10;
    close(r.mu, f.v[0], 1e-12, sc, id + " estimate");
    close(r.se, f.v[1], tol, 0, id + " se");
    close(r.stat, f.v[2], tol, 0, id + " statistic");
    close(r.p, f.v[3], tol * 20, 1e-300, id + " p");
    close(r.ciLo, f.v[4], tol, sc, id + " ci.lb");
    close(r.ciHi, f.v[5], tol, sc, id + " ci.ub");
    close(r.s2w, f.v[6], tol, 0, id + " s2w");
    close(r.tau2, h[0], tol, Math.max(...s.vi) * 1e-3, id + " tau2");
    close(r.I2, h[1], tol, 1, id + " I2");
    close(r.H2, h[2], tol, 0, id + " H2");
    close(r.Q, h[3], 1e-12, 0, id + " QE");
    close(r.Qp, h[4], 1e-11, 1e-300, id + " QEp");
    if (f.method === "FE") assert.equal(r.piLo, undefined, id + " no prediction interval for the common-effect model");
    else { close(r.piLo, f.pi[0], tol, sc, id + " pi.lb"); close(r.piHi, f.pi[1], tol, sc, id + " pi.ub"); }
    n++;
  }
  assert.equal(n, ref.fits.length);
});

test("on the 1e-4 scale the page gives the rescaled fit exactly, where metafor is a little short", () => {
  const a = sets.bcg, b = sets[TINY];
  for (const m of ITER) for (const sc of ["iv", "n", "unit", "custom"]) {
    const ra = fitSet(a, { scheme: sc, method: m }), rb = fitSet(b, { scheme: sc, method: m });
    assert.ok(Math.abs(rb.tau2 / 1e-8 - ra.tau2) <= 1e-11 * ra.tau2, `${m} ${sc} tau2 ${rb.tau2 / 1e-8} vs ${ra.tau2}`);
    assert.ok(Math.abs(rb.se / 1e-4 - ra.se) <= 1e-11 * ra.se, `${m} ${sc} se`);
  }
  // metafor itself, on the two scales (both from the reference)
  const g = (set, m) => ref.hs[ref.fits.find((f) => f.set === set && f.scheme === "iv" && f.method === m && f.test === "z" && f.level === 0.95).h][0];
  assert.ok(Math.abs(g(TINY, "ML") / 1e-8 - g("bcg", "ML")) / g("bcg", "ML") > 1e-6, "metafor ML differs between the scales");
});

test("weights() and the sandwich variance agree with metafor robust()", () => {
  let nRob = 0;
  for (const o of ref.rob) {
    const s = sets[o.set], r = fitSet(s, { scheme: o.scheme }), id = o.set + " " + o.scheme;
    r.studies.forEach((st, i) => close(st.weight, o.weights[i], 1e-12, 1e-6, id + " weight " + i));
    assert.ok(Math.abs(r.studies.reduce((t, st) => t + st.weight, 0) - 100) < 1e-9);
    assert.ok(Array.isArray(o.rob), id + " robust() ran");
    if (val(o.rob[0]) === null) { assert.equal(r.robust.se, 0, id); assert.ok(Number.isNaN(r.robust.stat) && Number.isNaN(r.robust.p), id); continue; }
    const sc = Math.max(...s.yi.map(Math.abs));
    close(r.robust.se, o.rob[0], 1e-10, 0, id + " robust se");
    close(r.robust.stat, o.rob[1], 1e-10, 0, id + " robust t");
    close(r.robust.p, o.rob[2], 1e-8, 1e-300, id + " robust p");
    close(r.robust.ciLo, o.rob[3], 1e-10, sc, id + " robust ci.lb");
    close(r.robust.ciHi, o.rob[4], 1e-10, sc, id + " robust ci.ub");
    assert.equal(r.robust.df, o.rob[5], id + " df");
    nRob++;
  }
  assert.ok(nRob >= 85, "robust rows " + nRob);
});

test("a fixed tau2 agrees with metafor rma(tau2 = )", () => {
  for (const o of ref.fix) {
    const s = sets[o.set], r = fitSet(s, { scheme: o.scheme, tau2: o.tau2 }), id = `${o.set} ${o.scheme} tau2 ${o.tau2}`;
    assert.equal(r.tau2, o.tau2); assert.equal(r.tau2Fixed, true);
    [r.mu, r.se, r.stat, r.p, r.ciLo, r.ciHi].forEach((x, i) => close(x, o.v[i], i === 3 ? 1e-10 : 1e-12, i === 3 ? 1e-300 : Math.abs(o.v[0]) * 1e-3, id + " " + i));
  }
});

test("IVhet: inverse-variance weights keep the common-effect estimate, with a wider interval", () => {
  for (const s of ref.sets) {
    const r = U.ivhet(s.yi, s.vi);
    assert.ok(Math.abs(r.mu - r.fe.mu) <= 1e-13 * Math.max(1, Math.abs(r.fe.mu)), s.name);
    assert.ok(r.se >= r.fe.se * (1 - 1e-12), s.name + " IVhet SE below the common-effect SE");
    // closed form of the published model: var = sum(w^2 (v + tau2)) / (sum w)^2, w = 1 / v
    const w = s.vi.map((v) => 1 / v), sw = w.reduce((a, b) => a + b, 0);
    const v = w.reduce((t, wi, i) => t + wi * wi * (s.vi[i] + r.tau2), 0) / (sw * sw);
    assert.ok(Math.abs(r.se - Math.sqrt(v)) <= 1e-12 * r.se, s.name);
    assert.ok(r.efficiency <= 1 + 1e-12, s.name + " cannot beat the inverse-variance weights at the same tau2");
    if (r.tau2 === 0) assert.ok(Math.abs(r.efficiency - 1) < 1e-12 && Math.abs(r.se - r.fe.se) <= 1e-12 * r.se, s.name);
  }
});

test("generalised Q: inverse-variance weights give DerSimonian-Laird, equal weights give Hedges", () => {
  const C = require(path.join(root, "shared/ma-core.js"));
  for (const s of ref.sets) {
    const dl = C.tau2DL(s.yi, s.vi), he = C.tau2HE(s.yi, s.vi), sc = Math.max(...s.vi);
    assert.ok(Math.abs(fitSet(s, { scheme: "iv", method: "GENQ" }).tau2 - dl) <= 1e-10 * Math.max(dl, sc * 1e-3), s.name + " DL");
    assert.ok(Math.abs(fitSet(s, { scheme: "unit", method: "GENQ" }).tau2 - he) <= 1e-10 * Math.max(he, sc * 1e-3), s.name + " HE");
  }
});

test("one dominant weight: generalised Q without cancellation (exact value from rational arithmetic)", () => {
  const s = sets.bcg_one_big;
  const B = (x) => { // exact fraction of a double as [numerator, denominator] BigInts
    const buf = new DataView(new ArrayBuffer(8)); buf.setFloat64(0, x);
    const bits = buf.getBigUint64(0), sign = bits >> 63n ? -1n : 1n, e = Number((bits >> 52n) & 0x7ffn), m = bits & 0xfffffffffffffn;
    const mant = e === 0 ? m : m | (1n << 52n), ex = (e === 0 ? 1 : e) - 1075;
    return ex >= 0 ? [sign * mant * (1n << BigInt(ex)), 1n] : [sign * mant, 1n << BigInt(-ex)];
  };
  const add = (p, q) => [p[0] * q[1] + q[0] * p[1], p[1] * q[1]], mul = (p, q) => [p[0] * q[0], p[1] * q[1]], div = (p, q) => [p[0] * q[1], p[1] * q[0]], neg = (p) => [-p[0], p[1]];
  const sum = (arr) => arr.reduce(add, [0n, 1n]);
  const y = s.yi.map(B), v = s.vi.map(B), a = s.cw.map(B);
  const sa = sum(a), m = div(sum(a.map((ai, i) => mul(ai, y[i]))), sa);
  const rss = sum(a.map((ai, i) => { const d = add(y[i], neg(m)); return mul(ai, mul(d, d)); }));
  const trP = add(sa, neg(div(sum(a.map((ai) => mul(ai, ai))), sa)));
  const trPV = add(sum(a.map((ai, i) => mul(ai, v[i]))), neg(div(sum(a.map((ai, i) => mul(mul(ai, ai), v[i]))), sa)));
  const t = div(add(rss, neg(trPV)), trP);
  const exact = Number((t[0] * 10n ** 30n) / t[1]) / 1e30;
  const page = fitSet(s, { scheme: "custom", method: "GENQ" }).tau2;
  const R = ref.hs[ref.fits.find((f) => f.set === s.name && f.scheme === "custom" && f.method === "GENQ" && f.test === "z" && f.level === 0.95).h][0];
  assert.ok(Math.abs(page - exact) <= 1e-13 * exact, `page ${page} exact ${exact}`);
  assert.ok(Math.abs(R - exact) / exact > 1e-11 && Math.abs(R - exact) / exact < 1e-9, `R ${R} exact ${exact}`);
});

test("Knapp-Hartung factor comes from the inverse-variance fit, whatever the weights (as metafor)", () => {
  const s = sets.bcg;
  const f = ["iv", "n", "unit", "custom"].map((sc) => fitSet(s, { scheme: sc, method: "REML", test: "knha" }).s2w);
  assert.ok(f.every((x) => x === f[0]) && f[0] > 0);
  const adhoc = fitSet(sets.homog, { scheme: "n", method: "DL", test: "adhoc" }), kn = fitSet(sets.homog, { scheme: "n", method: "DL", test: "knha" });
  assert.ok(kn.s2w < 1 && adhoc.s2w === 1);
});

test("refusals and edge cases", () => {
  const s = sets.bcg;
  assert.throws(() => U.fit(s.yi, s.vi, { scheme: "n" }), /sample size/i);
  assert.throws(() => U.fit(s.yi, s.vi, { scheme: "custom", weights: s.cw.map((x, i) => (i === 2 ? -1 : x)) }), /Negative weights/);
  assert.throws(() => U.fit(s.yi, s.vi, { scheme: "custom", weights: s.cw.map(() => 0) }), /positive/);
  assert.throws(() => U.fit(s.yi, s.vi.map((v, i) => (i ? v : 0))), /above 0/);
  assert.throws(() => U.fit([0.1], [0.04], { method: "DL" }), /at least 2/);
  assert.throws(() => U.fit(s.yi, s.vi, { method: "XX" }), /Unknown/);
  assert.throws(() => U.fit(s.yi, s.vi, { level: 1 }), /level/);
  const one = U.fit([0.1], [0.04], { method: "FE" });
  assert.equal(one.mu, 0.1); assert.ok(Math.abs(one.se - 0.2) < 1e-15); assert.equal(one.robust, undefined);
  // zero weights: study still counts for k and the degrees of freedom
  const z = fitSet(sets.bcg_zero_w, { scheme: "custom", test: "t" });
  assert.equal(z.k, 13); assert.equal(z.df, 12); assert.equal(z.studies.filter((x) => x.weight === 0).length, 4);
  // all effects equal
  const e = fitSet(sets.equal_y, { scheme: "n", method: "REML", test: "knha" });
  assert.equal(e.tau2, 0); assert.equal(e.s2w, 0); assert.equal(e.se, 0); assert.ok(Math.abs(e.mu - 0.25) < 1e-15);
});

test("parse: default order, heading line, separators, rejected lines", () => {
  let p = U.parse("A, 0.1, 0.2\nB, 0.3, 0.25, 120\nC, 0.5, 0.18, 80, 3\n# note\n");
  assert.equal(p.rows.length, 3); assert.equal(p.rows[1].ni, 120); assert.equal(p.rows[2].weight, 3); assert.equal(p.rows[0].ni, null);
  assert.ok(Math.abs(p.rows[0].vi - 0.04) < 1e-15);
  p = U.parse("yi; vi; quality; study\n0.1; 0.04; 5; Smith, 2001\n-0.2; 0.09; 3; Jones\n");
  assert.equal(p.error, null); assert.equal(p.rows[0].label, "Smith, 2001"); assert.equal(p.rows[0].weight, 5); assert.equal(p.rows[1].vi, 0.09);
  p = U.parse("yi\tsei\tni\n0.1\t0.2\t50\n0.4\t0.1\t200\n");
  assert.equal(p.rows.length, 2); assert.equal(p.rows[1].ni, 200); assert.equal(p.rows[0].label, "Study 1");
  p = U.parse("A, 0,1, 0,2\nB, 0.3, 0.25\nC, x, 0.2\nD, 0.2, -1\nE, 0.2\nF, 0.2, 0.1, 0\nG, 0.2, 0.1, 10, -2\n");
  assert.equal(p.rows.length, 1); assert.equal(p.rejected.length, 6);
  assert.match(p.rejected[0].reason, /decimal/);
  assert.match(U.parse("yi, yi, sei\n1,2,3").error, /twice/);
  assert.match(U.parse("label, yi, ni\nA,1,3").error, /sei or vi/);
  assert.equal(U.parse("").rows.length, 0);
  assert.equal(U.parse("yi, sei, label\n0.1, 0.2, A\n").rows[0].label, "A");
});

test("R code and CSV", () => {
  const p = U.parse("study; yi; vi; ni; weight\nA \"x\"; 0.1; 0.04; 50; 2\nB; 0.3; 0.09; 30; 1\n=cmd; 0.2; 0.05; 10; 4\n");
  let code = U.rCode(p.rows, { scheme: "iv", method: "DL", test: "z", level: 0.95 });
  assert.match(code, /rma\(yi, vi, weights = 1 \/ vi, method = "DL", test = "z", level = 95, data = dat\)/);
  assert.match(code, /IVhet/); assert.ok(!/ni = c/.test(code));
  code = U.rCode(p.rows, { scheme: "n", method: "REML", test: "knha", level: 0.9 });
  assert.match(code, /weights = ni, method = "REML", test = "knha", level = 90/); assert.match(code, /ni = c\(50, 30, 10\)/); assert.match(code, /tol = 1e-13/);
  code = U.rCode(p.rows, { scheme: "custom", method: "GENQ", test: "t" });
  assert.match(code, /weights = a, method = "GENQ"/); assert.match(code, /a = c\(2, 1, 4\)/);
  assert.match(U.rCode(p.rows, { scheme: "unit", method: "FE" }), /weights = 1, method = "FE"/);
  const r = U.fit(p.rows.map((x) => x.yi), p.rows.map((x) => x.vi), { scheme: "custom", weights: p.rows.map((x) => x.weight) });
  const csv = U.csv(p.rows, r).split("\n");
  assert.match(csv[0], /^row,estimate,se,ci_lower/);
  assert.ok(csv[1].startsWith("chosen weights (custom)," + r.mu + "," + r.se));
  assert.ok(csv.some((l) => l.startsWith("\"A \"\"x\"\"\"," + ",".repeat(12) + "0.1,0.04,2,")));
  // one rectangular table: every line has as many cells as the header
  const w = csv[0].split(",").length;
  for (const l of csv.filter(Boolean)) assert.equal(l.replace(/"[^"]*(?:""[^"]*)*"/g, "x").split(",").length, w, l);
  assert.ok(csv.some((l) => l.startsWith("'=cmd,")), "formula-like labels are neutralised");
});

test("examples come from the reference sets", () => {
  for (const [name, e] of Object.entries(U.EXAMPLES)) {
    const s = sets[name];
    assert.ok(s, name); assert.equal(e.yi.length, s.k); assert.deepEqual(e.labels, s.labels);
    e.yi.forEach((y, i) => assert.ok(Math.abs(y - s.yi[i]) <= 5e-6 * Math.max(1e-3, Math.abs(s.yi[i]))));
    assert.ok(U.SCHEMES.includes(e.scheme));
  }
  assert.deepEqual(Object.keys(U.EXAMPLES), ["bcg", "dorn2007", "molloy2014"]);
});

test("a heading with an extra column is read by name, never by position", () => {
  const p = U.parse("study,yi,vi,year\nA,0.5,0.04,2001\nB,0.3,0.09,2005");
  assert.equal(p.error, null);
  assert.equal(p.rows.length, 2);
  assert.ok(Math.abs(p.rows[0].vi - 0.04) < 1e-15, "vi stays 0.04, not 0.0016");
  assert.equal(p.rows[0].ni, null, "year is not the sample size");
  assert.equal(p.rows[0].weight, null);
});

test("a heading the page cannot read is refused, not read by position", () => {
  const p = U.parse("studlab,effect_size,variance_x\nA,0.5,0.04");
  assert.ok(p.error && /heading/i.test(p.error), String(p.error));
  assert.equal(p.rows.length, 0);
});

test("a heading whose extra column is named by a number is still a heading (study,yi,vi,2020)", () => {
  const p = U.parse("study,yi,vi,2020\nA,0.5,0.04,1\nB,0.3,0.09,2");
  assert.equal(p.error, null);
  assert.equal(p.rows.length, 2, JSON.stringify(p.rejected));
  assert.ok(Math.abs(p.rows[0].vi - 0.04) < 1e-15 && Math.abs(p.rows[1].vi - 0.09) < 1e-15, "variances stay variances");
});

test("weights of 1e-200 or 1e200 times 1, 2, 3 give the same fit as 1, 2, 3", () => {
  const yi = [0.5, 0.3, 0.9], vi = [0.04, 0.09, 0.05];
  const base = U.fit(yi, vi, { scheme: "custom", weights: [1, 2, 3], method: "DL" });
  for (const m of [1e-200, 1e200]) {
    const r = U.fit(yi, vi, { scheme: "custom", weights: [1, 2, 3].map((x) => x * m), method: "DL" });
    assert.ok(Number.isFinite(r.se) && Math.abs(r.se - base.se) <= 1e-12 * base.se, `se ${r.se} vs ${base.se} at ${m}`);
    assert.ok(Math.abs(r.mu - base.mu) <= 1e-13 && Math.abs(r.robust.se - base.robust.se) <= 1e-12 * base.robust.se, "mu and sandwich se");
    const g = U.fit(yi, vi, { scheme: "custom", weights: [1, 2, 3].map((x) => x * m), method: "GENQ" });
    const g0 = U.fit(yi, vi, { scheme: "custom", weights: [1, 2, 3], method: "GENQ" });
    assert.ok(Math.abs(g.tau2 - g0.tau2) <= 1e-12 * Math.max(g0.tau2, 1e-3), "GENQ tau2");
  }
});

test("the sandwich row is in the R code and in the CSV", () => {
  const p = U.parse("study,yi,vi\nA,0.5,0.04\nB,0.3,0.09\nC,0.9,0.05");
  const r = U.fit(p.rows.map((x) => x.yi), p.rows.map((x) => x.vi), { scheme: "iv", method: "DL", test: "z" });
  assert.ok(/robust\(res, cluster = seq_len\(nrow\(dat\)\), adjust = TRUE\)/.test(U.rCode(p.rows, { scheme: "iv", method: "DL", test: "z" })));
  const csv = U.csv(p.rows, r);
  assert.ok(/sandwich \(robust\),/.test(csv) && csv.includes(String(r.robust.se)), csv);
});

test("the sandwich line of the R code uses one cluster per row, so two rows with the same label stay separate", () => {
  const p = U.parse("study,yi,sei\nSmith,0.1,0.1\nSmith,0.5,0.2\nJones,0.3,0.15\nLee,-0.2,0.1");
  assert.equal(p.rows.length, 4);
  // the page: every row is its own cluster, k - 1 = 3 df
  assert.equal(U.fit(p.rows.map((r) => r.yi), p.rows.map((r) => r.vi), {}).robust.df, 3);
  // clustering on the label would merge the two Smith rows in R (3 clusters, 2 df, another SE)
  const code = U.rCode(p.rows, { scheme: "iv", method: "DL", test: "z" });
  assert.ok(!/cluster = study/.test(code), code);
  assert.match(code, /robust\(res, cluster = seq_len\(nrow\(dat\)\), adjust = TRUE\)/);
});
