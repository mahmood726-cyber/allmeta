// Smoke test: "When can I stop screening?" panel in screen/index.html (synthetic records, not research data).
//   node --test screen/tests/stop_screening.test.cjs
// Needs playwright + a Chromium (PLAYWRIGHT_CORE, CHROME env vars optional); skipped otherwise.
"use strict";
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http"), fs = require("node:fs"), path = require("node:path");
const ROOT = path.resolve(__dirname, "..", "..");
let chromium = null;
for (const m of [process.env.PLAYWRIGHT_CORE, "playwright", "playwright-core", "/opt/node-tools/node_modules/playwright"]) {
  if (!m) continue; try { chromium = require(m).chromium; break; } catch (e) { /* next */ }
}
const SKIP = chromium ? false : "needs playwright";
let server, browser, port;
before(async () => {
  if (SKIP) return;
  const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
  server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname); if (p.endsWith("/")) p += "index.html";
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r)); port = server.address().port;
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined });
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); });

async function open(width) {
  const page = await browser.newPage({ viewport: { width, height: 800 } });
  await page.goto(`http://127.0.0.1:${port}/screen/`, { waitUntil: "load" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "load" });
  return page;
}

test("panel exists, is labelled, and reports 'keep screening' vs 'stop' on synthetic decisions", { skip: SKIP }, async () => {
  const page = await open(1200);
  assert.equal(await page.locator("#stop-panel[aria-labelledby=stop-h] h2#stop-h").count(), 1);
  assert.equal(await page.locator("#stop-result[role=status][aria-live=polite]").count(), 1);
  for (const id of ["stop-target", "stop-conf", "stop-window", "stop-m"]) assert.equal(await page.locator(`label[for=${id}]`).count(), 1);
  await page.click("#btn-stop-check");
  assert.match(await page.textContent("#stop-result"), /Screen some records first/);
  await page.close();
});

test("decisions drive the rule: all-irrelevant tail supports stopping; scattered relevant does not", { skip: SKIP }, async () => {
  const page = await open(1200);
  const res = await page.evaluate(() => {
    const H = window.__almScreenpro, N = 520;
    const mk = (labels) => {
      const records = [], aud = [];
      labels.forEach((l, i) => {
        const d = l ? "include" : "exclude";
        records.push({ id: "r" + i, title: "t" + i, abstract: "", r1: { d: d }, r2: { d: "" } });
        aud.push({ seq: i + 1, at: "2026-01-01T00:00:00Z", action: "decision", recordId: "r" + i, stage: "ta", actor: "r1", before: {}, after: { r1: { d: d } } });
      });
      for (let i = labels.length; i < N; i++) records.push({ id: "r" + i, title: "t" + i, abstract: "", r1: { d: "" }, r2: { d: "" } });
      return { records, audit: aud };
    };
    const run = (labels) => { document.getElementById("stop-window").value = "100"; const m = mk(labels); H.setState(Object.assign(H.blankState(), { records: m.records, audit: m.audit, sort: "ml" })); return H.stopCheck(); };
    const a = []; for (let i = 0; i < 100; i++) a.push(1); for (let i = 0; i < 400; i++) a.push(0);  // 100 hits then 400 misses
    const b = []; for (let i = 0; i < 100; i++) b.push(i % 3 === 0 ? 1 : 0);                           // still finding 1 in 3
    const ra = run(a), rb = run(b);
    return { a: { stop: ra.test.stop, conf: ra.test.confidence, h: ra.heuristic.stop, txt: document.getElementById("stop-result").textContent }, b: { stop: rb.test.stop } };
  });
  assert.equal(res.a.stop, true); assert.ok(res.a.conf > 0.95); assert.equal(res.a.h, true);
  assert.match(res.a.txt, /no recall guarantee/);
  assert.equal(res.b.stop, false);
  await page.close();
});

test("no horizontal overflow at 390px and invalid input is handled", { skip: SKIP }, async () => {
  const page = await open(390);
  const over = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  assert.ok(over.sw <= over.cw + 1, `page overflows: ${over.sw} > ${over.cw}`);
  const box = await page.evaluate(() => { const p = document.getElementById("stop-panel").getBoundingClientRect(); return { l: p.left, r: p.right, w: innerWidth }; });
  assert.ok(box.l >= 0 && box.r <= box.w + 1, JSON.stringify(box));
  await page.fill("#stop-window", "0"); await page.click("#btn-stop-check");
  assert.match(await page.textContent("#stop-result"), /whole-number/);
  await page.close();
});

test("audit decisions on records no longer in the stage do not break the check (screened must not exceed N)", { skip: SKIP }, async () => {
  const page = await open(1200);
  const res = await page.evaluate(() => {
    const H = window.__almScreenpro, labels = [1, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const records = labels.slice(0, 8).map((l, i) => ({ id: "r" + i, title: "t" + i, abstract: "", r1: { d: l ? "include" : "exclude" }, r2: { d: "" } }));
    const audit = labels.map((l, i) => ({ seq: i + 1, at: "2026-01-01T00:00:00Z", action: "decision", recordId: "r" + i, stage: "ta", actor: "r1", before: {}, after: { r1: { d: l ? "include" : "exclude" } } }));
    H.setState(Object.assign(H.blankState(), { records, audit, sort: "ml" }));
    try { const r = H.stopCheck(); return { threw: null, screened: r.test ? r.test.n : null, N: r.test ? r.test.N : null, txt: document.getElementById("stop-result").textContent }; }
    catch (e) { return { threw: e.message }; }
  });
  assert.equal(res.threw, null);
  assert.equal(res.screened, 8); assert.equal(res.N, 8);
  assert.ok(res.txt.length > 0);
  await page.close();
});

test("a record cleared and then decided again is counted once (screened must not exceed N)", { skip: SKIP }, async () => {
  const page = await open(1200);
  const res = await page.evaluate(() => {
    const H = window.__almScreenpro, labels = [1, 0, 0, 0];
    const records = labels.map((l, i) => ({ id: "r" + i, title: "t" + i, abstract: "", r1: { d: l ? "include" : "exclude" }, r2: { d: "" } }));
    const ev = (i, d, seq) => ({ seq, at: "2026-01-01T00:00:00Z", action: "decision", recordId: "r" + i, stage: "ta", actor: "r1", before: {}, after: { r1: { d } } });
    // r1 is decided, cleared ("Clear decision"), then decided again after r2: one label, at its new place in the order
    const audit = [ev(0, "include", 1), ev(1, "include", 2), ev(1, "", 3), ev(2, "exclude", 4), ev(1, "exclude", 5), ev(3, "exclude", 6)];
    H.setState(Object.assign(H.blankState(), { records, audit, sort: "ml" }));
    try { const r = H.stopCheck(); return { threw: null, labels: r.labels, screened: r.test ? r.test.n : null, N: r.N, found: r.test ? r.test.r : null }; }
    catch (e) { return { threw: e.message }; }
  });
  assert.equal(res.threw, null);
  assert.equal(res.labels, 4); assert.equal(res.screened, 4); assert.equal(res.N, 4);
  assert.equal(res.found, 1);
  await page.close();
});
