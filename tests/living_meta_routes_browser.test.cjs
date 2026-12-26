// living-meta: search, extraction and project-analysis routes in a real browser, network replaced by offline fixtures.
//   node --test tests/living_meta_routes_browser.test.cjs
// Needs Chromium and playwright (PLAYWRIGHT_CORE=<path> to override). Port: LMR_PORT || 18763.
"use strict";
const { test, before, after } = require("node:test");
const assert = require("node:assert");
const http = require("node:http"), fs = require("node:fs"), path = require("node:path");
const ROOT = path.join(__dirname, ".."), PORT = Number(process.env.LMR_PORT || 18763);
const fx = (n) => fs.readFileSync(path.join(__dirname, "fixtures", "living-search", n), "utf8");
const { chromium } = require(process.env.PLAYWRIGHT_CORE || "playwright");
let server, browser, page, ctx;
const mime = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".css": "text/css" };

before(async () => {
  server = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0]));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { "content-type": mime[path.extname(f)] || "application/octet-stream" }); r.end(fs.readFileSync(f)); }).listen(PORT);
  browser = await chromium.launch({ args: ["--no-sandbox"] });
  ctx = await browser.newContext(); page = await ctx.newPage();
  page.on("dialog", (d) => d.dismiss());
});
after(async () => { await browser.close(); server.close(); });

let hits, PID;
async function routes(mode) {
  hits = [];
  await page.unroute("**/*").catch(() => {});
  await page.route(/clinicaltrials\.gov|api\.openalex\.org|eutils\.ncbi/, (route) => {
    const u = route.request().url(); hits.push(u);
    if (mode === "down") return route.abort("failed");
    const body = u.includes("clinicaltrials.gov") ? (u.includes("pageToken") ? fx("ctgov_page2.json") : fx("ctgov_page1.json"))
      : u.includes("openalex") ? fx("openalex_page1.json") : u.includes("esearch") ? fx("pubmed_esearch.json") : fx("pubmed_esummary.json");
    route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body });
  });
}

test("search route runs the three sources, merges duplicates, includes a study", async () => {
  await routes("ok");
  await page.goto(`http://localhost:${PORT}/living-meta/living-meta-complete.html`);
  await page.waitForFunction(() => window.LMA && LMA.getDB && LMA.getDB());
  const pid = await page.evaluate(async () => { const id = LMA.uuid(); await LMA.db.projects.put({ id, name: "t", description: "", createdAt: new Date().toISOString() }); return id; });
  await page.evaluate((id) => { location.hash = `#/project/${id}/search`; }, pid);
  await page.waitForSelector("#search-form");
  await page.fill("#s-cond", "heart failure"); await page.fill("#s-intr", "empagliflozin"); await page.fill("#s-text", "empagliflozin heart failure");
  await page.click("#search-run");
  await page.waitForSelector("[data-key]");
  assert.ok(hits.some((u) => u.includes("clinicaltrials.gov")) && hits.some((u) => u.includes("openalex")) && hits.some((u) => u.includes("esearch")));
  const text = await page.textContent("#search-results");
  assert.match(text, /openalex \+ pubmed/);
  assert.strictEqual(await page.locator('[data-key="doi:10.1001/jama.2022.3970"]').count(), 1);
  await page.click('[data-key="doi:10.1001/jama.2022.3970"] [data-add]');
  await page.waitForFunction(async (id) => (await LMA.db.extraction.toArray()).some((r) => r.projectId === id), pid);
  // second run: previous keys exist, so "new since last" is reported
  await page.click("#search-run"); await page.waitForFunction(() => /new since the last search/.test(document.getElementById("search-status").textContent));
  PID = pid;
});

test("a failing source is named, and the last-search record is not advanced", async () => {
  await routes("down");
  await page.evaluate((id) => { location.hash = `#/project/${id}/extraction`; }, PID);
  await page.evaluate((id) => { location.hash = `#/project/${id}/search`; }, PID);
  await page.waitForSelector("#search-form");
  const before = await page.evaluate(async (id) => (await LMA.db.appState.get("lastsearch_" + id)).timestamp, PID);
  await page.fill("#s-text", "anything"); await page.click("#search-run");
  await page.waitForFunction(() => /FAILED/.test(document.getElementById("search-status").textContent));
  assert.match(await page.textContent("#search-status"), /NOT updated/);
  assert.strictEqual(await page.evaluate(async (id) => (await LMA.db.appState.get("lastsearch_" + id)).timestamp, PID), before);
});

test("extraction refuses blanks and impossible numbers, stores computed yi/vi", async () => {
  await page.evaluate((id) => { location.hash = `#/project/${id}/extraction`; }, PID);
  await page.waitForSelector("[data-save]");
  await page.click("[data-save]");
  assert.match(await page.textContent("[data-err]"), /nothing is filled in/);
  for (const [k, v] of [["a", "150"], ["n1", "100"], ["c", "20"], ["n2", "100"]]) await page.fill(`[data-f="${k}"]`, v);
  await page.click("[data-save]");
  assert.match(await page.textContent("[data-err]"), /between 0 and the group size/);
  await page.fill('[data-f="a"]', "10"); await page.click("[data-save]");
  await page.waitForFunction(() => /Saved: logOR -0\.8109/.test(document.querySelector("[data-state]").textContent));
});

test("analysis pools only extracted rows, refuses mixed scales, and the demo is still there", async () => {
  // add a second, hand-entered logOR study and one on a different scale
  await page.evaluate(async (id) => {
    await LMA.db.extraction.put({ id: LMA.uuid(), projectId: id, key: "manual:B", label: "B", yi: -0.4, vi: 0.05, scale: "logOR", entry: { type: "counts" } });
    await LMA.db.extraction.put({ id: LMA.uuid(), projectId: id, key: "manual:C", label: "C", yi: null, vi: null, scale: null });
  }, PID);
  await page.evaluate((id) => { location.hash = `#/project/${id}/analysis`; }, PID);
  await page.waitForSelector("#pool-run");
  await page.click("#pool-run");
  await page.waitForFunction(() => /k = 2/.test(document.getElementById("pool-out").textContent));
  const t = await page.textContent("#pool-out");
  assert.match(t, /1 included studies have no saved effect and are NOT in this pool/);
  const expect = await page.evaluate(() => LMA.metaAnalysis([-0.810930, -0.4], [0.173611, 0.05], { method: "REML" }).estimate);
  assert.ok(t.includes(expect.toFixed(4)));
  assert.ok(await page.locator("text=Demo Analysis (BCG Vaccine Data)").count());
  await page.evaluate(async (id) => { await LMA.db.extraction.put({ id: LMA.uuid(), projectId: id, key: "manual:D", label: "D", yi: 1, vi: 0.2, scale: "MD" }); }, PID);
  await page.click("#pool-run");
  await page.waitForFunction(() => /different effect scales/.test(document.getElementById("pool-out").textContent));
});
