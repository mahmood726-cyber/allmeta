// Real-browser test for the Dataset rates plot panel, run in Chromium (system Chrome), Firefox and WebKit.
//   PLAYWRIGHT_CORE=<dir of playwright-core> [PLAYWRIGHT_BROWSERS_PATH=...] [BROWSERS=chrome,firefox,webkit]
//   node --test gsdesign/tests/dataset-plot.browsers.test.cjs
// REQUIREMENTS: the existing default outputs are unchanged before and after using the panel; bar heights are the
// entered counts; refusals name the line/field and clear old output; user text is never parsed as HTML; at a
// 360px viewport a dense plot scrolls inside its own region and does not widen the page.
// A browser that cannot be launched is reported as a SKIP with its reason, never a pass.
"use strict";
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http"), fs = require("node:fs"), path = require("node:path");
const ROOT = path.resolve(__dirname, "..", "..");
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
let pw = null;
try { pw = require(process.env.PLAYWRIGHT_CORE || "playwright-core"); } catch (e) { /* skipped below */ }
const KINDS = (process.env.BROWSERS || "chrome,firefox,webkit").split(",");
const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, "default-before.json"), "utf8"));
const text = n => n.text + n.children.map(text).join("");
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm" };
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
async function launch(kind) {
  if (kind === "chrome") return pw.chromium.launch({ executablePath: CHROME, headless: true });
  return pw[kind].launch({ headless: true });
}
const outputs = page => page.evaluate(() => Object.fromEntries(["summary", "tb", "plot", "note", "simth", "simtb", "simnote"].map(id => [id, document.getElementById(id).outerHTML])));
for (const kind of KINDS) {
  test(`${kind}: dataset plot is opt-in, draws the entered counts, refuses bad input, plot does not widen the page at 360px`, async (t) => {
    if (!pw) return t.skip("playwright-core not resolvable (set PLAYWRIGHT_CORE)");
    let browser;
    try { browser = await launch(kind); } catch (e) { return t.skip(`${kind} not launchable: ${e.message.split("\n")[0]}`); }
    t.diagnostic(`${kind} ${browser.version()}`);
    try {
      const ctx = await browser.newContext({ acceptDownloads: true }), page = await ctx.newPage();
      await page.route("**/*", r => r.request().url().startsWith(base) ? r.continue() : r.abort());
      const errors = []; page.on("pageerror", e => errors.push(e.message));
      await page.goto(base + "gsdesign/");
      await page.waitForSelector("#tb tr");
      await page.click("#simrun"); await page.waitForSelector("#simtb tr");
      assert.equal(await page.textContent("#summary"), text(FIX.outputs.summary));
      assert.deepEqual(await page.$$eval("#tb tr", trs => trs.map(tr => [...tr.cells].map(td => td.textContent))),
        FIX.outputs.tb.children.map(tr => tr.children.map(text)));
      // opt-in: collapsed, nothing is plotted until asked
      assert.equal(await page.isVisible("#dataset-results"), false);
      assert.equal(await page.isDisabled("#dataset-rscript"), true);
      const before = await outputs(page);
      assert.equal(await page.$eval("#dataset-panel", d => d.open), false, "panel is collapsed by default");
      await page.click("#dataset-panel > summary");
      await page.click("#dataset-example"); await page.click("#dataset-run");
      assert.equal(await page.isVisible("#dataset-results"), true);
      const csv = await page.inputValue("#dataset-data");
      const want = csv.trim().split("\n").slice(1).map(l => l.split(",").map(Number)).flatMap(([, , n, e]) => [n, e]);
      assert.deepEqual(await page.$$eval("#dataset-plot rect", rs => rs.map(r => Number(r.getAttribute("data-value")))), want);
      assert.equal(await page.$$eval("#dataset-table-body tr", rs => rs.length), want.length / 2);
      const dl = page.waitForEvent("download"); await page.click("#dataset-rscript");
      assert.match(fs.readFileSync(await (await dl).path(), "utf8"), /rpact::getDataset\(/);
      // refusal: line/field named, old output withdrawn, markup shown as text
      await page.fill("#dataset-data", "stage,group,n,events\n1,1,10,<img src=x onerror=alert(1)>");
      assert.equal(await page.isVisible("#dataset-results"), false);
      await page.click("#dataset-run");
      assert.match(await page.textContent("#dataset-status"), /line 2.*events/i);
      assert.equal(await page.$$eval("#dataset-status img", x => x.length), 0);
      assert.equal(await page.$$eval("#dataset-plot rect", x => x.length), 0);
      assert.deepEqual(await outputs(page), before, "existing outputs unchanged by the dataset panel");
      // narrow viewport, dense plot: the plot scrolls in its own region and must not widen the page
      await page.setViewportSize({ width: 360, height: 800 });
      await page.fill("#dataset-data", ["stage,group,n,events", "1,1,10,4"].join("\n")); await page.click("#dataset-run");
      const widthBefore = await page.evaluate(() => document.documentElement.scrollWidth);
      const rows = []; for (let s = 1; s <= 8; s++) for (let g = 1; g <= 6; g++) rows.push(`${s},${g},${50 + g},${g}`);
      await page.fill("#dataset-data", "stage,group,n,events\n" + rows.join("\n")); await page.click("#dataset-run");
      assert.equal(await page.$$eval("#dataset-plot rect", x => x.length), 96);
      const m = await page.evaluate(() => {
        const region = document.getElementById("dataset-plot").parentElement;
        return { page: document.documentElement.scrollWidth, view: document.documentElement.clientWidth, inner: region.scrollWidth, box: region.clientWidth };
      });
      // The existing page already scrolls sideways at 360px (its own grid); the dense plot must not widen it.
      assert.equal(m.page, widthBefore, `dense plot widened the page: ${JSON.stringify(m)}`);
      assert.ok(m.box <= m.view, `plot region wider than the viewport: ${JSON.stringify(m)}`);
      assert.ok(m.inner > m.box, `plot region should scroll instead: ${JSON.stringify(m)}`);
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}
