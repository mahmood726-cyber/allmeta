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
