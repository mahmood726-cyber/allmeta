// Ratio-measure display scale in two Pairwise Pro builds (Pairwiseai/V22_SCALE_NOTE.md, branch fix/v22-effect-scale).
// For pairwise-pro-v2_2_evalue (5).html and TruthCert-PairwisePro-v1.0-optimized.html (control): load demo 1 (OR, k=2)
// and metafor's dat.bcg (RR, k=13, entered through the page's own demo loader), run with REML, and check that the
// rendered Analysis, Heterogeneity and Clinical panels display the pooled estimate, 95% CI, 95% PI (t, k-1) and every
// per-study estimate and 95% CI on the natural scale, each within 1e-3 of R (Pairwiseai/tests/v22_scale_r.json), and
// that the log-scale PI string is not displayed. Fails on any uncaught page error.
//   node <node_modules>/@playwright/test/cli.js test -c pairwise-v22-scale.config.mjs --project=chromium   (then firefox, webkit)
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const R = JSON.parse(fs.readFileSync(path.join(ROOT, "Pairwiseai", "tests", "v22_scale_r.json"), "utf8"));
const TOL = 1e-3;
const BUILDS = ["pairwise-pro-v2_2_evalue (5).html", "TruthCert-PairwisePro-v1.0-optimized.html"];
const CASES = [
  { dataset: "demo1_SGLT2_CV_DEATH_HFPEF", measure: "OR", demoKey: null },
  { dataset: "dat.bcg", measure: "RR", demoKey: "__BCG_SCALE_CHECK" },
];

const numbersIn = (s) => (s.replace(/−/g, "-").match(/-?\d+\.\d+/g) || []).map(Number);
const shows = (nums, v) => nums.some((x) => Math.abs(x - v) <= TOL);

for (const f of BUILDS) {
  for (const c of CASES) {
    test(`Pairwiseai/${f}: ${c.dataset} (${c.measure}) ratio quantities displayed on the natural scale (R, 1e-3)`, async ({ page }) => {
      test.setTimeout(600_000);
      const fit = R.fits.find((x) => x.dataset === c.dataset && x.method === "REML");
      const pageErrors = [];
      page.on("pageerror", (e) => pageErrors.push(String(e && e.message || e)));
      page.on("dialog", (d) => d.dismiss().catch(() => {}));
      await page.goto("/Pairwiseai/" + encodeURIComponent(f), { waitUntil: "load" });

      if (c.demoKey) {
        // the page's own loader, given the open dataset as one more demo entry
        await page.evaluate(([key, studies, measure]) => {
          DEMO_DATASETS[key] = { name: key, source: "metafor dat.bcg", studies };
          loadDemoDataset(key);
          const sel = document.getElementById("effectMeasureSelect");
          sel.value = measure; sel.dispatchEvent(new Event("change", { bubbles: true }));
          AppState.settings.effectMeasure = measure;
        }, [c.demoKey, R.data[c.dataset], c.measure]);
      } else {
        await page.locator("#loadDemoBtn").first().click();
        await page.locator("#demoPickerModal button").first().click();
      }
      await page.evaluate(() => {
        const s = document.getElementById("tau2MethodSelect");
        s.value = "REML"; s.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await page.locator("#runAnalysisBtn").click();
      await expect.poll(async () => page.evaluate(() =>
        !!(typeof AppState !== "undefined" && AppState.results && AppState.results.pi && AppState.results.pi.standard)),
        { timeout: 480_000, message: `analysis did not finish; page errors: ${pageErrors.join(" | ")}` }).toBe(true);

      const r = await page.evaluate(() => ({ measure: AppState.results.measure, k: AppState.results.k,
        theta: AppState.results.pooled.theta, piLo: AppState.results.pi.standard.lower }));
      expect(r.measure).toBe(c.measure);
      expect(r.k).toBe(fit.k);
      expect(Math.abs(r.theta - fit.log.theta)).toBeLessThan(1e-4);   // same fit as R before comparing the display

      const text = async (id) => page.evaluate((id) => (document.getElementById(id) || {}).textContent || "", id);
      await expect.poll(async () => (await text("panel-analysis")).length, { timeout: 120_000 }).toBeGreaterThan(100);
      const analysis = numbersIn(await text("panel-analysis"));
      const hetero = numbersIn(await text("panel-heterogeneity"));
      const clinical = numbersIn(await text("panel-clinical"));
      const miss = [];
      const need = (label, nums, v) => { if (!shows(nums, v)) miss.push(`${label}: R ${v.toFixed(4)}`); };
      need("analysis PI lower", analysis, fit.pi_lb); need("analysis PI upper", analysis, fit.pi_ub);
      fit.study_est.forEach((v, i) => {
        need(`study ${i + 1} estimate`, analysis, v);
        need(`study ${i + 1} CI lower`, analysis, fit.study_ci_lb[i]);
        need(`study ${i + 1} CI upper`, analysis, fit.study_ci_ub[i]);
      });
      need("heterogeneity PI lower", hetero, fit.pi_lb); need("heterogeneity PI upper", hetero, fit.pi_ub);
      need("clinical estimate", clinical, fit.est);
      need("clinical CI lower", clinical, fit.ci_lb); need("clinical CI upper", clinical, fit.ci_ub);
      need("clinical PI lower", clinical, fit.pi_lb); need("clinical PI upper", clinical, fit.pi_ub);
      expect(miss, `not displayed on the natural scale:\n${miss.join("\n")}`).toEqual([]);
      // the log-scale PI (the v2_2 defect) must not be what is shown
      const logPi = `${r.piLo.toFixed(2)} –`;
      expect(await page.evaluate((s) => document.body.textContent.includes(s), logPi), `log-scale "${logPi}" displayed`).toBe(false);
      console.log(`${f} ${c.dataset}: ${fit.study_est.length * 3 + 9} displayed ratio values match R within ${TOL}`);
      expect(pageErrors, pageErrors.join("\n")).toEqual([]);
    });
  }
}
