// Round 18: a study exactly at the cut-off gives no estimates; the page must say why. Code comments must not overclaim.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const A = require("../../../../p-curve/puniform-est.js");
const run = z => A.analyse([{ yi: z, vi: 1 }], { side: "right", alpha: 0.05 });

test("one study exactly at the cut-off: every method is empty and a note says why", () => {
  const r = run(1.959963984540059);
  assert.equal(r.refused, false);
  for (const m of ["P", "LNP", "LN1MINP", "KS", "AD", "ML"]) assert.equal(r.methods[m].est, null, m);
  assert.ok(r.notes.some(n => /no estimate/i.test(n) && /P, LNP, LN1MINP, KS, AD, ML/.test(n) && /cut-off/.test(n)), r.notes.join(" | "));
});

test("a study just above the cut-off keeps its estimates and gets no such note", () => {
  const r = run(1.95997);
  assert.notEqual(r.methods.P.est, null);
  assert.ok(!r.notes.some(n => /no estimate/i.test(n)));
});

test("the header comment does not claim that no search limits are needed", () => {
  const src = readFileSync(new URL("../../../../p-curve/puniform-est.js", import.meta.url), "utf8");
  assert.ok(!/no search\s+limits are needed/.test(src.replace(/\n \*\s+/g, " ")));
});
