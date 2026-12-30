// Page smoke for the nmi sensitivity panel:  node --test tests/b10_nmi_sensitivity_page.test.cjs
// Needs system Chrome and playwright-core (CHROME, PLAYWRIGHT_CORE); skipped with the reason if either is missing.
// Checks: the panel renders from the demo, the slider drives the target box and the extrapolation warning, a typed target
// outside the range says so, no page error, no horizontal overflow at 390 px, and the controls have accessible names.
"use strict";
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http"), fs = require("node:fs"), path = require("node:path");
const ROOT = path.resolve(__dirname, "..");
const CHROME = process.env.CHROME || ["/usr/bin/google-chrome", "C:/Program Files/Google/Chrome/Application/chrome.exe"].find((p) => fs.existsSync(p)) || "";
let chromium = null;
for (const m of [process.env.PLAYWRIGHT_CORE, "playwright-core", "/opt/node-tools/node_modules/playwright-core"]) { if (!m || chromium) continue; try { chromium = require(m).chromium; } catch (e) { /* next */ } }
const SKIP = chromium && CHROME ? false : "needs system Chrome and playwright-core";
let server, browser, port;
before(async () => {
  if (SKIP) return;
  const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
  server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname); if (p.endsWith("/")) p += "index.html";
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r)); port = server.address().port;
  browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox"] });
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); });

async function open(width) {
  const page = await (await browser.newContext({ viewport: { width, height: 900 } })).newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error" && !/frame-ancestors/.test(m.text())) errors.push(m.text()); });
  await page.goto("http://127.0.0.1:" + port + "/nmi/index.html");
  await page.waitForSelector("#sens-chart polyline");
  return { page, errors };
}

test("panel renders from the demo: curve, tipping text, table, no extrapolation warning at the default target", { skip: SKIP }, async () => {
  const { page, errors } = await open(1200);
  assert.ok((await page.locator("#sens-chart polyline").count()) >= 2);
  assert.match(await page.textContent("#sens-tip"), /best treatment|Tipping value/);
  assert.equal((await page.textContent("#sens-extrap")).trim(), "");
  assert.ok((await page.locator("#sens-rows tr").count()) >= 8);
  assert.deepEqual(errors, []);
});

test("slider moves the target box and recalculates; outside the observed range the warning names the % of range", { skip: SKIP }, async () => {
  const { page, errors } = await open(1200);
  await page.locator("#sens-x").fill("1.3");
  assert.equal(await page.inputValue("#xstar"), "1.3");
  const w = await page.textContent("#sens-extrap");
  assert.match(w, /outside the range/); assert.match(w, /30% of that range/);
  assert.match(await page.textContent("#sens-out"), /extrapolated/);
  assert.match(await page.getAttribute("#sens-x", "aria-valuetext"), /outside the observed range/);
  await page.locator("#sens-x").fill("0.5");
  assert.equal((await page.textContent("#sens-extrap")).trim(), "");
  // a typed target (not the slider) outside the range is flagged after Run
  await page.locator("#xstar").fill("-0.2"); await page.locator("#run").click();
  assert.match(await page.textContent("#sens-extrap"), /20% of that range/);
  // direction switch re-labels the best treatment without re-running
  const before = await page.textContent("#sens-tip");
  await page.locator("#sens-dir").selectOption("low");
  assert.notEqual(await page.textContent("#sens-tip"), before);
  assert.deepEqual(errors, []);
});

test("a refused input clears the panel instead of leaving the previous curve", { skip: SKIP }, async () => {
  const { page } = await open(1200);
  await page.locator("#xstar").fill(""); await page.locator("#run").click();
  assert.equal(await page.locator("#sens-chart *").count(), 0); assert.equal((await page.textContent("#sens-tip")).trim(), "");
});

test("no horizontal overflow at 390 px, before and after moving the slider", { skip: SKIP }, async () => {
  const { page } = await open(390);
  const over = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok((await over()) <= 0);
  await page.locator("#sens-x").fill("1.4"); assert.ok((await over()) <= 0);
  await page.locator(".sens-tbl summary").click(); assert.ok((await over()) <= 0);
  const r = await page.evaluate(() => { const b = document.getElementById("sens-panel").getBoundingClientRect(); return [b.left, b.right]; });
  assert.ok(r[0] >= 0 && r[1] <= 390 + 0.5, "panel inside the viewport: " + r);
});

test("accessible names: slider has a label, chart has role=img and a name, the warning is a live status", { skip: SKIP }, async () => {
  const { page } = await open(1200);
  assert.equal(await page.evaluate(() => document.getElementById("sens-x").labels.length), 1);
  assert.equal(await page.getAttribute("#sens-chart", "role"), "img"); assert.ok((await page.getAttribute("#sens-chart", "aria-label")).length > 10);
  assert.equal(await page.getAttribute("#sens-extrap", "role"), "status");
  assert.equal(await page.getAttribute("#sens-dir", "aria-label") !== null, true);
});
