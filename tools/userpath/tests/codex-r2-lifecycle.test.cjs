// Codex review of #637 (48280046), two blockers: a PASS credited from another panel's output, and a repeated
// failure removed by the before/after line subtraction. Fail-first on that head.
//   node --test tools/userpath/tests/codex-r2-lifecycle.test.cjs
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const U = require(path.join(__dirname, "..", "userpath.cjs"));
const verify = { id: "btn-verify-r", text: "Verify in R" };
const inpage = (before, after, lifecycle) => ({ kind: "inpage", busyBefore: false, stableMs: U.STABLE_MS, stillBusy: false,
  before: "page " + before, text: "page " + after, region: { key: "up0", before, text: after }, lifecycle });

test("blocker 1: output replaced later with no run lifecycle (another panel) is UNKNOWN, not PASS", () => {
  // <section><div id=A><pre>Ready</pre></div><div id=B><button>Verify in R</button></div></section>: B does nothing,
  // A later replaces Ready with MATCH 8/8. The click leaves the output unchanged; it then jumps straight to the result.
  const v = U.judge(verify, inpage("Ready", "MATCH 8/8", { sync: "Ready", snaps: ["MATCH 8/8"] }));
  assert.equal(v.verdict, "UNKNOWN", JSON.stringify(v));
});

test("blocker 2: rerun clears the output, then prints the same MISMATCH again plus a MATCH: FAIL, not PASS", () => {
  const v = U.judge(verify, inpage("MISMATCH 1/2", "MISMATCH 1/2\nMATCH 3/3", { sync: "", snaps: ["", "MISMATCH 1/2", "MISMATCH 1/2\nMATCH 3/3"] }));
  assert.equal(v.verdict, "FAIL", JSON.stringify(v));
});

test("a control's own run (busy state, then result) still PASSes; a synchronous result PASSes", () => {
  assert.equal(U.judge(verify, inpage("Ready", "MATCH 8/8", { sync: "Running R ...", snaps: ["Running R ...", "MATCH 8/8"] })).verdict, "PASS");
  assert.equal(U.judge(verify, inpage("Ready", "MATCH 8/8", { sync: "MATCH 8/8", snaps: ["MATCH 8/8"] })).verdict, "PASS");
});

// Codex review of 7b300117, two more blockers in the reset test: busy-looking text that was already in the output
// before the click (static help, or another panel's line) was taken as this control's reset.
test("r3 blocker 1: unchanged help text that looks busy is not a reset: another panel's later MATCH is UNKNOWN, not PASS", () => {
  const before = "Loading Data: paste rows below\nReady";
  const v = U.judge(verify, inpage(before, "Loading Data: paste rows below\nMATCH 8/8",
    { sync: before, snaps: ["Loading Data: paste rows below\nMATCH 8/8"] }));
  assert.equal(v.verdict, "UNKNOWN", JSON.stringify(v));
});

test("r3 blocker 2: a busy reset that does not clear the output does not inherit another panel's old MISMATCH", () => {
  // Shared ancestor: panel A's old "MISMATCH 1/2" stays; panel B goes Ready -> Running R ... -> MATCH 3/3.
  const v = U.judge(verify, inpage("MISMATCH 1/2\nReady", "MISMATCH 1/2\nMATCH 3/3",
    { sync: "MISMATCH 1/2\nRunning R ...", snaps: ["MISMATCH 1/2\nRunning R ...", "MISMATCH 1/2\nMATCH 3/3"] }));
  assert.equal(v.verdict, "PASS", JSON.stringify(v));
  assert.equal(v.total, 3);
});

// Codex review of 7dcb8433: a line the run itself removed (replaced by busy text, or a cleared <pre> inside an ancestor
// that still holds the button) and then printed again is this run's output. Subtracting it as "already there" turned
// a repeated MISMATCH into a PASS; 7b300117 failed it.
test("r4 blocker 1: a MISMATCH the run removed and printed again is counted: FAIL, not PASS", () => {
  const busy = U.judge(verify, inpage("MISMATCH 1/2", "MISMATCH 1/2\nMATCH 3/3",
    { sync: "Running R ...", snaps: ["Running R ...", "MISMATCH 1/2", "MISMATCH 1/2\nMATCH 3/3"] }));
  assert.equal(busy.verdict, "FAIL", JSON.stringify(busy));
  const pre = U.judge(verify, inpage("Verify in R\nMISMATCH 1/2", "Verify in R\nMISMATCH 1/2\nMATCH 3/3",
    { sync: "Verify in R", snaps: ["Verify in R", "Verify in R\nMISMATCH 1/2", "Verify in R\nMISMATCH 1/2\nMATCH 3/3"] }));
  assert.equal(pre.verdict, "FAIL", JSON.stringify(pre));
});

// Codex review of ca60ecf8: the removed-line check looked only at whether the line was still present somewhere, so
// another panel's identical line (its own old "MISMATCH 1/2", unchanged throughout) hid that this run removed its
// copy and printed it again. Copies are counted: one copy stayed on screen, the second copy in the result is new.
test("r5 blocker 2: a repeated MISMATCH is counted although another panel shows the same line: FAIL, not PASS", () => {
  const v = U.judge(verify, inpage("MISMATCH 1/2\nMISMATCH 1/2", "MISMATCH 1/2\nMISMATCH 1/2\nMATCH 3/3",
    { sync: "MISMATCH 1/2\nRunning R ...", snaps: ["MISMATCH 1/2\nRunning R ...", "MISMATCH 1/2\nMISMATCH 1/2", "MISMATCH 1/2\nMISMATCH 1/2\nMATCH 3/3"] }));
  assert.equal(v.verdict, "FAIL", JSON.stringify(v));
});
test("r5 control: two identical old lines that both stay on screen are not this run's output", () => {
  const v = U.judge(verify, inpage("MISMATCH 1/2\nMISMATCH 1/2\nReady", "MISMATCH 1/2\nMISMATCH 1/2\nMATCH 3/3",
    { sync: "MISMATCH 1/2\nMISMATCH 1/2\nRunning R ...", snaps: ["MISMATCH 1/2\nMISMATCH 1/2\nRunning R ...", "MISMATCH 1/2\nMISMATCH 1/2\nMATCH 3/3"] }));
  assert.equal(v.verdict, "PASS", JSON.stringify(v));
  assert.equal(v.total, 3);
});

let chromium = null;
try { chromium = require(process.env.PLAYWRIGHT_CORE || "playwright").chromium; } catch (e) { try { chromium = require("playwright-core").chromium; } catch (e2) { chromium = null; } }
test("lifecycle recorder in a real page: Codex's two-panel page is UNKNOWN, a clearing rerun with a repeated MISMATCH is FAIL",
  { skip: !chromium && "playwright not resolvable" }, async () => {
    const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
    try {
      const p = await b.newPage();
      async function press(html, sel, wait) {
        await p.setContent(html);
        await p.evaluate(() => document.getElementById("out").setAttribute("data-up-region", "k"));
        const before = await p.evaluate(() => document.getElementById("out").innerText);
        await p.evaluate(U.installLifecycle, "k");
        await p.click(sel);
        await p.waitForTimeout(wait);
        const after = await p.evaluate(() => document.getElementById("out").innerText);
        return U.judge(verify, inpage(before, after, await p.evaluate(U.readLifecycle)));
      }
      const twoPanel = `<section><div id=A><pre id=out>Ready</pre></div><div id=B><button id=v>Verify in R</button></div></section>
        <script>setTimeout(() => { document.getElementById("out").textContent = "MATCH 8/8"; }, 150);</script>`;
      assert.equal((await press(twoPanel, "#v", 400)).verdict, "UNKNOWN");
      const rerun = `<div><button id=v>Verify in R</button><pre id=out>MISMATCH 1/2</pre></div>
        <script>document.getElementById("v").onclick = () => { const o = document.getElementById("out"); o.textContent = "";
          setTimeout(() => { o.textContent = "MISMATCH 1/2\\nMATCH 3/3"; }, 100); };</script>`;
      assert.equal((await press(rerun, "#v", 400)).verdict, "FAIL");
      const own = `<div><button id=v>Verify in R</button><pre id=out>Ready</pre></div>
        <script>document.getElementById("v").onclick = () => { const o = document.getElementById("out"); o.textContent = "Running R ...";
          setTimeout(() => { o.textContent = "MATCH 8/8"; }, 100); };</script>`;
      assert.equal((await press(own, "#v", 400)).verdict, "PASS");
    } finally { await b.close(); }
  });
