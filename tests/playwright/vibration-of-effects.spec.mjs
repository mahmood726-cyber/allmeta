// Vibration of effects page: example run, parity with the committed R fixture, refusals, stale results.
import { test, expect } from "@playwright/test";

const CSP_META = /frame-ancestors'? is ignored when delivered via (a <meta>|an HTML meta)/;

async function open(page) {
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error" && !CSP_META.test(m.text())) errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("/vibration-of-effects/index.html");
  await expect(page.locator("body[data-ready='1']")).toBeAttached();
  return errors;
}
async function setChecks(page, name, values) {
  for (const box of await page.locator(`input[name="${name}"]`).all()) {
    const v = await box.getAttribute("value");
    if (values.includes(v)) await box.check(); else await box.uncheck();
  }
}

test("magnesium example: VoE metrics, plot and tables render; Janus effect shown", async ({ page }) => {
  const errors = await open(page);
  await page.click("#btn-run");
  await expect(page.locator("#result .cards")).toBeVisible();
  const r = await page.evaluate(() => { const x = window.__almVoE.last(); return { ok: x.ok, nFit: x.nFit, n: x.nSpecs, janus: x.summary.janus }; });
  expect(r.ok).toBe(true);
  expect(r.n).toBe(4 * 2 * 2 * 5); // size x era x measure x correction(0.5, drop) x analysis(FE + 2 x 2)
  expect(r.janus).toBe(true);
  await expect(page.locator("#plot svg circle")).toHaveCount(r.nFit);
  await expect(page.locator("#result")).toContainText("Janus effect");
  await expect(page.locator("#contrib")).toBeVisible();
  expect(errors).toEqual([]);
});

test("page metrics equal the committed R fixture (dat.egger2001, case C2)", async ({ page, request }) => {
  await open(page);
  const fx = await (await request.get("/vibration-of-effects/tests/fixtures/oracle.json")).json();
  const R = fx.cases.C2_magnesium.result;
  await setChecks(page, "measure", ["OR", "RR"]);
  await setChecks(page, "cc", ["0.5", "0.25", "0.1", "drop"]);
  await setChecks(page, "model", ["FE", "RE"]);
  await setChecks(page, "tau2", ["REML", "PM", "DL"]);
  await setChecks(page, "ci", ["wald", "hksj-floor"]);
  await page.click("#btn-run");
  await expect(page.locator("#result .cards")).toBeVisible();
  const S = await page.evaluate(() => { const x = window.__almVoE.last(); return Object.assign({ n: x.nSpecs, nFit: x.nFit }, x.summary); });
  expect(S.n).toBe(R.size);
  expect(S.nFit).toBe(R.nFit);
  for (const k of ["P1", "P50", "P99", "ROR", "RP", "RP_text", "shareSig", "shareBelow"]) expect(Math.abs(S[k] - R.summary[k])).toBeLessThan(1e-6);
  expect(S.janus).toBe(R.summary.janus);
});

test("refusals: no fitted specification clears stale results; grid limit refuses unless sampling is chosen", async ({ page }) => {
  await open(page);
  await page.click("#btn-run");
  await expect(page.locator("#plot svg")).toBeVisible();
  await page.fill("#factors", "size: only large");
  await page.fill("#kmin", "3");
  await expect(page.locator("#plot svg")).toHaveCount(0); // inputs changed: stale result cleared
  await page.click("#btn-run");
  await expect(page.locator("#result [role=alert]")).toContainText("No specification could be fitted");
  await expect(page.locator("#plot svg")).toHaveCount(0);

  await page.fill("#factors", "size: all | exclude large\nera: all | exclude pre1990");
  await page.fill("#kmin", "2");
  await page.fill("#limit", "10");
  await page.click("#btn-run");
  await expect(page.locator("#result [role=alert]")).toContainText("above the enumeration limit of 10");
  await page.check("#dosample");
  await page.fill("#sn", "7");
  await page.click("#btn-run");
  await expect(page.locator("#result .cards")).toContainText("seed 20151");
  expect(await page.evaluate(() => window.__almVoE.last().nSpecs)).toBe(7);
});
