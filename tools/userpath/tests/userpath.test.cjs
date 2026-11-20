// Offline tests for tools/userpath/userpath.cjs: the per-app entry file (--entry, ENTRY_MAP)
// and onboarding-overlay dismissal. Ported from lane/uptool (PR #637) WITHOUT its in-page
// Verify-in-R scoring, which is on hold; judge() here is exactly as on main.
//   PLAYWRIGHT_CORE=<path> node --test tools/userpath/tests/userpath.test.cjs tools/userpath/tests/rev637b-entry.test.cjs tools/userpath/tests/rev637b-overlay.test.cjs
// The overlay tests drive the system Chrome on local fixtures (no network). Without
// playwright-core they are reported as SKIPPED by node:test -- a skipped test is not a pass.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const fs = require("fs");
const U = require("../userpath.cjs");

// ---- 1. entry file ------------------------------------------------------------------
test("appUrl: default entry is the app folder (unchanged)", () => {
  assert.strictEqual(U.appUrl("https://x.io/allmeta/", "evalue", null), "https://x.io/allmeta/evalue/");
});
test("appUrl: IPD-Meta-Pro opens ipd-meta-pro.html, not its landing index", () => {
  // IPD-Meta-Pro/index.html is a landing page that only links to ipd-meta-pro.html,
  // so opening the folder exercises no R control at all (exit 3).
  assert.strictEqual(U.appUrl("https://x.io/allmeta/", "IPD-Meta-Pro", null), "https://x.io/allmeta/IPD-Meta-Pro/ipd-meta-pro.html");
});
test("appUrl: --entry overrides the map and the default", () => {
  assert.strictEqual(U.appUrl("http://127.0.0.1:18080/", "evalue", "index.html"), "http://127.0.0.1:18080/evalue/index.html");
  assert.strictEqual(U.appUrl("http://127.0.0.1:18080/", "IPD-Meta-Pro", "index.html"), "http://127.0.0.1:18080/IPD-Meta-Pro/index.html");
});
test("appUrl: an entry may not leave the app folder", () => {
  assert.throws(() => U.appUrl("https://x.io/", "evalue", "../hub/index.html"), /--entry/);
  assert.throws(() => U.appUrl("https://x.io/", "evalue", "https://evil.example/x.html"), /--entry/);
});
test("appUrl resolves the URL and refuses encoded dot segments (PR #637 review MAJOR 2)", () => {
  for (const e of ["%2e%2e/hub/index.html", ".%2E/hub/x.html", "..%2fhub", "./", ".", "//evil.example/x", "\\\\srv\\x", "C:/x.html"])
    assert.throws(() => U.appUrl("https://h.io/allmeta/", "evalue", e), /--entry/, e);
  assert.strictEqual(U.appUrl("https://h.io/allmeta/", "evalue", "sub/page.html"), "https://h.io/allmeta/evalue/sub/page.html");
});
// Planted by the PR #637 first-round reviewer (lane rev637, planted-rev637.test.cjs section 4), unchanged.
for (const e of ["%2e%2e/hub/index.html", ".%2E/hub/x.html", "..%2fhub", "x.html?y=../../z", "//evil.example/x", "C:/x.html", "\\srv\\x"]) test("rev637 entry " + e, () => {
  let url; try { url = U.appUrl("https://h.io/allmeta/", "evalue", e); } catch (err) { return; }
  const resolved = new URL(url).href;
  assert.ok(resolved.startsWith("https://h.io/allmeta/evalue/"), e + " -> " + resolved);
});

// ---- 2. onboarding overlays ---------------------------------------------------------
let chromium = null;
try { chromium = require(process.env.PLAYWRIGHT_CORE || "playwright-core").chromium; } catch (e) { chromium = null; }
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const fixture = (name) => fs.readFileSync(path.join(__dirname, "fixtures", name), "utf8");

test("dismissOverlays closes the HTA tutorial and welcome overlays by their close controls", { skip: !chromium && "playwright-core not resolvable" }, async () => {
  const b = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--headless=new"] });
  try {
    const p = await (await b.newContext({ viewport: { width: 1200, height: 800 } })).newPage();
    await p.setContent(fixture("hta-overlays.html"));
    // before: the target control is covered, so a user click cannot reach it
    assert.notStrictEqual(await p.evaluate(() => { const r = document.getElementById("target").getBoundingClientRect(); return document.elementFromPoint(r.x + 5, r.y + 5).id; }), "target");
    const rep = await U.dismissOverlays(p);
    assert.deepStrictEqual(rep.remaining, [], JSON.stringify(rep));
    assert.deepStrictEqual(rep.dismissed.map((d) => d.name).sort(), ["HTA quick-start tutorial", "HTA welcome"]);
    // closed by the page's own handlers (which record that), not by the harness deleting nodes
    assert.deepStrictEqual(await p.evaluate(() => window.__closedBy.sort()), ["tutorial-close", "welcome-skip"]);
    await p.click("#target", { timeout: 15000 }); // generous: under 100% CPU a click can stall after "stable"
    assert.strictEqual(await p.evaluate(() => window.__targetClicked), true);
  } finally { await b.close().catch(() => {}); }
});
test("dismissOverlays reports an overlay it could not dismiss", { skip: !chromium && "playwright-core not resolvable" }, async () => {
  const b = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--headless=new"] });
  try {
    const p = await (await b.newContext({ viewport: { width: 1200, height: 800 } })).newPage();
    await p.setContent(fixture("stuck-overlay.html"));
    const rep = await U.dismissOverlays(p);
    assert.strictEqual(rep.remaining.length, 1);
    assert.match(rep.remaining[0].name, /stuck-modal/);
    // the harness did not remove it
    assert.strictEqual(await p.evaluate(() => !!document.getElementById("stuck-modal")), true);
    // an undismissed known/covering overlay becomes a verdict, so the run cannot look clean
    const v = U.overlayVerdicts("default", rep);
    assert.strictEqual(v.length, 1);
    assert.notStrictEqual(v[0].verdict, "PASS");
    assert.strictEqual(v[0].overlay, true); // flagged, so it is not counted as an R control
  } finally { await b.close().catch(() => {}); }
});
test("dismissOverlays on a page with no overlay does nothing", { skip: !chromium && "playwright-core not resolvable" }, async () => {
  const b = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--headless=new"] });
  try {
    const p = await (await b.newContext({ viewport: { width: 1200, height: 800 } })).newPage();
    await p.setContent("<main><h1>App</h1><button id=x>Run</button></main>");
    const rep = await U.dismissOverlays(p);
    assert.deepStrictEqual([rep.dismissed, rep.remaining], [[], []]);
    assert.deepStrictEqual(U.overlayVerdicts("default", rep), []);
  } finally { await b.close().catch(() => {}); }
});
test("a fixed full-screen app shell is never pressed and gives no verdict (PR #637 review MINOR 4)", { skip: !chromium && "playwright-core not resolvable" }, async () => {
  const b = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--headless=new"] });
  try {
    const p = await (await b.newContext({ viewport: { width: 1200, height: 800 } })).newPage();
    await p.setContent(fixture("app-shell.html"));
    const rep = await U.dismissOverlays(p);
    assert.strictEqual(await p.evaluate(() => window.__shellClosed), false, "pressed the app shell's Close");
    assert.deepStrictEqual([rep.dismissed, rep.remaining], [[], []]);
    assert.strictEqual((rep.coveringNonDialog || []).length, 1);
    assert.deepStrictEqual(U.overlayVerdicts("default", rep), []);
  } finally { await b.close().catch(() => {}); }
});
