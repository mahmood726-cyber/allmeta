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

// N03 extended after independent review (mnmarev): a numeric study label (netmeta ids: "..., 0.0763, 3") is kept when
// the line has no decimal-comma reading; when it has one ("A, B, -1, 2, 3" = effect -1,2?) it is left out and named,
// and quoting the numbers removes the other reading.
test("N03: valid lines are read as before; a label may contain commas or be a number", { skip: SKIP }, async () => {
  const p = await open();
  const ex = await p.evaluate(() => window.AlmRCheck._state().rows.length);
  assert.strictEqual(ex, 5, "default example");
  const r = await enter(p, FIVE.concat(['A, B, 0.5, 0.2, "2010"', "A\tC\t0.6\t0.3\ttrial X", "A, B\t0.55\t0.25",
    "B, C, 0.45, 0.31, Smith, 2010", 'B, C, 0.35, 0.29, "Jones, 2012"']).join("\n"));
  assert.strictEqual(rows(r), 10, r.text);
  assert.doesNotMatch(r.text, /Left out/);
  const ids = await enter(p, FIVE.concat(["A, B, 0.5, 0.2, 2010", "A, C, -0.0796, 0.0763, 3", "B, C, 0, 0.3, 4"]).join("\n"));
  assert.strictEqual(rows(ids), 8, ids.text);
  assert.doesNotMatch(ids.text, /Left out/);
  const amb = await enter(p, FIVE.concat(["A, B, -1, 2, 3", 'A, C, "-1", "2", 3']).join("\n"));
  assert.strictEqual(rows(amb), 6, amb.text);
  assert.match(amb.text, /Left out[^.]*line 6; 6 rows fitted/, amb.text);
  // labels with commas are whole labels: "Smith, 2010" and "Smith, 2012" are two studies, not one multi-arm study
  const two = await enter(p, FIVE.concat(["A, B, 0.5, 0.2, Smith, 2010", "A, C, 0.6, 0.2, Smith, 2012"]).join("\n"));
  assert.doesNotMatch(two.out, /multi-arm/, two.out);
  assert.strictEqual(rows(two), 7);
  await p.close();
});

test("N04: trailing empty fields and spacing do not make a label (review P1-1)", { skip: SKIP }, async () => {
  const p = await open();
  // main fits this network; ",," must not become the shared label ", " and refuse it as multi-arm
  const tri = await enter(p, "A, B, 0.5, 0.2,,\nA, C, 0.8, 0.25,,\nB, C, 0.4, 0.3,,");
  assert.doesNotMatch(tri.out, /multi-arm/, tri.out);
  assert.strictEqual(rows(tri), 3);
  // "S1" and "S1," (and "Smith  2010" vs " Smith 2010 ") are the same study: a multi-arm study is still refused
  const ma = await enter(p, FIVE.concat(["A, B, 0.3, 0.2, S1", "A, C, 0.3, 0.2, S1,"]).join("\n"));
  assert.match(ma.out, /multi-arm study S1 \(2 contrasts\)/, ma.out);
  const sp = await enter(p, FIVE.concat(["A, B, 0.3, 0.2, Smith  2010", "A, C, 0.3, 0.2,  Smith 2010 , "]).join("\n"));
  assert.match(sp.out, /multi-arm study Smith 2010 \(2 contrasts\)/, sp.out);
  await p.close();
});

test("N05: a decimal comma in the effect or the SE alone is left out and named (review P1-2)", { skip: SKIP }, async () => {
  const p = await open();
  for (const l of ["A, B, 0,4, 0.1", "A, B, 0,4, 1", "A, B, 0,4, 0.1, S1", "A, B, 1,200, 0.5", "A, B, 0.5, 1,200",
    "A, B, 0.4, 0,1", "A, B, 0.4, 0,1, Smith", "A, B, -0,4, 0,1"]) {
    const r = await enter(p, FIVE.concat([l]).join("\n"));
    assert.strictEqual(rows(r), 5, l + " was fitted");
    assert.match(r.text, /Left out[^.]*line 6; 5 rows fitted/, l + ": " + r.text);
  }
  await p.close();
});

test("N06: quotes: doubled quotes are a literal quote, quoted numbers are read, an unbalanced quote leaves the line out", { skip: SKIP }, async () => {
  const p = await open();
  const q = await enter(p, FIVE.concat(['"A", "B", "0.5", "0.2"']).join("\n"));
  assert.strictEqual(rows(q), 6, q.text);
  const dq = await enter(p, FIVE.concat(['A, B, 0.3, 0.2, "Smith ""J"" 2010"', 'A, C, 0.3, 0.2, "Smith ""J"" 2010"']).join("\n"));
  assert.match(dq.out, /multi-arm study Smith "J" 2010 \(2 contrasts\)/, dq.out);
  const ub = await enter(p, FIVE.concat(['A, B, 0.5, 0.2, "Smith']).join("\n"));
  assert.strictEqual(rows(ub), 5);
  assert.match(ub.text, /Left out[^.]*line 6; 5 rows fitted/, ub.text);
  // documented consequence of whole labels: "Smith 2010, dose 1" / "dose 2" are two studies
  const dose = await enter(p, FIVE.concat(["A, B, 0.3, 0.2, Smith 2010, dose 1", "A, C, 0.3, 0.2, Smith 2010, dose 2"]).join("\n"));
  assert.strictEqual(rows(dose), 7, dose.text);
  const hint = await p.evaluate(() => document.querySelector("label .hint").textContent);
  assert.match(hint, /quoted/); assert.match(hint, /dose 1/);
  await p.close();
});

test("N07: a quote opens quoting only at the START of a field; inside a label or name it stays a literal character (as before the quote-aware parser)", { skip: SKIP }, async () => {
  const p = await open();
  // before lane mnmafix (#663) the line was split on every comma, so these labels were read literally; #663 made a
  // mid-field quote open quoting, so `Smith 5" cohort` (unbalanced) was left out and `O"Brien "Jr"` lost its quotes
  const lit = await enter(p, FIVE.concat(['A, B, 0.3, 0.2, Smith 5" cohort', 'A, C, 0.3, 0.2, Smith 5" cohort']).join("\n"));
  // both lines are read, with the label literal, so they are recognised (and refused) as one multi-arm study
  assert.doesNotMatch(lit.text, /Left out/, lit.text);
  assert.match(lit.out, /multi-arm study Smith 5" cohort \(2 contrasts\)/, lit.out);
  const one = await enter(p, FIVE.concat(['A, B, 0.3, 0.2, Smith 5" cohort']).join("\n"));
  assert.doesNotMatch(one.text, /Left out/, one.text);
  assert.strictEqual(rows(one), 6, one.text);
  // an opening quote at the start of a field still quotes, and an unclosed OPENING quote still leaves the line out
  const ub = await enter(p, FIVE.concat(['A, B, 0.5, 0.2, "Smith']).join("\n"));
  assert.strictEqual(rows(ub), 5, ub.text);
  await p.close();
});
