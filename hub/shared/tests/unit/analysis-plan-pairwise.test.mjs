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

test("every number agrees with R, on published data sets and edge cases, under the suggested and other settings", () => {
  let n = 0, seen = new Set();
  for (const k of CASES) {
    const { plan, out } = runCase(k), got = {}; out.results.forEach((r) => { assert.ok(!r.error || /nothing to test|same side of p = 0.05/.test(r.error) || (k.id === "messy" && r.id === "petpeese" && /no trend can be fitted/.test(r.error)) /* three usable rows, two of them the same study twice */, k.id + " " + r.id + ": " + r.error); if (!r.error) seen.add(r.id.split(":")[0]); Object.entries(r.nums).forEach(([a, v]) => { got[r.id + ": " + a] = v; }); });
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
  const rare = read(text("empty-cells")); assert.equal(rare.plan.primary, "main", "random effects stays the main analysis whatever the share of empty cells"); assert.equal(states(rare.plan).rare, "on"); assert.equal(states(bcg.plan).rare, "off");
  const two = read(text("two-studies")); assert.equal(states(two.plan).loo, "no"); assert.equal(P.setOn(two.plan, "loo", true), false);
  for (const k of CASES) for (const i of runCase(k).plan.items) assert.ok(i.why.length > 8 && i.what.length > 10, k.id + " " + i.id);
});

test("Cochrane's rule for the interval: Hartung-Knapp, but Wald with two studies or no spread", () => {
  const say = (n) => run(read(text(n))).results[0].say[0];
  assert.match(say("effect-ci-hr"), /Hartung-Knapp used/); assert.match(say("two-studies"), /Wald used, because there are two studies/); assert.match(say("three-alike"), /Wald used, because tau-squared is 0/);
  const b = read(text("bcg")); P.setOption(b.plan, "main", "ci", "cochrane"); assert.match(run(b).results[0].say[0], /Cochrane interval rule: Hartung-Knapp used/);
});

// benchmark/known-truth: with counts, the rule that switches to Wald when tau-squared is estimated as 0 kept 95% coverage in fewer settings
test("counts: Hartung-Knapp from three studies whatever tau-squared is, Wald with two", () => {
  const opt = (x) => P.item(x.plan, "main").options.find((o) => o.id === "ci").value;
  assert.equal(opt(read(text("bcg"))), "hk3"); assert.equal(opt(read(text("effect-se"))), "cochrane"); assert.equal(opt(read(text("continuous"))), "cochrane");
  const alike = read("study,events1,n1,events0,n0\na,10,100,20,100\nb,11,110,22,110\nc,9,90,18,90\n"), r = run(alike).results[0];
  assert.ok(r.nums.tau2 < 1e-8); assert.match(r.say[0], /Hartung-Knapp from three studies\)/); assert.equal(r.fit.hk, true);
  const two = read("study,events1,n1,events0,n0\na,10,100,20,100\nb,11,110,22,110\n"); assert.equal(opt(two), "cochrane"); assert.equal(run(two).results[0].fit.hk, false);
  P.setOption(alike.plan, "main", "ci", "hk3"); P.setOn(alike.plan, "cumulative", true); assert.ok(run(alike).results.find((q) => q.id === "cumulative"), "two-study steps use Wald, not a t interval on 1 degree of freedom");
});

test("counts: a study with no events in either arm is left out of ratios and named, and kept for the risk difference", () => {
  const t = "study,events1,n1,events0,n0\na,5,200,1,190\nb,0,150,0,460\nc,3,90,1,95\nd,40,40,30,30\n", fx = (m) => A.toEffects(A.parseTable(t), A.detect(A.parseTable(t)), { measure: m });
  assert.deepEqual(fx("OR").studies.map((s) => s.label), ["a", "c"]); assert.deepEqual(fx("OR").noEvents.map((s) => s.label), ["b", "d"]);
  assert.deepEqual(fx("RR").studies.map((s) => s.label), ["a", "c", "d"], "everyone with the event in both arms still says the risk ratio is near 1"); assert.deepEqual(fx("RD").studies.length, 4); assert.deepEqual(fx("RD").noEvents, []);
  const x = read(t), o = run(x); assert.equal(x.plan.design.k, 2); assert.equal(x.plan.design.doubleZero, 2); assert.match(o.results[0].warn.join(" "), /2 studies with no events, or only events, in both arms were left out of the pooled OR.*\(b, d\)/);
  assert.match(A.noEventsText(fx("RR")), /1 study with no events in either arm was left out of the pooled RR/);
});

test("counts: the amount added to an empty cell follows the arm sizes for ratios, and is 0.5 for the risk difference", () => {
  const fx = (t, m) => { const T = A.parseTable("study,events1,n1,events0,n0\n" + t); return A.toEffects(T, A.detect(T), { measure: m }).studies; }, near = (x, y) => assert.ok(Math.abs(x - y) < 1e-12, x + " " + y);
  let s = fx("a,0,50,3,150\nb,4,60,6,60\n", "OR")[0]; near(s.yi, Math.log((0.25 * 147.75) / (50.25 * 3.75))); near(s.vi, 1 / 0.25 + 1 / 50.25 + 1 / 3.75 + 1 / 147.75);
  s = fx("a,0,50,3,150\nb,4,60,6,60\n", "RR")[0]; near(s.yi, Math.log((0.25 / 50.5) / (3.75 / 151.5)));
  s = fx("a,0,80,3,80\nb,4,60,6,60\n", "OR")[0]; near(s.yi, Math.log((0.5 * 77.5) / (80.5 * 3.5))); // equal arms: 0.5, as before
  s = fx("a,0,50,3,150\nb,4,60,6,60\n", "RD")[0]; near(s.yi, 0.5 / 51 - 3.5 / 151);
  near(fx("a,0,50,3,150\nb,4,60,6,60\n", "OR")[1].yi, Math.log((4 * 54) / (56 * 6))); // nothing added without an empty cell
});

test("counts: when only one study has an event its own result is shown, and the page says nothing was pooled", () => {
  const x = read(text("one-study-with-events")); assert.equal(x.plan.design.k, 1); assert.equal(states(x.plan).main, "on"); assert.match(P.item(x.plan, "main").why, /Only one study has an event/);
  const o = run(x), r = o.results[0], y = Math.log((3 * 49) / (147 * 1)), se = Math.sqrt(1 / 3 + 1 / 147 + 1 / 1 + 1 / 49);
  assert.ok(Math.abs(r.nums.estimate - y) < 1e-12); assert.ok(Math.abs(r.nums.lower - (y - 1.959963984540054 * se)) < 1e-12); assert.match(r.say[0], /Only S1 has an event, so nothing was pooled/); assert.match(r.warn.join(" "), /2 studies with no events/);
  for (const id of ["het", "loo", "rare", "asym"]) assert.equal(states(x.plan)[id], "no", id);
  const one = read("study,effect,se\nS1,0.2,0.1\n"); assert.equal(states(one.plan).main, "no", "a single study of another kind is still not a pooled result");
});

test("counts: Mantel-Haenszel adds 0.5 only when it has no answer otherwise, and says so", () => {
  const x = read(text("events-in-one-arm")); assert.equal(x.plan.primary, "main"); const r = run(x).results.find((q) => q.id === "rare");
  assert.ok(!r.error, r.error); assert.match(r.say[0], /Every event is in the same arm.*0\.5 was added/); assert.match(r.warn.join(" "), /direction, not a size/); assert.match(P.rCheckScript(x.plan, run(x)), /rma\.mh\(.*add = c\(1\/2, 1\/2\), to = c\("only0", "only0"\), correct = FALSE\)/);
  const y = read(text("empty-cells")), q = run(y).results.find((z) => z.id === "rare"); assert.match(q.say[0], /without adding anything to empty cells/); assert.deepEqual(q.warn, []);
});

test("the record says what was changed, and whether results had been seen", () => {
  const x = read(text("bcg")); assert.match(words(x), /Nothing in the proposal was changed before results were shown/);
  P.setOption(x.plan, "main", "measure", "RR"); P.setOn(x.plan, "loo", false); P.setOn(x.plan, "bayes", true); P.setOn(x.plan, "bayes", false);
  let w = words(x); assert.match(w, /Changed before the page showed results: .*Risk ratio \(instead of Odds ratio\); removed: Leave one study out/); assert.doesNotMatch(w, /added: Bayes/); assert.match(w, /left out: leave one study out/i);
  run(x); P.markSeen(x.plan, "run"); P.setOption(x.plan, "main", "measure", "OR"); P.setOn(x.plan, "bayes", true); P.setOn(x.plan, "bayes", false);
  w = words(x); assert.match(w, /Changed after results had been seen \(treat these as exploratory\): .*Odds ratio \(instead of Risk ratio\)/); assert.match(w, /removed: Bayesian/, "undoing a change after seeing results stays on record"); assert.match(w, /Changed before the page showed results: .*Risk ratio/);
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
  const loadAfter = (f) => { const x = read(text("bcg")); P.markSeen(x.plan, "run"); P.setOption(x.plan, "main", "ci", "wald"); const y = read(text("bcg")); y.plan.seen = x.plan.seen; y.plan.log = x.plan.log; P.load(f, y.plan); return P.changesText(y.plan); };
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
  const x = read("study,events1,n1,events0,n0\na,5,200,0,190\nb,0,150,1,160\nc,3,90,1,95\n"); assert.equal(x.plan.primary, "main"); assert.equal(P.setPrimary(x.plan, "rare"), true); P.setOn(x.plan, "cumulative", true);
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
