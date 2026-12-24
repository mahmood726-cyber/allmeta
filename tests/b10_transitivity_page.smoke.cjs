// Browser smoke test for transitivity/index.html permutation panel (Playwright + Chromium; skipped if absent).
//   node --test tests/b10_transitivity_page.smoke.cjs
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
let chromium = null;
try { chromium = require("playwright").chromium; } catch (e) { try { chromium = require("/opt/node22/lib/node_modules/playwright").chromium; } catch (e2) {} }
const URL = "file://" + path.resolve(__dirname, "..", "transitivity", "index.html");

test("permutation panel renders on the example, no console errors, no horizontal overflow at 390px", { skip: !chromium && "playwright not available" }, async () => {
  let browser;
  try { browser = await chromium.launch(); } catch (e) { return; }   // no browser binary: skip silently
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 800 } });
    const errs = []; page.on("pageerror", e => errs.push(String(e))); page.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
    await page.goto(URL);
    await page.click("#btn-example");
    const txt = await page.textContent("#perm-out");
    assert.match(txt, /HbA1c/); assert.match(txt, /exact/);
    assert.match(await page.textContent("#pair-out"), /vs/);
    const hb = await page.evaluate(() => window.__lastPerm.modifiers.find(m => /HbA1c/.test(m.name)));
    assert.ok(hb.p > 0 && hb.p <= 1 && hb.pHolm >= hb.p);
    const w = await page.evaluate(() => ({ d: document.documentElement.scrollWidth, v: window.innerWidth }));
    assert.ok(w.d <= w.v, `horizontal overflow: ${w.d} > ${w.v}`);
    const heads = await page.evaluate(() => [...document.querySelectorAll("#perm-out th, #pair-out th")].every(th => th.getAttribute("scope") === "col"));
    assert.ok(heads);
    assert.deepStrictEqual(errs.filter(e => !/frame-ancestors/.test(e)), []);   // meta-CSP frame-ancestors warning is pre-existing
  } finally { await browser.close(); }
});
