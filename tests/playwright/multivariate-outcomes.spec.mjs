// New: multivariate meta-analysis of p >= 3 correlated outcomes (multivariate-outcomes).
import { test, expect } from "@playwright/test";

const CSP_META = /frame-ancestors'? is ignored when delivered via (a <meta>|an HTML meta)/;

async function open(page, errors) {
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error" && !CSP_META.test(m.text())) errors.push(m.text()); });
  await page.goto("/multivariate-outcomes/index.html");
  await expect(page.locator("body[data-ready='1']")).toHaveCount(1);
}

test("HSLS example (p = 3) matches metafor and shows PI, BoS, correlations and the R script", async ({ page }) => {
  const errors = []; await open(page, errors);
  await page.click("#btn-run");
  const rows = page.locator("#tbl-outcomes tr");
  await expect(rows).toHaveCount(4);
  const r = await page.evaluate(() => window.__almMVO.last);
  expect(r.ok).toBe(true);
  // metafor 5.2.1 REML on mvmeta hsls: -0.0347, 6.1780, -0.6885
  expect(r.mu[0]).toBeCloseTo(-0.0347, 3); expect(r.mu[1]).toBeCloseTo(6.1780, 3); expect(r.mu[2]).toBeCloseTo(-0.6885, 3);
  expect(r.outcomes[0].pi_df).toBe(7);
  await expect(page.locator("#tbl-outcomes td[data-k='bos']").first()).not.toHaveText("");
  await expect(page.locator("#rscript")).toHaveValue(/rma\.mv\(yi, V, mods = ~ 0 \+ outcome/);
  await expect(page.locator("#result")).toContainText("rank of the between-study covariance: 2 of 3");
  expect(errors).toEqual([]);
});

test("Ishak example (p = 4, studies report subsets) fits; ML switch changes the estimate", async ({ page }) => {
  const errors = []; await open(page, errors);
  await page.click("#ex-ishak");
  await page.click("#btn-run");
  await expect(page.locator("#tbl-outcomes tr")).toHaveCount(5);
  let r = await page.evaluate(() => window.__almMVO.last);
  expect(r.kj).toEqual([24, 22, 25, 11]);
  expect(r.mu[3]).toBeCloseTo(-26.9919, 2);
  await page.selectOption("#method", "ML");
  await page.click("#btn-run");
  r = await page.evaluate(() => window.__almMVO.last);
  expect(r.method).toBe("ML");
  expect(r.mu[3]).toBeCloseTo(-26.9815, 2);
  expect(errors).toEqual([]);
});

test("refusal clears stale results; not-identified correlation is labelled", async ({ page }) => {
  const errors = []; await open(page, errors);
  await page.click("#btn-run");
  await expect(page.locator("#tbl-outcomes")).toHaveCount(1);
  // outcome C reported by one study only
  await page.fill("#src", "outcomes: A, B, C\ns1, 0.1, 0.04, 0.2, 0.05, 0.3, 0.05, 0.3, 0.3, 0.3\ns2, 0.2, 0.03, 0.1, 0.04, NA, NA, 0.3, ,\ns3, 0.0, 0.05, 0.3, 0.06, NA, NA, 0.3, ,\ns4, 0.3, 0.02, 0.4, 0.03, NA, NA, 0.3, ,");
  await page.click("#btn-run");
  await expect(page.locator("#result .error")).toContainText("Outcome C is reported by 1 study");
  await expect(page.locator("#tbl-outcomes")).toHaveCount(0);
  await expect(page.locator("#rbox")).toBeHidden();
  // A and C never reported together
  const lines = ["outcomes: A, B, C"];
  const ys = [[0.1, 0.4, null], [0.3, 0.6, null], [0.0, 0.2, null], [0.25, 0.5, null], [null, 0.3, -0.1], [null, 0.5, 0.1], [null, 0.2, -0.3], [null, 0.6, 0.2]];
  ys.forEach((y, i) => {
    const f = y.map((v) => (v === null ? "NA, NA" : `${v}, 0.04`)).join(", ");
    const r12 = y[0] !== null && y[1] !== null ? "0.3" : "", r23 = y[1] !== null && y[2] !== null ? "0.3" : "";
    lines.push(`s${i + 1}, ${f}, ${r12}, , ${r23}`);
  });
  await page.fill("#src", lines.join("\n"));
  await page.click("#btn-run");
  await expect(page.locator("td.ni").first()).toHaveText("not identified");
  expect(errors).toEqual([]);
});

test("unknown within-study correlations: Riley mode and sensitivity range", async ({ page }) => {
  const errors = []; await open(page, errors);
  await page.selectOption("#wmode", "riley");
  await page.click("#btn-run");
  await expect(page.locator("#result")).toContainText("Overall correlations");
  let r = await page.evaluate(() => window.__almMVO.last);
  expect(r.ok).toBe(true); expect(r.method).toBe("Riley2008-REML");
  await page.selectOption("#wmode", "sens");
  await page.fill("#sens-from", "0"); await page.fill("#sens-to", "0.6"); await page.fill("#sens-step", "0.3");
  await page.click("#btn-run");
  await expect(page.locator("#tbl-outcomes tr")).toHaveCount(4);
  r = await page.evaluate(() => window.__almMVO.last);
  expect(r.grid).toEqual([0, 0.3, 0.6]);
  expect(errors).toEqual([]);
});

test("profile-likelihood CI columns appear on the built-in example (HSLS, REML)", async ({ page }) => {
  const errors = []; await open(page, errors);
  await page.click("#btn-run");
  await expect(page.locator("#result[data-profile='done']")).toHaveCount(1);
  const cells = page.locator("#tbl-outcomes td[data-k='tau-ci']");
  await expect(cells).toHaveCount(3);
  // metafor 5.2.1 confint(tau2 = 2): profile CI of tau_b2 is 0.0327 to 2.5549; tau_b1 lower bound is the boundary 0
  await expect(cells.nth(1)).toContainText("0.0327");
  await expect(cells.nth(1)).toContainText("2.5549");
  await expect(cells.nth(0)).toContainText("(boundary)");
  await expect(page.locator("#tbl-rho-ci tr")).toHaveCount(4);
  const prof = await page.evaluate(() => window.__almMVO.lastProfile);
  expect(prof.ok).toBe(true); expect(prof.method).toBe("REML");
  expect(prof.tau[1].ub.value).toBeCloseTo(2.5549, 3);
  expect(errors).toEqual([]);
});

test("with four outcomes the profile CIs wait for a button, so Run does not freeze the page", async ({ page }) => {
  test.setTimeout(180000);
  const errors = []; await open(page, errors);
  await page.click("#ex-ishak");
  await page.click("#btn-run");
  await expect(page.locator("#result[data-profile='offered']")).toHaveCount(1);
  await expect(page.locator("#tbl-outcomes td[data-k='tau-ci']").first()).toHaveText("not calculated");
  await page.click("#btn-profile");
  await expect(page.locator("#result[data-profile='done']")).toHaveCount(1, { timeout: 150000 });
  expect(errors).toEqual([]);
});

test("break-test #1148: p for |z| > 8.3 is not 0.0000; decimal-comma rows are refused; duplicate outcome names are refused", async ({ page }) => {
  const errors = []; await open(page, errors);
  const strong = ["a, 1.31, 0.021, 0.20, 0.020, 0.1", "b, 1.25, 0.018, 0.10, 0.020, 0.1", "c, 1.36, 0.025, 0.30, 0.020, 0.1",
    "d, 1.29, 0.015, 0.25, 0.020, 0.1", "e, 1.33, 0.019, 0.15, 0.022, 0.1", "f, 1.27, 0.022, 0.22, 0.019, 0.1"].join("\n");
  await page.fill("#src", strong);
  await page.click("#btn-run");
  const pCell = page.locator('#tbl-outcomes td[data-k="p"]').first();
  await expect(pCell).toHaveText(/^\d\.\d\de-\d+$/);          // e.g. 3.21e-105, as 2 * pnorm(-|z|) in R; was "0.0000"
  const shown = Number(await pCell.textContent());
  const z = await page.evaluate(() => window.__almMVO.last.outcomes[0].z);
  expect(Math.abs(z)).toBeGreaterThan(15);
  expect(shown).toBeGreaterThan(0);
  expect(shown).toBeLessThan(1e-50);
  // decimal commas: p = 2 outcomes typed as "0,3, 0,01, ..." must not be fitted as 4 outcomes in an unknown-correlation mode
  await page.fill("#src", "a, 0,3, 0,01, 0,2, 0,02\nb, 0,1, 0,02, 0,1, 0,02\nc, 0,5, 0,02, 0,3, 0,02");
  await page.selectOption("#wmode", "riley");
  await page.click("#btn-run");
  await expect(page.locator("#result .error")).toContainText("decimal");
  await expect(page.locator("#tbl-outcomes")).toHaveCount(0);
  await page.fill("#src", "a, 0,3, 0,5, 1,2, 0,4\nb, 0,1, 0,2, 1,1, 0,2\nc, 0,5, 0,2, 1,3, 0,2");
  await page.click("#btn-run");
  await expect(page.locator('[data-k="parse-warning"]')).toContainText("decimal");
  await page.selectOption("#wmode", "given");
  await page.fill("#src", "outcomes: A, A\n" + strong);
  await page.click("#btn-run");
  await expect(page.locator("#result .error")).toContainText("more than once");
  // a 320 px phone: the long within-study-correlation <select> must not push the page wider than the screen
  await page.setViewportSize({ width: 320, height: 700 });
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});
