// Real-browser workflow test for poth, run in Chromium (system Chrome), Firefox and WebKit.
//   PLAYWRIGHT_CORE=<dir of playwright-core> [PLAYWRIGHT_BROWSERS_PATH=...] [BROWSERS=chrome,firefox,webkit]
//   node --test poth/tests/workflow.browsers.test.cjs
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
const FIX = fs.readFileSync(path.join(__dirname, "default-result.html"), "utf8");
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
  await new Promise(r => server.listen(0, "127.0.0.1", r));      // OS-assigned free port
  base = `http://127.0.0.1:${server.address().port}/`;
});
after(() => server && server.close());
async function launch(kind) {
  if (kind === "chrome") return pw.chromium.launch({ executablePath: CHROME, headless: true });
  return pw[kind].launch({ headless: true });
}
for (const kind of KINDS) {
  test(`${kind}: default unchanged; CSV upload/paste with line errors; checksummed JSON/CSV/R downloads; stale exports disabled`, async (t) => {
    if (!pw) return t.skip("playwright-core not resolvable (set PLAYWRIGHT_CORE)");
    let browser;
    try { browser = await launch(kind); } catch (e) { return t.skip(`${kind} not launchable: ${e.message.split("\n")[0]}`); }
    t.diagnostic(`${kind} ${browser.version()}`);
    try {
      const ctx = await browser.newContext({ acceptDownloads: true }), page = await ctx.newPage();
      await page.route("**/*", r => r.request().url().startsWith(base) ? r.continue() : r.abort());
      const errors = []; page.on("pageerror", e => errors.push(e.message));
      await page.goto(base + "poth/");
      await page.waitForSelector("#out .big");
      const expected = await page.evaluate(h => { const d = document.createElement("div"); d.innerHTML = h; return d.textContent; }, FIX);
      assert.equal(await page.textContent("#out"), expected, "default result differs from the pre-change fixture");
      assert.equal(await page.textContent("#out .big"), "0.629");
      await page.click("summary");
      const source = 'score,treatment\n0.8,"Drug A, oral"\n0.2,Drug B';
      await page.setInputFiles("#csv-file", { name: "scores.csv", mimeType: "text/csv", buffer: Buffer.from(source) });
      await page.waitForFunction(() => document.getElementById("transfer-status").textContent.includes("imported and checked"));
      assert.match(await page.textContent("#out table"), /Drug A, oral/);
      const got = {};
      for (const kind2 of ["json", "csv", "r"]) {
        const dl = page.waitForEvent("download"); await page.click("#export-" + kind2);
        got[kind2] = fs.readFileSync(await (await dl).path(), "utf8");
      }
      const rec = JSON.parse(got.json);
      assert.equal(rec.payload.sourceCSV, source);
      assert.equal(rec.payload.results.n, 2);
      assert.equal(rec.checksum, crypto.createHash("sha256").update(JSON.stringify(rec.payload)).digest("hex"));
      assert.ok(got.csv.includes(rec.checksum) && got.r.includes(rec.checksum));
      assert.match(got.r, /poth::poth\(x = scores\)/);
      await page.fill("#csv-paste", "score;treatment\n0,8;A"); await page.click("#btn-import");
      assert.match(await page.textContent("#transfer-status"), /line 2.*decimal comma/i);
      assert.equal(await page.isDisabled("#export-json"), true);
      await page.click("#btn-example");
      assert.equal(await page.textContent("#out"), expected);
      assert.equal(await page.isDisabled("#export-json"), false);
      await page.fill("#data", "bad\n0.2,B");
      assert.equal(await page.isDisabled("#export-json"), true);
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}
