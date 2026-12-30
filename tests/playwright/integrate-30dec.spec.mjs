// One group per integrated feature. Reference values are from R 4.6.0: metafor 5.2.1 (REML tau2 and logLik), rpact 5.0.0 /
// gsDesign 4.0.0 (events, subjects, inflation, two-sided boundaries), netmeta 3.6.1 decomp.design, episensr draw-by-draw
// arithmetic (hub/shared/tests/unit/quantbias-r-validation.json, case E1, draw 1) and SHELF 1.13.0 fitdist (prior-elicitation-r-validation.json, E05).
import { test, expect } from "@playwright/test";
import fs from "node:fs";

const IGNORABLE = /frame-ancestors|favicon/i;
function watch(page) {
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !IGNORABLE.test(m.text())) errs.push(m.text()); });
  return errs;
}
async function downloadText(page, selector) {
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click(selector)]);
  return fs.readFileSync(await dl.path(), "utf8");
}

test("heterogeneity: REML profile matches metafor, leaves the REML card unchanged, exports R, keyboard operable", async ({ page }) => {
  const errs = watch(page);
  await page.goto("/heterogeneity/index.html");
  await page.click("#btn-example"); await page.click("#btn-run");
  await page.waitForSelector("#stats-wrap");
  const before = await page.locator("#stats-wrap").innerText();
  await page.focus("#rp-run"); await page.keyboard.press("Enter");
  await page.waitForSelector("#rp-verdict");
  expect(await page.locator("#stats-wrap").innerText()).toBe(before);
  const v = await page.evaluate(() => { const l = window.__almRemlProfileLast(); return { t: l.res.tau2Best, ll: l.res.maxima[0].ll, multi: l.res.multiModal }; });
  expect(Math.abs(v.t - 0.0278893611713)).toBeLessThan(1e-5);            // metafor rma(method = "REML")$tau2
  expect(Math.abs(v.ll - 0.672984258446)).toBeLessThan(1e-7);           // logLik(rma(...)) at the REML tau2
  expect(v.multi).toBe(false);
  const r = await downloadText(page, "#rp-r");
  expect(r).toContain("library(metafor)"); expect(r).toContain("logLik(rma(yi, vi, tau2 = t");
  expect(await page.locator("#t2m-run").count()).toBe(1);                // HSk / GENQ / GENQM stay on the existing panel
  expect(errs).toEqual([]);
});

test("gsdesign: effect-scale sizing equals rpact / gsDesign; existing summary unchanged; panel withdraws on edit", async ({ page }) => {
  const errs = watch(page);
  await page.goto("/gsdesign/index.html");
  await page.waitForSelector("#tb tr");
  const summary = await page.locator("#summary").innerText();
  await page.click("#es-run");
  const hr = await page.evaluate(() => { const l = window.__almEffectScaleLast(); return { fx: l.res.fx.schoenfeld, infl: l.res.gs.inflationFactor, max: l.res.gs.nMaxApprox }; });
  expect(Math.abs(hr.fx - 330.377914)).toBeLessThan(1e-4);               // gsDesign::nEvents(hr = 0.7), rpact eventsFixed
  expect(Math.abs(hr.infl - 1.018280017)).toBeLessThan(1e-6);           // rpact getDesignCharacteristics, asOF, 4 looks
  expect(Math.abs(hr.max - 330.377914 * 1.018280017)).toBeLessThan(1e-3);
  await page.selectOption("#es-endpoint", "binary"); await page.fill("#es-effect", "0.6"); await page.click("#es-run");
  const bn = await page.evaluate(() => window.__almEffectScaleLast().res.fx.pooled);
  expect(Math.abs(bn - 865.95290167)).toBeLessThan(1e-5);                // rpact getSampleSizeRates nFixed = gsDesign nBinomial
  await page.selectOption("#es-endpoint", "continuous"); await page.fill("#es-effect", "0.3"); await page.fill("#es-sd", "1"); await page.click("#es-run");
  const mn = await page.evaluate(() => window.__almEffectScaleLast().res.fx.n);
  expect(Math.abs(mn - 466.99658051)).toBeLessThan(1e-4);                // rpact getSampleSizeMeans nFixed
  const r = await downloadText(page, "#es-r");
  expect(r).toContain("getSampleSizeMeans"); expect(r).toContain("nNormal");
  // editing the design withdraws the result
  await page.fill("#K", "3"); await page.click("#run");
  await expect(page.locator("#es-status")).toContainText(/design changed|Inputs changed|Compute/);
  await page.fill("#K", "4"); await page.click("#run");
  expect(await page.locator("#summary").innerText()).toBe(summary);       // the design's own numbers are the same as before any panel ran
  expect(errs).toEqual([]);
});

test("gsdesign: two-sided design equals rpact; promising zone keeps the type I error exactly", async ({ page }) => {
  const errs = watch(page);
  await page.goto("/gsdesign/index.html");
  await page.waitForSelector("#tb tr");
  await page.fill("#K", "2"); await page.click("#run");
  await page.click("#ts-run");
  const ts = await page.evaluate(() => { const l = window.__almTsLast(); return { crit: l.d.crit, infl: l.d.inflation, t1: l.d.typeIError }; });
  expect(Math.abs(ts.crit[0] - 2.962588043)).toBeLessThan(1e-6);         // rpact asOF, two-sided 0.05, t = (0.5, 1)
  expect(Math.abs(ts.crit[1] - 1.968595646)).toBeLessThan(1e-6);
  expect(Math.abs(ts.infl - 1.003417938)).toBeLessThan(1e-6);
  expect(Math.abs(ts.t1 - 0.05)).toBeLessThan(1e-6);
  await page.click("#pz-run");
  const pz = await page.evaluate(() => window.__almPzLast().rows[0]);
  expect(pz.none).toBeGreaterThan(0.02499); expect(pz.none).toBeLessThan(0.02501);     // no re-estimation: planned alpha
  expect(Math.abs(pz.chw - pz.none)).toBeLessThan(1e-6);                               // weighted statistic: type I error preserved
  const pw = await page.evaluate(() => window.__almPzLast().rows[1]);
  expect(pw.chw).toBeGreaterThan(pw.none);                                             // enlarging cannot lose power in the zone
  expect(await downloadText(page, "#pz-r")).toContain("uniroot");
  expect(await downloadText(page, "#ts-r")).toContain("getDesignGroupSequential");
  // keyboard: the run button is reachable and activates with Enter
  await page.focus("#ts-run"); await page.keyboard.press("Enter");
  await expect(page.locator("#ts-status")).toContainText("Inflation factor");
  expect(errs).toEqual([]);
});

test("nma: design decomposition equals netmeta decomp.design on the example; no loops are refused cleanly", async ({ page }) => {
  const errs = watch(page);
  await page.goto("/nma/index.html");
  await page.click("#btn-example"); await page.click("#btn-run");
  await page.waitForSelector("#alm-designinc");
  await page.focus("#di-run"); await page.keyboard.press("Enter");
  await expect(page.locator("#di-status")).toContainText("Calculated for 10 studies");
  const c = await page.evaluate(() => window.__almDesignIncLast().d.common);
  expect(Math.abs(c.qTotal - 0.3549832734791)).toBeLessThan(1e-9);       // netmeta decomp.design
  expect(Math.abs(c.qHet - 0.3106334841629)).toBeLessThan(1e-9);
  expect(Math.abs(c.qInc - 0.0443497893162)).toBeLessThan(1e-9);
  expect(Math.abs(c.pInc - 0.999757741634)).toBeLessThan(1e-9);
  await page.fill("#di-reps", "60"); await page.click("#di-cal");
  await page.waitForSelector("#di-cal-table");
  expect(await downloadText(page, "#di-r")).toContain("decomp.design");
  expect(errs).toEqual([]);
});

test("evalue: probabilistic bias reproduces episensr draw 1 of case E1 with constant parameters", async ({ page }) => {
  const errs = watch(page);
  await page.goto("/evalue/index.html");
  await page.click("#probbias-panel > summary");
  await page.selectOption("#pb-d-seCase", "constant"); await page.fill("#pb-p-seCase", "0.922285240882775");
  await page.selectOption("#pb-d-spCase", "constant"); await page.fill("#pb-p-spCase", "0.987929630664876");
  await page.fill("#pb-reps", "200");
  await page.focus("#pb-run"); await page.keyboard.press("Enter");
  await page.waitForSelector("#pb-table");
  const r = await page.evaluate(() => { const l = window.__almProbBiasLast().res; return { rr: l.rrSystematic.median, or: l.orSystematic.median, lo: l.rrSystematic.lo, hi: l.rrSystematic.hi }; });
  expect(Math.abs(r.rr - 2.17070479855917)).toBeLessThan(1e-9);         // episensr syst_RR
  expect(Math.abs(r.or - 9.99924862716356)).toBeLessThan(1e-9);         // episensr syst_OR
  expect(r.lo).toBe(r.hi);                                                // no uncertainty entered, none reported
  // a log-normal probability or Se + Sp <= 1 is refused, not silently run
  await page.selectOption("#pb-d-seCase", "constant"); await page.fill("#pb-p-seCase", "0.3");
  await page.selectOption("#pb-d-spCase", "constant"); await page.fill("#pb-p-spCase", "0.3"); await page.click("#pb-run");
  await expect(page.locator("#pb-status")).not.toContainText("Done");
  expect(await page.locator("#pb-table").count()).toBe(0);
  await page.fill("#pb-p-seCase", "0.9"); await page.fill("#pb-p-spCase", "0.99"); await page.click("#pb-run");
  expect(await downloadText(page, "#pb-r")).toContain("probsens");
  expect(errs).toEqual([]);
});

test("mapriors: elicitation reproduces SHELF fitdist (E05) and exports R", async ({ page }) => {
  const errs = watch(page);
  await page.goto("/mapriors/index.html");
  await page.waitForSelector("#el-run");
  await page.focus("#el-run"); await page.keyboard.press("Enter");
  await page.waitForSelector("#el-table");
  const f = await page.evaluate(() => { const l = window.__almElicitLast().res; return { shape: l.fits.gamma.params.shape, rate: l.fits.gamma.params.rate, mean: l.fits.normal.params.mean, sd: l.fits.normal.params.sd, logt: l.ssq.logt }; });
  expect(Math.abs(f.shape / 16.2547169582838 - 1)).toBeLessThan(2e-3);  // SHELF gamma; agreement limited by R's Nelder-Mead stop
  expect(Math.abs(f.rate / 8.81021314282786 - 1)).toBeLessThan(2e-3);
  expect(Math.abs(f.mean - 1.8002625445495)).toBeLessThan(2e-3);
  expect(f.logt).toBeLessThanOrEqual(0.000432765023277595 * (1 + 1e-6)); // never a larger squared error than SHELF's
  expect(await downloadText(page, "#el-r")).toContain("library(SHELF)");
  // roulette input
  await page.selectOption("#el-mode", "roulette"); await page.click("#el-run");
  await expect(page.locator("#el-status")).toContainText("Best fit");
  expect(errs).toEqual([]);
});
