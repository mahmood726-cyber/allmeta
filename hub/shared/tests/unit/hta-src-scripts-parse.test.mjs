// Every script under HTA/src must at least parse: a stray apostrophe in one single-quoted string
// (the Copas note in advancedUI.js, "R's ...") made the whole file a syntax error and none of it ran.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith(".js") ? [p] : [];
  });
}
const files = walk(path.join(root, "HTA/src"));

test("HTA/src has script files to check", () => assert.ok(files.length > 10, String(files.length)));
for (const f of files) {
  test(`${path.relative(root, f)} parses`, () => {
    const r = spawnSync(process.execPath, ["--check", f], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr.split("\n").slice(0, 6).join("\n"));
  });
}
