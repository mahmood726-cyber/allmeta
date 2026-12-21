// Page wiring of the optional RoBMA-PSMA panel, run in a DOM stub (as page-harness.cjs, plus the bias engine).
// The default 4-model view must be unchanged; the 36-model ensemble runs only when selected; results for other data
// are never left on screen; invalid input and k < 3 are refused with a reason.
"use strict";
const { test } = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), vm = require("node:vm"), path = require("node:path");
const ROOT = path.join(__dirname, "..", "..");

function page() {
  const els = {};
  const mk = id => ({ id, value: "", disabled: false, _h: "", get innerHTML() { return this._h; }, set innerHTML(v) { this._h = String(v); },
    get textContent() { return this._h.replace(/<[^>]*>/g, ""); }, set textContent(v) { this._h = String(v); }, style: {},
    addEventListener(t, f) { this["on" + t] = f; }, appendChild() {}, removeChild() {}, click() {}, setAttribute() {} });
  const document = { getElementById: id => els[id] || (els[id] = mk(id)), querySelector: () => null, createElement: () => mk(""), body: mk("body"), readyState: "loading", addEventListener() {} };
  const sb = { document, console, setTimeout: f => f() }; sb.window = sb; vm.createContext(sb);
  const html = fs.readFileSync(path.join(ROOT, "robma", "index.html"), "utf8");
  for (const m of html.matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)) {
    const src = m[1];
    if (src && !(src === "../shared/robma.js" || src === "../shared/robma-psma.js" || !src.includes("/"))) continue;
    vm.runInContext(src ? fs.readFileSync(path.join(ROOT, "robma", src), "utf8") : m[2], sb);
  }
  return { sb, els, type(t) { els["f-data"].value = t; els["f-data"].oninput(); }, mode(v) { els["ens-mode"].value = v; els["ens-mode"].onchange(); } };
}

test("default view is the unchanged 4-model ensemble; the bias panel is idle until selected", () => {
  const p = page();
  assert.equal(p.sb._almLastRoBMA().k, 8);
  assert.equal(p.sb.__almPSMAResult(), null);
  assert.equal(p.els["psma-body"].innerHTML, "");
  assert.match(p.els["psma-status"].textContent, /Select the RoBMA-PSMA ensemble/);
  assert.match(fs.readFileSync(path.join(ROOT, "robma", "index.html"), "utf8"), /<option value="core" selected>4-model/);
});

test("selecting RoBMA-PSMA computes 36 models, inclusion BFs and the ML table; switching back clears it", () => {
  const p = page();
  p.mode("psma");
  const r = p.sb.__almPSMAResult();
  assert.ok(r, p.els["psma-status"].textContent);
  assert.equal(r.models.length, 36);
  assert.equal((p.els["psma-body"].innerHTML.match(/<tr>/g) || []).length, 36);
  assert.equal((p.els["ml-body"].innerHTML.match(/<tr>/g) || []).length, 6);
  assert.match(p.els["psma-headline"].innerHTML, /Publication bias: BF/);
  assert.ok(Math.abs(r.models.reduce((s, m) => s + m.postProb, 0) - 1) < 1e-12);
  // the default example has empty p-value intervals for four of the six step functions: those ML fits are refused
  assert.equal((p.els["ml-body"].innerHTML.match(/Refused: no observed/g) || []).length, 4);
  // the 4-model result is untouched
  assert.equal(p.sb._almLastRoBMA().k, 8);
  p.mode("core");
  assert.equal(p.sb.__almPSMAResult(), null);
  assert.equal(p.els["psma-body"].innerHTML, "");
});

test("editing the data clears a computed bias ensemble (no stale result)", () => {
  const p = page();
  p.mode("psma");
  assert.ok(p.sb.__almPSMAResult());
  p.type("A, .1, .2\nB, .3, .25\nC, .5, .18\nD, .2, .3");
  assert.equal(p.sb.__almPSMAResult(), null);
  assert.equal(p.els["psma-body"].innerHTML, "");
  assert.match(p.els["psma-status"].textContent, /Data changed/);
  p.els["btn-psma"].onclick();
  assert.equal(p.sb.__almPSMAResult().k, 4);
});

test("invalid rows and k < 3 are refused with a reason, never a number", () => {
  const p = page();
  p.type("A, .1, .2\nB, .3junk, .25\nC, .5, .18");
  p.mode("psma");
  assert.equal(p.sb.__almPSMAResult(), null);
  assert.match(p.els["psma-status"].textContent, /Not analysed/);
  p.type("A, .1, .2\nB, .3, .25");
  p.els["btn-psma"].onclick();
  assert.equal(p.sb.__almPSMAResult(), null);
  assert.match(p.els["psma-status"].textContent, /at least 3 studies/);
});

test("log OR scale: effects are converted by sqrt(3)/pi and estimates converted back", () => {
  const E = require("../../shared/robma-psma.js");
  const p = page();
  p.type("A, .2, .3\nB, .5, .35\nC, -.1, .4\nD, .6, .25");
  p.els["psma-scale"].value = "logOR"; p.mode("psma");
  const r = p.sb.__almPSMAResult(), f = Math.sqrt(3) / Math.PI;
  const d = E.psma([.2, .5, -.1, .6].map(v => v * f), [.3, .35, .4, .25].map(v => v * f));
  assert.equal(r.scale, "logOR");
  assert.ok(Math.abs(r.muMA - d.muMA / f) < 1e-12);
  assert.ok(Math.abs(r.inclusion.bias.logBf - d.inclusion.bias.logBf) < 1e-12);
});

// The one-sided weight functions, PET and PEESE assume that large POSITIVE effects get published. Effects whose
// beneficial direction is negative (a log odds ratio below 0) need that turned round, as RoBMA's effect_direction does.
const NEG = [[-0.21, 0.1], [-0.31, 0.15], [-0.41, 0.2], [-0.5, 0.24]];
const text = (sgn) => NEG.map(([y, s], i) => `S${i}, ${sgn * y}, ${s}`).join("\n");
test("bias direction: negative effects with direction 'negative' mirror the positive analysis; the wrong direction is warned about", () => {
  const p = page(), run = (t, dir) => { p.mode("core"); p.type(t); p.els["psma-dir"] && (p.els["psma-dir"].value = dir); p.mode("psma"); return p.sb.__almPSMAResult(); };
  const pos = run(text(-1), "positive");
  assert.doesNotMatch(p.els["psma-headline"].innerHTML, /opposite direction/);
  const wrong = run(text(1), "positive");
  assert.match(p.els["psma-headline"].innerHTML, /opposite direction/);
  const neg = run(text(1), "negative");
  assert.doesNotMatch(p.els["psma-headline"].innerHTML, /opposite direction/);
  assert.match(p.els["psma-headline"].innerHTML, /favours negative effects/);
  assert.ok(wrong.inclusion.bias.bf < pos.inclusion.bias.bf / 2, "the two directions differ");
  assert.equal(neg.inclusion.bias.bf, pos.inclusion.bias.bf);
  assert.ok(Math.abs(neg.muMA + pos.muMA) < 1e-12 && neg.muSD === pos.muSD && neg.muSD > 0, "mean mirrored, SD positive");
  assert.equal(neg.direction, "negative");
});
test("the page has the bias-direction control and says what it does", () => {
  const html = fs.readFileSync(path.join(ROOT, "robma", "index.html"), "utf8");
  assert.match(html, /<select id="psma-dir"><option value="positive" selected>/);
});
