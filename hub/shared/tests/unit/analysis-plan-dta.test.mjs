// The analysis plan for diagnostic accuracy data (shared/analysis-plan-dta.js): what is proposed, that the proposal looks only
// at the design, that every analysis runs, and that every number equals R (mada, metafor, lme4, base R) on seven published
// data sets, the page's example and cuts with 1 to 4 studies, each with the proposed and with other options.
// R values: benchmark/beyond-r/analysis-plan/dta/r-reference.json, written by make-reference.cjs there.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url), root = new URL("../../../../", import.meta.url);
const C = require("../../../../benchmark/beyond-r/analysis-plan/dta/cases.cjs"), { P, A } = C;
const B = require("../../../../shared/dta-bivariate.js"), F = require("../../../../shared/analysis-plan-dta.js");
const ref = JSON.parse(readFileSync(new URL("benchmark/beyond-r/analysis-plan/dta/r-reference.json", root), "utf8"));
const H = "study,TP,FP,FN,TN\n";
const setup = (text) => { const t = A.parseTable(text), det = A.detect(t); assert.equal(det.type, "dta"); return { t, det, plan: P.propose(P.design(t, det)) }; };
const tickAll = (plan) => { plan.items.forEach((i) => P.setOn(plan, i.id, true)); return plan; };
const runAll = (text) => { const s = setup(text); tickAll(s.plan); s.out = P.run(s.plan, s.t, s.det); s.by = Object.fromEntries(s.out.results.map((r) => [r.id, r])); return s; };
const states = (plan) => Object.fromEntries(plan.items.map((i) => [i.id, i.state + (i.on ? "+" : "")]));
const shown = (o) => JSON.stringify([o.results.map((r) => [r.say, r.rows, r.head, r.warn, r.error]), o.overview]);
const rate = (a, n) => a / n;

test("proposal for the example: five studies, no empty cell, no extra column", () => {
  const { plan } = setup(C.text.example);
  assert.deepEqual(states(plan), { main: "on+", exact: "off", separate: "off", patient: "on+", each: "on+", het: "on+", roc: "on+", loo: "on+", models: "on+", deeks: "caution" });
  assert.equal(plan.primary, "main"); assert.deepEqual(plan.primaryIds, ["main", "exact", "separate"]);
  assert.deepEqual(P.item(plan, "main").options.map((o) => [o.id, o.value]), [["method", "reml"]]); // no rule for empty cells offered: there are none
  assert.equal(P.item(plan, "patient").options[0].value, 0.1);
  assert.deepEqual([0.05, 0.1, 0.2, 0.5].filter((p) => !P.item(plan, "patient").options[0].choices.some((c) => c[0] === p)), []);
  plan.items.forEach((i) => { assert.ok(i.why.length > 10 && i.what.length > 10, i.id); assert.ok(!/[\u2013\u2014]|proves|undefined/.test(JSON.stringify(i)), i.id); });
});

test("proposal with empty cells, extra columns and unusable rows (Kearon 1998)", () => {
  const { plan } = setup(C.text.kearon1998), s = states(plan);
  assert.equal(plan.design.k, 30); assert.equal(plan.design.dropped, 4);
  assert.equal(s.exact, "on+"); assert.equal(s.deeks, "on+"); assert.equal(s["reg:year"], "on+"); assert.equal(s["sub:patients"], "on+");
  assert.deepEqual(P.item(plan, "main").options.map((o) => o.id), ["method", "cc"]);
  assert.equal(P.item(plan, "sub:patients").options[0].value, "own"); // 16 and 14 studies
  assert.deepEqual(setup(C.text.smoking).plan.design.moderators.map((m) => m.name), ["type", "population"]); // not study_id or result_id
});

test("proposal by number of studies: 1, 2, 3, 4, 9 and 10", () => {
  const rows = C.text.dementia.trim().split("\n"), first = (k) => setup(rows.slice(0, k + 1).join("\n")).plan;
  const p1 = first(1), p2 = first(2), p3 = first(3), p4 = first(4);
  assert.equal(p1.primary, "each"); assert.deepEqual(p1.items.filter((i) => i.on).map((i) => i.id), ["each"]);
  for (const p of [p2, p3]) { assert.equal(p.primary, "separate"); const s = states(p); assert.equal(s.separate, "on+"); for (const id of ["main", "exact", "het", "roc", "loo", "models"]) assert.equal(s[id], "no", id); }
  assert.equal(p4.primary, "main"); assert.equal(states(p4).loo, "no"); assert.equal(states(p4).exact, "caution");
  assert.equal(states(first(9)).deeks, "caution"); assert.equal(states(first(10)).deeks, "on+");
});

test("the proposal uses the design only: other outcomes with the same study sizes give the same plan", () => {
  for (const name of ["example", ...C.real]) {
    const t = A.parseTable(C.text[name]), det = A.detect(t), m = det.mapping, base = JSON.stringify(P.propose(P.design(t, det)));
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // swapped: right and wrong answers change places in both groups; drawn: new outcomes, empty cells stay empty cells
    const swap = t.rows.map((r) => { r = r.slice(); [["tp", "fn"], ["tn", "fp"]].forEach(([a, b]) => { const x = r[m[a]]; r[m[a]] = r[m[b]]; r[m[b]] = x; }); return r; });
    const draw = t.rows.map((r) => { r = r.slice(); [["tp", "fn"], ["tn", "fp"]].forEach(([a, b]) => { const x = Number(r[m[a]]), y = Number(r[m[b]]); if (x > 0 && y > 0) { const u = 1 + Math.floor(rnd() * (x + y - 1)); r[m[a]] = String(u); r[m[b]] = String(x + y - u); } }); return r; });
    assert.notDeepEqual(draw, t.rows);
    for (const rows of [swap, draw]) assert.equal(JSON.stringify(P.propose(P.design({ ...t, rows }, det))), base, name);
  }
});

test("reference: seven real data sets, all options, every analysis", () => {
  assert.deepEqual(Object.keys(ref.cases).sort(), C.cases.map(C.id).sort());
  assert.match(ref.versions, /mada 0\.5\.12, metafor 4\.8\.0/);
  const ids = new Set(); Object.values(ref.cases).forEach((v) => Object.keys(v).forEach((k) => ids.add(k.replace(/: (?!.*: ).*$/, ""))));
  for (const id of ["main", "exact", "separate", "patient", "each", "het", "roc", "loo", "models", "deeks", "sub:patients", "sub:population", "sub:type", "reg:year"]) assert.ok(ids.has(id), id);
});

for (const c of C.cases) test("equal to R: " + C.id(c), () => {
  const { plan, out } = C.plan(c[0], c[1]), want = ref.cases[C.id(c)], bad = [], seen = new Set();
  for (const r of out.results) {
    assert.equal(r.error, undefined, r.id); assert.deepEqual(r.est, []);
    const def = P.family("dta").expand(plan.design).find((a) => a.id === r.id), checks = new Map(def.r(out.ctx, out.ctx.get(r.id), r).checks.map((q) => [q[0], q]));
    for (const [name, x] of Object.entries(r.nums)) {
      const key = r.id + ": " + name, q = checks.get(name), R = want[key]; seen.add(key);
      assert.ok(q, key + " has an R expression"); assert.ok(Number.isFinite(R), key + " has an R value");
      const tol = q[2] ? Number(q[2]) : 1e-5; assert.ok(tol <= (r.limit ? 1e-2 : r.id === "exact" || (r.id === "patient" && plan.primary === "exact") ? 2e-4 : 1e-5), key + " tolerance");
      if (!(Math.abs(x - R) <= tol * Math.max(1, Math.abs(x)))) bad.push(`${key}: page ${x}, R ${R}`);
    }
  }
  assert.deepEqual(bad, []); assert.equal(seen.size, Object.keys(want).length, "every R value belongs to a number of the page");
  assert.ok(!/NaN|Infinity|undefined|[\u2013\u2014]/.test(shown(out)));
});

test("the numbers belong together: likelihood ratios, patient table and curve", () => {
  const s = runAll(C.text.auditc), n = s.by.main.nums, f = B.fit(F.usable(s.t, s.det).rows, {});
  [["positive likelihood ratio", f.lrPos, f.lrPosCI], ["negative likelihood ratio", f.lrNeg, f.lrNegCI]].forEach(([k, v, ci]) => { assert.ok(Math.abs(n[k] - v) < 1e-12); assert.ok(Math.abs(n[k + " lower"] - ci[0]) < 1e-12 && Math.abs(n[k + " upper"] - ci[1]) < 1e-12); });
  const q = s.by.patient.nums; assert.ok(Math.abs(q["after a positive test"] - (0.1 * n.sensitivity) / (0.1 * n.sensitivity + 0.9 * (1 - n.specificity))) < 1e-12);
  assert.ok(Math.abs(q["ill and found per 1000"] + q["ill and missed per 1000"] - 100) < 1e-9);
  const r = s.by.roc.roc; assert.equal(r.points.length, 14); assert.equal(r.summary.sens, n.sensitivity); assert.ok(Math.abs(r.summary.fpr + n.specificity - 1) < 1e-12);
  assert.deepEqual(r.points[0], { fpr: rate(101, 839), sens: rate(47, 56), n: 895, label: "AuditC 1" });
  const xs = r.points.map((p) => p.fpr); assert.ok(r.curve.length > 50); assert.ok(Math.abs(r.curve[0][0] - Math.min(...xs)) < 1e-12 && Math.abs(r.curve.at(-1)[0] - Math.max(...xs)) < 1e-12);
  r.curve.forEach((p, i) => assert.ok(p[1] > 0 && p[1] < 1 && (!i || p[1] >= r.curve[i - 1][1])));
  // every point of the region is at the 95% distance from the average on the logit scale
  const V = f.covMu, D = V[0][0] * V[1][1] - V[0][1] * V[0][1], lg = (p) => Math.log(p / (1 - p));
  r.region.forEach(([x, y]) => { const a = lg(y) - f.muLogitSe, b = lg(x) - f.muLogitFPR; assert.ok(Math.abs((a * a * V[1][1] - 2 * a * b * V[0][1] + b * b * V[0][0]) / D - 5.991464547107979) < 1e-6); });
});

test("the patient table follows the main analysis", () => {
  const s = setup(C.text.auditc), get = () => P.run(s.plan, s.t, s.det).results.find((r) => r.id === "patient").nums["after a positive test"], a = get();
  P.setPrimary(s.plan, "exact"); const b = get(); P.setPrimary(s.plan, "separate"); const c = get();
  assert.ok(a !== b && b !== c && a !== c);
});

test("two and three studies: separate averages with a caution, no crash", () => {
  for (const text of [C.text["auditc-1-to-3"], C.text["auditc-6-7"]]) {
    const s = runAll(text); assert.equal(s.out.results[0].id, "separate"); assert.ok(s.out.results[0].primary);
    assert.match(s.by.separate.warn.join(" "), /true uncertainty is larger/); assert.ok(!s.by.main); assert.ok(P.protocolText(s.plan, s.t, s.det)[0].startsWith("Main analysis. Separate"));
    assert.match(P.item(s.plan, "main").why, /at least four studies/); assert.equal(P.setOn(s.plan, "main", true), false);
  }
});

test("bad rows are left out, named, with the reason", () => {
  const s = runAll(H + "a,45,8,5,92\nb,x,12,9,101\nc,-3,2,2,9\nd,29,5,6,60\ne,51,20,4,125\nf,0,3,0,9\ng,9,0,1,0\nh,20,2,3,40,7\ni,30,4,5,50\n");
  assert.equal(s.out.k, 4); const w = s.by.main.warn.join(" ");
  for (const p of [/b \(row 2: TP is missing or not a number\)/, /c \(row 3: TP is negative\)/, /f \(row 6: nobody in it has the condition\)/, /g \(row 7: everybody in it has the condition\)/, /h \(row 8: it has a different number of columns\)/]) assert.match(w, p);
  s.out.results.forEach((r) => assert.equal(r.error, undefined, r.id)); assert.ok(!/NaN|Infinity|undefined/.test(shown(s.out)));
});

test("extreme data: a clear message or a flagged result, never NaN", () => {
  const sets = {
    identical: "a,9,1,1,9\nb,9,1,1,9\nc,9,1,1,9\nd,9,1,1,9\ne,9,1,1,9\n", perfect: "a,9,0,0,9\nb,12,0,0,19\nc,20,0,0,30\nd,5,0,0,9\ne,40,0,0,90\n", useless: "a,0,0,9,9\nb,0,0,19,9\nc,0,0,29,19\nd,0,0,9,39\ne,1,2,9,49\n",
    sameFpr: "a,45,10,5,90\nb,20,10,9,90\nc,30,10,2,90\nd,29,10,6,90\ne,51,10,4,90\nf,30,10,5,90\n", decimals: "a,45.5,8,5,92\nb,38,12,9,101\nc,60,15,7,118\nd,29,5,6,60\ne,51,20,4,125\n", huge: "a,450000,8,5,9200000\nb,3,1200,900,1\nc,60,15,7,118\nd,29,5,6,60\ne,51,20,4,125\n", none: "a,x,1,1,1\n",
  };
  const R = {}; for (const [n, rows] of Object.entries(sets)) { const s = (R[n] = runAll(H + rows)); assert.ok(!/NaN|Infinity|undefined/.test(shown(s.out)), n); s.out.results.forEach((r) => Object.values(r.nums).forEach((x) => assert.ok(Number.isFinite(x), n + " " + r.id))); assert.ok(P.rScript(s.plan, s.out).length > 100); }
  assert.match(R.identical.by.deeks.error, /all the same size/); assert.match(R.identical.by.main.warn.join(" "), /ran to a limit/); assert.match(R.identical.by.loo.say[0], /no visible difference/);
  for (const n of ["identical", "perfect", "sameFpr"]) { assert.match(R[n].by.roc.say[0], /No curve is drawn/); assert.deepEqual(R[n].by.roc.roc.curve, []); assert.deepEqual(R[n].by.roc.nums, {}); }
  assert.equal(R.perfect.by.het.nums.Spearman, undefined); assert.match(R.perfect.by.deeks.warn.join(" "), /reflect the addition/);
  assert.match(R.decimals.by.exact.error, /Study 1: TP must be a whole number/); assert.match(R.useless.by.patient.warn.join(" "), /tells nothing/);
  assert.equal(R.none.out.results.length, 0); assert.equal(P.item(R.none.plan, "each").state, "no");
});

test("percentages are never rounded to 0% or 100% when they are not", () => {
  assert.deepEqual([0, 1, 0.5, 0.0004, 0.00001, 0.9996, 0.99999, 0.9994].map(F.pct), ["0.0%", "100.0%", "50.0%", "0.04%", "<0.01%", "99.96%", ">99.99%", "99.9%"]);
});

test("a saved plan is applied to the same data, and the plain R script has every analysis", () => {
  const s = C.plan("kearon1998", true), text = P.save(s.plan), fresh = setup(C.text.kearon1998), got = P.load(text, fresh.plan);
  assert.deepEqual(got.missing, []); assert.equal(P.save(fresh.plan), text);
  const r = P.rScript(s.plan, s.out); for (const w of ["library(mada)", "reitsma(", "madad(", "AUC(", "glmer(", "rma(", "~ g", "~ u"]) assert.ok(r.includes(w), w); assert.ok(!/NaN|undefined/.test(r));
  assert.ok(r.includes("n1 <- d$TP + d$FN; n0 <- d$FP + d$TN;"), "Deeks' effective sample size in the exported script uses the patients studied, as the page does");
});
