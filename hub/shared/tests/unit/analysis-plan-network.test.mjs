// shared/analysis-plan-network.js: the plan for a network of treatments (one row per study arm).
// The numbers are compared with what R printed (netmeta, metafor): benchmark/beyond-r/analysis-plan/network/reference.json.
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { A, CASES, EDGE, P, REAL, runCase, text } from "../../../../benchmark/beyond-r/analysis-plan/network/cases.mjs";
const require = createRequire(import.meta.url), N = require("../../../../shared/analysis-plan-network.js");
require("../../../../shared/ma-comparisons-v1.js");
const REF = JSON.parse(readFileSync(new URL("../../../../benchmark/beyond-r/analysis-plan/network/reference.json", import.meta.url), "utf8"));
const H = "study,treatment,events,total\n";
const read = (t) => { const table = A.parseTable(t), det = A.detect(table); return { table, det, d: P.design(table, det), plan: P.propose(P.design(table, det)) }; };
const states = (plan) => Object.fromEntries(plan.items.map((i) => [i.id, i.state]));
const runAll = (t) => { const x = read(t); x.plan.items.forEach((i) => P.setOn(x.plan, i.id, true)); return { ...x, out: P.run(x.plan, x.table, x.det) }; };
const res = (out, id) => out.results.find((r) => r.id === id);
const shown = (out) => JSON.stringify(out.results.map((r) => [r.error, r.say, r.warn, r.head, r.rows]));

test("the example gets a full plan with a reason for everything", () => {
  const { plan, det } = read(text("example")); assert.equal(det.type, "network");
  assert.deepEqual(plan.items.map((i) => i.id), ["main", "geometry", "league", "rank", "het", "incons", "split", "alone", "small"]);
  assert.deepEqual(states(plan), { main: "on", geometry: "on", league: "on", rank: "caution", het: "on", incons: "on", split: "on", alone: "on", small: "caution" });
  assert.equal(plan.primary, "main"); assert.ok(plan.items.every((i) => i.why.length > 10 && i.what.length > 10));
  const o = Object.fromEntries(P.item(plan, "main").options.map((x) => [x.id, x.value])); assert.deepEqual(o, { measure: "OR", reference: "Placebo", model: "random", estimator: "REML", pi: "no" });
  assert.equal(P.item(plan, "rank").on, false);
});

test("nothing in the wording promises too much", () => {
  for (const k of CASES) { const { plan, table, det, out } = runCase(k), t = JSON.stringify(plan.items) + shown(out) + P.protocolText(plan, table, det).join(" "); assert.doesNotMatch(t, /\u2014|\bproves?\b|\bproven\b|undefined|NaN|Infinity|\[object/, k.id); }
});

test("the default reference is the placebo-like treatment, else the most studied one", () => {
  const ref = (...names) => N.pickReference({ names, treatments: names.map((name, i) => ({ name, studies: name === "Busy" ? 9 : i ? 1 : 2 })) }).name;
  assert.equal(ref("A", "Busy", "Placebo"), "Placebo"); assert.equal(ref("Busy", "Usual care"), "Usual care"); assert.equal(ref("Busy", "no_contact"), "no_contact"); assert.equal(ref("Busy", "Control/Placebo"), "Control/Placebo");
  assert.equal(ref("Busy", "Placebo + X"), "Busy"); assert.equal(ref("A", "Busy", "C"), "Busy"); assert.equal(ref("Controlled release", "Busy"), "Busy"); assert.equal(ref("Busy", "Placebo tablet"), "Placebo tablet");
});

test("the proposal depends on the design only: other outcomes, same plan", () => {
  const shuffle = (name, f) => { const t = A.parseTable(text(name)), d = A.detect(t), m = d.mapping; const u = { ...t, rows: t.rows.map((r, i) => { const q = r.slice(); f(q, m, i); return q; }) }; return [P.propose(P.design(t, d)), P.propose(P.design(u, d))]; };
  for (const name of ["example", ...REAL]) {
    const [a, b] = shuffle(name, (q, m, i) => {
      if (m.events !== undefined && m.total !== undefined) { const e = +q[m.events], n = +q[m.total]; if (e > 0 && e < n) q[m.events] = String(1 + (e * 7 + i * 13) % (n - 1)); }
      else { q[m.mean] = String(-3 * q[m.mean] + (i % 5) * 10); q[m.sd] = String(q[m.sd] * (1 + (i % 3))); }
    });
    assert.deepEqual(b, a, name);
  }
});

test("design facts decide what is offered", () => {
  const chain = read(EDGE["chain-without-replication"]).plan, star = read(EDGE.star).plan, three = read(EDGE["one-three-arm-design"]).plan, two = read(EDGE["two-treatments"]).plan;
  for (const p of [chain, star, three]) { assert.equal(states(p).incons, "no"); assert.equal(states(p).split, "no"); assert.match(P.item(p, "split").why, /no closed loop/); }
  assert.equal(states(chain).het, "no"); assert.deepEqual(P.item(chain, "main").options.find((o) => o.id === "model").choices.map((c) => c[0]), ["common"]);
  assert.equal(states(star).het, "on"); assert.equal(states(two).league, "no"); assert.equal(states(two).rank, "no"); assert.equal(states(two).main, "on");
  assert.equal(states(read(text("baker2009")).plan).small, "on"); assert.equal(P.item(read(text("baker2009")).plan, "main").options.find((o) => o.id === "pi").value, "yes");
});

test("every number agrees with R on ten published networks, the example and the edge cases", () => {
  let n = 0;
  for (const k of CASES) {
    const { plan, out } = runCase(k), got = {}; out.results.forEach((r) => { assert.ok(!r.error || /nothing to test/.test(r.error), k.id + " " + r.id + ": " + r.error); Object.entries(r.nums).forEach(([a, v]) => { got[r.id + ": " + a] = v; }); });
    assert.ok(plan.items.filter((i) => i.state !== "no").every((i) => res(out, i.id)), k.id);
    const want = REF[k.id]; assert.ok(want, "no reference for " + k.id); assert.deepEqual(Object.keys(got).sort(), Object.keys(want).sort(), k.id + ": the same set of numbers");
    for (const [a, r] of Object.entries(want)) { n++; assert.ok(Math.abs(got[a] - r) <= 1e-8 + 1e-4 * Math.min(0.1, Math.abs(r)) + 1e-5 * Math.abs(r), `${k.id} ${a}: page ${got[a]}, R ${r}`); }
  }
  assert.ok(n > 5000, "numbers compared: " + n);
});

test("every number shown to R has an R expression, in both scripts", () => {
  for (const k of CASES) { const { plan, out } = runCase(k), D = P.family("network").analyses;
    for (const r of out.results) { if (r.error) continue; const names = D.find((a) => a.id === r.id).r(out.ctx, out.ctx.get(r.id), r).checks.map((c) => c[0]); assert.deepEqual(Object.keys(r.nums).filter((x) => !names.includes(x)), [], k.id + " " + r.id); }
    assert.match(P.rScript(plan, out), /library\(netmeta\)/); assert.doesNotMatch(P.rCheckScript(plan, out), /undefined|NaN/); }
});

test("study effects are the ones netmeta's pairwise() gives (OR, RR, MD), and Hedges' g for two arms", () => {
  const conv = globalThis.AlmComparisons || globalThis.MaComparisons;
  for (const [name, ms] of [["baker2009", ["OR", "RR"]], ["gurusamy2011", ["OR", "RR"]], ["stowe2010", ["MD", "SMD"]]]) for (const me of ms) {
    const t = A.parseTable(text(name)), R = N.read(t, A.detect(t), me), mine = N.contrasts(R), env = { effectMeasure: me, studies: R.S.map((s) => ({ id: s.id, arms: s.arms.map((a) => ({ treatment: a.t, events: a.e, n: a.n, mean: a.m, sd: a.s })) })) };
    const other = conv.toContrastsDetailed(env, { convention: "pairwise" }).rows, multi = new Set(R.S.filter((s) => s.arms.length > 2).map((s) => s.id)); assert.equal(mine.length, other.length);
    mine.forEach((r, i) => { if (me === "SMD" && multi.has(r.study)) return; assert.ok(Math.abs(r.est + other[i].te) < 1e-9 && Math.abs(r.se - other[i].se) < 1e-9, name + " " + me + " " + r.study); });
  }
});

test("figures get plain data", () => {
  const { out, d } = runAll(text("baker2009")), g = res(out, "geometry").network, m = res(out, "main");
  assert.equal(g.nodes.length, 8); assert.ok(g.nodes.every((x) => typeof x.name === "string" && x.n > 0)); assert.ok(g.edges.every((e) => d.treatments.includes(e.a) && d.treatments.includes(e.b) && e.studies >= 1));
  assert.equal(m.forest, true); assert.deepEqual(m.est.map((e) => e.label), d.treatments.filter((t) => t !== "Placebo")); assert.ok(m.est.every((e) => e.lo < e.mu && e.mu < e.hi && e.compare === false && e.pi.lo < e.lo));
  assert.equal(out.overview.rows.length, 1, "network estimates are not one quantity, so nothing is compared with the first");
});

test("awkward tables give a clear message and nothing breaks", () => {
  const disc = runAll(EDGE["two-separate-networks"]); assert.equal(disc.plan.primary, "geometry"); assert.equal(states(disc.plan).main, "no"); assert.match(P.item(disc.plan, "main").why, /2 separate groups.*\(Placebo, A\) and \(B, C\)/); assert.match(res(disc.out, "geometry").say.join(" "), /2 separate groups/); assert.ok(!res(disc.out, "alone").error);
  assert.match(P.protocolText(disc.plan, disc.table, disc.det).join(" "), /description of the network/);
  const base = "S1,Placebo,20,100\nS1,A,12,98\nS2,Placebo,25,120\nS2,A,15,118\nS3,Placebo,25,121\nS3,B,15,118\nS4,A,25,121\nS4,B,15,118\n", note = (extra) => { const x = runAll(H + base + extra); assert.equal(x.out.k, 4, extra); assert.doesNotMatch(shown(x.out), /NaN|undefined/); return res(x.out, "main").warn.join(" "); };
  assert.match(note("S9,A,5,50\nS9,A,6,50\nS9,B,3,40\n"), /listed twice: S9 \(A\)/); assert.match(note("S9,A,5,50\n"), /single usable arm.*S9/); assert.match(note("S9,A,0,50\nS9,B,0,40\n"), /no events in any arm.*S9/); assert.match(note("S9,A,50,50\nS9,B,40,40\n"), /everyone had the event.*S9/);
  assert.match(note("S9,A,x,50\nS9,B,4,40\n"), /Row 9 left out: the numbers are missing/); assert.match(note("S9,A,60,50\nS9,B,4,40\n"), /Row 9 left out/); assert.match(note("S9,,6,50\n"), /no treatment name/);
  // nothing usable at all, and one study only
  for (const t of [H + "S1,A,0,50\nS1,B,0,50\nS2,A,0,40\nS2,B,0,41\n", H + "S1,A,5,50\nS1,A,6,50\n", "study,treatment,mean,sd,n\nS1,A,5,0,10\nS1,B,5,1,10\n"]) { const x = runAll(t); assert.equal(x.d.k, 0); assert.equal(x.out.results.length, 0); assert.ok(x.plan.items.every((i) => i.state === "no" && i.why)); P.protocolText(x.plan, x.table, x.det); P.rCheckScript(x.plan, x.out); }
  // standardised differences too large for one common covariance: said in words, and the head-to-head table still comes
  const big = runAll("study,treatment,mean,sd,n\nS1,Placebo,10,.2,12\nS1,A,12,.25,11\nS1,B,8,.21,10\nS2,Placebo,9,2,30\nS2,A,11,2.6,31\n"); assert.match(res(big.out, "main").error, /really standard errors/); assert.ok(!res(big.out, "alone").error);
  const one = runAll(H + "S1,A,5,50\nS1,B,6,50\nS1,C,9,50\n"); assert.equal(states(one.plan).main, "no"); assert.ok(!res(one.out, "geometry").error && !res(one.out, "alone").error);
});

test("works as plain scripts in a page", () => {
  const w = {}; w.window = w; vm.createContext(w); for (const f of ["ma-core", "upper-tail", "nma-multiarm-v1", "analyse-my-data", "analysis-plan", "analysis-plan-network"]) vm.runInContext(readFileSync(new URL(`../../../../shared/${f}.js`, import.meta.url), "utf8"), w);
  w.t = text("example"); const p = vm.runInContext("var T = AlmAnalyse.parseTable(t), D = AlmAnalyse.detect(T), L = AlmPlan.propose(AlmPlan.design(T, D)); L.items.forEach(function (i) { AlmPlan.setOn(L, i.id, true); }); JSON.stringify(AlmPlan.run(L, T, D).results)", w);
  const r = JSON.parse(p); assert.equal(r.length, 9); assert.ok(r.every((x) => !x.error)); assert.ok(Math.abs(r[0].nums["Drug A vs Placebo estimate"] - REF.example["main: Drug A vs Placebo estimate"]) < 1e-6);
});

test("a study left out for one effect measure comes back for another", () => {
  const x = read(H + "S1,A,0,50\nS1,B,0,50\nS2,A,5,40\nS2,B,3,41\nS3,A,5,40\nS3,B,3,41\n"); assert.equal(P.run(x.plan, x.table, x.det).k, 2); P.setOption(x.plan, "main", "measure", "RD"); assert.equal(P.run(x.plan, x.table, x.det).k, 3);
  // All-event pairs now remain usable for RR, including a three-arm study with two all-event arms (meta::pairwise).
  const y = read(H + "S1,A,50,50\nS1,B,40,40\nS1,C,3,40\nS2,A,5,40\nS2,B,3,41\nS3,A,5,40\nS3,B,3,41\n"); P.setOption(y.plan, "main", "reference", "C"); P.setOption(y.plan, "main", "measure", "RR"); const kept = P.run(y.plan, y.table, y.det); assert.equal(kept.k, 3); assert.equal(res(kept, "main").error, undefined);
});

test("typed effects of a study with three or more arms: the page and the script say how netmeta alone differs, and only then", () => {
  const told = CASES.filter((k) => { const { plan, table, det, out } = runCase(k), note = /R's netmeta before version 3\.9-0 \(November 2026\), run with (REML|ML) on the same typed effects, treats those comparisons as independent/.test(res(out, "main")?.warn?.join(" ") ?? ""), script = [P.rScript(plan, out), P.rCheckScript(plan, out)].map((s) => s.includes("typed <- p ") && /plain <- tryCatch\(netmeta\([^\n]*data = typed,[^\n]*method\.tau = "(REML|ML)"/.test(s) && !/plain <- [^\n]*tau\.preset/.test(s)); assert.ok(script.every((x) => x === note), k.id); return note; }).map((k) => k.id);
  assert.deepEqual(told, CASES.filter((k) => ["hazard-ratios", "senn2013-as-differences", "four-arm-study-as-smd", "four-arm-study-as-smd-cut"].includes(k.data) && k.main.estimator !== "DL" && k.main.model !== "common").map((k) => k.id)); assert.equal(told.length, 5);
});
