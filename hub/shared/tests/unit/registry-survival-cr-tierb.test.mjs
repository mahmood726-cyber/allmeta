// registry-survival page, three input faults (runs the page's own inline script on a minimal document):
//  1. Competing risks: the engine relabels `competing_events` of the CENSORED pseudo-IPD rows as the competing
//     cause and silently stops when it runs out (min(comp, censored)). A posted count larger than that was cut
//     with no message, understating the competing-cause CIF. The page must say how many were coded.
//  2. Tier B (median + HR) models exactly two arms. With 1 or 3 arms the page showed a raw engine error
//     ("Cannot read properties of undefined ..."). It must refuse with a clear message.
//  3. The competing-risks CSV wrote competing events as status 0, the same code as censored, without saying so.
//     The status column is kept as it was; a `cause` column (0 censored, 1 event, 2 competing) is added.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

function page() {
  const nodes = {}, toasts = [], saved = [];
  const node = (id) => (nodes[id] ||= { value: "", innerHTML: "", style: {}, on: {}, addEventListener(k, f) { this.on[k] = f; },
    click() {}, appendChild() {}, removeChild() {} });
  const ctx = { console, setTimeout() {}, Toast: { show: (m) => toasts.push(m) },
    Blob: function (parts) { saved.push(String(parts[0])); }, URL: { createObjectURL: () => "blob:x", revokeObjectURL() {} },
    document: { getElementById: node, createElement: () => node("new-a"), body: node("body") } };
  ctx.window = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("shared/vendor/registry-ipd/engine.js"), ctx);
  // Tier B bootstraps 200 Cox fits per run; 2 is enough to exercise the page path here.
  const rec = ctx.RIPD.reconstruct;
  ctx.RIPD.reconstruct = (t, o) => rec(t, Object.assign({}, o, { bootstrap: 2 }));
  const html = read("registry-survival/index.html");
  vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], ctx);
  return {
    nodes, toasts, saved,
    run(x) { node("f-trial").value = JSON.stringify(x); return ctx.__almRegistryIpd.run(); },
    text: (id) => node(id).innerHTML.replace(/<[^>]+>/g, ""),
  };
}

// The page's own competing-risks example (Tier A, 200 per arm).
const KM = { e: [1, .905, .81, .69, .59, .505], c: [1, .86, .71, .55, .43, .33] };
const crArm = (id, role, ev, comp) => ({ arm_id: id, label: id === "e" ? "Drug" : "Placebo", role, N: 200, total_events: ev,
  competing_events: comp, follow_up_max: 24, km_points: [0, 4, 8, 12, 16, 20].map((t, i) => ({ t, S: KM[id][i] })) });
const CR = (ce, cc) => ({ nct_id: "CR", time_unit: "months", arms: [crArm("e", "experimental", 131, ce), crArm("c", "comparator", 150, cc)] });

const TB_ARM = (id, role, med, ev) => ({ arm_id: id, label: id, role, N: 300, total_events: ev, follow_up_max: 30,
  median: { value: med, ci_low: med * 0.85, ci_high: med * 1.25 }, km_points: [] });
const TB = (arms) => ({ nct_id: "B", time_unit: "months", arms, hr: { value: 0.625, ci_low: 0.5, ci_high: 0.78, favors_arm_id: "e" } });

test("competing events beyond the censored rows: the page says how many were coded", () => {
  const p = page(), r = p.run(CR(120, 48));          // Drug: 200 - 131 = 69 non-events, 120 posted as competing
  const coded = r.arms[0].ipd_cr.filter((x) => x.cause === 2).length;
  assert.ok(coded < 120, "engine coded " + coded);
  const t = p.text("verdict-box");
  assert.match(t, /120 competing events/, t);
  assert.match(t, new RegExp("only " + coded + " "), t);
});

test("competing events that fit: no such message", () => {
  const p = page(); p.run(CR(55, 48));
  assert.doesNotMatch(p.text("verdict-box"), /competing events posted/);
});

for (const [name, arms] of [
  ["1 arm", [TB_ARM("c", "comparator", 10, 200)]],
  ["3 arms", [TB_ARM("e", "experimental", 16, 165), TB_ARM("c", "comparator", 10, 200), TB_ARM("x", "experimental", 14, 180)]],
  ["2 experimental arms", [TB_ARM("e", "experimental", 16, 165), TB_ARM("x", "experimental", 14, 180)]],
]) {
  test(`Tier B with ${name}: refused with a clear message, no raw engine error`, () => {
    const p = page(), r = p.run(TB(arms));
    const t = p.text("verdict-box");
    assert.doesNotMatch(t, /Reconstruction error|Cannot read|undefined/, t);
    assert.match(t, /Tier B[^.]*two arms/i, t);
    assert.equal(r, null);
  });
}

test("Tier B with two arms still reconstructs", () => {
  const p = page(), r = p.run(TB([TB_ARM("e", "experimental", 16, 165), TB_ARM("c", "comparator", 10, 200)]));
  assert.equal(r.tier, "B");
  assert.ok(r.arms && r.arms.length === 2 && r.arms.every((a) => a && a.ipd.length === 300));
  assert.doesNotMatch(p.text("verdict-box"), /two arms|Reconstruction error/);
});

test("competing-risks CSV keeps status and adds a cause column (2 = competing)", () => {
  const p = page(); p.run(CR(55, 48));
  p.nodes["btn-export"].on.click();
  assert.equal(p.saved.length, 1);
  const lines = p.saved[0].split("\n");
  assert.equal(lines[0], "arm_id,label,time,status,cause,warning");   // this example misses its posted totals, which the page says
  const rows = lines.slice(1).map((l) => l.split(","));
  const n2 = rows.filter((x) => x[4] === '"2"').length;
  assert.equal(n2, 55 + 48);
  assert.ok(rows.every((x) => (x[4] === '"1"') === (x[3] === '"1"')), "status 1 exactly where cause 1");
  assert.ok(p.toasts.some((m) => /status 0/.test(m) && /cause 2/.test(m)), p.toasts.join(" | "));
});

test("ordinary CSV keeps main's four columns; a warning on the page adds a last one", () => {
  const plain = (cr) => { const t = CR(cr, cr); t.arms.forEach((a) => { for (const k of ["total_events", "number_at_risk", "nar_points", "follow_up_max"]) delete a[k]; }); return t; };
  for (const [trial, head] of [[plain(0), "arm_id,label,time,status"], [plain(5), "arm_id,label,time,status,cause,warning"], [CR(0, 0), "arm_id,label,time,status,warning"]]) {
    const p = page(), r = p.run(trial);
    assert.equal(r.warnings.length > 0, /warning/.test(head));
    p.nodes["btn-export"].on.click();
    const lines = p.saved[0].split("\n");
    assert.equal(lines[0], head);
    if (!r.warnings.length) assert.ok(lines.every((l) => l.split(",").length === head.split(",").length));
  }
});

// Main reconstructs two arms when only one role is given (engine default: comparator arms[0], experimental arms[1]).
for (const [name, roles] of [["comparator only", ["comparator", undefined]], ["experimental only", [undefined, "experimental"]]]) {
  test(`Tier B with two arms and the ${name} role given: reconstructs like the fully labelled trial`, () => {
    const full = page().run(TB([TB_ARM("c", "comparator", 10, 200), TB_ARM("e", "experimental", 16, 165)]));
    const p = page(), r = p.run(TB([TB_ARM("c", roles[0], 10, 200), TB_ARM("e", roles[1], 16, 165)]));
    assert.doesNotMatch(p.text("verdict-box"), /two arms|Refused\. /, p.text("verdict-box"));
    assert.ok(r && r.tier === "B");
    assert.equal(JSON.stringify(r.arms.map((a) => a.ipd)), JSON.stringify(full.arms.map((a) => a.ipd)));
  });
}
test("Tier B with two arms where the one given role puts both on the same arm is refused", () => {
  const p = page(), r = p.run(TB([TB_ARM("e", "experimental", 16, 165), TB_ARM("c", undefined, 10, 200)]));
  assert.match(p.text("verdict-box"), /Tier B[^.]*two arms/i);
  assert.equal(r, null);
});

// Codex second review of #933: a null arm record threw outside the error handler (main caught it), leaving the
// previous success verdict and curves on screen.
test("a null arm record shows an error and clears the earlier result, as on main", () => {
  const p = page();
  p.run(CR(55, 48));
  assert.match(p.text("verdict-box"), /Pseudo-IPD reconstructed/);
  let r;
  assert.doesNotThrow(() => { r = p.run({ arms: [null] }); });
  assert.doesNotMatch(p.text("verdict-box"), /Pseudo-IPD reconstructed/);
  assert.match(p.text("verdict-box"), /error/i);
  assert.equal(p.nodes.km.innerHTML.includes("<svg"), false);
  assert.equal(r ?? null, null);
});

test("the CSV carries every warning of the page, on every row", () => {
  // Month 22: 2 at risk are posted in each arm. The page said the reconstruction has more; the file did not.
  const late = (cr) => { const t = CR(cr, cr); t.arms.forEach((a) => { a.number_at_risk = [{ t: 23.5, n: 2 }]; }); return t; };
  for (const [trial, heads] of [[late(0), "arm_id,label,time,status,warning"], [CR(150, 150), "arm_id,label,time,status,cause,warning"]]) {
    const p = page(), r = p.run(trial);
    assert.ok(r.warnings.length, "a warning to carry");
    r.warnings.forEach((w) => assert.ok(p.text("verdict-box").includes(w.replace(/&/g, "&amp;")), w));
    p.nodes["btn-export"].on.click();
    const lines = p.saved[0].split("\n");
    assert.equal(lines[0], heads);
    assert.equal(lines.length - 1, r.arms.reduce((s, a) => s + a.ipd.length, 0));
    lines.slice(1).forEach((l) => assert.ok(l.endsWith(',"' + r.warnings.join(" ").replace(/"/g, '""') + '"'), l));
  }
});
