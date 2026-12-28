// Browser smoke for the Student-t quantile fix (Pairwiseai/QT_FIX_PROTOCOL.md, branch fix/pairwise-pro-qt).
// For TruthCert-PairwisePro-v1.0-optimized.html and pairwise-pro-v2_2_evalue (5).html: load the first built-in demo,
// run the analysis, and check that the displayed standard 95% prediction interval equals
// mu +/- qt(.975, k-1) * sqrt(tau2 + se^2), with qt taken from R 4.6.0 (Pairwiseai/tests/qt_r460.json), not from the page.
// Also checks the page's own qt(.975, 9) and qt(.975, 1). Fails on any uncaught page error.
//   node <node_modules>/@playwright/test/cli.js test -c pairwise-qt.config.mjs --project=chromium   (then firefox, webkit)
import { test, expect } from "./offline-fixture.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const R = JSON.parse(fs.readFileSync(path.join(ROOT, "Pairwiseai", "tests", "qt_r460.json"), "utf8"));
const rQt975 = (df) => { const i = R.df.indexOf(df); return i < 0 ? null : R.qt[i][R.p.indexOf(0.975)]; };

const BUILDS = ["TruthCert-PairwisePro-v1.0-optimized.html", "pairwise-pro-v2_2_evalue (5).html"];

for (const f of BUILDS) {
  test(`Pairwiseai/${f}: demo prediction interval uses R's qt(.975, k-1); page qt correct; no page errors`, async ({ page }) => {
    // the full analysis of these monoliths (bootstrap, permutation, selection models...) is slow on a loaded machine
    test.setTimeout(600_000);
    const pageErrors = [];
    page.on("pageerror", (e) => pageErrors.push(String(e && e.message || e)));
    page.on("dialog", (d) => d.dismiss().catch(() => {}));
    await page.goto("/Pairwiseai/" + encodeURIComponent(f), { waitUntil: "load" });

    // page's own t quantile
    const q = await page.evaluate(() => [qt(0.975, 9), qt(0.975, 1)]);
    expect(Math.abs(q[0] - rQt975(9))).toBeLessThan(1e-6);
    expect(Math.abs(q[1] - rQt975(1))).toBeLessThan(1e-6);

    // built-in example: Load Demo -> first dataset -> Run
    await page.locator("#loadDemoBtn").first().click();
    await page.locator("#demoPickerModal button").first().click();
    await page.locator("#runAnalysisBtn").click();
    await expect.poll(async () => page.evaluate(() =>
      !!(typeof AppState !== "undefined" && AppState.results && AppState.results.pi && AppState.results.pi.standard)),
      { timeout: 480_000, message: `analysis did not produce a prediction interval; page errors: ${pageErrors.join(" | ")}` }).toBe(true);

    const r = await page.evaluate(() => {
      const x = AppState.results;
      return { k: x.k, theta: x.pooled.theta, se: x.pooled.se, tau2: x.tau2, measure: x.measure,
        lower: x.pi.standard.lower, upper: x.pi.standard.upper, df: x.pi.standard.df };
    });
    const tq = rQt975(r.k - 1);
    expect(tq, `k - 1 = ${r.k - 1} not in the R fixture grid`).not.toBeNull();
    const half = tq * Math.sqrt(r.tau2 + r.se * r.se);
    expect(r.df).toBe(r.k - 1);
    expect(Math.abs(r.lower - (r.theta - half))).toBeLessThan(1e-6);
    expect(Math.abs(r.upper - (r.theta + half))).toBeLessThan(1e-6);

    // the same interval is what the Results tab displays (formatted by the page's own formatEffect)
    const want = await page.evaluate(([lo, hi, m]) => `${formatEffect(lo, m)} – ${formatEffect(hi, m)}`,
      [r.theta - half, r.theta + half, r.measure]);
    await expect.poll(async () => page.evaluate((w) => document.body.innerHTML.includes(w), want),
      { timeout: 120_000, message: `displayed PI "${want}" not found` }).toBe(true);
    console.log(`${f}: k=${r.k}, measure ${r.measure}, R qt(.975, ${r.k - 1}) = ${tq}, displayed PI ${want}; page qt(.975,9) = ${q[0]}`);
    expect(pageErrors, pageErrors.join("\n")).toEqual([]);
  });
}
