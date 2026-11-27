// multiplicative-ma: random-effects options (P29 parity batch 1, PARITY.tsv rows 10-16, 20-22, 26, 27, 32).
// Requirements: the random-effects row can use every metafor tau2 estimator the shared core provides (PM stays the
// default), z / t / Knapp-Hartung / ad hoc KH inference (z stays the default), and an opt-in detail block with the
// Q-test p-value, H2 and a t(k-1) prediction interval. The default state must stay byte-identical to the validated page
// (the pack quotes its numbers and "MATCH 17/17" for the default R script).
// Expected values: R 4.6.0, metafor 5.2.1, rma(yi, vi, method=, test=) on the page's built-in example
// (control tol = eps^0.75, threshold = 1e-12); PI = beta +/- qt(.975, k-1) * sqrt(tau2 + se^2).
//   node --test multiplicative-ma/tests/re-options.test.cjs   (needs system Chrome + playwright-core, else SKIPPED)
"use strict";
const { test, before, after } = require("node:test");
const assert = require("node:assert");
const http = require("node:http"), fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");

const ROOT = path.resolve(__dirname, "..", "..");
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
let chromium = null;
try { chromium = require(process.env.PLAYWRIGHT_CORE || "playwright-core").chromium; } catch (e) { /* skipped below */ }
const READY = !!chromium && fs.existsSync(CHROME);
const SKIP = READY ? false : "needs system Chrome and playwright-core";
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
  await new Promise((r) => server.listen(+(process.env.MMA_TEST_PORT || 0), "127.0.0.1", r));
  base = "http://127.0.0.1:" + server.address().port + "/multiplicative-ma/";
  browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--headless=new"] });
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); });

async function open() {
  const page = await browser.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(String(e)));
  await page.goto(base, { waitUntil: "load" });
  return page;
}
// Sets the options through the page's own controls (change events), then reads the page state.
async function setOpts(p, o) {
  return p.evaluate((o) => {
    const set = (id, v, prop) => { const e = document.getElementById(id); if (!e) throw new Error("missing control #" + id);
      e[prop || "value"] = v; e.dispatchEvent(new Event("change", { bubbles: true })); };
    if (o.data != null) { document.getElementById("data").value = o.data; }
    if (o.method) set("tau2method", o.method);
    if (o.test) set("retest", o.test);
    if (o.details != null) set("re-details", o.details, "checked");
    document.getElementById("btn-run").click();
    const st = window.AlmRCheck._state();
    return { out: document.getElementById("out").textContent, detail: (document.getElementById("re-detail") || {}).textContent,
      re: st && st.re, script: st ? window.AlmRCheck.buildScript(st) : null };
  }, o);
}
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), what + ": page " + a + " vs R " + b);

test("controls: tau2 estimator, inference and detail toggle exist, labelled, defaults PM / z / off", { skip: SKIP }, async () => {
  const p = await open();
  const c = await p.evaluate(() => {
    const opts = (id) => { const e = document.getElementById(id); return e ? [...e.options].map((o) => o.value) : null; };
    const lab = (id) => { const e = document.getElementById(id); return !!e && (!!e.closest("label") || !!document.querySelector("label[for='" + id + "']")); };
    return { m: opts("tau2method"), t: opts("retest"), mv: (document.getElementById("tau2method") || {}).value,
      tv: (document.getElementById("retest") || {}).value, d: (document.getElementById("re-details") || {}).checked,
      labs: [lab("tau2method"), lab("retest"), lab("re-details")] };
  });
  await p.close();
  assert.deepStrictEqual(c.m && c.m.slice().sort(), ["DL", "EB", "HE", "HS", "ML", "PM", "REML", "SJ"]);
  assert.strictEqual(c.m[0], "PM");
  assert.deepStrictEqual(c.t, ["z", "t", "knha", "adhoc"]);
  assert.strictEqual(c.mv, "PM"); assert.strictEqual(c.tv, "z"); assert.strictEqual(c.d, false);
  assert.deepStrictEqual(c.labs, [true, true, true]);
});

test("default state is unchanged: table, interpretation and the default R script (pack: MATCH 17/17)", { skip: SKIP }, async () => {
  const p = await open();
  const d = await p.evaluate(() => ({ out: document.getElementById("out").innerHTML, interp: document.getElementById("interp").innerHTML,
    detail: (document.getElementById("re-detail") || { textContent: "" }).textContent,
    script: window.AlmRCheck.buildScript(window.AlmRCheck._state()) }));
  await p.close();
  // origin/main df30cf53 captured in Chrome 158 (results_base_main.json, lane p29par)
  assert.strictEqual(d.out, "<tr><td>Fixed-effect (IV)</td><td><code>0.354</code> (0.203, 0.505)</td><td>0.0769</td><td>—</td></tr><tr><td>Random-effects (PM, additive)</td><td><code>0.406</code> (0.157, 0.656)</td><td>0.1273</td><td>τ² = 0.0741, I² = 60%</td></tr><tr class=\"primary\"><td>Multiplicative (UWLS)</td><td><code>0.354</code> (0.067, 0.641)</td><td>0.1213</td><td>φ = 2.488 (Q/7)</td></tr>");
  assert.match(d.interp, /^<strong>Multiplicative \(UWLS\) is highlighted as the primary estimate\.<\/strong> φ = 2\.49 &gt; 1/);
  assert.strictEqual(d.detail, "");
  assert.strictEqual(crypto.createHash("sha256").update(d.script).digest("hex"), "234fc05be64f1f9bbd626be98a017ab2e88e804b659a30d458e5830632a079bc");
});

test("REML / ML / EB / HS / HE / SJ tau2 on the example match metafor", { skip: SKIP }, async () => {
  const p = await open();
  const R = { REML: [0.0712971146406, 1e-6], ML: [0.0552470906087, 1e-6], EB: [0.074073862851, 1e-6],
    HS: [0.0557265145606, 1e-9], HE: [0.0803678571429, 1e-9], SJ: [0.0907973186944, 1e-9] };
  for (const m of Object.keys(R)) {
    const r = await setOpts(p, { method: m, test: "z" });
    assert.ok(r.re, "no random-effects state for " + m);
    near(r.re.tau2, R[m][0], R[m][1], m + " tau2");
    assert.match(r.out, new RegExp("Random-effects \\(" + m + ", additive\\)"));
  }
  assert.deepStrictEqual(p.errors, []);
  await p.close();
});

test("Knapp-Hartung, t and ad hoc inference match metafor; PI uses t(k-1); Q-test p and H2 shown", { skip: SKIP }, async () => {
  const p = await open();
  const kh = await setOpts(p, { method: "DL", test: "knha", details: true });
  near(kh.re.se, 0.127243424161, 1e-9, "DL knha se"); near(kh.re.ciLo, 0.105065480921, 1e-9, "DL knha ci.lb");
  near(kh.re.piLo, -0.301994921198, 1e-9, "DL knha pi.lb"); near(kh.re.piHi, 1.11389165629, 1e-9, "DL knha pi.ub");
  near(kh.re.Qp, 0.0148922745384, 1e-9, "QEp");
  assert.match(kh.out, /Knapp-Hartung/);
  assert.match(kh.detail, /0\.0149/); assert.match(kh.detail, /-0\.302/); assert.match(kh.detail, /1\.114/);
  const pmz = await setOpts(p, { method: "PM", test: "z", details: true });
  // t(k-1) PI, never the z interval of predict(): a PI built with z would read (-0.257, 1.069)
  near(pmz.re.piLo, -0.304339079254, 1e-6, "PM z PI lower"); near(pmz.re.piHi, 1.11656742134, 1e-6, "PM z PI upper");
  const reml = await setOpts(p, { method: "REML", test: "z", details: true });
  near(reml.re.H2, 2.44476275506, 1e-6, "REML H2"); near(reml.re.I2, 59.0962354965, 1e-6 * 100, "REML I2");
  assert.match(reml.detail, /2\.44/);
  const t = await setOpts(p, { method: "PM", test: "t", details: false });
  near(t.re.ciLo, 0.105176171472, 1e-6, "PM t ci.lb"); near(t.re.ciHi, 0.707052170616, 1e-6, "PM t ci.ub");
  assert.strictEqual(t.detail, "", "detail block shown while switched off");
  const ah = await setOpts(p, { data: "0.10, 0.5\n0.12, 0.5\n0.11, 0.4\n0.09, 0.6", method: "PM", test: "adhoc" });
  near(ah.re.se, 0.242337717517, 1e-6, "PM adhoc se (floored at 1)");
  near(ah.re.ciLo, -0.664489416482, 1e-6, "PM adhoc ci.lb");
  const one = await setOpts(p, { data: "0.3, 0.2", method: "REML", test: "knha" });
  assert.match(one.out, /Enter ≥2 studies/);
  assert.deepStrictEqual(p.errors, []);
  await p.close();
});

test("non-default R script fits the selected model and checks the new quantities", { skip: SKIP }, async () => {
  const p = await open();
  const r = await setOpts(p, { data: null, method: "REML", test: "knha", details: true });
  await p.close();
  assert.match(r.script, /method = "REML"/); assert.match(r.script, /test = "knha"/);
  for (const q of ["REML tau^2", "Q-test p", "H^2", "PI lower", "PI upper"]) assert.ok(r.script.includes('chk("' + q), "script lacks check " + q);
});
