// reporting-bias (Egger box) input limits: decimal/thousands commas and left-out lines (lane dcfix). Each test states the REQUIREMENT.
//   node --test reporting-bias/tests/decimal-comma.test.cjs
// Needs a browser and playwright-core (PLAYWRIGHT_CORE=<dir> or resolvable); SKIPPED (not run, never passed)
// without them. BROWSER=chromium (system Chrome, default) | firefox | webkit (playwright-managed builds via
// PLAYWRIGHT_BROWSERS_PATH). Serves this checkout on its own server (any free port).
"use strict";
const { test, before, after } = require("node:test");
const assert = require("node:assert");
const http = require("node:http"), fs = require("node:fs"), path = require("node:path");

const ROOT = path.resolve(__dirname, "..", "..");
const KIND = process.env.BROWSER || "chromium";
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
let engine = null;
try { engine = require(process.env.PLAYWRIGHT_CORE || "playwright-core")[KIND]; } catch (e) { /* skipped below */ }
const READY = !!engine && (KIND !== "chromium" || fs.existsSync(CHROME));
const SKIP = READY ? false : "needs a browser and playwright-core";

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
let server, base, browser;
before(async () => {
  if (!READY) return;
  server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = "http://127.0.0.1:" + server.address().port + "/reporting-bias/";
  browser = KIND === "chromium"
    ? await engine.launch({ executablePath: CHROME, headless: true, args: ["--headless=new"] })
    : await engine.launch({ headless: true });
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); });

async function open() {
  const page = await browser.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(String(e)));
  await page.goto(base, { waitUntil: "load" });
  return page;
}
async function enter(p, data) {
  return p.evaluate((d) => {
    const el = document.getElementById("eff"); el.value = d; el.dispatchEvent(new Event("input"));
    const e = window.__egger;
    return { text: document.querySelector("main").textContent.replace(/\s+/g, " "), k: e ? e.k : 0,
      intercept: e ? e.intercept : null };
  }, data);
}
const FIVE = ["-0.42, 0.18", "-0.31, 0.20", "-0.55, 0.25", "-0.18, 0.15", "-0.62, 0.30"];

test("E01: a decimal-comma line never enters Egger's regression as different data; it is left out and named", { skip: SKIP }, async () => {
  const p = await open();
  const ref = await enter(p, FIVE.join("\n"));
  for (const bad of ["0,4, 0,1", "0,4, 0,1, S9", "0,4\t0,1", "0,4,0,1"]) {
    // "0,4, 0,1" used to enter the regression as effect 0, SE 4, with nothing said.
    const r = await enter(p, FIVE.concat([bad]).join("\n"));
    assert.strictEqual(r.k, 0, JSON.stringify(bad) + " entered the regression");
    assert.strictEqual(r.intercept, null);
    assert.match(r.text, /Input refused.*line 6/, JSON.stringify(bad) + ": " + r.text);
  }
  assert.deepStrictEqual(p.errors, []);
  await p.close();
});

test("E02: a decimal or thousands comma in ONE numeric field is not read silently", { skip: SKIP }, async () => {
  const p = await open();
  for (const bad of ["0,4, 0.1", "1,200, 0.5", "0.5, 1,200", "0.5, 0,2", "0,4,0.1", "0.5,1,200", "0,4, 0.1, S9", "0.5, 0,2, S9"]) {
    const r = await enter(p, FIVE.concat([bad]).join("\n"));
    assert.strictEqual(r.k, 0, JSON.stringify(bad) + " entered the regression");
    assert.match(r.text, /Input refused.*line 6/, JSON.stringify(bad) + ": " + r.text);
  }
  await p.close();
});

test("E03: every line left out of the regression is named (they used to be dropped silently)", { skip: SKIP }, async () => {
  const p = await open();
  const r = await enter(p, FIVE.concat(["0.4oops, 0.2", "0.3, -0.1", "x, 0.2"]).join("\n"));
  assert.strictEqual(r.k, 0);
  assert.match(r.text, /Input refused.*line 6, line 7, line 8/, r.text);
  // also when too few remain for the test
  const few = await enter(p, ["0.1, 0.2", "0,4, 0,1"].join("\n"));
  assert.match(few.text, /Input refused.*line 2/, few.text);
  const clean = await enter(p, FIVE.join("\n"));
  assert.doesNotMatch(clean.text, /Input refused/);
  await p.close();
});

test("E04: trailing empty fields, quoted labels (with \"\") and text labels are accepted; an unquoted number after the SE is not", { skip: SKIP }, async () => {
  const p = await open();
  const ref = await enter(p, FIVE.join("\n"));
  const r = await enter(p, ["-0.42, 0.18,", "-0.31, 0.20,,", '-0.55, 0.25, "Smith, ""J"" 2010"', '-0.18, 0.15, Smith "J", 2010', '-0.62, 0.30, "2010"'].join("\n"));
  assert.doesNotMatch(r.text, /Input refused/, r.text);
  assert.strictEqual(r.k, 5); assert.strictEqual(r.intercept, ref.intercept);
  const n = await enter(p, FIVE.concat(["0.5, 0.2, 2010"]).join("\n"));
  assert.strictEqual(n.k, 0);
  assert.match(n.text, /Input refused.*line 6/, n.text);
  await p.close();
});

test("E05: valid lines give exactly the regression they gave before (default example, tabs, no spaces, comments)", { skip: SKIP }, async () => {
  const p = await open();
  const ex = await p.evaluate(() => window.__egger.k);
  assert.strictEqual(ex, 7, "default example");
  const ref = await enter(p, FIVE.join("\n"));
  const r = await enter(p, ["# c", "", "-0.42,0.18", "-0.31\t0.20", "-0.55, 0.25", "-0.18, 0.15\r", "-0.62, 0.30"].join("\n"));
  assert.strictEqual(r.k, 5); assert.strictEqual(r.intercept, ref.intercept);
  assert.doesNotMatch(r.text, /Input refused/);
  await p.close();
});
