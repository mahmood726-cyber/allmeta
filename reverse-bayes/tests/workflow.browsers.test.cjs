// Real-browser workflow test for reverse-bayes, run in Chromium (system Chrome), Firefox and WebKit.
//   PLAYWRIGHT_CORE=<dir of playwright-core> [PLAYWRIGHT_BROWSERS_PATH=...] [BROWSERS=chrome,firefox,webkit]
//   node --test reverse-bayes/tests/workflow.browsers.test.cjs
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
const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, "default-display.json"), "utf8"));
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
  test(`${kind}: default unchanged; field refusals; CSV paste/upload; checksummed receipt; R script uses imported inputs`, async (t) => {
    if (!pw) return t.skip("playwright-core not resolvable (set PLAYWRIGHT_CORE)");
    let browser;
    try { browser = await launch(kind); } catch (e) { return t.skip(`${kind} not launchable: ${e.message.split("\n")[0]}`); }
    t.diagnostic(`${kind} ${browser.version()}`);
    try {
      const ctx = await browser.newContext({ acceptDownloads: true }), page = await ctx.newPage();
      await page.route("**/*", r => r.request().url().startsWith(base) ? r.continue() : r.abort());
      const errors = []; page.on("pageerror", e => errors.push(e.message));
      await page.goto(base + "reverse-bayes/");
      await page.waitForFunction(() => !document.getElementById("tbl").hidden);
      for (const [id, f] of Object.entries(FIX)) {
        if (f.value !== undefined) assert.equal(await page.inputValue("#" + id), f.value, id);
        if (f.textContent) assert.equal(await page.textContent("#" + id), f.textContent, id);
        if (f.innerHTML) assert.equal(await page.textContent("#" + id), f.innerHTML, id);   // plain-text verdict
      }
      assert.equal(await page.getAttribute("#verdict", "role"), "status");
      // field-specific refusal clears the previous result
      await page.fill("#est", "1.6oops"); await page.click("#run");
      assert.match(await page.textContent("#verdict"), /Estimate: enter a finite number/);
      assert.equal(await page.evaluate(() => window._almLastRevBayes), null);
      assert.equal(await page.evaluate(() => document.getElementById("tbl").hidden), true);
      await page.fill("#est", "1.6"); await page.fill("#lo", "2.23"); await page.fill("#hi", "1.15"); await page.click("#run");
      assert.match(await page.textContent("#verdict"), /95% high: must be greater than lo/);
      await page.click("#export-json");
      await page.waitForFunction(() => /Analyse valid inputs/.test(document.getElementById("io-status").textContent));
      // CSV paste
      await page.fill("#csv-input", "scale,est,lo,hi,alpha\nratio,1.60,1.15,2.23,0.05"); await page.click("#import-csv");
      for (const id of ["rz", "rtau", "rint", "rlim", "rps", "statement"]) assert.equal(await page.textContent("#" + id), FIX[id].textContent, "after CSV " + id);
      await page.fill("#csv-input", "scale;est;lo;hi;alpha\nratio;1,6;1,15;2,23;0,05"); await page.click("#import-csv");
      assert.match(await page.textContent("#io-status"), /Line 2, est: decimal comma/);
      assert.equal(await page.evaluate(() => window._almLastRevBayes), null);
      // file upload, then receipt + R script for the uploaded inputs
      await page.setInputFiles("#csv-file", { name: "r.csv", mimeType: "text/csv", buffer: Buffer.from("scale,est,lo,hi,alpha\ndiff,0.35,0.12,0.58,0.05") });
      await page.waitForFunction(() => window._almLastRevBayes && window._almLastRevBayes.scale === "diff");
      let dl = page.waitForEvent("download"); await page.click("#export-json");
      const json = JSON.parse(fs.readFileSync(await (await dl).path(), "utf8"));
      assert.equal(json.payload.analysis.est, 0.35);
      assert.equal(json.checksum.value, crypto.createHash("sha256").update(JSON.stringify(json.payload)).digest("hex"));
      dl = page.waitForEvent("download"); await page.click("#export-csv");
      assert.match(fs.readFileSync(await (await dl).path(), "utf8"), /analysis\.r\.intrinsic\.scepticalP/);
      assert.match(await page.evaluate(() => RevBayesRCheck.buildScript(window._almLastRevBayes)), /est <- 0\.35/);
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}
