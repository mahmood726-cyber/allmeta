// shared/analysis-plan.js (the plan itself) and shared/analysis-plan-pairwise.js (two-group, single-group and correlation data).
// The numbers are compared with what R printed (metafor): benchmark/beyond-r/analysis-plan/pairwise/reference.json.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { A, CASES, EDGE, EXAMPLES, P, REAL, runCase, text } from "../../../../benchmark/beyond-r/analysis-plan/pairwise/cases.mjs";
const REF = JSON.parse(readFileSync(new URL("../../../../benchmark/beyond-r/analysis-plan/pairwise/reference.json", import.meta.url), "utf8"));
const make = (table) => { const det = A.detect(table); return { table, det, plan: P.propose(P.design(table, det)) }; };
const read = (t) => make(A.parseTable(t));
const states = (plan) => Object.fromEntries(plan.items.map((i) => [i.id, i.state]));
const bare = (plan) => JSON.stringify([plan.primary, plan.primaryWhy, plan.items]);
const run = (x) => P.run(x.plan, x.table, x.det);
const words = (x) => P.protocolText(x.plan, x.table, x.det).join("\n");

test('all-zero counts cannot produce relative-effect plan estimates or agreement claims',()=>{
  // Direct uncorrected OR = (a*d)/(b*c) = 0/0 in every study: no relative information.
  assert.ok(Number.isNaN((0*100)/(100*0)));
  for(const measure of ['OR','RR','RD']) {
    const x=read('study,e1,n1,e0,n0\nA,0,100,0,100\nB,0,200,0,200');
    P.setOption(x.plan,'main','measure',measure);
    x.plan.items.forEach(i=>P.setOn(x.plan,i.id,true));
    const out=run(x);
    if(measure!=='RD') {
      for(const r of out.results) { assert.match(r.error||'',/no pooled relative effect/i,r.id); assert.deepEqual(r.nums,{}); }
      assert.deepEqual(out.overview.rows,[]);
    } else {
      assert.ok(!out.results.find(r=>r.id==='main').error,'absolute effects remain available');
      assert.match(out.results.find(r=>r.id==='measures').error||'',/no pooled relative effect/i,'changing measures must guard OR/RR too');
    }
    assert.doesNotMatch(JSON.stringify(out.results),/All measures lead to the same conclusion/);
  }
});

test("every number agrees with R, on published data sets and edge cases, under the suggested and other settings", () => {
  let n = 0, seen = new Set();
  for (const k of CASES) {
    const { plan, out } = runCase(k), got = {}; out.results.forEach((r) => { assert.ok(!r.error || /nothing to test|same side of p = 0.05/.test(r.error), k.id + " " + r.id + ": " + r.error); if (!r.error) seen.add(r.id.split(":")[0]); Object.entries(r.nums).forEach(([a, v]) => { got[r.id + ": " + a] = v; }); });
    assert.ok(plan.items.filter((i) => i.state !== "no").every((i) => out.results.some((r) => r.id === i.id)), k.id);
    const want = REF[k.id]; assert.ok(want, "no reference for " + k.id); assert.deepEqual(Object.keys(got).sort(), Object.keys(want).sort(), k.id + ": the same set of numbers");
    for (const [a, r] of Object.entries(want)) { n++; const tol = /^selection: relative/.test(a) ? 5e-3 : /^selection/.test(a) ? 1e-3 : /I2$/.test(a) ? 1e-4 : 1e-5; assert.ok(Math.abs(got[a] - r) <= tol * Math.max(1, Math.abs(r)), `${k.id} ${a}: page ${got[a]}, R ${r}`); }
  }
  assert.ok(n > 6000, "numbers compared: " + n);
  assert.deepEqual([...seen].sort(), ["asym", "bayes", "cumulative", "het", "loo", "main", "measures", "models", "petpeese", "rare", "reg", "selection", "sub", "trimfill"]);
});

test("the plan depends on the design only: turn every effect round or deal the effects out again, and the same plan comes back", () => {
  for (const name of [...EXAMPLES, ...REAL, ...Object.keys(EDGE)]) {
    const x = read(text(name)), m = x.det.mapping, alter = (f) => ({ ...x.table, rows: x.table.rows.map((r, i) => { const q = r.slice(); f(q, i, r); return q; }) }), swap = (q, a, b) => { [q[m[a]], q[m[b]]] = [q[m[b]], q[m[a]]]; }, neg = (q, c) => { q[c] = String(-Number(q[c])); };
    const turned = { binary: (q) => { swap(q, "ev1", "ev0"); swap(q, "n1", "n0"); }, continuous: (q) => { swap(q, "m1", "m0"); swap(q, "sd1", "sd0"); swap(q, "n1", "n0"); }, "effect-se": (q) => neg(q, m.est ?? m.effect ?? m.yi), correlation: (q) => neg(q, m.r) }[x.det.type];
    if (!turned || name === "messy") continue;
    const y = make(alter(turned)); assert.equal(y.det.type, x.det.type, name); assert.equal(bare(y.plan), bare(x.plan), name);
  }
});

test("what is suggested follows the number of studies, the columns and the empty cells", () => {
  const bcg = read(text("bcg")); assert.equal(bcg.plan.primary, "main"); const s = states(bcg.plan);
  assert.equal(s["sub:allocation"] === "on" || s["reg:latitude"] === "on" || s["reg:year"] === "on", true, "13 studies allow one characteristic"); assert.equal(Object.keys(s).filter((k) => /^(sub|reg):/.test(k) && s[k] === "on").length, 1);
  assert.equal(s.asym, "on"); assert.equal(s.cumulative, "on");
  const few = read(text("effect-se")); assert.equal(states(few.plan).asym, "caution"); assert.equal(P.item(few.plan, "asym").on, false); assert.match(P.item(few.plan, "asym").why, /10/);
  const rare = read(text("empty-cells")); assert.equal(rare.plan.primary, "rare"); assert.match(rare.plan.primaryWhy, /empty cell/); assert.equal(states(rare.plan).rare, "on"); assert.equal(states(bcg.plan).rare, "off");
  const two = read(text("two-studies")); assert.equal(states(two.plan).loo, "no"); assert.equal(P.setOn(two.plan, "loo", true), false);
  for (const k of CASES) for (const i of runCase(k).plan.items) assert.ok(i.why.length > 8 && i.what.length > 10, k.id + " " + i.id);
});

test("Cochrane's rule for the interval: Hartung-Knapp, but Wald with two studies or no spread", () => {
  const say = (n) => run(read(text(n))).results[0].say[0];
  assert.match(say("bcg"), /Hartung-Knapp used/); assert.match(say("two-studies"), /Wald used, because there are two studies/); assert.match(say("three-alike"), /Wald used, because tau-squared is 0/);
});

test("the record says what was changed, and whether results had been seen", () => {
  const x = read(text("bcg")); assert.match(words(x), /Nothing in the proposal was changed before results were shown/);
  P.setOption(x.plan, "main", "measure", "RR"); P.setOn(x.plan, "loo", false); P.setOn(x.plan, "bayes", true); P.setOn(x.plan, "bayes", false);
  let w = words(x); assert.match(w, /Changed before the page showed results: .*Risk ratio \(instead of the suggested Odds ratio\); removed: Leave one study out/); assert.doesNotMatch(w, /added: Bayes/); assert.match(w, /left out: leave one study out/i);
  run(x); P.markSeen(x.plan, "run"); P.markRun(x.plan); P.setOption(x.plan, "main", "measure", "OR"); P.setOn(x.plan, "loo", true); P.setOn(x.plan, "bayes", true); P.setOn(x.plan, "bayes", false); P.markRun(x.plan);
  w = words(x); assert.match(w, /Changed after results had been seen \(treat these as exploratory\): .*Odds ratio \(the suggested setting\)/); assert.doesNotMatch(w, /Bayesian/, "a setting switched on and off again before any run was never part of an analysis"); assert.match(w, /Changed before the page showed results: .*Risk ratio/);
  const q = read(text("bcg")); P.markSeen(q.plan, "quick"); P.setOn(q.plan, "loo", false); w = words(q); assert.match(w, /already been shown/); assert.match(w, /exploratory/);
});

test("the main analysis cannot be unticked, and another one can take its place", () => {
  const { plan } = read(text("bcg")); assert.equal(P.setOn(plan, "main", false), false); assert.equal(P.setPrimary(plan, "loo"), false);
  assert.equal(P.setPrimary(plan, "rare"), true); assert.equal(P.item(plan, "rare").on, true); assert.equal(P.setOn(plan, "main", false), true); assert.match(P.changesText(plan), /main analysis: Pooling the counts directly/);
  assert.equal(P.setOption(plan, "main", "measure", "nonsense"), false);
});

test("a saved plan comes back on the same data, and says what it cannot do on other data", () => {
  const x = read(text("bcg")); P.setOption(x.plan, "main", "measure", "RD"); P.setOn(x.plan, "loo", false); P.setOn(x.plan, "sub:allocation", true); P.setPrimary(x.plan, "rare"); const f = P.save(x.plan);
  const y = read(text("bcg")), r = P.load(f, y.plan); assert.deepEqual(r, { missing: [], studiesThen: 13 }); assert.equal(P.save(y.plan), f); assert.deepEqual(run(y).results.map((q) => q.nums), run(x).results.map((q) => q.nums));
  const z = read(text("yusuf1985")), s = P.load(f, z.plan); assert.ok(s.missing.some((m) => /allocation/.test(m)), s.missing.join()); assert.equal(P.item(z.plan, "main").options[0].value, "RD");
  assert.throws(() => P.load(f, read(text("correlation")).plan), /another kind of data/); assert.throws(() => P.load("{}", y.plan), /not a plan/); assert.throws(() => P.load("x", y.plan), /not JSON/);
});

test("the overview counts the alternatives on the same side as the main analysis", () => {
  const x = read(text("bcg")); x.plan.items.forEach((i) => P.setOn(x.plan, i.id, true)); const o = run(x).overview; assert.equal(o.total, o.rows.length - 1); const s = (r) => (r.lo > 0 ? 1 : r.hi < 0 ? -1 : 0);
  assert.equal(o.same, o.rows.slice(1).filter((r) => s(r) === s(o.rows[0])).length); assert.ok(o.total > 15 && o.same < o.total); assert.match(o.say[0], new RegExp("^" + o.same + " of " + o.total));
});

test("every number has an R expression, and the scripts load the packages they name", () => {
  for (const k of CASES) { const { plan, out } = runCase(k), s = P.rCheckScript(plan, out), t = P.rScript(plan, out); assert.doesNotMatch(s + t, /undefined|NaN|no R counterpart/, k.id);
    for (const r of out.results) if (!r.error) for (const n of Object.keys(r.nums)) assert.ok(s.includes(JSON.stringify(r.id + ": " + n).replace(/[\u007f-\uffff]/g, (c) => "\\u" + ("000" + c.charCodeAt(0).toString(16)).slice(-4))), k.id + " " + r.id + " " + n);
    assert.deepEqual(P.packages(plan, out), ["metafor"]); }
});

test("the wording keeps to what was found", () => {
  for (const k of CASES) { const x = runCase(k), t = JSON.stringify(x.plan.items) + JSON.stringify(x.out.results.map((r) => [r.say, r.warn, r.head, r.rows])) + words(x); assert.doesNotMatch(t, /\u2014|\bproves?\b|\bproven\b|undefined|NaN|Infinity/, k.id); }
});

test("using a saved plan cannot make the record say less than what happened", () => {
  const saved = read(text("bcg")); P.setOption(saved.plan, "main", "estimator", "DL"); const file = P.save(saved.plan), plain = P.save(read(text("bcg")).plan);
  const loadAfter = (f) => { const x = read(text("bcg")); P.markSeen(x.plan, "run"); P.markRun(x.plan); P.setOption(x.plan, "main", "ci", "wald"); P.markRun(x.plan); const y = read(text("bcg")); y.plan.seen = x.plan.seen; y.plan.log = x.plan.log; P.load(f, y.plan); return P.changesText(y.plan); };
  let w = loadAfter(file); assert.match(w, /^Nothing in the proposal was changed before/); assert.match(w, /exploratory\): .*DerSimonian-Laird/); assert.match(w, /exploratory\): .*interval: Wald/);
  w = loadAfter(plain); assert.match(w, /exploratory\): .*interval: Wald.*a saved plan was applied/);
  const f = JSON.parse(file); f.log = []; const z = read(text("bcg")); P.load(JSON.stringify(f), z.plan); assert.match(P.changesText(z.plan), /Changed before the page showed results: .*DerSimonian-Laird \(instead of REML\) \(from the saved plan\)/);
});
test("an analysis ticked by making it the main one is still on record when the main one is changed back", () => {
  const x = read(text("bcg")); assert.equal(P.item(x.plan, "bayes").on, false); P.setPrimary(x.plan, "bayes"); P.setPrimary(x.plan, "main");
  assert.equal(P.item(x.plan, "bayes").on, true); assert.match(P.changesText(x.plan), /added: Bayesian/);
});
test("repeats of the pooled effect say so when another analysis is the main one", () => {
  // Mantel-Haenszel 8.42 (1.02 to 69.4) includes no effect without study a, although the pooled effect never excludes it
  const x = read("study,events1,n1,events0,n0\na,5,200,0,190\nb,0,150,0,160\nc,3,90,1,95\n"); assert.equal(x.plan.primary, "rare"); P.setOn(x.plan, "cumulative", true);
  const by = (o, id) => o.results.find((r) => r.id === id); let o = run(x); ["loo", "models", "measures", "cumulative"].forEach((id) => assert.match(by(o, id).warn.join(" "), /not the main analysis/, id));
  P.setPrimary(x.plan, "main"); o = run(x); ["loo", "models", "measures"].forEach((id) => assert.deepEqual(by(o, id).warn, [], id));
});
test("a prior that does not fit the units of a mean difference is flagged", () => {
  const x = read("study,m1,sd1,n1,m0,sd0,n0\na,141,15,20,150,14,22\nb,128,18,35,146,17,31\nc,139,12,12,141,16,14\n"), w = () => run(x).results.find((r) => r.id === "bayes").warn.join(" ");
  assert.equal(P.item(x.plan, "bayes").on, true); assert.equal(w(), ""); P.setOption(x.plan, "main", "measure", "MD"); assert.match(w(), /above 1\.12\. Without a prior it is estimated at 6\.31\./); // metafor: tau2 39.8659
});
test("Egger's test is not suggested for proportions", () => {
  const x = read("study,events,total\n" + Array.from({ length: 12 }, (_, i) => `P${i},${3 + i},${60 + 9 * i}`).join("\n") + "\n"), a = P.item(x.plan, "asym"); assert.equal(a.state, "caution"); assert.equal(a.on, false);
});
