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
  vm.runInContext(read("shared/vendor/registry-ipd/engine.js"), ctx);
  const rec = ctx.RIPD.reconstruct;
  ctx.RIPD.reconstruct = (t, o) => rec(t, Object.assign({}, o, { bootstrap: 20 }));   // the envelope is not tested here
  vm.runInContext(read("registry-survival/index.html").match(/<script>([\s\S]*?)<\/script>/)[1], ctx);
  const unescape = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
  node("f-trial").value = "";
  return {
    run(x) { node("f-trial").value = JSON.stringify(x); return ctx.__almRegistryIpd.run(); },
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
  ["Tier B with an at-risk table", B, (t) => { t.arms.forEach((a) => { a.nar_points = [{ t: 0, n: 300 }, { t: 10, n: 280 }]; }); }, "warn", /Arm e: the number at risk was not used.*time 10, 280 posted, \d+ reconstructed.*Arm c: the number at risk was not used/],
  ["Tier B with a curve in one arm only", B, (t) => { t.arms[0].km_points = [{ t: 0, S: 1 }, { t: 6, S: .77 }, { t: 12, S: .59 }, { t: 18, S: .3 }]; }, "warn", /Arm e: the km_points were not used/],
  ["Tier B with a follow-up it does not reach", B, (t) => { t.arms[0].follow_up_max = 60; }, "warn", /follow_up_max is 60, but the reconstructed times end at/],
  ["Tier B without roles", B, (t) => { t.arms.forEach((a) => { delete a.role; }); t.arms.reverse(); }, "warn", /No arm has the role experimental: e was taken as such/],
  ["two different at-risk tables", A, (t) => { t.arms[0].nar_points = [{ t: 0, n: 200 }, { t: 3, n: 150 }]; }, "refuse", /nar_points/],
  ["two numbers for one time", A, (t) => { t.arms[0].number_at_risk.push({ t: 18, n: 5 }); }, "refuse", /time 18/],
  ["more at risk than patients", A, (t) => { t.arms[0].number_at_risk[2].n = 201; }, "refuse", /201/],
  ["at-risk time before 0", A, (t) => { t.arms[0].number_at_risk.push({ t: -1, n: 200 }); }, "refuse", /time before 0/],
  ["at-risk count that is not whole", A, (t) => { t.arms[0].number_at_risk[2].n = 140.5; }, "refuse", /140\.5/],
  ["survival above 1", A, (t) => { t.arms[0].km_points[1].S = 89.5; }, "refuse", /survival|km_points|S /i],
  ["survival that rises", A, (t) => { t.arms[0].km_points[3].S = .9; }, "warn", /Arm e: survival is more than 0\.01 from the posted value/],
  ["two survival values for one time", A, (t) => { t.arms[0].km_points.splice(4, 0, { t: 9, S: .3 }); }, "warn", /Arm e: survival is more than 0\.01 from the posted value/],
  ["curve point before time 0", A, (t) => { t.arms[0].km_points.unshift({ t: -2, S: 1 }); }, "warn", /km_points before time 0/],
  ["events not met", A, (t) => { t.arms[0].total_events = 150; t.arms[1].total_events = 128; }, "warn", /registry total is 150 events/],
  ["events for every arm, so the at-risk table is not read", A, (t) => { t.arms[0].total_events = 86; t.arms[1].total_events = 128; }, "warn", /The number at risk was not used/],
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
  ["Tier B that contradicts a posted median is refused with the numbers", B, (t) => { t.arms[0].median.value = 25; }, "refuse", /contradicts the posted numbers named below.*Arm e: the posted median is 25; the reconstruction has/],
  ["follow-up of 0", A, (t) => { t.arms[0].follow_up_max = 0; }, "refuse", /follow_up_max must be above 0/],
];

test("every input the page drops, changes or cannot meet is refused, or warned of on the page and on every CSV row", () => {
  const failed = [];
  for (const [name, base, change, what, words] of CASES) {
    const t = base(); change(t);
    const p = page();
    let r = null;
    try { r = p.run(t); } catch (e) { failed.push(`${name}: threw ${e.message}`); continue; }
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

test("a trial that is met everywhere carries no warning", () => {
  const p = page(), r = p.run(A());
  assert.equal(r.warnings.length, 0, p.text());
  assert.equal(p.csv().split("\n")[0], "arm_id,label,time,status");
});

test("identical at-risk rows are one row: both field names with the same table are accepted, and change nothing", () => {
  const plain = page().run(A()), t = A();
  t.arms.forEach((a) => { a.nar_points = a.number_at_risk.concat([{ t: 18, n: a.number_at_risk[6].n }]); });
  const p = page(), r = p.run(t);
  assert.ok(r && r.arms, p.text());
  assert.equal(JSON.stringify(r.arms.map((a) => a.ipd)), JSON.stringify(plain.arms.map((a) => a.ipd)));
  assert.equal(r.warnings.length, 0);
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

// 45 trials with posted numbers moved at random. For each exported file, this test recounts every posted number from the
// patients in the file; whatever is not met must be named with its posted value in the warning column.
test("recounted from the exported patients, every posted number is met or named", () => {
  let seed = 20261227;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = (a) => a[Math.floor(rnd() * a.length)];
  let files = 0, named = 0;
  const failed = [];
  for (let k = 0; k < 45 && failed.length < 5; k++) {
    const t = pick([A, A, B])();
    for (const a of t.arms) {
      if (rnd() < .4) a.total_events = 60 + Math.floor(rnd() * 120);
      if (rnd() < .4 && a.km_points.length) { const q = pick(a.km_points); q.S = Math.round(1000 * Math.min(1, q.S * (.7 + .5 * rnd()))) / 1000; }
      if (rnd() < .4 && a.number_at_risk) { const i = 1 + Math.floor(rnd() * 5), n = a.number_at_risk; n[i].n = n[i + 1].n + Math.floor(rnd() * (n[i - 1].n - n[i + 1].n + 1)); }
      if (rnd() < .4) (a.number_at_risk ||= []).push({ t: pick([19, 22]), n: Math.floor(rnd() * 13) });
      if (rnd() < .3) a.median = { value: Math.round(40 + rnd() * 200) / 10 };
      if (rnd() < .2) a.arm_id = t.arms.indexOf(a);
      if (rnd() < .2) delete a.follow_up_max;
    }
    if (t.hr && !t.arms.some((a) => a.arm_id === t.hr.favors_arm_id)) t.hr.favors_arm_id = t.arms[0].arm_id;
    const p = page();
    let r; try { r = p.run(JSON.parse(JSON.stringify(t))); } catch (e) { failed.push(`${k}: threw ${e.message}`); continue; }
    const csv = p.csv();
    if (csv === undefined) continue;
    files++;
    const rows = parse(csv), w = rows[0].indexOf("warning"), warning = w < 0 ? "" : rows[1][w];
    for (const a of t.arms) {
      const mine = rows.slice(1).filter((x) => x[0] === String(a.arm_id)).map((x) => ({ time: +x[2], event: x[3] === "1" }));
      if (mine.length !== a.N) { failed.push(`${k} ${a.arm_id}: ${mine.length} rows for ${a.N} patients`); continue; }
      const need = (words, about) => { named++; if (!words.test(warning)) failed.push(`${k} ${a.arm_id}: ${about} not named in: ${warning}`); };
      const who = `Arm ${a.label || a.arm_id}: `;
      const ev = mine.filter((x) => x.event).length;
      if (a.total_events != null && ev !== a.total_events) need(new RegExp(`${who}the registry total is ${a.total_events} events`), "events");
      for (const q of a.number_at_risk || []) {
        const at = mine.filter((x) => x.time >= q.t).length, after = mine.filter((x) => x.time > q.t).length;
        if (q.n > at + 1 || q.n < after - 1) need(new RegExp(`${who}[^.]*time ${q.t}( is|,) ${q.n}[ ,]`), `at risk ${q.t}/${q.n} (${after}-${at})`);
      }
      const step = [...new Set(mine.filter((x) => x.event).map((x) => x.time))].sort((x, y) => x - y);
      let S = 1; const curve = step.map((u) => (S *= 1 - mine.filter((x) => x.event && x.time === u).length / mine.filter((x) => x.time >= u).length));
      const surv = (time) => { const i = step.filter((u) => u <= time).length; return i ? curve[i - 1] : 1; };
      if ((a.km_points || []).some((q) => Math.abs(surv(q.t) - q.S) > .0101)) need(new RegExp(`${who}survival is more than`), "survival");
      if (a.median) {
        const cross = step.find((u) => surv(u) < .5 + 1e-8);   // half reached exactly counts, as in survfit
        if (cross === undefined || Math.abs(cross - a.median.value) / a.median.value > .08) need(new RegExp(`${who}the posted median is ${a.median.value};`), `median (${cross})`);
      }
    }
  }
  assert.deepEqual(failed, []);
  assert.ok(files > 20 && named > 40, `${files} files, ${named} numbers not met`);
});
