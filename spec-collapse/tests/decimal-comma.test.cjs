// L01: partial analysis was a defect; require refusal of the whole input when any row is invalid.
// spec-collapse input limits: decimal/thousands commas and left-out lines (lane dcfix). Each test states the REQUIREMENT.
//   node --test spec-collapse/tests/decimal-comma.test.cjs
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
  base = "http://127.0.0.1:" + server.address().port + "/spec-collapse/";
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
    document.getElementById("data").value = d; document.getElementById("btn-run").click();
    const s = window.__lastSpec;
    return { text: document.querySelector("main").textContent.replace(/\s+/g, " "),
      studies: s ? s.input.studies : [] };
  }, data);
}
const FIVE = ["-0.25, 0.22, S1", "-0.15, 0.20, S2", "-0.40, 0.30, S3", "0.00, 0.18, S4", "-0.30, 0.26, S5"];
const est = (r) => r.studies.map((s) => [s.est, s.se]);

test("D01: a decimal-comma line is never analysed as different data; it is left out and named", { skip: SKIP }, async () => {
  const p = await open();
  for (const bad of ["0,4, 0,1", "0,4, 0,1, S9", "0,4\t0,1", "0,4,0,1"]) {
    // "0,4, 0,1" used to be read as effect 0, SE 4, label "0", with nothing said.
    const r = await enter(p, FIVE.concat([bad]).join("\n"));
    assert.strictEqual(r.studies.length, 0, JSON.stringify(bad) + " was analysed: " + JSON.stringify(est(r)));
    assert.match(r.text, /check line 6/, JSON.stringify(bad) + ": " + r.text);
  }
  assert.deepStrictEqual(p.errors, []);
  await p.close();
});

test("D02: a decimal or thousands comma in ONE numeric field is not read silently", { skip: SKIP }, async () => {
  const p = await open();
  // effect only, SE only, thousands in either; with and without spaces and labels
  for (const bad of ["0,4, 0.1", "1,200, 0.5", "0.5, 1,200", "0.5, 0,2", "0,4,0.1", "0.5,1,200", "0,4, 0.1, S9", "0.5, 0,2, S9"]) {
    const r = await enter(p, FIVE.concat([bad]).join("\n"));
    assert.strictEqual(r.studies.length, 0, JSON.stringify(bad) + " was analysed: " + JSON.stringify(est(r)));
    assert.match(r.text, /check line 6/, JSON.stringify(bad) + ": " + r.text);
  }
  await p.close();
});

test("D03: every left-out line is named, not only when fewer than 3 remain", { skip: SKIP }, async () => {
  const p = await open();
  const r = await enter(p, FIVE.concat(["0.4oops, 0.2", "0.3, -0.1"]).join("\n"));
  assert.strictEqual(r.studies.length, 0);
  assert.match(r.text, /check line 6, line 7/, r.text);
  const clean = await enter(p, FIVE.join("\n"));
  assert.doesNotMatch(clean.text, /Left out/);
  await p.close();
});

test("D04: labels: trailing empty fields and spacing do not change a label; quoted labels unescape \"\"", { skip: SKIP }, async () => {
  const p = await open();
  const r = await enter(p, ["0.1, 0.2, S1", "0.3, 0.25, S1,", "0.2, 0.3, S1,,", "0.4, 0.2,  trial   X ", "0.5, 0.2,,",
    '0.6, 0.3, "Smith, ""J"" 2010"', "0.7, 0.3, Smith, 2010", '0.8, 0.3, "2010"'].join("\n"));
  assert.doesNotMatch(r.text, /Left out/, r.text);
  assert.deepStrictEqual(r.studies.map((s) => s.label), ["S1", "S1", "S1", "trial X", "S5", 'Smith, "J" 2010', "Smith, 2010", "2010"]);
  // a quote opens quoting only at the start of a field; inside a label it stays a literal character, as before
  const lit = await enter(p, FIVE.concat(['0.9, 0.3, A"); cat("x']).join("\n"));
  assert.strictEqual(lit.studies.length, 6, lit.text);
  assert.strictEqual(lit.studies[5].label, 'A"); cat("x');
  // an UNQUOTED all-number label is the same shape as a decimal-comma line, so it is left out and named
  const n = await enter(p, FIVE.concat(["0.5, 0.2, 2010"]).join("\n"));
  assert.strictEqual(n.studies.length, 0);
  assert.match(n.text, /check line 6/, n.text);
  await p.close();
});

test("D05: valid lines are read exactly as before (default example, tabs, no spaces, comments)", { skip: SKIP }, async () => {
  const p = await open();
  const ex = await p.evaluate(() => window.__lastSpec.input.studies.length);
  assert.strictEqual(ex, 8, "default example");
  const r = await enter(p, ["# c", "", "-0.25,0.22,S1", "-0.15\t0.20\tS2", "-0.40, 0.30", "0.00, 0.18, S4\r", "1e-1, .2, S5"].join("\n"));
  assert.deepStrictEqual(r.studies, [{ est: -0.25, se: 0.22, label: "S1" }, { est: -0.15, se: 0.2, label: "S2" },
    { est: -0.4, se: 0.3, label: "S3" }, { est: 0, se: 0.18, label: "S4" }, { est: 0.1, se: 0.2, label: "S5" }]);
  assert.doesNotMatch(r.text, /Left out/);
  await p.close();
});
