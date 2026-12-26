import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("validation notes explicitly correct the PR's main-fit starting-point claim", () => {
  const doc = readFileSync(new URL("../../../../crossed-ma/validate/README-struct.md", import.meta.url), "utf8");
  assert.match(doc, /No additional non-Cholesky starting points were added to the main fit/);
  assert.match(doc, /Sparse UN retains the Cholesky form/);
  assert.match(doc, /not an R local maximum/);
});
