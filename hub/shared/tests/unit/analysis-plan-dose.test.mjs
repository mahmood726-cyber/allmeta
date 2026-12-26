// Dose-response analysis plans (shared/analysis-plan-dose.js): what is proposed, that it never looks at results, that every
// analysis runs, that impossible data get a sentence and not a crash, and that the numbers equal a committed R reference
// (metafor, mixmeta, base R; how it was made: benchmark/beyond-r/analysis-plan/dose/README.md).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const require = createRequire(import.meta.url), root = "../../../../";
const C = require(root + "benchmark/beyond-r/analysis-plan/dose/cases.js"), D = require(root + "shared/analysis-plan-dose.js"), { P, A } = C;
const REF = JSON.parse(readFileSync(new URL(root + "benchmark/beyond-r/analysis-plan/dose/reference.json", import.meta.url), "utf8"));
const byId = (id) => C.CASES.find((c) => c.id === id);
const open = (text) => C.open({ id: "inline", text });
const runAll = (text, set) => C.run({ id: "inline", text, set });
const states = (plan) => Object.fromEntries(plan.items.map((i) => [i.id, i.state]));
const value = (plan, id, opt) => P.item(plan, id).options.find((o) => o.id === opt)?.value;
const res = (out, id) => out.results.find((r) => r.id === id);
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1e-12, Math.abs(b)), `${msg || ""} ${a} vs ${b}`);

// everything a reader could see, plus the script: no NaN, no undefined, no unprintable numbers, no em-dash
function clean(o, label) {
  const bad = [];
  (function walk(x, path) {
    if (typeof x === "number" && !Number.isFinite(x)) bad.push(path);
    else if (typeof x === "string" && /NaN|undefined|Infinity|\bnull\b|—|proves/.test(x)) bad.push(path + ": " + x);
    else if (Array.isArray(x)) x.forEach((v, i) => walk(v, path + "." + i));
    else if (x && typeof x === "object") Object.keys(x).forEach((k) => { if (k !== "fit") walk(x[k], path + "." + k); });
  })({ r: o.out.results, i: o.plan.items, t: P.protocolText(o.plan, o.t, o.d) }, label);
  assert.deepEqual(bad, []);
  assert.doesNotMatch(P.rScript(o.plan, o.out), /undefined|NaN|Infinity/);
}

test("numbers equal the R reference on every run, every analysis ticked", () => {
  assert.ok(C.CASES.length >= 20);
  for (const c of C.CASES) {
    const o = C.run(c), ref = REF.runs[c.id], page = {};
    assert.ok(ref, c.id);
    for (const r of o.out.results) { assert.equal(r.error, undefined, c.id + " " + r.id); for (const k of Object.keys(r.nums)) page[r.id + ": " + k] = r.nums[k]; }
    assert.deepEqual(Object.keys(page).sort(), Object.keys(ref).sort(), c.id);
    for (const k of Object.keys(ref)) assert.ok(Math.abs(page[k] - ref[k]) <= Math.max(1e-9, 1.2e-4 * Math.abs(ref[k])), `${c.id} ${k}: page ${page[k]}, R ${ref[k]}`);
    clean(o, c.id);
  }
});

test("every number shown has an R expression of the same name", () => {
  const o = C.run(byId("alcohol_cvd")), s = P.rCheckScript(o.plan, o.out);
  for (const r of o.out.results) for (const k of Object.keys(r.nums)) assert.ok(s.includes('chk("' + r.id + ": " + k + '"'), r.id + ": " + k);
  assert.doesNotMatch(s, /library\(dosresmeta\)/);
});

test("proposal: six studies with counts", () => {
  const { plan } = open(readFileSync(new URL(root + "benchmark/beyond-r/analysis-plan/dose/alcohol_cvd.csv", import.meta.url), "utf8"));
  assert.deepEqual(states(plan), { main: "on", predict: "on", curve: "on", het: "on", loo: "on", covs: "off", highlow: "off" });
  assert.equal(plan.primary, "main"); assert.equal(plan.design.k, 6);
  assert.equal(value(plan, "main", "cov"), "gl"); assert.equal(value(plan, "main", "ctype"), "column"); assert.equal(value(plan, "main", "step"), 5);
  assert.equal(value(plan, "curve", "knots"), "3"); assert.equal(value(plan, "predict", "from"), "curve"); assert.equal(value(plan, "predict", "ref"), 0);
});

test("proposal: the link between effects follows the columns", () => {
  const cov = (id) => value(C.open(byId(id)).plan, "main", "cov");
  assert.equal(cov("example"), "r0.5"); assert.equal(cov("coffee_mort_no_counts"), "r0.5"); assert.equal(cov("coffee_mort_add"), "r0.5");
  assert.equal(cov("coffee_mort"), "gl"); assert.equal(cov("esoph_counts"), "exact"); assert.equal(cov("ari_means"), "exact");
  assert.equal(states(C.open(byId("coffee_mort_no_counts")).plan).covs, "on");
  const ex = C.open(byId("example")).plan; assert.equal(states(ex).curve, "caution"); assert.match(P.item(ex, "curve").why, /2 studies have three or more doses/);
  assert.match(C.run(byId("example")).out.results[0].warn.join(" "), /reference row has a standard error/);
  assert.equal(value(C.open(byId("coffee_stroke")).plan, "main", "step"), 1, "one cup, not 0.5 or 2");
});

test("the proposal does not change when the outcomes are reversed or made larger", () => {
  for (const c of C.CASES.filter((x) => !x.set)) {
    const o = C.open(c), m = o.d.mapping, ratio = /^(or|rr)$/.test(o.t.headers[m.est] || ""), before = JSON.stringify(o.plan);
    for (const how of ["reverse", "larger"]) {
      const t = JSON.parse(JSON.stringify(o.t)), n = (x) => x.trim() === "" ? null : Number(x);
      t.rows.forEach((r) => {
        const f = (j, g) => { if (j !== undefined && n(r[j]) !== null) r[j] = String(g(n(r[j]))); };
        if (m.est !== undefined) {
          const g = (x) => how === "reverse" ? (ratio ? 1 / x : x === 0 ? 0 : -x) : ratio ? x ** 3 : 3 * x; [m.est, m.lo, m.hi].forEach((j) => f(j, g));
          if (how === "reverse" && m.lo !== undefined) [r[m.lo], r[m.hi]] = [r[m.hi], r[m.lo]];
        } else if (m.events !== undefined) { const N = n(r[m.total]); f(m.events, (x) => how === "reverse" ? N - x : Math.min(N - 1, x + 1)); }
        else f(m.mean, (x) => how === "reverse" ? -x : 3 * x);
      });
      assert.notDeepEqual(t.rows, o.t.rows, c.id);
      assert.equal(JSON.stringify(P.propose(P.design(t, o.d))), before, c.id + " " + how);
    }
  }
});

test("two studies: pooled, with the analyses that need more switched off", () => {
  const o = runAll("study,dose,logrr,se\nA,0,0,\nA,5,0.1,0.1\nA,10,0.3,0.1\nB,0,0,\nB,5,0.2,0.1\nB,20,0.1,0.1");
  assert.equal(states(o.plan).loo, "no"); assert.equal(states(o.plan).het, "no"); assert.equal(states(o.plan).curve, "caution"); assert.ok(o.out.results.every((r) => !r.error)); clean(o, "two");
  assert.match(res(o.out, "main").say[0], /there are two studies/);
});

test("data that cannot be used get a reason, nothing runs, nothing crashes", () => {
  const cases = {
    "one study": ["study,dose,logrr,se\nA,0,0,\nA,5,0.1,0.1\nA,10,0.3,0.1", /at least two usable studies; found 1/],
    "one dose per study": ["study,dose,events,total\nA,5,10,100\nB,10,12,100\nC,0,3,90", /only one usable dose/],
    "no reference row": ["study,dose,logrr,se\nA,5,0.1,0.1\nA,10,0.3,0.1\nB,5,0.2,0.1\nB,20,0.1,0.1", /no reference row: add the row/],
    "no n for means": ["study,dose,mean,sd\nA,0,5,1\nA,5,6,1\nB,0,4,1\nB,5,7,1", /Not possible with these columns/],
    "all SE missing": ["study,dose,logrr,se\nA,0,0,\nA,5,0.1,\nB,0,0,\nB,5,0.2,0", /only one usable dose/]
  };
  for (const [name, [text, why]] of Object.entries(cases)) {
    const o = runAll(text); assert.ok(o.plan.items.every((i) => i.state === "no" && !i.on), name); assert.match(P.item(o.plan, "main").why, why, name); assert.equal(o.out.results.length, 0); clean(o, name);
  }
});

test("bad rows and studies are left out by name", () => {
  const o = runAll("study,dose,logrr,se\nA,0,0,\nA,5,0.1,0\nA,10,0.3,0.1\nB,0,0,0\nB,5,0.2,\nB,20,0.1,0.1\nC,0,0,NA\nC,4,0.2,0.1\nD,3,1,0.1\nD,6,1,0.2\nE,0,0,\nE,5,.1,.1\nE,5,.2,.1\nF,0,0,\nF,1,0,\nF,5,.2,.1\nG,,1,0.2"), w = res(o.out, "main").warn.join(" ");
  assert.equal(o.plan.design.k, 3); assert.match(w, /row 2 of A \(standard error missing or zero\)/); assert.match(w, /row 5 of B/); assert.match(w, /D \(no reference row/); assert.match(w, /E \(two rows have the same dose\)/); assert.match(w, /F \(more than one row could be the reference/); assert.match(w, /no dose/); clean(o, "bad rows");
  assert.equal(o.plan.design.dropped, 11);
});

test("no events at some dose: 0.5 in every row of that study, and said so", () => {
  const o = runAll("study,dose,events,total\nA,0,0,50\nA,5,2,50\nA,10,4,50\nB,0,1,40\nB,10,0,40\nC,0,2,60\nC,5,3,60\nC,20,9,60");
  assert.match(res(o.out, "main").warn.join(" "), /0\.5 was added .* those studies/); clean(o, "zero");
  near(o.out.ctx.E[0].y[1], Math.log((2.5 / 48.5) / (0.5 / 50.5)), 1e-12);
  assert.ok(P.setOption(o.plan, "main", "measure", "IRR")); near(P.run(o.plan, o.t, o.d).ctx.E[0].y[1], Math.log(2.5 / 0.5), 1e-12);
});

test("a curve needs three different doses, and studies that show more than two", () => {
  const two = open("study,dose,logrr,se\nA,0,0,\nA,10,0.3,0.1\nB,0,0,\nB,10,0.1,0.1\nC,0,0,\nC,10,0.15,0.12").plan;
  assert.equal(states(two).curve, "no"); assert.match(P.item(two, "curve").why, /at least 3 different doses; there are 2/); assert.deepEqual(P.item(two, "predict").options[0].choices.map((c) => c[0]), ["line"]); assert.equal(states(two).covs, "no");
  const flat = open(["study,dose,logrr,se"].concat([4, 5, 6, 7, 8, 9].map((d, i) => `S${i},0,0,\nS${i},${d},0.${d},0.1`)).join("\n")).plan;
  assert.equal(states(flat).curve, "caution"); assert.match(P.item(flat, "curve").why, /no study has three or more doses/); assert.equal(value(flat, "predict", "from"), "line");
});

test("exact covariance: counts and means give the variance of the reference group; the slope equals least squares by hand", () => {
  const o = runAll("study,dose,mean,sd,n\nA,0,500,100,20\nA,5,600,90,25\nA,10,700,120,21\nB,0,480,100,30\nB,5,900,100,20\nB,10,950,90,30"), e = o.out.ctx.E[0];
  near(D.cov(e, 1, 2), 100 * 100 / 20, 1e-12); near(e.v[1], 100 * 100 / 20 + 90 * 90 / 25, 1e-12);
  // the means a + b dose, weighted by n / sd^2, have the same slope as the contrasts with their exact covariance
  const x = [0, 5, 10], y = [500, 600, 700.0], w = [20 / 1e4, 25 / 8100, 21 / 14400], s = w[0] + w[1] + w[2], mx = (w[1] * 5 + w[2] * 10) / s, sxx = x.reduce((a, v, i) => a + w[i] * (v - mx) ** 2, 0), my = y.reduce((a, v, i) => a + w[i] * v, 0) / s, sxy = x.reduce((a, v, i) => a + w[i] * (v - mx) * (y[i] - my), 0);
  near(o.out.ctx.S[0].yi / o.out.ctx.step, sxy / sxx, 1e-9); near(o.out.ctx.S[0].vi / o.out.ctx.step ** 2, 1 / sxx, 1e-9);
});

test("Greenland-Longnecker returns the counts that crude effects came from: odds, risks and rates", () => {
  const cases = [40, 60, 90], n = [100, 120, 150];
  for (const [type, y, part] of [["cc", (a, m) => Math.log(a / (m - a)), (a, m) => 1 / a + 1 / (m - a)], ["ci", (a, m) => Math.log(a / m), (a, m) => 1 / a - 1 / m], ["ir", (a, m) => Math.log(a / m), (a) => 1 / a]]) {
    const p = D.glParts(cases.map((a, i) => ({ cases: a, n: n[i], y: y(a, n[i]) - y(40, 100) })), type); cases.forEach((a, i) => near(p[i], part(a, n[i]), 1e-9, type));
  }
  assert.equal(D.glParts([{ cases: 0, n: 5, y: 0 }, { cases: 0, n: 5, y: 1 }], "cc"), null);
  assert.equal(D.glParts([{ cases: 5, n: 10, y: 0 }, { cases: 9, n: 10, y: 3 }], "ci"), null, "more cases than people");
});

test("options change what they say they change", () => {
  const base = C.run(byId("alcohol_cvd")), m = res(base.out, "main").nums, r = C.run({ ...byId("alcohol_cvd"), set: { "main:step": 10 } }), m2 = res(r.out, "main").nums;
  near(m2.estimate, 2 * m.estimate, 1e-9); near(m2.tau2, 4 * m.tau2, 1e-9); near(m2.I2, m.I2, 1e-9);
  const p = res(r.out, "predict").nums, q = res(base.out, "predict").nums; assert.deepEqual(p, q);
  assert.notEqual(res(C.run({ ...byId("alcohol_cvd"), set: { "main:cov": "indep" } }).out, "main").nums.estimate, m.estimate);
});

test("figure data: 0 at the reference, limits around the curve, one point per effect; the straight line and the curve disagree only in shape", () => {
  const o = C.run(byId("alcohol_cvd"));
  for (const id of ["main", "curve", "predict"]) {
    const q = res(o.out, id).curve, i = q.x.indexOf(q.ref); assert.ok(i >= 0); assert.equal(q.mu[i] + 0, 0); assert.ok(q.x.every((_, j) => q.lo[j] <= q.mu[j] && q.mu[j] <= q.hi[j])); assert.equal(q.points.length, 19); assert.equal(q.doseName, "dose");
  }
  const t = res(o.out, "curve").curve, n = res(o.out, "predict").nums; near(n["dose 20 estimate"], t.mu.reduce((b, v, j) => Math.abs(t.x[j] - 20) < Math.abs(t.x[b.j] - 20) ? { j, v } : b, { j: 0 }).v, 0.05);
});

test("overview: slopes are compared with slopes only", () => {
  const o = C.run(byId("coffee_mort_no_counts")), ids = new Set(o.out.overview.rows.slice(1).map((r) => r.id)); assert.deepEqual([...ids].sort(), ["covs", "loo"]);
});

test("a saved plan can be loaded again", () => {
  const o = C.run(byId("alcohol_cvd-knots4")), f = C.open(byId("alcohol_cvd")).plan; assert.deepEqual(P.load(P.save(o.plan), f).missing, []); assert.equal(value(f, "curve", "knots"), "4"); assert.equal(value(f, "main", "step"), 10);
});

test("works as plain <script> files, with the same numbers as in Node", () => {
  const w = {}; w.window = w; const ctx = vm.createContext(w);
  for (const f of ["ma-core", "upper-tail", "heterogeneity-ci", "dose-response", "analyse-my-data", "analysis-plan", "analysis-plan-dose"]) vm.runInContext(readFileSync(new URL(root + "shared/" + f + ".js", import.meta.url), "utf8"), ctx, { filename: f + ".js" });
  w.text = readFileSync(new URL(root + "benchmark/beyond-r/analysis-plan/dose/fish_ra.csv", import.meta.url), "utf8");
  const nums = JSON.parse(vm.runInContext(`var t = AlmAnalyse.parseTable(text), d = AlmAnalyse.detect(t), p = AlmPlan.propose(AlmPlan.design(t, d)); p.items.forEach(function (i) { AlmPlan.setOn(p, i.id, true); });
    JSON.stringify(AlmPlan.run(p, t, d).results.map(function (r) { return [r.id, r.error || "", r.nums]; }))`, ctx));
  assert.deepEqual(nums, JSON.parse(JSON.stringify(C.run(byId("fish_ra")).out.results.map((r) => [r.id, r.error || "", r.nums]))));
});
