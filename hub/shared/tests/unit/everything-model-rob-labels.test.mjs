// everything-model: with a RoB bias scale above 0, a RoB label outside the map ("some concerns" with a space,
// ROBINS-I "serious", "moderate") was read as low (no shift) without a word. The reading is kept, but each such row
// is now named. The page also says which way the shift goes (lowered by map value x scale; engine docs: high-RoB
// studies are taken to overestimate on the effect scale).
import test from "node:test";
import assert from "node:assert/strict";
import { loadPage, text } from "./helpers/page-vm.mjs";

function run(src, scale) {
  const p = loadPage("everything-model/index.html", { shared: ["shared/everything-model.js"], pick: (s) => /AlmEverythingModel\.fit/.test(s) });
  p.el("src").value = src; p.el("f-bias-scale").value = String(scale); p.fire("btn-run");
  return { r: p.ctx.__almLastEverything(), meta: text(p.el("meta").innerHTML) };
}
const SRC = `study,time,outcome,yi,vi,rob
S1,2020,primary,-0.30,0.010,low
S2,2020,primary,-0.25,0.011,some concerns
S3,2021,primary,-0.40,0.014,serious
S4,2021,primary,-0.20,0.011,high
S5,2022,primary,-0.55,0.013,
S6,2022,primary,-0.42,0.012,Moderate`;

test("unrecognised RoB labels are named by line when the bias scale is on, and still read as no shift", () => {
  const { r, meta } = run(SRC, 1);
  assert.match(meta, /line 3 \("some concerns"\)/);
  assert.match(meta, /line 4 \("serious"\)/);
  assert.match(meta, /line 7 \("Moderate"\)/);
  assert.doesNotMatch(meta, /line (2|5|6) /);
  // main's reading kept: the fit equals one where those labels are "low"
  const same = run(SRC.replace("some concerns", "low").replace("serious", "low").replace("Moderate", "low"), 1).r;
  assert.ok(Math.abs(r.mu.primary.estimate - same.mu.primary.estimate) < 1e-12);
});

test("no warning when the bias scale is 0", () => {
  assert.doesNotMatch(run(SRC, 0).meta, /not in the RoB map/);
});

test("the page says which way the RoB shift moves an effect", async () => {
  const { readFileSync } = await import("node:fs");
  const html = readFileSync(new URL("../../../../everything-model/index.html", import.meta.url), "utf8");
  assert.match(html, /lowered by/);
});
