// registry-survival page: what the page tells people to type must reach the engine, and input the engine would
// misread must be refused. Runs the page's own inline script on a minimal document (not a browser test).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

function page() {
  const nodes = {};
  const node = (id) => (nodes[id] ||= { value: "", innerHTML: "", style: {}, on: {}, addEventListener(k, f) { this.on[k] = f; } });
  const ctx = { console, document: { getElementById: node } };
  ctx.window = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("shared/vendor/registry-ipd/engine.js"), ctx);
  const html = read("registry-survival/index.html");
  vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], ctx);
  return {
    ctx, nodes,
    run(x) { node("f-trial").value = typeof x === "string" ? x : JSON.stringify(x); return ctx.__almRegistryIpd.run(); },
    text: (id) => node(id).innerHTML.replace(/<[^>]+>/g, ""),
  };
}
const events = (r) => Array.from(r.arms, (a) => a.ipd.filter((x) => x.status === 1).length);

// Simulated two-arm trial with staggered censoring; KM and number at risk from survival::survfit (R 4.6.0).
// The data behind it have 86 + 128 events.
const T = [0, 3, 6, 9, 12, 15, 18];
const arm = (id, role, fu, S, n) => ({ arm_id: id, label: id, role, N: 200, follow_up_max: fu,
  km_points: T.map((t, i) => ({ t, S: S[i] })), number_at_risk: T.map((t, i) => ({ t, n: n[i] })) });
const TRIAL = () => ({ nct_id: "R-SIM", time_unit: "months", arms: [
  arm("e", "experimental", 23.87, [1, .895, .791, .646, .585, .54, .455], [200, 179, 141, 95, 70, 48, 28]),
  arm("c", "comparator", 23.9, [1, .785, .586, .45, .345, .244, .215], [200, 157, 101, 61, 36, 19, 12])] });
const TRUE_EVENTS = [86, 128];

test("number_at_risk, the field the page documents, reaches the engine", () => {
  const p = page(), ev = events(p.run(TRIAL()));
  // main ignored the field and returned 109 and 157 events.
  ev.forEach((e, i) => assert.ok(Math.abs(e - TRUE_EVENTS[i]) <= 0.06 * TRUE_EVENTS[i], `arm ${i}: ${e} events, R data ${TRUE_EVENTS[i]}`));
  const alt = TRIAL(); alt.arms.forEach((a) => { a.nar_points = a.number_at_risk; delete a.number_at_risk; });
  assert.deepEqual(events(page().run(alt)), ev);
});

test("a number at risk after the last KM point is not read as if it were at that point", () => {
  const a = TRIAL(), b = TRIAL();
  a.arms.forEach((x) => x.number_at_risk.push({ t: 22, n: 2 }));
  // Compare every row: censoring times move when the t = 22 count is applied at t = 18.
  const ipd = (r) => JSON.stringify(Array.from(r.arms, (x) => x.ipd));
  assert.equal(ipd(page().run(a)), ipd(page().run(b)));
});

test("when the event count decides the method, the page says the at-risk table was not used and names missed counts", () => {
  const t = TRIAL(); t.arms[0].total_events = 150; t.arms[1].total_events = 128;
  const p = page(), r = p.run(t);
  assert.equal(r.method, "qp");
  assert.match(p.text("verdict-box"), new RegExp(`e: ${events(r)[0]} reconstructed, 150 posted`));
  assert.match(p.text("verdict-box"), /number at risk was not used/i);
});

test("survival in percent is refused, not clamped to 1", () => {
  const t = TRIAL(); t.arms.forEach((a) => a.km_points.forEach((q) => { q.S *= 100; }));
  const p = page();
  assert.equal(p.run(t), null);          // main: "Pseudo-IPD reconstructed", S = 1 throughout, 0 events
  assert.match(p.text("verdict-box"), /proportion/);
});

test("numbers given as text are refused", () => {
  // main: "4" + 0.5 became the string "40.5" and those times went into the CSV.
  const t = TRIAL(); t.arms.forEach((a) => { a.total_events = 90; a.km_points.forEach((q) => { q.t = String(q.t); }); });
  const p = page();
  assert.equal(p.run(t), null);
  assert.match(p.text("verdict-box"), /must be a number/);
});

test("follow-up ending before the last KM point is refused", () => {
  const t = TRIAL(); t.arms[0].follow_up_max = 10;
  const p = page();
  assert.equal(p.run(t), null);
  assert.match(p.text("verdict-box"), /follow_up_max/);
});

test("invalid input clears the previous trial's results", () => {
  for (const bad of ['{"arms":', "{}", '{"arms":{}}', '{"arms":[null]}']) {
    const p = page();
    p.run(TRIAL());
    assert.match(p.text("surv-summary"), /RMST difference/);
    assert.equal(p.run(bad), null, bad);
    assert.doesNotMatch(p.text("surv-summary"), /RMST difference/, bad);
    assert.equal(p.nodes["cif-panel"].style.display, "none", bad);
    assert.doesNotMatch(p.nodes.km.innerHTML, /<svg/, bad);
  }
});

// Main refused a malformed nar_points (not a list) with a reconstruction error; it must not be silently dropped.
const STEP = (t6) => ({ nct_id: "R-STEP", time_unit: "months", arms: ["e", "c"].map((id, j) => ({
  arm_id: id, label: id, role: j ? "comparator" : "experimental", N: 100, follow_up_max: 12,
  km_points: [0, 3, t6[j], 9].map((t, i) => ({ t, S: [1, .8, .5, .5][i] })),
  number_at_risk: [0, 3, t6[j], 9].map((t, i) => ({ t, n: [100, 100, 80, 50][i] })) })) });
test("nar_points that is not a list is refused, not dropped", () => {
  const t = STEP([6, 7]);
  t.arms.forEach((a) => { delete a.number_at_risk; a.nar_points = { 0: 100, 3: 100, 6: 80, 9: 50 }; });
  const p = page(), r = p.run(t);
  assert.equal(r, null);
  assert.match(p.text("verdict-box"), /nar_points must be a list/);
});

// Codex second review of #911: every event on a table time. 100 per arm, 20 events at month 3, 30 at month 6 (7),
// 50 censored at 12; survival::survfit (R 4.6.0) gives S 1/.8/.5/.5 and n.risk 100/100/80/50 at 0/3/6(7)/9, and
// coxph(ties = "breslow") HR 1.150590414. The Guyot fit censored 30 too early (20 at risk at 9, HR 1.49) and was
// still exportable; the risk table must be honoured (C6) when a method can do so.
test("events on the table times: the reconstruction keeps the posted number at risk", () => {
  const a = (id, role, t2) => ({ arm_id: id, label: id, role, N: 100, follow_up_max: 12,
    km_points: [0, 3, t2, 9].map((t, i) => ({ t, S: [1, .8, .5, .5][i] })),
    number_at_risk: [0, 3, t2, 9].map((t, i) => ({ t, n: [100, 100, 80, 50][i] })) });
  const p = page(), r = p.run({ nct_id: "TIES", time_unit: "months", arms: [a("e", "experimental", 6), a("c", "comparator", 7)] });
  assert.ok(r && r.exportable, p.text("verdict-box"));
  assert.equal(r.audit.checks.C6_nar.pass, true, p.text("verdict-box"));
  r.arms.forEach((arm, i) => {
    const t2 = i ? 7 : 6, ipd = arm.ipd;
    assert.equal(ipd.filter((x) => x.time >= 9).length, 50, arm.arm_id + " at risk at 9");
    assert.equal(ipd.filter((x) => x.status === 1 && x.time === 3).length, 20, arm.arm_id);
    assert.equal(ipd.filter((x) => x.status === 1 && x.time === t2).length, 30, arm.arm_id);
  });
});

// Codex review of #911 @dec3aa13: censored cohort (survival::survfit of 20 events + 10 censored at 3, 30 events at
// 6 or 7, 40 censored at 12). Neither method meets the posted number at risk, and the head exported a reconstruction
// with 10 at risk at month 9 instead of 40. Main ignored number_at_risk and reconstructed from the curve only, which
// was much closer. When the table cannot be honoured, the page keeps main's reading and says so.
test("a number_at_risk table that neither method can meet falls back to main's curve-only reconstruction, with a note", () => {
  const arm = (id, role, t6) => ({ arm_id: id, label: id, role, N: 100, follow_up_max: 12,
    km_points: [0, 3, t6, 9].map((t, i) => ({ t, S: [1, .8, .457142857142857, .457142857142857][i] })),
    number_at_risk: [0, 3, t6, 9].map((t, i) => ({ t, n: [100, 100, 70, 40][i] })) });
  const trial = () => ({ nct_id: "R-CENS", time_unit: "months", arms: [arm("e", "experimental", 6), arm("c", "comparator", 7)] });
  const curveOnly = trial(); curveOnly.arms.forEach((a) => { delete a.number_at_risk; });
  const ipd = (r) => JSON.stringify(Array.from(r.arms, (x) => x.ipd));
  const p = page(), r = p.run(trial());
  assert.equal(ipd(r), ipd(page().run(curveOnly)));
  assert.match(p.text("verdict-box"), /number at risk could not be matched/i);
  // a table that can be met is still used (the R-SIM trial above)
  const q = page(); q.run(TRIAL());
  assert.doesNotMatch(q.text("verdict-box"), /could not be matched/i);
});

// Codex review of #911 @2276f15d: survival::survfit of, experimental, 20 events + 20 censored at 3, 30 events at 6,
// 30 censored at 12; comparator, 20 events + 40 censored at 3, 30 events at 7, 10 censored at 12. The table-driven
// fit moved the last censorings to month 6/7 and left 0/0 at risk at month 9 (posted 30/10): coxph(ties = "breslow")
// HR 2.119632981 against 0.965690212 for the cohort and 1.000000000 for main's curve-only fit (R, from the review).
// Its total miss (40) is smaller than the curve-only fit's (80), so the page kept it. A table-driven fit that is
// further from any posted count than main's reading is not used.
test("a table-driven fit that is further from a posted count than main's curve-only fit is not used, with a note", () => {
  const arm = (id, role, ts, S, n) => ({ arm_id: id, label: id, role, N: 100, follow_up_max: 12,
    km_points: ts.map((t, i) => ({ t, S: S[i] })), number_at_risk: ts.map((t, i) => ({ t, n: n[i] })) });
  const trial = () => ({ nct_id: "R-CENS2", time_unit: "months", arms: [
    arm("e", "experimental", [0, 3, 6, 9], [1, .8, .4, .4], [100, 100, 60, 30]),
    arm("c", "comparator", [0, 3, 7, 9], [1, .8, .2, .2], [100, 100, 40, 10])] });
  const curveOnly = trial(); curveOnly.arms.forEach((a) => { delete a.number_at_risk; });
  const ipd = (r) => JSON.stringify(Array.from(r.arms, (x) => x.ipd));
  const p = page(), r = p.run(trial());
  assert.equal(ipd(r), ipd(page().run(curveOnly)));
  assert.match(p.text("verdict-box"), /number at risk could not be matched/i);
  assert.match(p.text("verdict-box"), /left 0 at risk at 9 in arm e where 30 are posted/);
  // the R-SIM table is closer than the curve-only fit at every posted time, and is still used
  const q = page(), s = q.run(TRIAL());
  assert.doesNotMatch(q.text("verdict-box"), /could not be matched/i);
  events(s).forEach((e, i) => assert.ok(Math.abs(e - TRUE_EVENTS[i]) <= 0.06 * TRUE_EVENTS[i]));
});
