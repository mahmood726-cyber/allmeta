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
  assert.deepEqual(o.studies.map((s) => s.label), ["Aronson, 1948", "Ferguson", "Hart", "Stein", 'TPT; "b"'], "names are kept as typed");
});
test("every page is handed rows it can read, full precision, one line per study", () => {
  const { o } = make(BIN), f = (p, by) => Object.fromEntries(R.fill(p, o, by).set);
  assert.equal(f("mh-peto")["#src"].split("\n")[0], '"Aronson, 1948", 4, 123, 11, 139'); assert.equal(f("fragility")["#data"].split("\n")[1], "6, 306, 29, 303, Ferguson");
  assert.equal(f("exact-rare-events")["#f-data"].split("\n").length, 6); assert.equal(f("mh-peto")["#measure"], "OR");
  for (const p of ["forest-plot", "heterogeneity", "tsa", "bayesian-ma"]) { const L = f(p)["#f-data"].split("\n"); assert.equal(L.length, 5); assert.ok(L.every((l) => l.split(", ").slice(-2).every((x) => isFinite(Number(x))))); }
  assert.equal(f("tsa")["#f-data"].split("\n")[0].replace(/(, [^,]+){2}$/, ""), "Aronson, 1948"); assert.match(f("tsa")["#f-data"].split("\n")[4], /^TPT/, "oldest first");
  assert.equal(Number(f("heterogeneity")["#f-data"].split("\n")[3].split(", ")[1]), o.studies[3].est);
  assert.equal(Number(f("bma-tau-priors")["#src"].split("\n")[0].split(", ")[2]), o.studies[0].se ** 2, "this page wants variances");
  const s = R.fill("cumulative-subgroup", o, "region"); assert.equal(s.left, 1); assert.equal(Object.fromEntries(s.set)["#f-data"].split("\n").length - 1, 4, "a header and the four studies with a region");
});
const EFF = 'study,yi,se,n\n"Smith, North",0.10,0.10,120\nSmith North,0.55,0.15,80\nC,0.25,0.12,100\nD,0.70,0.20,60\nE,0.30,0.18,75';
function chosen(text, options) { // an outcome run with these settings of the main result
  const table = A.parseTable(text), det = A.detect(table), plan = P.propose(P.design(table, det)); for (const k in options) P.setOption(plan, "main", k, options[k]);
  const out = P.run(plan, table, det); return { out, o: R.outcome({ id: "m", name: "Pain", text, table, det, fx: A.toEffects(table, det, { measure: out.measure }), design: plan.design, plan: P.save(plan), out }) };
}
test("the model of the main result goes along to each page, or the page says what it uses instead", () => {
  const set = (o, p) => Object.fromEntries((R.fill(p, o).set || []).filter((s) => !/data|src|title/.test(s[0]))), c = chosen(EFF, { model: "common" }).o, d = chosen(EFF, { estimator: "DL", ci: "wald" }).o, h = chosen(EFF, { estimator: "SJ", ci: "hk" }).o;
  assert.deepEqual(c.model, { common: true, est: "FE", ci: "z" }); assert.deepEqual(d.model, { common: false, est: "DL", ci: "z" }); assert.deepEqual(h.model, { common: false, est: "SJ", ci: "hk" });
  assert.equal(set(c, "gosh")["#model"], "FE"); assert.equal(set(d, "gosh")["#model"], "DL"); assert.match(R.fill("gosh", h).model, /does not have Sidik-Jonkman, so it uses DerSimonian-Laird/);
  assert.equal(set(d, "heterogeneity")["#f-tau2"], "dl"); assert.equal(set(h, "heterogeneity")["#f-tau2"], "sj"); assert.match(R.fill("heterogeneity", c).model, /always uses random effects/);
  assert.match(R.fill("forest-plot", c).model, /common effect, 0\.\d+ \(.*Yours is the common-effect one/); assert.deepEqual(R.fill("forest-plot", h).panel.set, [["#fpo-method", "SJ"], ["#fpo-ci", "HK"]]);
  assert.deepEqual(R.fill("influence", c).panel.set, [["#infest-method", "EE"]]); assert.equal(R.fill("influence", chosen(EFF, {}).o).panel, undefined);
  for (const o of [c, d, h]) for (const g of R.pagesFor(o).groups) for (const l of g.links) if (!["rob", "grade-sof", "etd"].includes(l.page)) assert.match(R.fill(l.page, o).model, /^Your main result: /, l.page);
  const old = Object.assign({}, c); delete old.model; assert.match(R.fill("forest-plot", old).model, /Save this outcome again/);
});
test("every setting handed to a page is one that page offers", () => {
  const COR = "study,r,n\nA,0.3,50\nB,0.4,60\nC,0.1,80\nD,0.5,40", PRO = "study,events,n\nA,3,50\nB,4,60\nC,1,80\nD,5,40";
  for (const text of [EFF, BIN, COR, PRO]) for (const [model, estimator] of [["common", "REML"], ...["REML", "DL", "PM", "ML", "SJ"].map((e) => ["random", e])]) for (const ci of ["hk", "floor", "wald"]) {
    const { o } = chosen(text, { model, estimator, ci });
    for (const g of R.pagesFor(o).groups) for (const l of g.links) {
      const f = R.fill(l.page, o, new URLSearchParams(l.href.split("?")[1]).get("by")), html = fs.readFileSync(path.join(root, l.page, "index.html"), "utf8");
      for (const [sel, v] of (f.set || []).concat(f.panel ? f.panel.set : [])) { const m = new RegExp(`<select[^>]*id="${sel.slice(1)}"[^>]*>([\\s\\S]*?)</select>`).exec(html); if (m) assert.ok(m[1].includes(`value="${v}"`), `${l.page} ${sel} ${v}`); }
      if (f.panel) for (const s of [f.panel.run, "#" + f.panel.id, f.panel.done.split(" ")[0]]) assert.ok(html.includes(`id="${s.slice(1)}"`), l.page + " " + s);
    }
  }
});
test("study names that differ only in commas or quotes stay apart on every page", () => {
  const { o } = chosen(EFF, {}); assert.deepEqual(o.studies.slice(0, 2).map((s) => s.label), ["Smith, North", "Smith North"]);
  assert.match(Object.fromEntries(R.fill("forest-plot", o).set)["#f-data"], /^Smith, North, 0\.1, .*\nSmith North, 0\.55/); assert.match(Object.fromEntries(R.fill("influence", o).set)["#src"], /^0\.1, 0\.1, "Smith, North"\n0\.55, [\d.]+, Smith North\n/);
  const g = R.fill("gosh", o); assert.match(Object.fromEntries(g.set)["#src"], /, Smith North\n0\.55, [\d.]+, Smith North \(row 2\)\n/); assert.equal(g.renamed, true); assert.equal(R.fill("forest-plot", o).renamed, false);
  const s = chosen('study,yi,se,region\nA,0.1,0.1,"a, b"\nB,0.2,0.1,"a, b"\nC,0.3,0.1,a b\nD,0.4,0.1,a b', {}).o; assert.match(Object.fromEntries(R.fill("cumulative-subgroup", s, "region").set)["#f-data"], /,"a, b"\n[\s\S]*,a b$/);
});
test("the number of people of a table of effects reaches GRADE, or the page says it is missing", () => {
  const put = (text) => { R.clear(); const { o } = chosen(text, {}); R.save(o); return R.fill("grade-sof", o); };
  let g = put(EFF); assert.equal(g.lend[2][0].nTotal, 435); assert.doesNotMatch(g.note, /not known/);
  g = put(EFF.replace(",120", ",")); assert.equal(g.lend[2][0].nTotal, undefined); assert.match(g.note, /number of people is not known, because the table gives it for only some studies/);
  g = put(EFF.replace(/,[^,\n]*(?=\n|$)/g, "")); assert.match(g.note, /has no column for it/); R.clear();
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
    const m = f["methods-and-results.txt"].split("\n\nRESULTS\n\n"); assert.doesNotMatch(m[0], /\b[Ww]e will\b|Also planned/, k); assert.match(m[0], /\bWe (pooled|fitted|averaged|compared)\b/, k); assert.match(m[0], /Ahmadmeta v1 \(build abc\)/);
    for (const r of out.results) assert.ok(m[1].includes(r.title + ". "), k + ": " + r.title);
    const svgs = Object.keys(f).filter((n) => /\.svg$/.test(n)); assert.ok(svgs.length, k); for (const n of svgs) { assert.doesNotMatch(f[n], /var\(--|undefined|NaN/, k + n); assert.match(f[n], /^<svg [^>]*width="\d/); }
    assert.ok(f["report.html"].includes("A &lt;b&gt;")); assert.doesNotMatch(f["report.html"], /<b>"name"/); assert.equal(f["data.txt"], EX[k].text); P.load(f["analysis-plan.json"], P.propose(P.design(table, det)));
  }
});
test("the assumption-sliders page is offered for pooled-effect data and receives the studies on the log scale for counts", () => {
  const { o } = make(BIN), ids = R.pagesFor(o).groups.flatMap((x) => x.links.map((l) => l.page));
  assert.ok(ids.includes("assumption-sliders"), "offered");
  const f = R.fill("assumption-sliders", o), data = Object.fromEntries(f.set)["#data"];
  assert.match(data, /^study,yi,sei\n/); assert.equal(data.trim().split("\n").length, o.studies.length + 1);
  assert.equal(f.run, "#load");
  const set = (x) => Object.fromEntries(R.fill("assumption-sliders", x).set);
  for (const [estimator, ci, hk] of [["DL", "wald", "0"], ["SJ", "hk", "1"], ["PM", "floor", "2"]]) { const s = set(chosen(EFF, { estimator, ci }).o); assert.equal(s["#method"], estimator); assert.equal(s["#hk"], hk); }
  const c = chosen(EFF, { model: "common" }).o; assert.equal(set(c)["#method"], undefined); assert.match(R.fill("assumption-sliders", c).model, /does not have a common-effect model/);
  // publication selection favours the side of the pooled effect, so that a benefit below the null is not left out
  const turned = Object.assign({}, c, { studies: c.studies.map((s) => Object.assign({}, s, { est: -s.est })) });
  assert.deepEqual([set(c)["#favor"], set(turned)["#favor"]].sort(), ["negative", "positive"]);
  const sum = c.studies.reduce((t, s) => t + s.est / (s.se * s.se), 0); assert.equal(set(c)["#favor"], sum < 0 ? "negative" : "positive");
  assert.equal(R.fill("assumption-sliders", make(DTA).o), null);
});
