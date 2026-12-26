// Real-browser test of the gsdesign "Sample size" panel (Chromium by default).
//   PLAYWRIGHT_CORE=<dir of playwright-core> CHROME=<chrome executable> node --test gsdesign/tests/sample-size.browsers.test.cjs
// A browser that cannot be launched is reported as a SKIP with its reason, never a pass.
"use strict";
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http"), fs = require("node:fs"), path = require("node:path");
const ROOT = path.resolve(__dirname, "..", "..");
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
let pw = null;
try { pw = require(process.env.PLAYWRIGHT_CORE || "playwright-core"); } catch (e) { /* skipped below */ }
const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, "sample-size-fixture.json"), "utf8"));
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
let server, base;
before(async () => {
  server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream" }); res.end(fs.readFileSync(f));
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}/`;
});
after(() => server && server.close());

test("chrome: sample-size panel sizes the displayed design (binary, two-sided Pocock) and follows design changes", async (t) => {
  if (!pw) return t.skip("playwright-core not resolvable (set PLAYWRIGHT_CORE)");
  let browser;
  try { browser = await pw.chromium.launch({ executablePath: CHROME, headless: true }); }
  catch (e) { return t.skip(`chrome not launchable: ${e.message.split("\n")[0]}`); }
  try {
    const page = await browser.newPage();
    await page.route("**/*", r => r.request().url().startsWith(base) ? r.continue() : r.abort());
    const errors = []; page.on("pageerror", e => errors.push(e.message));
    await page.goto(base + "gsdesign/");
    await page.waitForSelector("#tb tr");
    const sc = FIX.scenarios.find(s => s.name === "binary_pocock_k4_t2");
    await page.selectOption("#sided", "2"); await page.fill("#alpha", "0.05"); await page.fill("#K", "4");
    await page.selectOption("#spend", "pocock"); await page.fill("#power", "0.8");
    await page.click("#run");
    await page.selectOption("#ss-mount select", "binary");
    await page.fill('#ss-mount input[aria-label^="Event rate, group 1"]', "0.3");
    await page.fill('#ss-mount input[aria-label^="Event rate, group 2"]', "0.2");
    await page.click("#ss-mount button");
    const txt = await page.textContent("#ss-mount");
    const nmax = sc.nI[3];
    assert.match(txt, new RegExp("maximum N = " + nmax.toFixed(2).replace(".", "\\.")), txt);
    assert.match(txt, new RegExp("Fixed design N = " + sc.nfix.toFixed(2).replace(".", "\\.")), txt);
    assert.equal(await page.locator("#ss-mount tbody tr").count(), 4);
    // Editing the design withdraws the sample size; recomputing the design re-sizes it.
    await page.fill("#K", "3");
    assert.doesNotMatch(await page.textContent("#ss-mount"), /maximum N =/);
    await page.click("#run");
    assert.equal(await page.locator("#ss-mount tbody tr").count(), 3);
    // The boundaries table is untouched by the panel.
    assert.equal(await page.locator("#tb tr").count(), 3);
    assert.deepEqual(errors, []);
    if (process.env.SS_SCREENSHOT) await page.screenshot({ path: process.env.SS_SCREENSHOT, fullPage: true });
  } finally { await browser.close(); }
});
