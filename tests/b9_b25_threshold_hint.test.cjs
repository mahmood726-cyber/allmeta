// citation-dedup threshold hint (B9 / B25 follow-up): a LOWER title-similarity threshold merges MORE records and so
// gives FEWER unique clusters. The hint used to say "Lower = more aggressive (more groups)", the opposite.
//   node --test tests/b9_b25_threshold_hint.test.cjs
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), path = require("node:path");

const HTML = fs.readFileSync(path.resolve(__dirname, "..", "citation-dedup", "index.html"), "utf8");

function thresholdHint() {
  const m = HTML.match(/<input id="threshold"[^>]*>\s*<span class="hint">([^<]*)<\/span>/);
  assert.ok(m, "hint span after the #threshold input not found");
  return m[1];
}

test("threshold hint says a lower threshold gives fewer unique clusters", () => {
  const hint = thresholdHint();
  assert.match(hint, /Lower = more aggressive \(more records merged, so fewer unique clusters\)/);
});

test("threshold hint no longer says a lower threshold gives more groups", () => {
  assert.doesNotMatch(thresholdHint(), /more groups/);
  assert.ok(!HTML.includes("Lower = more aggressive (more groups)"));
});
