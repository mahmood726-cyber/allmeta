// One review, entered once: what is kept, what each separate page is given, and the package at the end.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../.."), require = createRequire(import.meta.url);
const mem = {}; globalThis.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
const A = require(path.join(root, "shared/analyse-my-data.js")), R = require(path.join(root, "shared/review-path.js")), P = require(path.join(root, "shared/analysis-plan.js"));
for (const f of ["pairwise", "dta", "network", "dose"]) require(path.join(root, `shared/analysis-plan-${f}.js`));
const K = require(path.join(root, "shared/plan-package.js"));
const HEAD = "study,year,region,ev1,n1,ev0,n0\n", BIN = HEAD + ['"Aronson, 1948",1948,N,4,123,11,139', "Ferguson,1949,N,6,306,29,303", "Hart,1977,,62,13598,248,12867", "Stein,1953,S,0,1541,372,1451", '"TPT; ""b""",1980,S,505,88391,499,88391'].join("\n");
const DTA = "study,TP,FP,FN,TN\nS1,45,8,5,92\nS2,30,6,9,70\nS3,22,4,3,61\nS4,51,9,12,88";
function make(text, extra) {
  const table = A.parseTable(text), det = A.detect(table), plan = P.propose(P.design(table, det)), out = P.run(plan, table, det), pair = ["dta", "network", "dose-response"].indexOf(det.type) < 0;
  const o = R.outcome(Object.assign({ id: "a", name: "Death", text, table, det, fx: pair ? A.toEffects(table, det, { measure: out.measure }) : null, design: plan.design, plan: P.save(plan), out }, extra));
  return { table, det, plan, out, o };
}
test("the outcome holds the typed counts, the page's own effects and the main result", () => {
  const { o, table, det } = make(BIN), fx = A.toEffects(table, det, {});
  assert.equal(o.k, 5); assert.deepEqual(o.studies.map((s) => s.ev1), [4, 6, 62, 0, 505]); assert.deepEqual(o.studies.map((s) => s.year), [1948, 1949, 1977, 1953, 1980]);
  o.studies.forEach((s, i) => { assert.equal(s.est, fx.studies[i].yi); assert.equal(s.se, Math.sqrt(fx.studies[i].vi)); });
  assert.ok(o.result.lo < o.result.est && o.result.est < o.result.hi && o.result.lo > 0, "result is on the reader's scale");
  assert.ok(!/[,;"\t]/.test(o.studies.map((s) => s.label).join("")), "a study name cannot split or hide a line");
});
test("every page is handed rows it can read, full precision, one line per study", () => {
  const { o } = make(BIN), f = (p, by) => Object.fromEntries(R.fill(p, o, by).set);
  assert.equal(f("mh-peto")["#src"].split("\n")[0], "Aronson 1948, 4, 123, 11, 139"); assert.equal(f("fragility")["#data"].split("\n")[1], "6, 306, 29, 303, Ferguson");
  assert.equal(f("exact-rare-events")["#f-data"].split("\n").length, 6); assert.equal(f("mh-peto")["#measure"], "OR");
  for (const p of ["forest-plot", "heterogeneity", "tsa", "bayesian-ma"]) { const L = f(p)["#f-data"].split("\n"); assert.equal(L.length, 5); assert.ok(L.every((l) => l.split(", ").length === 3)); }
  assert.equal(f("tsa")["#f-data"].split("\n")[0].split(",")[0], "Aronson 1948"); assert.match(f("tsa")["#f-data"].split("\n")[4], /^TPT/, "oldest first");
  assert.equal(Number(f("heterogeneity")["#f-data"].split("\n")[3].split(", ")[1]), o.studies[3].est);
  assert.equal(Number(f("bma-tau-priors")["#src"].split("\n")[0].split(", ")[2]), o.studies[0].se ** 2, "this page wants variances");
  const s = R.fill("cumulative-subgroup", o, "region"); assert.equal(s.left, 1); assert.equal(Object.fromEntries(s.set)["#f-data"].split("\n").length - 1, 4, "a header and the four studies with a region");
});
test("pages are offered only when they fit, and small sets are told why some are not", () => {
  const { o } = make(BIN), g = R.pagesFor(o), ids = g.groups.flatMap((x) => x.links.map((l) => l.page));
  for (const p of ["forest-plot", "mh-peto", "exact-rare-events", "fragility", "rob", "grade-sof", "meta-regression", "cumulative-subgroup"]) assert.ok(ids.includes(p), p);
  for (const p of ["dta-sroc", "correlation-ma", "proportion-ma", "copas", "funnel-plot"]) assert.ok(!ids.includes(p), p);
  assert.ok(g.held.includes("Funnel plot")); assert.equal(R.fill("dta-sroc", o), null); assert.equal(R.fill("meta-regression", o, "nonsense"), null); assert.equal(R.fill("constructor", o), null);
  const d = make(DTA).o; assert.deepEqual(R.pagesFor(d).groups.flatMap((x) => x.links.map((l) => l.page)), ["dta-sroc", "hsroc", "rob"]); assert.match(Object.fromEntries(R.fill("hsroc", d).set)["#f-data"], /^S1, 45, 8, 5, 92\n/);
});
test("every page in the list loads the script under its own name, and no other page does", () => {
  const listed = Object.keys(R.PAGES).sort(), tagged = [];
  for (const d of fs.readdirSync(root)) { const f = path.join(root, d, "index.html"); if (!fs.existsSync(f)) continue; const m = /review-path\.js" data-page="([^"]+)"/.exec(fs.readFileSync(f, "utf8")); if (m) { assert.equal(m[1], d); tagged.push(d); } }
  assert.deepEqual(tagged.sort(), listed);
});
test("outcomes are kept by id, names stay different, and broken storage is an empty review", () => {
  const { o } = make(BIN); assert.ok(R.save(o)); assert.ok(R.save(Object.assign({}, o, { id: "b", name: R.freeName("Death", "b") })));
  assert.deepEqual(R.list().map((x) => x.name), ["Death", "Death (2)"]); assert.equal(R.freeName("Death", "a"), "Death"); assert.equal(R.freeName("", "c"), "Outcome 1");
  const g = R.fill("grade-sof", R.get("a")); assert.deepEqual(g.lend[2].map((r) => r.label), ["Death", "Death (2)"]); assert.equal(g.lend[2][0].measure, "OR"); assert.equal(g.lend[2][0].nTotal, 123 + 139 + 306 + 303 + 13598 + 12867 + 1541 + 1451 + 88391 + 88391);
  R.remove("a"); assert.equal(R.get("a"), null); mem[R.KEY] = "{broken"; assert.deepEqual(R.list(), []); R.clear();
  const was = globalThis.localStorage.setItem; globalThis.localStorage.setItem = () => { throw new Error("full"); }; assert.equal(R.save(o), false); globalThis.localStorage.setItem = was;
});
test("the package tells what was done in the past tense, with figures that stand alone", () => {
  require(path.join(root, "analyse-my-data/examples.js")); const EX = globalThis.AlmAnalyseExamples;
  for (const k of Object.keys(EX)) {
    const { table, det, plan, out } = make(EX[k].text); if (!out.results.length) continue; P.markSeen(plan, "run");
    const f = K.files({ name: 'A <b>"name"</b>', text: EX[k].text, plan, table, det, out, script: P.rScript(plan, out), build: { version: "v1", shortSha: "abc" } });
    const m = f["methods-and-results.txt"].split("\n\nRESULTS\n\n"); assert.doesNotMatch(m[0], /\b[Ww]e will\b|Also planned/, k); assert.match(m[0], /\bWe (pooled|fitted|averaged|compared)\b/, k); assert.match(m[0], /allmeta v1 \(build abc\)/);
    for (const r of out.results) assert.ok(m[1].includes(r.title + ". "), k + ": " + r.title);
    const svgs = Object.keys(f).filter((n) => /\.svg$/.test(n)); assert.ok(svgs.length, k); for (const n of svgs) { assert.doesNotMatch(f[n], /var\(--|undefined|NaN/, k + n); assert.match(f[n], /^<svg [^>]*width="\d/); }
    assert.ok(f["report.html"].includes("A &lt;b&gt;")); assert.doesNotMatch(f["report.html"], /<b>"name"/); assert.equal(f["data.txt"], EX[k].text); P.load(f["analysis-plan.json"], P.propose(P.design(table, det)));
  }
});
