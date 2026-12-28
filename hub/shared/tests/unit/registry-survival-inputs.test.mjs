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
  vm.runInContext(read("shared/survival-reconstruction.js"), ctx);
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

test("QP uses the table and totals and displays their constraint report", () => {
  const t = TRIAL(); t.arms[0].total_events = 150; t.arms[1].total_events = 128;
  const p = page(), r = p.run(t);
  assert.equal(r.method, "qp");
  assert.notEqual(events(r)[0], 150, 'wrong total cannot override the curve and table');
  assert.equal(r.arms[0].constraints.nar.met, true);
  assert.ok(r.arms[0].constraints.curve.max_deviation<=.01);
  assert.match(p.text("verdict-box"), /Curve kept within.*difference.*Constraint not met: total_events/i);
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

// Claude API review of #911 @a2cfea84: the same two cohorts with competing events posted. The competing-risks
// engine call reconstructs from the same curve and nar_points, so an unmeetable number_at_risk table reached it too,
// but both safeguards above ran only without competing events: the table-driven fit was exported with no note
// (10 at risk at month 9 where 40 are posted; 0 where 30 are posted). Main did not read number_at_risk here either.
test("competing risks: an unmeetable number_at_risk table falls back to the curve-only reconstruction, with a note", () => {
  const arm = (id, role, ts, S, n) => ({ arm_id: id, label: id, role, N: 100, follow_up_max: 12, competing_events: 5,
    km_points: ts.map((t, i) => ({ t, S: S[i] })), number_at_risk: ts.map((t, i) => ({ t, n: n[i] })) });
  const S1 = [1, .8, .457142857142857, .457142857142857];
  const cens = () => ({ nct_id: "R-CENS-CR", time_unit: "months", arms: [
    arm("e", "experimental", [0, 3, 6, 9], S1, [100, 100, 70, 40]), arm("c", "comparator", [0, 3, 7, 9], S1, [100, 100, 70, 40])] });
  const cens2 = () => ({ nct_id: "R-CENS2-CR", time_unit: "months", arms: [
    arm("e", "experimental", [0, 3, 6, 9], [1, .8, .4, .4], [100, 100, 60, 30]),
    arm("c", "comparator", [0, 3, 7, 9], [1, .8, .2, .2], [100, 100, 40, 10])] });
  const rows = (r) => JSON.stringify(Array.from(r.arms, (x) => [x.ipd, x.ipd_cr, x.cif]));
  for (const [trial, at9] of [[cens, [40, 40]], [cens2, [30, 10]]]) {
    const curveOnly = trial(); curveOnly.arms.forEach((a) => { delete a.number_at_risk; });
    const p = page(), r = p.run(trial()), r0 = page().run(curveOnly);
    assert.equal(r.competing_risks, true);
    Array.from(r.arms).forEach((a, i) => {
      const n = (x) => x.ipd.filter((y) => y.time >= 9).length;
      assert.ok(Math.abs(n(a) - at9[i]) <= Math.abs(n(r0.arms[i]) - at9[i]),
        `${trial().nct_id} arm ${a.arm_id}: ${n(a)} at risk at 9, posted ${at9[i]}, curve-only ${n(r0.arms[i])}`);
      assert.equal(a.ipd_cr.filter((y) => y.cause === 2).length, 5, "competing events kept");
    });
    assert.equal(rows(r), rows(r0), trial().nct_id);
    assert.match(p.text("verdict-box"), /number at risk could not be matched/i);
    assert.match(p.nodes.cif.innerHTML, /<svg/);
  }
});

// A table the reconstruction can meet is still used with competing events.
test("competing risks: a number_at_risk table that a method can meet is used, without the note", () => {
  const t = TRIAL(); t.arms.forEach((a) => { a.competing_events = 10; });
  const p = page(), r = p.run(t), ev = events(r);
  assert.equal(r.competing_risks, true);
  ev.forEach((e, i) => assert.ok(Math.abs(e - TRUE_EVENTS[i]) <= 0.06 * TRUE_EVENTS[i], `arm ${i}: ${e} events, R data ${TRUE_EVENTS[i]}`));
  assert.deepEqual(ev, events(page().run(TRIAL())));
  assert.doesNotMatch(p.text("verdict-box"), /could not be matched/i);
  // events on the table times (TIES): the method that honours the table is used here too
  const s = STEP([6, 7]); s.arms.forEach((a) => { a.competing_events = 5; });
  const q = page().run(s);
  assert.equal(q.audit.checks.C6_nar.pass, true);
  Array.from(q.arms).forEach((a) => assert.equal(a.ipd.filter((x) => x.time >= 9).length, 50, a.arm_id + " at risk at 9"));
});

// Codex review of #911 @5f3ac43a: survival::survfit of, experimental, 10 events + 30 censored at 3, 25 events at 6,
// 5 events at 9, 30 censored at 12; comparator, 5 events + 20 censored at 3, 30 events + 5 censored at 7, 40 censored
// at 12 (R 4.6.0, re-run for this test). Neither method meets the table. The table-driven fit is 16 off at month 9
// against 17 for the curve-only fit, so it was kept, but it leaves the posted curve: S(9) 0.387 where 0.45 is posted.
// coxph(ties = "breslow"): cohort HR 1.689525, main's curve-only fit 1.667266, the table-driven fit 2.259108.
// A table-driven fit that misses the table and also moves off a posted KM point is not used.
test("a table-driven fit that misses the table and leaves the posted curve is not used, with a note", () => {
  const arm = (id, role, ts, S, n) => ({ arm_id: id, label: id, role, N: 100, follow_up_max: 12,
    km_points: ts.map((t, i) => ({ t, S: S[i] })), number_at_risk: ts.map((t, i) => ({ t, n: n[i] })) });
  const trial = (cr) => { const t = { nct_id: "R-CENS3", time_unit: "months", arms: [
    arm("e", "experimental", [0, 3, 6, 9], [1, .9, .525, .45], [100, 100, 60, 35]),
    arm("c", "comparator", [0, 3, 7, 9], [1, .95, .57, .57], [100, 100, 75, 40])] };
    if (cr) t.arms.forEach((a) => { a.competing_events = 5; }); return t; };
  const ipd = (r) => JSON.stringify(Array.from(r.arms, (x) => x.ipd));
  for (const cr of [false, true]) {
    const curveOnly = trial(cr); curveOnly.arms.forEach((a) => { delete a.number_at_risk; });
    const p = page(), r = p.run(trial(cr));
    assert.equal(ipd(r), ipd(page().run(curveOnly)), "competing risks: " + cr);
    // the reconstructed curve stays on the posted S(9) = 0.45 in the experimental arm (events 55, as on main)
    const km = p.ctx.RIPD._.kmFromIPD(r.arms[0].ipd);
    assert.ok(Math.abs(p.ctx.RIPD._.evalKM(km, 9) - 0.45) < 0.01);
    assert.match(p.text("verdict-box"), /number at risk could not be matched/i);
    assert.match(p.text("verdict-box"), /posted survival/i);
  }
  // the R-SIM table-driven fit stays within 0.01 of every posted KM point, and is still used
  const q = page(), s = q.run(TRIAL());
  assert.doesNotMatch(q.text("verdict-box"), /could not be matched/i);
  events(s).forEach((e, i) => assert.ok(Math.abs(e - TRUE_EVENTS[i]) <= 0.06 * TRUE_EVENTS[i]));
});

test("at-risk counts after the last KM point: a contradiction is stated, an impossible count is refused", () => {
  // They were dropped without a word: 28 and 12 at risk at month 22 in the export where 2 are posted.
  const t = TRIAL(); t.arms.forEach((x) => x.number_at_risk.push({ t: 22, n: 2 }));
  const p = page(), r = p.run(t);
  r.arms.forEach((a) => assert.match(p.text("verdict-box"), new RegExp(`Arm ${a.arm_id}: the posted number at risk at time 22 is 2, and the reconstruction has ${a.ipd.filter((x) => x.time >= 22).length}`)));
  assert.equal(r.cautions.length, 2, "the export carries them too");
  for (const [n, why] of [[-3, /time 22 is -3; it must be 0 or more/], [60, /rises from 28 \(time 18\) to 60 \(time 22\)/]]) {
    const bad = TRIAL(); bad.arms[0].number_at_risk.push({ t: 22, n });
    const q = page(); q.run(bad); assert.match(q.text("verdict-box"), why);
    assert.doesNotMatch(q.text("verdict-box"), /Pseudo-IPD reconstructed/);
  }
});

test("two at-risk tables that differ are refused; the same table twice is accepted", () => {
  // nar_points was used and number_at_risk ignored: 109 and 157 events for 90 and 133, without a word.
  const both = (f) => { const t = TRIAL(); t.arms.forEach((a) => { a.nar_points = a.number_at_risk.map((p) => ({ t: p.t, n: f(p.n, p.t) })).reverse(); }); return t; };
  const p = page(); p.run(both((n, t) => (t ? n + 1 : n)));
  assert.match(p.text("verdict-box"), /nar_points and number_at_risk give different tables/);
  assert.deepEqual(events(page().run(both((n) => n))), events(page().run(TRIAL())));
});

test("nar_points and number_at_risk are two names of one table: the same result and the same warnings", () => {
  // Under the name nar_points the checks above were skipped: 0/0 at risk at month 9 and HR 2.12, exportable, for a cohort with 30/10 and 0.97.
  const arm = (id, role, ts, S, n) => ({ arm_id: id, label: id, role, N: 100, follow_up_max: 12,
    km_points: ts.map((t, i) => ({ t, S: S[i] })), number_at_risk: ts.map((t, i) => ({ t, n: n[i] })) });
  const two = (e, c) => () => ({ nct_id: "R-NAMES", time_unit: "months", arms: [arm("e", "experimental", ...e), arm("c", "comparator", ...c)] });
  const cases = [
    two([[0, 3, 6, 9], [1, .8, .4, .4], [100, 100, 60, 30]], [[0, 3, 7, 9], [1, .8, .2, .2], [100, 100, 40, 10]]),
    two([[0, 3, 6, 9], [1, .9, .525, .45], [100, 100, 60, 35]], [[0, 3, 7, 9], [1, .95, .57, .57], [100, 100, 75, 40]]), TRIAL];
  cases.forEach((trial, i) => {
    const renamed = trial(); renamed.arms.forEach((a) => { a.nar_points = a.number_at_risk; delete a.number_at_risk; });
    const p = page(), q = page(), r = p.run(trial()), s = q.run(renamed);
    assert.equal(JSON.stringify(s.arms), JSON.stringify(r.arms), "case " + i);
    assert.equal(q.text("verdict-box"), p.text("verdict-box"), "case " + i);
    if (i < 2) assert.match(q.text("verdict-box"), /number at risk could not be matched/i);
  });
});

test("arms are told apart: a missing arm_id is numbered, a repeated one is refused, a shared label gets the arm_id", () => {
  // The first arm with the same (or no) arm_id was compared with every count: 0/0 posted, 0/12 at risk, no warning, exportable.
  const make = (change, field) => { const t = TRIAL(); t.arms.forEach((a, i) => {
    a.number_at_risk.push({ t: 22, n: i ? 0 : 28 }); if (field[i] === "nar_points") { a.nar_points = a.number_at_risk; delete a.number_at_risk; } change(a, i); }); return t; };
  const strip = (r) => JSON.stringify(Array.from(r.arms, (a) => a.ipd));
  for (const field of [["nar_points", "nar_points"], ["number_at_risk", "number_at_risk"], ["nar_points", "number_at_risk"]]) {
    const want = page().run(make(() => {}, field));
    const late = (r, i) => r.arms[i].ipd.filter((x) => x.time >= 22).length;
    assert.ok(late(want, 1) > 0 && late(want, 0) !== late(want, 1), "the arms must differ for this test to see a mix-up");
    for (const none of [undefined, null, "", " "]) {
      const p = page(), r = p.run(make((a) => { a.arm_id = none; a.label = none; }, field));
      assert.equal(strip(r), strip(want));
      assert.deepEqual(Array.from(r.arms, (a) => a.arm_id), ["arm 1", "arm 2"]);
      assert.equal(r.cautions.length, want.cautions.length);
      assert.match(p.text("verdict-box"), new RegExp(`Arm arm 2: the posted number at risk at time 22 is 0, and the reconstruction has ${late(r, 1)}`));
    }
    for (const ids of [["x", "x"], ["1", 1], ["x", " x"]]) {
      const p = page(); p.run(make((a, i) => { a.arm_id = ids[i]; }, field));
      assert.match(p.text("verdict-box"), /Not reconstructed: arm_id .* is given to 2 arms/);
      assert.equal(p.ctx.__almRegistryLast(), null);
    }
  }
  const one = page().run(make((a, i) => { a.arm_id = i ? undefined : "arm 2"; }, []));
  assert.equal(new Set(Array.from(one.arms, (a) => a.arm_id)).size, 2);
  const q = page(); q.run(make((a) => { a.label = "Drug"; }, []));
  assert.match(q.text("verdict-box"), /Arm Drug \(c\): the posted number at risk/);
});

test("an events total is compared with its own arm, whatever the arm_id fields hold", () => {
  // Different totals: arm B must have a conflict so a cross-arm lookup is observable.
  const make = (ids) => { const t = TRIAL(); t.arms.forEach((a, i) => { a.label = "AB"[i]; a.arm_id = ids[i]; a.total_events = [135, 200][i]; }); return t; };
  const total = (p, l) => (p.text("verdict-box").match(new RegExp(`Arm ${l}: the registry total is (\\d+) events; the reconstruction has (\\d+)`)) || []).slice(1).map(Number);
  for (const ids of [["a", "b"], [undefined, undefined], [null, "b"], ["", ""], ["arm 2", undefined]]) {
    const p = page(), ev = events(p.run(make(ids)));
    ["A", "B"].forEach((l, i) => assert.deepEqual(total(p, l), ev[i] === [135, 200][i] ? [] : [[135, 200][i], ev[i]], `${JSON.stringify(ids)} arm ${l}`));
    assert.notEqual(ev[1], 200, "arm B must miss its total for this test to see a mix-up");
  }
  const q = page(); q.run(make(["a", "a"]));
  assert.match(q.text("verdict-box"), /arm_id a is given to 2 arms/);
});

test("more at risk than were enrolled, and fractions of a patient, are refused on every row", () => {
  // N = 200 with 250 and 220 at risk gave exportable data with silver assurance; 200.4 was rounded to 200 without a word.
  const refused = (change, why) => { for (const key of ["number_at_risk", "nar_points"]) {
    const t = TRIAL(); t.arms.forEach((a) => { if (key === "nar_points") { a.nar_points = a.number_at_risk; delete a.number_at_risk; } }); change(t.arms[0], key);
    const p = page(); p.run(t);
    assert.match(p.text("verdict-box"), why); assert.match(p.text("verdict-box"), /^Not reconstructed/);
    assert.equal(p.ctx.__almRegistryLast(), null);
  } };
  refused((a, k) => { a[k] = [{ t: 6, n: 250 }, { t: 12, n: 220 }]; }, /at risk at time 6 is 250, but N is 200/);
  refused((a, k) => { a[k] = [{ t: 22, n: 250 }]; }, /at risk at time 22 is 250, but N is 200/);
  refused((a, k) => { a[k] = [{ t: 6, n: 200.4 }, { t: 12, n: 150 }]; }, /n must be a whole number, got 200.4/);
  refused((a, k) => { a[k] = [{ t: 6, n: 150.4 }]; }, /n must be a whole number, got 150.4/);
  refused((a, k) => { a[k].push({ t: 22, n: 1.5 }); }, /n must be a whole number, got 1.5/);
  refused((a) => { a.N = 200.5; }, /N must be a whole number, got 200.5/);
  refused((a) => { a.total_events = 90.5; }, /total_events must be a whole number, got 90.5/);
  refused((a) => { a.competing_events = 3.2; }, /competing_events must be a whole number, got 3.2/);
  refused((a) => { a.competing_events = -3; }, /competing_events is -3; it must be 0 or more/);
  refused((a, k) => { a[k].splice(3, 0, { t: 9, n: 120 }); }, /two different numbers at time 9/);
  refused((a, k) => { a[k].unshift({ t: -1, n: 200 }); }, /at-risk table has a time before 0/);
  const t = TRIAL(); t.arms.forEach((a) => { a.number_at_risk = a.number_at_risk.slice(1); a.number_at_risk[0].n = 200; });
  assert.doesNotMatch((() => { const p = page(); p.run(t); return p.text("verdict-box"); })(), /Not reconstructed/, "all N still at risk at the first row is possible");
});
