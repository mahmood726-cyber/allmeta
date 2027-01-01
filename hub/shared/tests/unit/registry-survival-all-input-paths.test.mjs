// registry-survival page: nothing typed may be dropped, changed or missed in silence. Every input below is either refused with
// its reason (and no file), or reconstructed with a warning that is both on the page and on every row of the exported CSV.
// The second test does not trust the page's list: it compares every posted number with the exported patients by itself.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

function page() {
  const nodes = {}, saved = [];
  const node = (id) => (nodes[id] ||= { value: "", innerHTML: "", style: {}, on: {}, addEventListener(k, f) { this.on[k] = f; }, click() {}, appendChild() {}, removeChild() {} });
  const ctx = { console, setTimeout() {}, Blob: function (p) { saved.push(String(p[0])); }, URL: { createObjectURL: () => "", revokeObjectURL() {} },
    document: { getElementById: node, createElement: () => node("a"), body: node("body") } };
  ctx.window = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("shared/survival-reconstruction.js"), ctx);
  const rec = ctx.RIPD.reconstruct;
  ctx.RIPD.reconstruct = (t, o) => rec(t, Object.assign({}, o, { bootstrap: 4 }));   // the envelope is not tested here
  vm.runInContext(read("registry-survival/index.html").match(/<script>([\s\S]*?)<\/script>/)[1], ctx);
  const unescape = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
  node("f-trial").value = "";
  return {
    run(x, edit = (y) => y) { node("f-trial").value = edit(JSON.stringify(x)); return ctx.__almRegistryIpd.run(); },
    text: () => unescape(node("verdict-box").innerHTML.replace(/<br>/g, " ").replace(/<[^>]+>/g, "")),
    csv() { saved.length = 0; node("btn-export").on.click(); return saved[0]; },
  };
}
function parse(text) {   // quoted CSV
  const rows = [[]]; let cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
    else if (c === '"') q = true;
    else if (c === ",") { rows.at(-1).push(cell); cell = ""; }
    else if (c === "\n") { rows.at(-1).push(cell); cell = ""; rows.push([]); }
    else cell += c;
  }
  if (cell || rows.at(-1).length) rows.at(-1).push(cell); else rows.pop();
  return rows;
}

const T = [0, 3, 6, 9, 12, 15, 18];
const armA = (id, role, fu, S, n) => ({ arm_id: id, label: id, role, N: 200, follow_up_max: fu,
  km_points: T.map((t, i) => ({ t, S: S[i] })), number_at_risk: T.map((t, i) => ({ t, n: n[i] })) });
const A = () => ({ nct_id: "R-SIM", time_unit: "months", arms: [
  armA("e", "experimental", 23.87, [1, .895, .791, .646, .585, .54, .455], [200, 179, 141, 95, 70, 48, 28]),
  armA("c", "comparator", 23.9, [1, .785, .586, .45, .345, .244, .215], [200, 157, 101, 61, 36, 19, 12])] });
// The page's own Tier B example (medians and an HR, no curve), with the labels e and c.
const B = () => ({ nct_id: "EXAMPLE-B", time_unit: "months", hr: { value: 0.625, ci_low: 0.5, ci_high: 0.78, favors_arm_id: "OG000" }, arms: [
  { arm_id: "OG000", label: "e", role: "experimental", N: 300, total_events: 165, follow_up_max: 30, median: { value: 16, ci_low: 13, ci_high: 20.5 }, km_points: [], nar_points: [] },
  { arm_id: "OG001", label: "c", role: "comparator", N: 300, total_events: 200, follow_up_max: 30, median: { value: 10, ci_low: 8.5, ci_high: 11.8 }, km_points: [], nar_points: [] }] });

// name, base trial, change, and "warn" or "refuse" with the words to find
const CASES = [
  ["numeric arm_id 0 is kept, and its count after the curve is compared", A, (t) => { t.arms[0].arm_id = 0; delete t.arms[0].label; t.arms[0].number_at_risk.push({ t: 23, n: 2 }); }, "warn", /Arm 0: the posted number at risk at time 23 is 2,/],
  ["missing arm_id", A, (t) => { delete t.arms[1].arm_id; }, "warn", /No arm_id was given for arm 2/],
  ["repeated arm_id", A, (t) => { t.arms[1].arm_id = "e"; }, "refuse", /arm_id e is given to 2 arms/],
  ["repeated arm_id, once as number and once as text", A, (t) => { t.arms[0].arm_id = 1; t.arms[1].arm_id = "1"; }, "refuse", /arm_id 1 is given to 2 arms/],
  ["shared label", A, (t) => { t.arms.forEach((a) => { a.label = "Drug"; }); }, "warn", /Arms share a name/],
  ["label that collides with a made one", A, (t) => { t.arms.push(JSON.parse(JSON.stringify(t.arms[1]))); t.arms.forEach((a, i) => { a.arm_id = "abc"[i]; a.label = ["Drug", "Drug", "Drug (a)"][i]; }); }, "warn", /Arms share a name/],
  ["count after the curve", A, (t) => { t.arms[0].number_at_risk.push({ t: 23, n: 2 }); }, "warn", /number at risk at time 23 is 2,/],
  ["Tier B with an at-risk table", B, (t) => { t.arms.forEach((a) => { a.nar_points = [{ t: 0, n: 300 }, { t: 10, n: 280 }]; }); }, "warn", /Arm e: the number at risk was not used.*number at risk not met at \d of 2 times, most at time 10, 280 posted, \d+ reconstructed.*Arm c: the number at risk was not used/],
  ["Tier B with a curve in one arm only", B, (t) => { t.arms[0].km_points = [{ t: 0, S: 1 }, { t: 6, S: .77 }, { t: 12, S: .59 }, { t: 18, S: .3 }]; }, "warn", /Arm e: the km_points were not used/],
  ["Tier B with a follow-up it does not reach", B, (t) => { t.arms[0].follow_up_max = 60; }, "warn", /follow_up_max is 60, but the reconstructed times end at/],
  ["Tier B without roles", B, (t) => { t.arms.forEach((a) => { delete a.role; }); t.arms.reverse(); }, "warn", /No arm has the role experimental: e was taken as such/],
  ["two different at-risk tables", A, (t) => { t.arms[0].nar_points = [{ t: 0, n: 200 }, { t: 3, n: 150 }]; }, "refuse", /nar_points/],
  ["two numbers for one time", A, (t) => { t.arms[0].number_at_risk.push({ t: 18, n: 5 }); }, "refuse", /time 18/],
  ["more at risk than patients", A, (t) => { t.arms[0].number_at_risk[2].n = 201; }, "refuse", /201/],
  ["at-risk time before 0", A, (t) => { t.arms[0].number_at_risk.push({ t: -1, n: 200 }); }, "refuse", /time before 0/],
  ["at-risk count that is not whole", A, (t) => { t.arms[0].number_at_risk[2].n = 140.5; }, "refuse", /140\.5/],
  ["survival above 1", A, (t) => { t.arms[0].km_points[1].S = 89.5; }, "refuse", /survival|km_points|S /i],
  ["survival that rises", A, (t) => { t.arms[0].km_points[3].S = .9; }, "warn", /Arm e: survival not met at \d of \d points, most at time/],
  ["two survival values for one time", A, (t) => { t.arms[0].km_points.splice(4, 0, { t: 9, S: .3 }); }, "warn", /Arm e: survival not met at \d of \d points, most at time/],
  ["curve point before time 0", A, (t) => { t.arms[0].km_points.unshift({ t: -2, S: 1 }); }, "warn", /km_points before time 0/],
  ["events not met", A, (t) => { t.arms[0].total_events = 200; t.arms[1].total_events = 128; }, "warn", /registry total is 200 events/],
  ["events for every arm, curve and table constraints checked first", A, (t) => { t.arms[0].total_events = 86; t.arms[1].total_events = 128; }, "warn", /Curve kept within.*number-at-risk table kept.*difference/],
  ["more events than patients", A, (t) => { t.arms[0].total_events = 201; }, "refuse", /201/],
  ["events that are not whole", A, (t) => { t.arms[0].total_events = 86.5; }, "refuse", /86\.5/],
  ["competing events", A, (t) => { t.arms.forEach((a) => { a.competing_events = 20; }); }, "warn", /times of the (\d+ )?competing events are not posted/],
  ["competing events in one arm only", A, (t) => { t.arms[0].competing_events = 20; }, "warn", /competing_events is not given for c and was taken as 0/],
  ["competing events that do not fit", A, (t) => { t.arms[0].competing_events = 199; }, "warn", /competing/],
  ["negative competing events", A, (t) => { t.arms[0].competing_events = -1; }, "refuse", /-1/],
  ["median not met", A, (t) => { t.arms[0].median = { value: 9 }; }, "warn", /posted median is 9; the reconstruction has/],
  ["median not reached", A, (t) => { t.arms[0].km_points.forEach((p, i) => { p.S = 1 - .01 * i; }); delete t.arms[0].number_at_risk; t.arms[0].median = { value: 9 }; }, "warn", /posted median is 9; the reconstruction does not reach/],
  ["median as a bare number", A, (t) => { t.arms[0].median = 16; }, "refuse", /median must be written as/],
  ["median of 0", B, (t) => { t.arms[0].median.value = 0; }, "refuse", /median must be above 0/],
  ["HR not met", A, (t) => { t.hr = { value: 0.2, favors_arm_id: "e" }; }, "warn", /posted HR is 0\.2; the reconstruction gives/],
  ["HR without a favoured arm", A, (t) => { t.hr = { value: 0.55 }; }, "warn", /names no favoured arm/],
  ["HR without roles", A, (t) => { t.hr = { value: 0.55, favors_arm_id: "e" }; t.arms.forEach((a) => { delete a.role; }); }, "warn", /HR \(0\.55\) was not compared/],
  ["HR as a bare number", A, (t) => { t.hr = 0.55; }, "refuse", /hr must be written as/],
  ["HR typed as text", B, (t) => { t.hr.value = "0.625"; }, "refuse", /hr value must be a number/],
  ["HR under another name", A, (t) => { t.hr = { hazard: 0.55 }; }, "warn", /Not read in hr: hazard\. hr has no value, so it was not used\./],
  ["median without a value", A, (t) => { t.arms[0].median = { ci_low: 9 }; }, "warn", /arm e median has no value, so it was not used/],
  ["HR inside an arm", A, (t) => { t.arms[0].hr = { value: 0.55 }; }, "warn", /Not read in arm e: hr \(the hr belongs to the trial/],
  ["misspelt field", A, (t) => { t.arms[0].total_event = 86; t.hazard = 1; }, "warn", /Not read in the trial: hazard\..*Not read in arm e: total_event\./],
  ["unknown role", A, (t) => { t.arms[1].role = "control"; }, "warn", /the role "control" is not read/],
  ["two experimental arms", A, (t) => { t.arms[1].role = "experimental"; }, "warn", /2 arms have the role experimental/],
  ["Tier B that contradicts a posted median is refused with the numbers", B, (t) => { t.arms[0].median = { value: 25 }; }, "refuse", /contradicts the posted numbers named below.*Arm e: the posted median is 25; the reconstruction has/],
  ["last count that is met neither at nor after its time", A, (t) => { delete t.arms[0].follow_up_max; t.arms[0].number_at_risk[6].n = 40; }, "warn", /Arm e: number at risk not met at \d of 7 times, most at time 18, 40 posted/],
  ["counts met only just after their time", A, () => {}, "warn", /R's survfit counts at the time: for arm c at time 6 it shows 157 where 101 is posted/],
  ["HR interval the wrong way round", A, (t) => { t.hr = { value: .55, ci_low: .7, ci_high: .4 }; }, "refuse", /wrong way round/],
  ["negative HR limit", A, (t) => { t.hr = { value: .55, ci_low: -.7, ci_high: .9 }; }, "refuse", /ci_low must be above 0/],
  ["negative median limit", A, (t) => { t.arms[0].median = { value: 16, ci_low: -3, ci_high: 20 }; }, "refuse", /ci_low must be above 0/],
  ["median outside its interval", A, (t) => { t.arms[0].median = { value: 16, ci_low: 17, ci_high: 20 }; }, "refuse", /outside its own interval/],
  ["ci_percent as text", A, (t) => { t.hr = { value: .55, ci_percent: "95" }; }, "refuse", /ci_percent must be a number/],
  ["interval, p value and method that are not used", A, (t) => { t.hr = { value: .55, ci_low: .4, ci_high: .7, p_value: .001, ci_percent: 99, method: "Log Rank", favors_arm_id: "e" }; t.arms[1].median = { value: 9, ci_low: 7 }; }, "warn", /not used or compared: HR ci_low and ci_high; HR ci_percent; HR p_value; HR method "Log Rank" \(the reconstruction has the two arms only: no strata, covariates or other terms\); median of c ci_low\./],
  ["90% interval in Tier B", B, (t) => { t.hr.ci_percent = 90; }, "warn", /The bootstrap reads every interval as a 95% interval/],
  ["stratified HR", A, (t) => { t.hr = { value: 0.3, method: "stratified Cox", favors_arm_id: "e" }; }, "warn", /HR method "stratified Cox" \(the reconstruction has the two arms only: no strata/],
  ["stratified HR that is met, with its ties method", A, (t) => { t.hr = { value: 0.62, method: "Cox stratified by region, Efron ties", favors_arm_id: "e" }; }, "warn", /HR method "Cox stratified by region, Efron ties" \(the reconstruction has the two arms only/],
  ["adjusted HR in Tier B", B, (t) => { t.hr.method = "Cox model adjusted for age (Breslow)"; }, "warn", /HR method "Cox model adjusted for age \(Breslow\)" \(the reconstruction has the two arms only/],
  ["stratified HR is not compared, whatever its number", A, (t) => { t.hr = { value: 0.687, method: "Stratified Cox, Breslow ties", favors_arm_id: "e" }; }, "warn", /The posted HR \(0\.687, method "Stratified Cox, Breslow ties"\) was not compared with the reconstruction: its method says more than a Cox model of the two arms/],
  ["ties method that is denied", A, (t) => { t.hr = { value: 0.303, method: "Cox exact (not Efron)", favors_arm_id: "e" }; }, "warn", /was not compared with the reconstruction: the text does not say clearly how ties were handled/],
  ["two ties methods", A, (t) => { t.hr = { value: 0.303, method: "Cox, Efron or Breslow", favors_arm_id: "e" }; }, "warn", /was not compared with the reconstruction: the text does not say clearly how ties were handled/],
  ["HR with exact ties", A, (t) => { t.hr = { value: 0.303, method: "Cox exact ties", favors_arm_id: "e" }; }, "warn", /The posted HR \(0\.303, method "Cox exact ties"\) was not compared with the reconstruction/],
  ["median interval from 0 in Tier B", B, (t) => { t.arms[1].median.ci_low = 0; }, "warn", /The median interval of c starts at 0, so the bootstrap takes its width from the upper limit alone/],
  ["HR interval from 0", A, (t) => { t.hr = { value: .55, ci_low: 0, ci_high: .9 }; }, "refuse", /ci_low must be above 0, got 0/],
  ["unread field in a table row", A, (t) => { t.arms[0].km_points[1].se = .02; t.arms[0].number_at_risk[1].events = 3; }, "warn", /Not read in arm e: km_points se, number_at_risk events\./],
  ["field that starts with an underscore", A, (t) => { t.arms[0]._total = 86; }, "warn", /Not read in arm e: _total\./],
  ["key given twice", A, null, "refuse", /"N" is given twice/, (x) => x.replace('"N":200', '"N":300,"N":200')],
  ["key given twice, with many spaces before the colon", A, null, "refuse", /"N" is given twice/, (x) => x.replace('"N":200', '"N":300,"N"' + " ".repeat(400) + ":200")],
  ["empty key given twice", A, null, "refuse", /"" is given twice/, (x) => x.replace('"N":200', '"":1,"":2,"N":200')],
  ["follow-up after the last time in the file, with a curve", A, (t) => { t.arms[0].follow_up_max = 60; delete t.arms[0].number_at_risk; delete t.arms[1].number_at_risk; }, "warn", /Arm e: follow_up_max is 60, but the reconstructed times end at/],
  ["follow-up of 0", A, (t) => { t.arms[0].follow_up_max = 0; }, "refuse", /follow_up_max must be above 0/],
];

test("every input the page drops, changes or cannot meet is refused, or warned of on the page and on every CSV row", () => {
  const failed = [];
  for (const [name, base, change, what, words, edit] of CASES) {
    const t = base(); if (change) change(t);
    const p = page();
    let r = null;
    try { r = p.run(t, edit); } catch (e) { failed.push(`${name}: threw ${e.message}`); continue; }
    const text = p.text(), csv = p.csv();
    if (what === "refuse") {
      if (csv !== undefined) failed.push(`${name}: a file was exported`);
      if (!words.test(text)) failed.push(`${name}: the reason is not on the page: ${text.slice(0, 200)}`);
      continue;
    }
    if (!words.test(text)) failed.push(`${name}: no warning on the page: ${text.slice(0, 600)}`);
    if (csv === undefined) { failed.push(`${name}: no file: ${text.slice(0, 300)}`); continue; }
    const rows = parse(csv), col = rows[0].indexOf("warning");
    if (col < 0) { failed.push(`${name}: no warning column`); continue; }
    if (!rows.slice(1).every((x) => words.test(x[col]))) failed.push(`${name}: the warning is not on every row: ${rows[1][col].slice(0, 300)}`);
    for (const w of r.warnings) if (!text.includes(w) || !rows[1][col].includes(w)) failed.push(`${name}: only in one place: ${w}`);
  }
  assert.deepEqual(failed, []);
});

// Curves without an at-risk table: nothing is left unmet, unused or unread.
const plain = () => { const t = A(); t.arms.forEach((a) => { delete a.number_at_risk; delete a.follow_up_max; }); return t; };
test("a trial that is met everywhere carries no warning", () => {
  const p = page(), r = p.run(plain());
  assert.equal(r.warnings.length, 0, p.text());
  assert.equal(p.csv().split("\n")[0], "arm_id,label,time,status");
});

test("identical at-risk rows are one row: both field names with the same table are accepted, and change nothing", () => {
  const first = page().run(A()), plainWarnings = first.warnings, t = A();
  t.arms.forEach((a) => { a.nar_points = a.number_at_risk.concat([{ t: 18, n: a.number_at_risk[6].n }]); });
  const p = page(), r = p.run(t);
  assert.ok(r && r.arms, p.text());
  assert.equal(JSON.stringify(r.arms.map((a) => a.ipd)), JSON.stringify(first.arms.map((a) => a.ipd)));
  assert.deepEqual(Array.from(r.warnings), Array.from(plainWarnings));
});

test("a median interval that starts at 0 is read, not refused", () => {
  const t = plain(); t.arms[1].median = { value: 9, ci_low: 0, ci_high: 12 };
  const p = page(), r = p.run(t);
  assert.ok(r && r.arms, p.text());
  assert.match(p.text(), /not used or compared: median of c ci_low and ci_high\./);
});

test("a method text that names nothing beyond the two arms is not listed as unused", () => {
  for (const method of ["Cox", "Cox proportional hazards model", "Unstratified Cox regression, Efron's method for ties", "Cox PH (Breslow)", "unadjusted Cox model with Efron ties"]) {
    const t = plain(); t.hr = { value: .55, method, favors_arm_id: "e" };
    const p = page(); p.run(t);
    assert.doesNotMatch(p.text(), /HR method/, method);
  }
});

// 300 patients with one event left at the end: 1/300 is posted as 0.003. The posted figure is right, only rounded.
test("a survival that is only rounded is not named", () => {
  const N = 300, times = [0, 3, 6, 9, 12], left = [300, 200, 90, 20, 1];
  for (const digits of [2, 3]) {
    const t = { nct_id: "R-ROUND", time_unit: "months", arms: [armA("e", "experimental", 12, [], []), armA("c", "comparator", 12, [], [])].map((a) => ({ arm_id: a.arm_id, label: a.label, role: a.role, N,
      km_points: times.map((x, i) => ({ t: x, S: +(left[i] / N).toFixed(digits) })) })) };
    const p = page(), r = p.run(t);
    assert.ok(r && r.arms, p.text());
    assert.doesNotMatch(p.text(), /survival not met/, `${digits} digits`);
  }
});

// 43 patients: S 0.488 after 22 events. Posted as 0.500 it is not met; posted as 0.50 the rounding could hide the gap.
test("the reporting step is read from the digits as typed, trailing zeros included", () => {
  const t = plain(); t.arms.forEach((a) => { a.N = 43; a.km_points = [{ t: 0, S: 1 }, { t: 6, S: .5 }, { t: 12, S: .5 }, { t: 18, S: .5 }]; });
  for (const [typed, named] of [["0.500", true], ["0.50", false], ["0.5", false], ["5.0e-1", false], ["5.00e-1", true], ["500e-3", true]]) {
    const p = page(); p.run(t, (x) => x.replaceAll('"S":0.5', `"S":${typed}`));
    const S = survivalAt(survival(parse(p.csv()).slice(1).filter((x) => x[0] === "e").map((x) => ({ time: +x[2], event: x[3] === "1" }))), 6);
    assert.ok(Math.abs(S - .5) > .0105 && Math.abs(S - .5) < .015, `S ${S}`);
    assert.equal(/Arm e: survival not met/.test(p.text()), named, `${typed}: ${p.text()}`);
  }
});

// Names in the file and on the page tell the arms apart, whatever was typed.
test("no two arms are shown under one name", () => {
  for (const labels of [["Drug", "Drug", "Drug (a)"], ["x", "", "x"], ["b", "", "Drug"], ["", "", ""], ["1. Drug", "Drug", "Drug"]]) {
    const t = A(); t.arms.push(JSON.parse(JSON.stringify(t.arms[1])));
    t.arms.forEach((a, i) => { a.arm_id = "abc"[i]; a.label = labels[i]; });
    const r = page().run(t), shown = r.arms.map((a) => a.label || a.arm_id);
    assert.equal(new Set(shown).size, 3, shown.join(" | "));
  }
});

// ---- An independent recount. Nothing below uses the page's or the engine's functions, and the limits are written out again.
const byTime = (rows) => [...new Set(rows.map((x) => x.time))].sort((a, b) => a - b);
function survival(rows) {   // product limit at each event time
  let S = 1; const out = [];
  for (const t of byTime(rows.filter((x) => x.event))) { S *= 1 - rows.filter((x) => x.event && x.time === t).length / rows.filter((x) => x.time >= t).length; out.push([t, S]); }
  return out;
}
const survivalAt = (curve, t) => curve.reduce((S, [u, v]) => (u <= t ? v : S), 1);
function median(curve) {     // survfit: first time below 0.5; on a plateau at 0.5, the midpoint to the next drop
  const k = curve.findIndex(([, S]) => S < 0.5 + 1.5e-8);
  if (k < 0) return null;
  return Math.abs(curve[k][1] - 0.5) < 1.5e-8 && curve[k + 1] ? (curve[k][0] + curve[k + 1][0]) / 2 : curve[k][0];
}
function cox(one, zero, ties) {   // score equation solved by bisection
  const times = byTime([...one, ...zero].filter((x) => x.event));
  const at = times.map((t) => ({ n1: one.filter((x) => x.time >= t).length, n0: zero.filter((x) => x.time >= t).length,
    d1: one.filter((x) => x.event && x.time === t).length, d0: zero.filter((x) => x.event && x.time === t).length }));
  const score = (b) => at.reduce((U, q) => { let sum = q.d1; const d = q.d1 + q.d0;
    for (let l = 0; l < d; l++) { const f = ties === "Efron" ? l / d : 0, a = (q.n1 - f * q.d1) * Math.exp(b); sum -= a / (a + q.n0 - f * q.d0); } return U + sum; }, 0);
  let lo = -12, hi = 12;
  if (score(lo) <= 0 || score(hi) >= 0) return null;
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (score(m) > 0) lo = m; else hi = m; }
  return Math.exp((lo + hi) / 2);
}

test("the recount itself agrees with R on the 6-MP leukaemia trial", () => {
  // Freireich 1963 / Gehan 1965. survival::coxph: 1.572 (Efron), 1.509 (Breslow); survfit medians 23 and 8 weeks.
  const pt = (list) => list.map((v) => ({ time: Math.abs(v), event: v > 0 }));   // negative = censored
  const mp = pt([6, 6, 6, -6, 7, -9, 10, -10, -11, 13, 16, -17, -19, -20, 22, 23, -25, -32, -32, -34, -35]);
  const placebo = pt([1, 1, 2, 2, 3, 4, 4, 5, 5, 8, 8, 8, 8, 11, 11, 12, 12, 15, 17, 22, 23]);
  assert.equal(Math.log(cox(placebo, mp, "Efron")).toFixed(3), "1.572");
  assert.equal(Math.log(cox(placebo, mp, "Breslow")).toFixed(3), "1.509");
  assert.equal(median(survival(mp)), 23); assert.equal(median(survival(placebo)), 8);
});

// Compare every posted number of trial t with the patients in the file. Returns [warned wrongly, missed, numbers named].
// What must be compared is written out for each method text the test uses; digits is the number of decimals of the posted curve.
const TIES = { "Cox": ["Efron", "Breslow"], "Cox, Efron ties": ["Efron"], "Cox, Breslow ties": ["Breslow"], "Cox, exact ties": [] };
function recount(t, csv, digits) {
  const rows = parse(csv), w = rows[0].indexOf("warning"), warning = w < 0 ? "" : rows[1][w];
  const wrong = []; let named = 0;
  const say = (isMet, words, about) => { const said = words.test(warning); if (!isMet) named++; if (said === isMet) wrong.push(`${about}: ${isMet ? "met, but named" : "not met, not named"} in: ${warning}`); };
  const near = (got, posted, absolute, relative) => Math.abs(got - posted) <= absolute + 1e-9 && Math.abs(got - posted) <= relative * Math.abs(posted) + 1e-9;
  const step = { 2: .005, 3: .0005 }[digits];
  const people = (a) => rows.slice(1).filter((x) => x[0] === String(a.arm_id)).map((x) => ({ time: +x[2], event: x[3] === "1" }));
  const num = (x) => String(x).replace(/\./g, "\\.");
  for (const a of t.arms) {
    const mine = people(a), who = `Arm ${a.label || a.arm_id}: `, id = a.arm_id;
    if (mine.length !== a.N) { wrong.push(`${id}: ${mine.length} rows for ${a.N} patients`); continue; }
    const events = mine.filter((x) => x.event).length;
    if (a.total_events != null) say(events === a.total_events, new RegExp(`${who}the registry total is ${a.total_events} events; the reconstruction has ${events} `), `${id} events`);
    const table = a.number_at_risk || a.nar_points || [], end = Math.max(...(a.km_points || []).map((q) => q.t));
    for (const q of table) {
      const at = mine.filter((x) => x.time >= q.t).length, after = mine.filter((x) => x.time > q.t).length;
      if (a.km_points.length && q.t > end) say(at === q.n, new RegExp(`${who}the posted number at risk at time ${num(q.t)} is ${q.n}, and the reconstruction has ${at}\\.`), `${id} late ${q.t}`);
      else say(near(at, q.n, 1, .05) || near(after, q.n, 1, .05), new RegExp(`${who}number at risk not met [^.]*time ${num(q.t)}, ${q.n} posted, (${at}|${after}) reconstructed`), `${id} at risk ${q.t}/${q.n} (${at}, ${after})`);
    }
    const curve = survival(mine);
    if (a.km_points.length) {
      const off = a.km_points.filter((q) => { const gap = Math.max(0, Math.abs(survivalAt(curve, q.t) - q.S) - step); return !near(q.S + gap, q.S, .01, .1); }).length;
      say(off === 0, new RegExp(`${who}survival not met at ${off || "\\d+"} of ${a.km_points.length} points`), `${id} survival`);
    }
    if (a.median) { const m = median(curve); say(m !== null && near(m, a.median.value, 1, .05), new RegExp(`${who}the posted median is ${num(a.median.value)}; the reconstruction ${m === null ? "does not reach" : "has " + num(m.toFixed(2))}`), `${id} median`); }
    if (a.follow_up_max != null) { const last = Math.max(...mine.map((x) => x.time)); say(near(last, a.follow_up_max, Infinity, .01), new RegExp(`${who}follow_up_max is ${num(a.follow_up_max)}, but the reconstructed times end at ${num(last.toFixed(2))}`), `${id} follow-up`); }
  }
  if (t.hr) {
    const [one, zero] = ["experimental", "comparator"].map((role) => people(t.arms.find((a) => a.role === role)));
    const ties = TIES[t.hr.method], got = ties.map((k) => cox(one, zero, k));
    if (!ties.length) say(false, /was not compared with the reconstruction/, "HR, exact ties");
    else say(got.some((h) => h !== null && near(h, t.hr.value, .05, .05)), new RegExp(`The posted HR is ${num(t.hr.value)}; the reconstruction gives ${got[0] === null ? "no estimate" : num(got[0].toFixed(3)) + " \\(" + ties[0]}`), `HR (${got})`);
  }
  return { wrong, named };
}

test("the posted ties method decides the HR it is compared with", () => {
  // A curve posted at a few times gives many ties, and the two methods differ. Each posted HR is the reconstruction's own.
  const first = page(); first.run(A());
  const rows = parse(first.csv()).slice(1), arm = (id) => rows.filter((x) => x[0] === id).map((x) => ({ time: +x[2], event: x[3] === "1" }));
  const own = { Efron: cox(arm("e"), arm("c"), "Efron"), Breslow: cox(arm("e"), arm("c"), "Breslow") };
  assert.ok(Math.abs(own.Efron / own.Breslow - 1) > .05, JSON.stringify(own));
  for (const posted of ["Efron", "Breslow"]) for (const method of ["Efron", "Breslow", undefined]) {
    const t = A(); t.hr = { value: +own[posted].toFixed(3), favors_arm_id: "e", method: method && `Cox, ${method} ties` };
    const p = page(); p.run(t);
    assert.equal(/The posted HR is/.test(p.text()), method !== undefined && method !== posted, `${posted} posted, method ${method}: ${p.text()}`);
  }
});

test("a method text that denies something other than the ties method still names it", () => {
  const first = page(); first.run(A());
  const rows = parse(first.csv()).slice(1), arm = (id) => rows.filter((x) => x[0] === id).map((x) => ({ time: +x[2], event: x[3] === "1" }));
  const text = (value, method) => { const t = A(); t.hr = { value, favors_arm_id: "e", method }; const p = page(); p.run(t); return p.text(); };
  const UNCLEAR = /was not compared with the reconstruction: the text does not say clearly how ties were handled/;
  for (const ties of ["Efron", "Breslow"]) {
    const right = +cox(arm("e"), arm("c"), ties).toFixed(3);
    for (const method of [`Cox regression, non-stratified, unadjusted, ${ties} ties`, `Cox, non-adjusted, ${ties}`, `non-stratified ${ties}`, `${ties} ties, non-stratified`]) {
      const good = text(right, method), wrong = text(.1, method);
      assert.doesNotMatch(good, UNCLEAR, method); assert.doesNotMatch(good, /The posted HR is/, method);
      assert.match(wrong, /The posted HR is 0\.1; the reconstruction gives/, method);
    }
    // these name strata or covariates, so another rule leaves the HR out; it must not be put down to the ties
    for (const method of [`Cox model, not stratified, ${ties} ties`, `Cox without covariates, ${ties}`, `Cox (${ties} ties, no covariates)`, `${ties} ties; not adjusted for baseline`, `no strata; ${ties}'s method`,
      `Cox ${ties} without strata`, `Cox ${ties} ties not adjusted`]) assert.doesNotMatch(text(right, method), UNCLEAR, method);
    for (const method of [`not ${ties}`, `Cox, non-${ties}`, `Cox, no ${ties} ties`, `Cox, not using the ${ties} method`, `Cox without ${ties}`, `Cox, ${ties} was not used`, `Cox (not ${ties})`, `Cox, non-stratified, not ${ties}`,
      `rather than ${ties}`, `didn't use ${ties}`, `not stated whether ${ties}`, `instead of ${ties}'s`, `${ties} ties not used`])
      assert.match(text(right, method), UNCLEAR, method);
  }
});

test("recounted from the exported patients, a posted number is named exactly when it is not met", () => {
  let seed = 20261227;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = (a) => a[Math.floor(rnd() * a.length)];
  let files = 0, named = 0;
  const failed = [];
  for (let k = 0; k < 45 && failed.length < 5; k++) {
    const t = pick([A, A, B])(), digits = pick([2, 3]);
    for (const a of t.arms) {
      if (rnd() < .4) a.total_events = 60 + Math.floor(rnd() * 120);
      if (rnd() < .4 && a.km_points.length) { const q = pick(a.km_points); q.S = Math.round(1000 * Math.min(1, q.S * (.7 + .5 * rnd()))) / 1000; }
      if (rnd() < .4 && a.number_at_risk) { const i = 1 + Math.floor(rnd() * 6), n = a.number_at_risk, low = n[i + 1] ? n[i + 1].n : 12; n[i].n = low + Math.floor(rnd() * (n[i - 1].n - low + 1)); }
      if (rnd() < .4) (a.number_at_risk ||= []).push({ t: pick([19, 22]), n: Math.floor(rnd() * 13) });
      if (rnd() < .3) a.median = { value: Math.round(40 + rnd() * 200) / 10 };
      if (rnd() < .2) a.arm_id = t.arms.indexOf(a);
      const fu = rnd(); if (fu < .2) delete a.follow_up_max; else if (fu < .4) a.follow_up_max = 60;
      if (a.nar_points && !a.nar_points.length) delete a.nar_points;
    }
    if (!t.hr && rnd() < .6) t.hr = { value: pick([.4, .5, .55, .6, .8]), method: pick(["Cox", "Cox, Efron ties", "Cox, Breslow ties", "Cox, exact ties"]) };
    else if (t.hr) t.hr.method = "Cox";
    for (const a of t.arms) for (const q of a.km_points) q.S = +q.S.toFixed(digits);
    if (t.hr) t.hr.favors_arm_id = t.arms[0].arm_id;
    const p = page();
    try { p.run(JSON.parse(JSON.stringify(t))); } catch (e) { failed.push(`${k}: threw ${e.message}`); continue; }
    const csv = p.csv();
    if (csv === undefined) continue;
    files++;
    const c = recount(t, csv, digits); named += c.named;
    if (c.wrong.length) failed.push(`${k}: ${c.wrong[0]}`);
  }
  assert.deepEqual(failed, []);
  assert.ok(files > 20 && named > 60, `${files} files, ${named} numbers not met`);
});
