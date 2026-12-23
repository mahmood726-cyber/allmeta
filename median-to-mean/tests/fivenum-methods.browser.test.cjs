// B8: the "More methods (metafor conv.fivenum)" panel in a real browser (Chromium via playwright).
//   node --test median-to-mean/tests/fivenum-methods.browser.test.cjs
// A browser that cannot be launched is a SKIP with its reason, never a pass.
"use strict";
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http"), fs = require("node:fs"), path = require("node:path");
const ROOT = path.resolve(__dirname, "..", "..");
const oracle = require("./fixtures/fivenum-methods-oracle.json");
let pw = null;
try { pw = require(process.env.PLAYWRIGHT_CORE || "playwright"); } catch (e) { /* skipped below */ }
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
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}/`;
});
after(() => server && server.close());

async function launch() {
  if (!pw) return { skip: "playwright not installed" };
  for (const opts of [{}, { executablePath: "/opt/pw-browsers/chromium" }, { channel: "chrome" }]) {
    try { return { browser: await pw.chromium.launch(Object.assign({ headless: true }, opts)) }; } catch (e) { /* next */ }
  }
  return { skip: "no Chromium could be launched" };
}

test("panel estimates many studies with per-study skewness flags; original table unchanged", async (t) => {
  const { browser, skip } = await launch();
  if (skip) return t.skip(skip);
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(String(e)));
    await page.route("**/*", r => r.request().url().startsWith(base) ? r.continue() : r.abort());
    await page.goto(base + "median-to-mean/");
    await page.waitForSelector("#results-body tr");
    const before = await page.locator("#results-body").innerText();
    assert.equal(await page.locator("#fm-panel").isHidden(), true);
    await page.click("#fm-open");
    assert.equal(await page.getAttribute("#fm-open", "aria-expanded"), "true");
    const ids = ["los-days", "crp", "age", "c1-skew-n10", "n-below-5"];
    const by = Object.fromEntries(oracle.studies.map(s => [s.id, s]));
    const f = x => x === null ? "" : String(x);
    await page.fill("#fm-input", "study,n,min,q1,median,q3,max\n" + ids.map(id => { const s = by[id]; return [id, s.n, f(s.min), f(s.q1), f(s.median), f(s.q3), f(s.max)].join(","); }).join("\n"));
    await page.selectOption("#fm-mean", "hozo2005");
    await page.selectOption("#fm-sd", "hozo2005");
    await page.uncheck("#fm-test");
    await page.click("#fm-run");
    const rows = await page.locator("#fm-body tr").allInnerTexts();
    assert.equal(rows.length, ids.length);
    const run = oracle.runs.find(r => r.id === "hozo2005");
    ids.forEach((id, i) => {
      const r = run.rows.find(x => x.id === id);
      const cells = rows[i].split("\t");
      assert.equal(cells[0], id);
      assert.equal(cells[4], r.mean === null ? "—" : r.mean.toFixed(3), id + " mean");
      assert.equal(cells[5], r.sd === null ? "—" : r.sd.toFixed(3), id + " sd");
      assert.equal(cells[8], r.sig === null ? "not assessed" : r.sig ? "significant skewness" : "no significant skewness", id + " flag");
    });
    assert.match(await page.locator("#fm-status").innerText(), /5 studies: 2 with mean and SD/);
    assert.equal(await page.locator("#fm-download-r").isDisabled(), false);
    // editing invalidates the downloads
    await page.selectOption("#fm-sd", "default");
    assert.equal(await page.locator("#fm-download-r").isDisabled(), true);
    // "Use the inputs above" copies the current single-study inputs
    await page.click("#fm-use-current");
    assert.match(await page.inputValue("#fm-input"), /Current input,50,2\.1,3\.5,4\.8,6\.1,9\.9/);
    await page.click("#fm-run");
    assert.equal(await page.locator("#fm-body tr").count(), 1);
    assert.equal(await page.locator("#results-body").innerText(), before, "the original estimates are unchanged");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("qe / bc / mln in the panel: selects pair up, estimates match the R reference, original table unchanged", async (t) => {
  const { browser, skip } = await launch();
  if (skip) return t.skip(skip);
  const ref = require("./fixtures/estmeansd-ref.json");
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(String(e)));
    await page.route("**/*", r => r.request().url().startsWith(base) ? r.continue() : r.abort());
    await page.goto(base + "median-to-mean/");
    await page.waitForSelector("#results-body tr");
    const before = await page.locator("#results-body").innerText();
    await page.click("#fm-open");
    const ids = ["los-days", "crp", "age", "ef-fraction"];
    const by = Object.fromEntries(ref.studies.map(s => [s.id, s]));
    const f = x => x === null ? "" : String(x);
    await page.fill("#fm-input", "study,n,min,q1,median,q3,max\n" + ids.map(id => { const s = by[id]; return [id, s.n, f(s.min), f(s.q1), f(s.median), f(s.q3), f(s.max)].join(","); }).join("\n"));
    for (const m of ["qe", "bc", "mln"]) {
      await page.selectOption("#fm-mean", m);
      assert.equal(await page.inputValue("#fm-sd"), m, "SD method follows the mean method");
      await page.click("#fm-run");
      const rows = await page.locator("#fm-body tr").allInnerTexts();
      ids.forEach((id, i) => {
        const cells = rows[i].split("\t"), r = by[id][m];
        assert.equal(cells[4], r.mean.toFixed(3), m + " " + id + " mean");
        assert.equal(cells[5], r.sd.toFixed(3), m + " " + id + " sd");
        if (m === "qe") assert.equal(cells[3], r.dist === "log-normal" ? "lnorm" : r.dist, id + " dist");
      });
    }
    await page.selectOption("#fm-sd", "wan2014");
    assert.equal(await page.inputValue("#fm-mean"), "default", "leaving an estmeansd method resets the other select");
    assert.equal(await page.locator("#results-body").innerText(), before, "the original estimates are unchanged");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("loading new studies without typing withdraws the previous results and downloads", async (t) => {
  // "Use the inputs above" sets the textarea programmatically (no input event); typing and option changes too.
  const { browser, skip } = await launch();
  if (skip) return t.skip(skip);
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(String(e)));
    await page.route("**/*", r => r.request().url().startsWith(base) ? r.continue() : r.abort());
    await page.goto(base + "median-to-mean/");
    await page.waitForSelector("#results-body tr");
    await page.click("#fm-open");
    const state = () => page.evaluate(() => ({ rows: document.querySelectorAll("#fm-body tr").length,
      csv: !document.getElementById("fm-download-csv").disabled, r: !document.getElementById("fm-download-r").disabled,
      last: !!(window.__almM2MFivenumBatch && window.__almM2MFivenumBatch()) }));
    const withdrawn = { rows: 0, csv: false, r: false, last: false };
    for (const change of [() => page.click("#fm-use-current"), () => page.fill("#fm-input", "study,n,min,median,max\nA,30,1,5,9"),
      () => page.selectOption("#fm-mean", "wan2014"), () => page.uncheck("#fm-test")]) {
      await page.click("#fm-run");
      assert.ok((await state()).rows > 0 && (await state()).csv, "a result to withdraw");
      await change();
      assert.deepEqual(await state(), withdrawn);
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("round 4 (pc2): QE picks estmeansd's Weibull; a degenerate MLN fit is flagged in the status line and the row", async (t) => {
  const { browser, skip } = await launch();
  if (skip) return t.skip(skip);
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(String(e)));
    await page.route("**/*", r => r.request().url().startsWith(base) ? r.continue() : r.abort());
    await page.goto(base + "median-to-mean/");
    await page.waitForSelector("#results-body tr");
    await page.click("#fm-open");
    await page.fill("#fm-input", "study,n,min,median,max\nskew,100,0.0122,1.22,1190");
    await page.selectOption("#fm-mean", "qe");
    await page.click("#fm-run");
    let cells = (await page.locator("#fm-body tr").first().innerText()).split("\t");
    assert.deepEqual([cells[3], cells[4], cells[5]], ["weibull", "63.790", "485.761"], "estmeansd 1.0.1 on pc2: Weibull 63.7895 / 485.761");
    await page.fill("#fm-input", "study,n,q1,median,q3\ndegenerate,20,0.1,0.2,0.4\nordinary,100,3,4,5");
    await page.selectOption("#fm-mean", "mln");
    await page.click("#fm-run");
    const status = await page.locator("#fm-status").innerText();
    assert.match(status, /Warning: degenerate -- degenerate MLN fit/, status);
    cells = (await page.locator("#fm-body tr").first().innerText()).split("\t");
    assert.equal(cells[4], "0.354", "mean: the exact integral at estmeansd's own fit, 0.353994");
    assert.equal(await page.locator("#fm-body tr").first().locator("td").nth(4).getAttribute("class"), "fm-unreliable");
    assert.equal(await page.locator("#fm-body tr").nth(1).locator("td").nth(4).getAttribute("class"), null);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("pasted study names in double quotes may contain commas; an unquoted one is refused on its line, never shifted", async (t) => {
  const { browser, skip } = await launch();
  if (skip) return t.skip(skip);
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(String(e)));
    await page.route("**/*", r => r.request().url().startsWith(base) ? r.continue() : r.abort());
    await page.goto(base + "median-to-mean/");
    await page.waitForSelector("#results-body tr");
    await page.click("#fm-open");
    await page.fill("#fm-input", 'study,n,min,q1,median,q3,max\n"Smith, 2020",84,1,3,5,9,41\nJones, 2021,84,1,3,5,9,41\nPlain,84,1,3,5,9,41');
    await page.uncheck("#fm-test");
    await page.click("#fm-run");
    const rows = (await page.locator("#fm-body tr").allInnerTexts()).map(r => r.split("\t"));
    assert.deepEqual(rows.map(r => r[0]), ["Smith, 2020", "Plain"]);
    assert.equal(rows[0][1], "84");
    assert.deepEqual(rows[0].slice(2, 6), rows[1].slice(2, 6), "same numbers as the unquoted row with the same values");
    assert.match(await page.locator("#fm-status").innerText(), /Line 3: 8 fields, header has 7 \(a study name containing ',' must be in double quotes/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
