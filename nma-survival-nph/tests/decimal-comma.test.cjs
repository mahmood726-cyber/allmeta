// nma-survival-nph input limits: decimal/thousands commas and left-out lines (lane dcfix). Each test states the REQUIREMENT.
//   node --test nma-survival-nph/tests/decimal-comma.test.cjs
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
  base = "http://127.0.0.1:" + server.address().port + "/nma-survival-nph/";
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
    const $ = (id) => document.getElementById(id);
    $("data").value = d; $("run").click();
    const L = window.__almNphLast;
    return { ok: !!L, note: $("note").textContent, rows: L ? L.rows.map((r) => [r.study, r.treatment, r.interval, r.events, r.ptime]) : null,
      pooled: L ? JSON.stringify(L.res) : null };
  }, data);
}
const EX = ["s1, A, 1, 40, 1000", "s1, B, 1, 30, 1000", "s2, A, 1, 45, 900", "s2, C, 1, 20, 900", "s3, B, 1, 28, 850", "s3, C, 1, 22, 800",
  "s1, A, 2, 20, 800", "s1, B, 2, 35, 800", "s2, A, 2, 25, 700", "s2, C, 2, 30, 700", "s3, B, 2, 33, 650", "s3, C, 2, 24, 600"];
const swap = (i, s) => EX.map((x, j) => (j === i ? s : x)).join("\n");

test("H01: a thousands separator in person-time is refused and named, never read as the part before the comma", { skip: SKIP }, async () => {
  const p = await open();
  // "s2, A, 1, 45, 1,200" used to be fitted with person-time 1 (the "200" ignored), with nothing said.
  for (const bad of ["s2, A, 1, 45, 1,200", "s2,A,1,45,1,200", "s2\tA\t1\t45\t1,200", "s2, A, 1, 45, 1,200, note"]) {
    const r = await enter(p, swap(2, bad));
    assert.ok(!r.ok, JSON.stringify(bad) + " was fitted: " + JSON.stringify(r.rows && r.rows[2]));
    assert.match(r.note, /Line 3/, JSON.stringify(bad) + ": " + r.note);
  }
  assert.deepStrictEqual(p.errors, []);
  await p.close();
});

test("H02: a decimal or thousands comma in events, person-time or interval is refused and named", { skip: SKIP }, async () => {
  const p = await open();
  for (const bad of ["s2, A, 1, 1,045, 900", "s2, A, 1, 45, 900,5", "s2, A, 1, 45,5, 900", "s2, A, 1,5, 45, 900", "s2,A,1,45,0,5"]) {
    const r = await enter(p, swap(2, bad));
    assert.ok(!r.ok, JSON.stringify(bad) + " was fitted: " + JSON.stringify(r.rows && r.rows[2]));
    assert.match(r.note, /Line 3/, JSON.stringify(bad) + ": " + r.note);
  }
  // a study label with a comma, unquoted, shifts every field; it is refused, a quoted one is read whole
  const u = await enter(p, swap(2, "Smith, 2010, A, 1, 45, 900"));
  assert.ok(!u.ok, "unquoted comma label was fitted: " + JSON.stringify(u.rows && u.rows[2]));
  await p.close();
});

test("H03: trailing empty fields, spacing and quoted (\"\"-escaped) labels are read; a text extra column is still ignored", { skip: SKIP }, async () => {
  const p = await open();
  const ref = await enter(p, EX.join("\n"));
  const t = await enter(p, EX.map((l) => l + ",,").join("\n"));
  assert.ok(t.ok, t.note); assert.strictEqual(t.pooled, ref.pooled);
  const note = await enter(p, swap(0, "s1, A, 1, 40, 1000, checked"));
  assert.ok(note.ok, note.note); assert.strictEqual(note.pooled, ref.pooled);
  const q = await enter(p, EX.map((l) => l.replace(/^s1,/, '"s1, ""J""",')).join("\n"));
  assert.ok(q.ok, q.note);
  assert.strictEqual(q.rows[0][0], 's1, "J"');
  // a quote inside (not opening) a label stays a literal character, as before (cf. test_r_userpath.py)
  const m = await enter(p, EX.map((l) => l.replace(/^s1,/, 's1"); x,')).join("\n"));
  assert.ok(m.ok, m.note); assert.strictEqual(m.rows[0][0], 's1"); x');
  await p.close();
});

test("H04: valid input gives exactly the result it gave before (example, tabs, no spaces, comments)", { skip: SKIP }, async () => {
  const p = await open();
  const ex = await p.evaluate(() => window.__almNphLast && window.__almNphLast.rows.length);
  assert.strictEqual(ex, 12, "default example");
  const ref = await enter(p, EX.join("\n"));
  for (const v of [EX.map((l) => l.replace(/, /g, "\t")), EX.map((l) => l.replace(/, /g, ",")), ["# c", ""].concat(EX.map((l) => l + "\r"))]) {
    const r = await enter(p, v.join("\n"));
    assert.ok(r.ok, r.note); assert.strictEqual(r.pooled, ref.pooled);
  }
  await p.close();
});
