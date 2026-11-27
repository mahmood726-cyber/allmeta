// p-curve R user path: the generated R script carries the page's CURRENT inputs
// and, run in fresh R, prints an honest MATCH n/n for the default example and for
// pasted data (plus MISMATCH when a page value is tampered with).
//   node --test p-curve/tests/rpath.test.cjs
// Needs system Chrome, playwright-core (PLAYWRIGHT_CORE=<dir> or resolvable) and
// Rscript (RSCRIPT=<path>; default R 4.6.0). R_LIBS is passed through (puniform).
"use strict";
const { test, before, after } = require("node:test");
const assert = require("node:assert");
const http = require("node:http"), fs = require("node:fs"), path = require("node:path"), os = require("node:os");
const { execFileSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..", "..");
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const RSCRIPT = process.env.RSCRIPT || "C:/Program Files/R/R-4.6.0/bin/Rscript.exe";
let chromium = null;
try { chromium = require(process.env.PLAYWRIGHT_CORE || "playwright-core").chromium; } catch (e) { /* skipped below */ }
const READY = !!chromium && fs.existsSync(CHROME) && fs.existsSync(RSCRIPT);
const SKIP = READY ? false : "needs system Chrome, playwright-core and Rscript";

const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm" };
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
  await new Promise((r) => server.listen(Number(process.env.PCURVE_TEST_PORT || 0), "127.0.0.1", r));
  base = "http://127.0.0.1:" + server.address().port + "/";
  browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--headless=new"] });
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); });

function runR(script) {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pcurve-r-")), "check.R");
  fs.writeFileSync(f, script);
  return execFileSync(RSCRIPT, ["--vanilla", f], { encoding: "utf8", env: process.env, timeout: 120000 });
}
async function scriptFor(setup) {
  const page = await browser.newPage();
  await page.goto(base + "p-curve/", { waitUntil: "load" });
  await setup(page);
  const s = await page.evaluate(() => window.PCurveRCheck.buildScript(window._almLastPcurve()));
  const shown = await page.evaluate(() => document.querySelector('[data-q="fisher_chisq"]').textContent);
  await page.close();
  return { s, shown };
}
function assertMatch(out) {
  const m = /^MATCH (\d+)\/(\d+)/m.exec(out);
  assert.ok(m, "no MATCH line:\n" + out);
  assert.strictEqual(m[1], m[2]);
  assert.ok(+m[2] >= 12, "fewer than the 12 base-R quantities were checked:\n" + out);
  assert.doesNotMatch(out, /DIFFERS|MISMATCH/);
}

test("default example: script carries the example p-values and R prints MATCH", { skip: SKIP }, async () => {
  const { s } = await scriptFor(async (p) => { await p.click("#btn-run"); });
  assert.match(s, /^p <- c\(0\.001, 0\.003, 0\.002, 0\.008, 0\.012, 0\.004, 0\.006, 0\.001, 0\.017, 0\.005, 0\.009, 0\.002\)/m);
  assert.match(s, /^test_family <- "z"/m);
  assertMatch(runR(s));
});

test("pasted data, t family df=30: script carries the user's inputs and R prints MATCH", { skip: SKIP }, async () => {
  const { s, shown } = await scriptFor(async (p) => {
    await p.fill("#src", "0.004\n0.021\n0.038\n0.011\n0.049\n0.002\n0.027\n0.016\n0.0007");
    await p.selectOption("#test", "t"); await p.fill("#df", "30"); await p.click("#btn-run");
  });
  assert.match(s, /^p <- c\(0\.004, 0\.021, 0\.038, 0\.011, 0\.049, 0\.002, 0\.027, 0\.016, 0\.0007\)/m);
  assert.match(s, /^test_family <- "t"/m);
  assert.match(s, /^df <- 30 /m);
  assert.ok(!/0\.017/.test(s.split("\n").find((l) => l.startsWith("p <- "))), "stale example data in script");
  const out = runR(s);
  assertMatch(out);
  // the page's displayed chi-square appears (rounded) in R's own value
  const rv = +/^fisher_chisq\s+\S+\s+(\S+)/m.exec(out)[1];
  assert.strictEqual(rv.toFixed(2), shown.replace(/^.*=\s*/, ""));
});

test("honesty: a tampered page value makes R print MISMATCH", { skip: SKIP }, async () => {
  const { s } = await scriptFor(async (p) => { await p.click("#btn-run"); });
  const bad = s.replace(/fisher_chisq = ([0-9.]+)/, (m, v) => "fisher_chisq = " + (parseFloat(v) + 0.01));
  assert.notStrictEqual(bad, s);
  const out = runR(bad);
  assert.match(out, /^MISMATCH \d+\/\d+/m);
  assert.match(out, /^fisher_chisq .* DIFFERS$/m);
});

// Pasted data with extremely small p-values (8 significant trials of metadat::dat.bcg,
// two-sided p down to 2.2e-24). The page shows p-uniform 3.6609 [1.9658, 5.4623]; the
// script must reproduce it. qnorm(1 - p/2) rounds 1 - 2.2e-24 to 1 and returns Inf, so
// puniform returned NA for est/CI and the script printed MISMATCH 14/17 (seen on the
// live page, Nov 2026). The upper-tail quantile qnorm(p/2, lower.tail = FALSE) is finite.
// Requires puniform in R_LIBS: without it the five p-uniform quantities are NOT CHECKED
// and this test cannot test anything, so it is skipped rather than passed.
let HAVE_PU = false;
if (READY) {
  try { HAVE_PU = /^TRUE/.test(execFileSync(RSCRIPT, ["--vanilla", "-e", "cat(requireNamespace('puniform', quietly=TRUE))"], { encoding: "utf8", env: process.env })); } catch (e) { HAVE_PU = false; }
}
test("pasted tiny p-values: p-uniform est/CI are finite in R and R prints MATCH 25/25", { skip: SKIP || (HAVE_PU ? false : "needs puniform in R_LIBS") }, async () => {
  const tiny = ["0.000325564", "0.0364664", "2.18074e-24", "3.0833e-21", "0.000598463", "0.0481541", "3.88081e-07", "0.00231883"];
  const { s } = await scriptFor(async (p) => { await p.fill("#src", tiny.join("\n")); await p.click("#btn-run"); });
  assert.match(s, /2\.18074e-24/);
  const out = runR(s);
  assert.match(out, /^pu_est\s+3\.66\d*\s+3\.66\d*\s+\S+\s+ok$/m, "p-uniform estimate not reproduced:\n" + out);
  // 17 existing quantities + 8 binomial/power quantities now displayed (P25 addendum 2, H5)
  assert.match(out, /^MATCH 25\/25/m, out);
});

// Statistics mode: mixed families with signs (24 quantities, + pu_ksig and the 12 fixed-effect / publication-bias rows of
// lane pcx2 = 37; p-uniform* is reported NOT CHECKED), and unsigned families with the p-uniform block refused (19).
test("statistics mode, mixed signed families: R reproduces every displayed quantity", { skip: SKIP || (HAVE_PU ? false : "needs puniform in R_LIBS") }, async () => {
  const { s } = await scriptFor(async (p) => {
    await p.selectOption("#test", "stat");
    await p.fill("#src", "F(1,45)=9.3 +\nt(38)=2.7\nr(61)=.41\nchi2(1)=6.9 +\nz=3.1\nt(17)=3.2\nF(1,72)=5.1 +\nz=-2.4\np=.31 -"); await p.click("#btn-run");
  });
  const out = runR(s); assertMatch(out); assert.match(out, /^MATCH 37\/37/m, out); assert.match(out, /^NOT CHECKED: the 13 p-uniform\* quantities/m, out);
  const bad = s.replace(/power_lb = ([0-9.]+)/, (m, v) => "power_lb = " + (parseFloat(v) + 0.01)); assert.notStrictEqual(bad, s);
  assert.match(runR(bad), /^power_lb .* DIFFERS$/m);
});
test("statistics mode, F(df1>1) and chi2(df>1): p-curve block checked, p-uniform not part of the count", { skip: SKIP }, async () => {
  const { s } = await scriptFor(async (p) => { await p.selectOption("#test", "stat"); await p.fill("#src", "F(4,33)=5.2\nF(2,18)=6.6\nchi2(5)=17\nchi2(3)=9.9"); await p.click("#btn-run"); });
  const out = runR(s); assertMatch(out); assert.match(out, /^MATCH 19\/19/m, out);
});
