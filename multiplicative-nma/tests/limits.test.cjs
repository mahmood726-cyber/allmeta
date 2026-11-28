// multiplicative-nma (network UWLS) input limits: decimal commas and left-out lines (lane mnmafix, P29 network page).
// Each test states the REQUIREMENT.
//   node --test multiplicative-nma/tests/limits.test.cjs
// Needs a browser and playwright-core (PLAYWRIGHT_CORE=<dir> or resolvable); SKIPPED (not run, never passed)
// without them. BROWSER=chromium (system Chrome, default) | firefox | webkit (playwright-managed builds via
// PLAYWRIGHT_BROWSERS_PATH). Serves this checkout on its own server (MNMA_TEST_PORT, default any free port).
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
  await new Promise((r) => server.listen(+(process.env.MNMA_TEST_PORT || 0), "127.0.0.1", r));
  base = "http://127.0.0.1:" + server.address().port + "/multiplicative-nma/";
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
  await p.evaluate((d) => { document.getElementById("data").value = d; document.getElementById("btn-run").click(); }, data);
  return p.evaluate(() => ({ out: document.getElementById("out").textContent,
    text: document.querySelector("main").textContent.replace(/\s+/g, " "),
    snap: window.AlmRCheck && window.AlmRCheck._state() }));
}
const FIVE = ["A, B, 0.50, 0.20", "A, C, 0.80, 0.25", "B, C, 0.40, 0.30", "A, B, 0.65, 0.28", "A, C, 0.70, 0.22"];
const rows = (r) => (r.snap ? r.snap.rows.length : 0);

test("N01: a decimal-comma contrast is never fitted as different data; it is left out and named", { skip: SKIP }, async () => {
  const p = await open();
  // "A, B, 0,4, 0,1" used to be read as effect 0, SE 4, study label "0", with nothing said.
  const r = await enter(p, FIVE.concat(["A, B, 0,4, 0,1"]).join("\n"));
  assert.strictEqual(rows(r), 5, "decimal-comma line was fitted (effect 0, SE 4)");
  assert.ok(!r.snap.rows.some((x) => x.yi === 0 && x.sei === 4), "row yi=0, sei=4 present");
  assert.match(r.text, /Left out[^.]*line 6/, r.text);
  // with a study label after the decimal-comma numbers
  const l = await enter(p, FIVE.concat(["A, C, 0,40, 0,10, Smith"]).join("\n"));
  assert.strictEqual(rows(l), 5, "labelled decimal-comma line was fitted (effect 0, SE 40)");
  assert.match(l.text, /Left out[^.]*line 6/, l.text);
  assert.deepStrictEqual(p.errors, []);
  await p.close();
});

test("N02: every left-out line is named, not only when too few remain", { skip: SKIP }, async () => {
  const p = await open();
  const r = await enter(p, FIVE.concat(["A, B, 0.4oops, 0.2", "A, C, 0.3, -0.1"]).join("\n"));
  assert.strictEqual(rows(r), 5);
  assert.match(r.text, /Left out[^.]*line 6, line 7; 5 rows fitted/, r.text);
  // also when the network is refused as multi-arm or cannot be fitted
  const m = await enter(p, FIVE.concat(["A, B, 0.3, 0.2, s1", "A, C, 0.3, 0.2, s1", "A, B, x, 0.2"]).join("\n"));
  assert.match(m.out, /multi-arm/);
  assert.match(m.text, /Left out[^.]*line 8/, m.text);
  const clean = await enter(p, FIVE.join("\n"));
  assert.doesNotMatch(clean.text, /Left out/);
  await p.close();
});

test("N03: valid lines are read as before; a label may contain commas or be a single number", { skip: SKIP }, async () => {
  const p = await open();
  const ex = await p.evaluate(() => window.AlmRCheck._state().rows.length);
  assert.strictEqual(ex, 5, "default example");
  const r = await enter(p, FIVE.concat(["A, B, 0.5, 0.2, 2010", "A\tC\t0.6\t0.3\ttrial X", "A, B\t0.55\t0.25",
    "B, C, 0.45, 0.31, Smith, 2010", 'B, C, 0.35, 0.29, "Jones, 2012"']).join("\n"));
  assert.strictEqual(rows(r), 10, r.text);
  assert.doesNotMatch(r.text, /Left out/);
  // labels with commas are whole labels: "Smith, 2010" and "Smith, 2012" are two studies, not one multi-arm study
  const two = await enter(p, FIVE.concat(["A, B, 0.5, 0.2, Smith, 2010", "A, C, 0.6, 0.2, Smith, 2012"]).join("\n"));
  assert.doesNotMatch(two.out, /multi-arm/, two.out);
  assert.strictEqual(rows(two), 7);
  await p.close();
});
