// MAPriors R-check panel: on the built-in example the prediction interval is the t(k-1) one
// (mapriors/PI_FIX_PROTOCOL.md). webR (a CDN module) is replaced by a shim returning the committed metafor output
// for the demo (mapriors/tests/fixtures/pi_oracle.json, case crohns_demo), so the test runs offline.
import { test, expect } from "@playwright/test";

const IGNORABLE = [/frame-ancestors'? is ignored when delivered via (a <meta>|an HTML meta)/i, /favicon/i];

test("built-in example: R-check panel shows the t(k-1) prediction interval, no console errors", async ({ page }) => {
  const errors = [];
  page.on("console", m => { if (m.type() === "error" && !IGNORABLE.some(r => r.test(m.text()))) errors.push(m.text()); });
  page.on("pageerror", e => errors.push(String(e)));
  await page.goto("/mapriors/index.html");
  // Ready signal: the auto-loaded demo has been derived.
  await page.waitForFunction(() => typeof mapResult !== "undefined" && mapResult && mapResult.k === 8, null, { timeout: 240_000 });
  const fx = await page.evaluate(async () => (await (await fetch("/mapriors/tests/fixtures/pi_oracle.json")).json()).cases.crohns_demo);
  expect(fx.tau2).toBe(0);
  await page.evaluate(out => {
    // eslint-disable-next-line no-undef
    webrInstance = { async init() {}, async installPackages() {}, Shelter: function () { return {
      async captureR(code) { window.__rcode = (window.__rcode ?? []).concat(code);
        return { output: /library\(metafor\)/.test(code) ? [{ type: "stdout", data: out }] : [] }; },
      async purge() {} }; } };
  }, fx.panel_output);
  await page.click("#webrRunBtn");
  await expect(page.locator("#webrBadge")).toHaveText("ALL MATCH");
  const rows = await page.$$eval("#webrResults table tbody tr", trs => trs.map(tr => [...tr.cells].map(c => c.textContent.trim())));
  const lo = rows.find(r => /pred lower, t\(k-1\)/.test(r[0])), hi = rows.find(r => /pred upper, t\(k-1\)/.test(r[0]));
  expect(lo, JSON.stringify(rows)).toBeTruthy(); expect(hi).toBeTruthy();
  expect(Math.abs(Number(lo[1]) - fx.pi_lb)).toBeLessThan(5e-6);
  expect(Math.abs(Number(hi[1]) - fx.pi_ub)).toBeLessThan(5e-6);
  // Not the z interval (which, with tau2 = 0, is the confidence interval of mu).
  expect(Math.abs(Number(lo[1]) - fx.pi_lb_z)).toBeGreaterThan(1e-3);
  await expect(page.locator("#webrResults .webr-summary.pass")).toContainText("k − 1 = 7 df");
  const rcode = await page.evaluate(() => (window.__rcode ?? []).join("\n"));
  expect(rcode).toMatch(/res_t <- rma\(yi, vi, method="REML", test="t"/);
  expect(errors, errors.join("\n")).toEqual([]);
});
