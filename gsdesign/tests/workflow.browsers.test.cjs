// Real-browser workflow test for gsdesign, run in Chromium (system Chrome), Firefox and WebKit.
//   PLAYWRIGHT_CORE=<dir of playwright-core> [PLAYWRIGHT_BROWSERS_PATH=...] [BROWSERS=chrome,firefox,webkit]
//   node --test gsdesign/tests/workflow.browsers.test.cjs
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
  await new Promise(r => server.listen(0, "127.0.0.1", r));      // OS-assigned free port
  base = `http://127.0.0.1:${server.address().port}/`;
});
after(() => server && server.close());
async function launch(kind) {
  if (kind === "chrome") return pw.chromium.launch({ executablePath: CHROME, headless: true });
  return pw[kind].launch({ headless: true });
}
for (const kind of KINDS) {
  test(`${kind}: default unchanged; atomic settings CSV; checksummed results incl. simulation; warnings`, async (t) => {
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
      const rows = () => page.$$eval("#tb tr", trs => trs.map(tr => [...tr.cells].map(td => td.textContent)));
      assert.deepEqual(await rows(), FIX.outputs.tb.children.map(tr => tr.children.map(text)));
      assert.equal(await page.textContent("#summary"), text(FIX.outputs.summary));
      assert.equal(await page.textContent("#note"), text(FIX.outputs.note));
      assert.match(await page.textContent("#design-warning"), /Nominal p-values/);
      // atomic import: an unknown field on line 3 leaves K untouched
      await page.fill("#settings-paste", "field,value\nK,3\nunknown,1"); await page.click("#settings-apply");
      assert.match(await page.textContent("#workflow-status"), /CSV line 3: unknown field unknown/);
      assert.equal(await page.inputValue("#K"), "4");
      await page.fill("#settings-paste", 'field,value\nK,3\ntiming,"0.3, 0.6, 1"\niter,500'); await page.click("#settings-apply");
      assert.equal(await page.inputValue("#K"), "3");
      assert.equal(await page.$$eval("#tb tr", t => t.length), 0, "previous boundaries withdrawn");
      await page.click("#run"); await page.waitForSelector("#tb tr");
      assert.equal((await rows()).length, 3);
      await page.click("#simrun"); await page.waitForSelector("#simtb tr");
      let dl = page.waitForEvent("download"); await page.click("#export-json");
      const json = JSON.parse(fs.readFileSync(await (await dl).path(), "utf8"));
      assert.equal(json.payload.inputs.timing, "0.3, 0.6, 1");
      assert.equal(json.payload.results.boundaries.length, 3);
      assert.equal(json.payload.results.simulation.rows.length, 5);
      assert.equal(json.checksum.value, crypto.createHash("sha256").update(JSON.stringify(json.payload)).digest("hex"));
      dl = page.waitForEvent("download"); await page.click("#export-csv");
      assert.match(fs.readFileSync(await (await dl).path(), "utf8"), /results\.simulation\.rows\.0/);
      // a design edit withdraws the export
      await page.fill("#alpha", "0.01"); await page.dispatchEvent("#alpha", "input");
      await page.click("#export-json");
      await page.waitForFunction(() => /Compute valid boundaries/.test(document.getElementById("workflow-status").textContent));
      // file upload of a binding-futility design, warning text
      await page.setInputFiles("#settings-file", { name: "s.csv", mimeType: "text/csv", buffer: Buffer.from("field,value\nalpha,0.025\nfut,hsd\nfparam,-2\nbind,1\n") });
      await page.waitForFunction(() => document.getElementById("bind").value === "1");
      await page.click("#run"); await page.waitForSelector("#tb tr");
      assert.match(await page.textContent("#design-warning"), /Binding futility/);
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}
