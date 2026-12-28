// registry-survival page: RMST must not run past the end of the pseudo-IPD. Runs the page's own inline script on a
// minimal document (not a browser test).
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
  for (const f of ["shared/survival-reconstruction.js", "shared/vendor/registry-ipd/examples.js"]) vm.runInContext(read(f), ctx);
  // The bootstrap only feeds the Tier B envelope; it is drawn after the pseudo-IPD and takes seconds.
  vm.runInContext("RIPD = Object.assign({}, RIPD, { reconstruct: (f => (t, o) => f(t, Object.assign({}, o, { bootstrap: 2 })))(RIPD.reconstruct) })", ctx);
  vm.runInContext(read("registry-survival/index.html").match(/<script>([\s\S]*?)<\/script>/)[1], ctx);
  return { nodes, click: (id) => nodes[id].on.click(), text: (id) => node(id).innerHTML.replace(/<[^>]+>/g, " ") };
}

test("Tier B example: RMST stops at the shorter arm's last time, as survRM2 requires", () => {
  // The pseudo-IPD end at 18.066 (Drug) and 15.838 (Placebo) months; follow_up_max is 30. survRM2
  // rmst2(tau = 30) stops with "tau, needs to be shorter than or equal to ... 15.84". At tau = 15.83 R gives
  // 11.67589, 9.55948 and a difference of 2.11641 (R 4.6.0). main showed tau = 30: 18.11, 14.28, +3.82.
  const p = page(); p.click("btn-ex-b");
  const t = p.text("surv-summary");
  assert.match(t, /RMST\(τ=15\.83 /);
  assert.match(t, /Drug[^]*?11\.68[^]*?9\.56/);
  assert.match(t, /= \+2\.12 /);
});

test("Tier A example keeps the last KM anchor as its horizon", () => {
  const p = page(); p.click("btn-ex-a");
  assert.match(p.text("surv-summary"), /RMST\(τ=24 /);
});

test("an arm whose curve reaches 0 does not shorten the horizon", () => {
  // Arm c ends at 6.30 with S = 0. After that the area is 0, so RMST to the other arm's end is exact (survRM2 allows this too).
  const p = page();
  const arm = (id, role, N, e, med) => ({ arm_id: id, role, N, total_events: e, follow_up_max: 10, median: { value: med } });
  p.nodes["f-trial"].value = JSON.stringify({ nct_id: "Z39", hr: { value: 0.05 }, arms: [arm("e", "experimental", 60, 40, 20), arm("c", "comparator", 60, 60, 1)] });
  p.click("btn-run");
  assert.match(p.text("surv-summary"), /RMST\(τ=10\)/);
});
