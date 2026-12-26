// Real-browser workflow test for median-to-mean, run in Chromium (system Chrome), Firefox and WebKit.
//   PLAYWRIGHT_CORE=<dir of playwright-core> [PLAYWRIGHT_BROWSERS_PATH=...] [BROWSERS=chrome,firefox,webkit]
//   node --test median-to-mean/tests/workflow.browsers.test.cjs
// A browser that cannot be launched is reported as a SKIP with its reason, never a pass.
"use strict";
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http"), fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");
const ROOT = path.resolve(__dirname, "..", "..");
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
let pw = null;
try { pw = require(process.env.PLAYWRIGHT_CORE || "playwright-core"); } catch (e) { /* skipped below */ }
const KINDS = (process.env.BROWSERS || "chrome,firefox,webkit").split(",");
const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/default-page.json"), "utf8"));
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
  await new Promise(r => server.listen(0, "127.0.0.1", r));      // OS-assigned free port
  base = `http://127.0.0.1:${server.address().port}/`;
});
after(() => server && server.close());

async function launch(kind) {
  if (kind === "chrome") return pw.chromium.launch({ executablePath: CHROME, headless: true });
  return pw[kind].launch({ headless: true });
}
for (const kind of KINDS) {
  test(`${kind}: default unchanged; invalid input clears estimates; CSV paste/upload; checksummed downloads`, async (t) => {
    if (!pw) return t.skip("playwright-core not resolvable (set PLAYWRIGHT_CORE)");
    let browser;
    try { browser = await launch(kind); } catch (e) { return t.skip(`${kind} not launchable: ${e.message.split("\n")[0]}`); }
    t.diagnostic(`${kind} ${browser.version()}`);
    try {
      const ctx = await browser.newContext({ acceptDownloads: true }), page = await ctx.newPage();
      await page.route("**/*", r => r.request().url().startsWith(base) ? r.continue() : r.abort());
      const errors = []; page.on("pageerror", e => errors.push(e.message));
      await page.goto(base + "median-to-mean/");
      await page.waitForSelector("#results-body tr");
      const rowsText = () => page.$$eval("#results-body tr", trs => trs.map(tr => tr.textContent));
      const expected = await page.evaluate(rows => rows.map(h => { const t = document.createElement("tbody"); t.innerHTML = "<tr>" + h + "</tr>"; return t.textContent; }), FIX.table);
      const before = await rowsText();
      assert.deepEqual(before, expected, "default table differs from the pre-change fixture");
      // L01 replaces the defective archived P18 behavior: blank q1 must clear the estimates.
      await page.fill("#q1", ""); await page.click("#btn-run");
      assert.equal((await rowsText()).length, 0);
      assert.equal(await page.getAttribute("#q1", "aria-invalid"), "true");
      assert.match(await page.textContent("#input-check"), /q1/);
      assert.match(await page.textContent("#warn-slot"), /No estimate is shown/);
      await page.click("#export-json");
      await page.waitForFunction(() => /Estimate valid inputs/.test(document.getElementById("export-status").textContent));
      await page.fill("#q1", "3.5"); await page.click("#btn-run");
      assert.deepEqual(await rowsText(), before);
      assert.equal(await page.getAttribute("#q1", "aria-invalid"), null);
      // CSV paste -> C3, then checksummed JSON download
      await page.click("summary");
      await page.fill("#csv-input", "n,q1,m,q3\n50,3,4,6"); await page.click("#btn-import");
      assert.equal(await page.inputValue("#scenario"), "C3");
      let dl = page.waitForEvent("download"); await page.click("#export-json");
      const json = JSON.parse(fs.readFileSync(await (await dl).path(), "utf8"));
      assert.equal(json.payload.inputs.m, 4);
      assert.equal(json.payload.results.estimates.length, 3);
      assert.equal(json.checksum, crypto.createHash("sha256").update(JSON.stringify(json.payload)).digest("hex"));
      dl = page.waitForEvent("download"); await page.click("#export-csv");
      assert.match(fs.readFileSync(await (await dl).path(), "utf8"), /sha256/);
      // bad CSV keeps the analysis
      await page.fill("#csv-input", "n;q1;m;q3\n50;3,5;4,8;6,1"); await page.click("#btn-import");
      assert.match(await page.textContent("#import-status"), /decimal-comma/);
      assert.equal(await page.inputValue("#scenario"), "C3");
      // file upload -> C2
      await page.setInputFiles("#csv-file", { name: "s.csv", mimeType: "text/csv", buffer: Buffer.from("n,a,m,b\n50,1,4,9") });
      await page.waitForFunction(() => document.getElementById("scenario").value === "C2");
      assert.equal((await rowsText()).length, 2);
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}
