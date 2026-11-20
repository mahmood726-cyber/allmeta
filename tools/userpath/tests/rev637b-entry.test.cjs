// Written by the PR #637 second-round reviewer (lane rev637b, F:/claude-temp/lanes/rev637b-work/rev637b.test.cjs).
// This file is ONLY the entry-escape section ("MAJOR 2: entry escape") of lane/uptool's
// tools/userpath/tests/rev637b.test.cjs, copied unchanged. The rest of that file tests the
// in-page Verify-in-R scoring, which is on hold and not on this branch. Credit: rev637b.
"use strict";
const test = require("node:test"); const assert = require("node:assert");
const SRC = process.env.UP || require("path").join(__dirname, "..", "userpath.cjs");
const U = require(SRC);

// ---- MAJOR 2: entry escape ----
for (const e of ["%2e%2e/hub/index.html", ".%2E/x.html", "%2E%2e%2Fhub", ".\t./hub/x.html", "..\n/hub/x.html", "a/../../hub/x.html",
  "sub/%2e%2e/%2e%2e/hub", "%5c..%5chub", "https://evil.example/", "//evil.example/x", "/abs.html", "\\\\srv\\x", "?q=1", "#frag", "./", ".", "..", "javascript:alert(1)"]) {
  test("M2 entry " + JSON.stringify(e) + " stays inside or is refused", () => {
    let url; try { url = U.appUrl("https://h.io/allmeta/", "evalue", e); } catch (err) { return; }
    const u = new URL(url);
    assert.ok(u.origin === "https://h.io" && u.pathname.startsWith("/allmeta/evalue/") && u.pathname !== "/allmeta/evalue/", e + " -> " + url);
  });
}
test("M2 legit entries accepted", () => {
  assert.strictEqual(U.appUrl("https://h.io/allmeta/", "IPD-Meta-Pro", null), "https://h.io/allmeta/IPD-Meta-Pro/ipd-meta-pro.html");
  assert.strictEqual(U.appUrl("https://h.io/allmeta/", "evalue", "sub/app.html"), "https://h.io/allmeta/evalue/sub/app.html");
  assert.strictEqual(U.appUrl("file:///F:/allmeta/", "evalue", "index.html"), "file:///F:/allmeta/evalue/index.html");
});
