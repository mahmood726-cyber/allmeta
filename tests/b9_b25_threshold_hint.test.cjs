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

// Codex second opinion on fc8d13c9: typing 0, which the field allows, was read as the 0.85 default, so lowering the
// threshold from 0.01 to 0 split clusters. Runs the page's own expression for the threshold.
test("a threshold of 0 is used as 0, and a blank one as the default", () => {
  const line = HTML.match(/const threshold = (.*document\.getElementById\("threshold"\)\.value.*);/);
  assert.ok(line, "threshold line not found");
  const helper = HTML.match(/function readThreshold\(text\) \{[\s\S]*?\n {4}\}/);
  const read = (value) => new Function("document", `${helper ? helper[0] : ""}; return ${line[1]};`)({ getElementById: () => ({ value }) });
  for (const [typed, used] of [["0", 0], ["0.0", 0], ["0.01", 0.01], ["1", 1], ["0.85", 0.85], ["", 0.85], ["abc", 0.85]])
    assert.strictEqual(read(typed), used, `typed ${JSON.stringify(typed)}`);
});
