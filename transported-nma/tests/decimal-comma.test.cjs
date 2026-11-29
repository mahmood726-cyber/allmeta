// transported-nma input limits: decimal/thousands commas and left-out lines (lane dcfix). Each test states the REQUIREMENT.
//   node --test transported-nma/tests/decimal-comma.test.cjs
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
  base = "http://127.0.0.1:" + server.address().port + "/transported-nma/";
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
async function enter(p, c, v, t) {
  return p.evaluate(([c, v, t]) => {
    const $ = (id) => document.getElementById(id);
    $("f-contrasts").value = c; $("f-cov").value = v; $("f-target").value = t; $("f-higher").checked = true; $("f-ref").value = "A";
    $("btn-run").click();
    const inp = window.__lastTNMAInput;
    return { ok: !!window.__lastTNMA, msg: $("result").textContent.replace(/\s+/g, " "),
      rows: inp ? inp.rows.map((r) => [r._label, r.trtA, r.trtB, r.yi, r.sei]) : null,
      studies: inp ? inp.studies : null, target: inp ? inp.target : null,
      c: window.__lastTNMA ? window.__lastTNMA.transported.effects.C.estimate : null };
  }, [c, v, t]);
}
const C = ["S1, A, B, 0.20, 0.10", "S2, A, C, 0.55, 0.12", "S3, B, C, 0.30, 0.11", "S4, A, C, 0.62, 0.13", "S5, B, C, 0.18, 0.12", "S6, A, B, 0.34, 0.10"];
const V = ["study, age", "S1, 52", "S2, 55", "S3, 58", "S4, 71", "S5, 74", "S6, 76"];
const V2 = ["study, age, female", "S1, 52, 0.4", "S2, 55, 0.5", "S3, 58, 0.45", "S4, 71, 0.6", "S5, 74, 0.55", "S6, 76, 0.52"];
const swap = (arr, i, s) => arr.map((x, j) => (j === i ? s : x)).join("\n");

test("T01: a decimal or thousands comma in a contrast is refused and its line named, never fitted as different data", { skip: SKIP }, async () => {
  const p = await open();
  // "S2, A, C, 0,55, 0,12" used to be fitted as effect 0, SE 55, with nothing said.
  for (const bad of ["S2, A, C, 0,55, 0,12", "S2, A, C, 0,55, 0.12", "S2, A, C, 1,200, 0.12", "S2, A, C, 0.55, 0,12",
    "S2, A, C, 0.55, 1,200", "S2,A,C,0,55,0.12", "S2\tA\tC\t0,55\t0,12"]) {
    const r = await enter(p, swap(C, 1, bad), V.join("\n"), "age=72");
    assert.ok(!r.ok, JSON.stringify(bad) + " was fitted: " + JSON.stringify(r.rows && r.rows[1]));
    assert.match(r.msg, /line 2/, JSON.stringify(bad) + ": " + r.msg);
  }
  assert.deepStrictEqual(p.errors, []);
  await p.close();
});

test("T02: a decimal or thousands comma in a covariate row is refused and the study named", { skip: SKIP }, async () => {
  const p = await open();
  // "S2, 55, 0,5" under "study, age, female" used to give female = 0 (the "5" ignored), with nothing said.
  for (const bad of ["S2, 55, 0,5", "S2, 1,200, 0.5", "S2,55,0,5", "S2, 55,5, 0.5"]) {
    const r = await enter(p, C.join("\n"), swap(V2, 2, bad), "age=70; female=0.5");
    assert.ok(!r.ok, JSON.stringify(bad) + " was fitted: " + JSON.stringify(r.studies && r.studies[1]));
    assert.match(r.msg, /S2/, JSON.stringify(bad) + ": " + r.msg);
  }
  await p.close();
});

test("T03: a decimal comma in the target profile is refused, never read as the part before the comma", { skip: SKIP }, async () => {
  const p = await open();
  // "age=70, female=0,5" used to give female = 0 (the "5" dropped), with nothing said.
  for (const bad of ["age=70, female=0,5", "age=7,2", "age=1,200; female=0.5"]) {
    const r = await enter(p, C.join("\n"), V2.join("\n"), bad);
    assert.ok(!r.ok, JSON.stringify(bad) + " was fitted with target " + JSON.stringify(r.target));
    assert.match(r.msg, /Target/, r.msg);
  }
  await p.close();
});

test("T04: trailing empty fields, spacing and quoted (\"\"-escaped) labels are read; labels match across the two boxes", { skip: SKIP }, async () => {
  const p = await open();
  // on a fresh page the reference list is empty, so enter()'s f-ref = "A" cannot take and the first run uses the
  // page's default reference (B: the first treatment created); the reference result is therefore taken second
  await enter(p, C.join("\n"), V.join("\n"), "age=72");
  const ref = await enter(p, C.join("\n"), V.join("\n"), "age=72");
  const r = await enter(p, C.map((l) => l + ",").join("\n"), V.map((l) => l + ",,").join("\n"), "age=72,");
  assert.ok(r.ok, r.msg); assert.strictEqual(r.c, ref.c);
  const q = await enter(p, swap(C, 0, '"Smith, ""J"" 2010", A, B, 0.20, 0.10'), swap(V, 1, '"Smith, ""J"" 2010", 52'), "age=72");
  assert.ok(q.ok, q.msg); assert.strictEqual(q.c, ref.c);
  assert.strictEqual(q.rows[0][0], 'Smith, "J" 2010');
  // a quote inside (not opening) a label stays a literal character, as before
  const m = await enter(p, swap(C, 0, 'S1"x, A, B, 0.20, 0.10'), swap(V, 1, 'S1"x, 52'), "age=72");
  assert.ok(m.ok, m.msg); assert.strictEqual(m.c, ref.c); assert.strictEqual(m.rows[0][0], 'S1"x');
  await p.close();
});

test("T05: valid input gives exactly the result it gave before (example, tabs, no spaces, text extra column)", { skip: SKIP }, async () => {
  const p = await open();
  await p.evaluate(() => document.getElementById("btn-example").click());
  assert.ok(await p.evaluate(() => !!window.__lastTNMA), "example");
  const ref = await enter(p, C.join("\n"), V.join("\n"), "age=72");
  const tabs = await enter(p, C.map((l) => l.replace(/, /g, "\t")).join("\n"), V.map((l) => l.replace(/, /g, ",")).join("\n"), "age = 7.2e1");
  assert.ok(tabs.ok, tabs.msg); assert.strictEqual(tabs.c, ref.c);
  const note = await enter(p, swap(C, 0, "S1, A, B, 0.20, 0.10, note"), V.join("\n"), "age=72");
  assert.ok(note.ok, note.msg); assert.strictEqual(note.c, ref.c);
  await p.close();
});
