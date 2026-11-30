// rare-events-glmm: through the real page, studies removed by drop00 are NAMED, refusals name the separated
// studies, user labels in those messages are escaped, and k counts only the studies the GLMM used.
//   ALM_PLAYWRIGHT_CORE=<dir of playwright-core> [ALM_BROWSER=chromium|firefox|webkit] node --test rare-events-glmm/tests/zero-events-page.test.cjs
//
// Advantage over R (lane p30z): metafor 5.2.1 rma.glmm drops double-zero / double-all-events studies silently
// (no warning, no message; res$k simply shrinks), and on complete separation stops with "Cannot fit ML model"
// without saying which studies cause it. Before this change the page kept such studies (k 10 for 8 used), never
// named them, and injected the refusal text into innerHTML unescaped.
// chromium uses the system Chrome (ALM_CHROME); firefox/webkit use PLAYWRIGHT_BROWSERS_PATH.
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const http = require("http"), fs = require("fs"), path = require("path");
const PW = process.env.ALM_PLAYWRIGHT_CORE;
const KIND = process.env.ALM_BROWSER || "chromium";
const CHROME = process.env.ALM_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const skip = !(PW && fs.existsSync(PW) && (KIND !== "chromium" || fs.existsSync(CHROME))) && "needs ALM_PLAYWRIGHT_CORE (and system Chrome for chromium)";
const ROOT = path.resolve(__dirname, "../..");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };

const BASE = "Trial 1, 0, 250, 1, 248\nTrial 2, 2, 500, 5, 510\nTrial 3, 0, 180, 3, 182\nTrial 4, 1, 320, 4, 325\n" +
  "Trial 5, 3, 600, 7, 605\nTrial 6, 0, 95, 2, 98\nTrial 7, 2, 450, 6, 445\nTrial 8, 1, 210, 3, 215";

test("drop00 studies are named and not counted; separation refusal names studies; labels escaped (" + KIND + ")", { skip }, async () => {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" }); res.end(fs.readFileSync(f));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const pw = require(PW);
  const browser = KIND === "chromium" ? await pw.chromium.launch({ executablePath: CHROME, headless: true }) : await pw[KIND].launch({ headless: true });
  const version = browser.version();
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto("http://127.0.0.1:" + server.address().port + "/rare-events-glmm/", { waitUntil: "load" });
    const runWith = async (text, model) => page.evaluate(async ([text, model]) => {
      const ta = document.getElementById("src"); ta.value = text; ta.dispatchEvent(new Event("input", { bubbles: true }));
      document.getElementById("f-model").value = model;
      document.getElementById("btn-run").click();
      await new Promise((r) => setTimeout(r, 50));
      const card = (k) => { const c = [...document.querySelectorAll("#summary .card")].find((x) => (x.querySelector(".k") || {}).textContent === k); return c ? c.querySelector(".v").textContent : null; };
      const st = window.__almRareRState();
      return { k: card("k studies"), removed: card("Removed (both arms 0 or all events)"), note: (document.getElementById("drop00-note") || {}).textContent || "",
        summaryHTML: document.getElementById("summary").innerHTML, summary: document.getElementById("summary").innerText,
        injected: !!document.querySelector("#summary img, #summary script"), stateK: st && st.page ? st.page.k : null };
    }, [text, model]);
    const out = {};
    for (const m of ["UM.FS", "CM.EL", "CM.AL"]) {
      out[m] = {
        dz: await runWith(BASE + "\nDZ-A, 0, 150, 0, 150\nDZ-B, 0, 80, 0, 85\nALL-C, 20, 20, 15, 15", m),
        sep: await runWith("P, 0, 50, 3, 50\nQ, 4, 40, 40, 40\nR, 0, 60, 5, 58", m),
        xss: await runWith("<img src=x onerror=alert(1)>, 0, 50, 0, 50\nS, 2, 50, 5, 50", m),
      };
    }
    for (const [m, r] of Object.entries(out)) {
      assert.strictEqual(r.dz.k, "8", m + ": k counts removed studies: " + r.dz.summary);
      assert.strictEqual(r.dz.stateK, 8, m + ": R-check state k");
      assert.strictEqual(r.dz.removed, "3", m);
      assert.match(r.dz.note, /DZ-A, DZ-B, ALL-C/, m + ": removed studies not named: " + r.dz.summary);
      assert.match(r.sep.summary, /Complete separation/, m + ": " + r.sep.summary);
      assert.match(r.sep.summary, /P, Q, R/, m + ": separated studies not named: " + r.sep.summary);
      assert.match(r.xss.summary, /at least 2 studies/i, m + ": " + r.xss.summary);
      assert.strictEqual(r.xss.injected, false, m + ": label markup was injected");
      assert.match(r.xss.summaryHTML, /&lt;img src=x/, m + ": label not shown escaped");
    }
    assert.deepStrictEqual(errors, []);
    console.log("browser " + KIND + " " + version);
  } finally { await browser.close(); server.close(); }
});
