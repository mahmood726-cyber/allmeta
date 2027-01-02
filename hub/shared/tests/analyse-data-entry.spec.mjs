// Analyse my data: Excel files, matching columns, choosing rows, network tables with one row per comparison.
import { test, expect } from "@playwright/test";
import { fileURLToPath } from "node:url";
const base = (process.env.ALM_BASE_URL || "http://localhost:8088") + "/analyse-my-data/", FILE = fileURLToPath(new URL("./fixtures/extraction-sheet.xlsx", import.meta.url));
const HR = "Trial,treat1,treat2,HR,lower,upper\nT1,A,C,0.75,0.60,0.94\nT2,A,C,0.82,0.66,1.02\nT3,B,C,0.68,0.50,0.92\nT4,A,B,1.10,0.85,1.42\n";
const errors = new WeakMap();
test.beforeEach(async ({ page }) => { const L = []; errors.set(page, L); page.on("pageerror", (e) => L.push(e.message)); await page.goto(base); });
test.afterEach(async ({ page }) => { expect(errors.get(page)).toEqual([]); });
const plan = (page) => page.locator("#go-plan").click();

test("an Excel workbook opens on the sheet with the data; other sheets can be chosen", async ({ page }) => {
  await page.locator("#file").setInputFiles(FILE);
  await expect(page.locator("#sheet")).toHaveValue("1"); await expect(page.locator("#sheet-note")).toContainText('sheet "Extraction"'); await expect(page.locator("#out")).toContainText("Binary outcome");
  await expect(page.locator("#out")).toContainText("may hold more than one analysis"); await expect(page.locator("#data")).toHaveValue(/Müller & Co, 2001\t2001\t12\t120/);
  await page.locator("#sheet").selectOption("2"); await expect(page.locator("#out")).toContainText("Effect sizes with standard errors");
  await page.locator("#sheet").selectOption("0"); await expect(page.locator("#out")).toContainText("Could not tell");
});

test("choosing the rows of one outcome names it and keeps the other", async ({ page }) => {
  await page.locator("#file").setInputFiles(FILE); await expect(page.locator("#plan")).toBeVisible();
  const pick = async (v) => { await page.locator("#columns > summary").click(); await page.locator("#row-col-0").selectOption({ label: "Outcome" }); await page.locator("#row-val-0").selectOption(v); await page.locator("#col-apply").click(); };
  await pick("Death"); await expect(page.locator("#out")).toContainText("Only the rows with Outcome = Death are used: 5 of 10"); await expect(page.locator("#outcome-name")).toHaveValue("Death"); await expect(page.locator("#out")).not.toContainText("used more than once");
  await page.locator("#plan-run").click(); await expect(page.locator("#plan-results")).toContainText("from 5 studies");
  await pick("Stroke"); await page.locator("#plan-run").click(); await expect(page.locator("#review li")).toHaveCount(2); await expect(page.locator("#review")).toContainText("Death"); await expect(page.locator("#review")).toContainText("Stroke");
  await page.getByRole("button", { name: "Open Death" }).click(); await expect(page.locator("#out")).toContainText("Outcome = Death"); await page.locator("#columns > summary").click(); await expect(page.locator("#row-val-0")).toHaveValue("Death");
});

test("columns with names of the reader's own are matched by hand", async ({ page }) => {
  await page.locator("#data").fill("Paper,Result,Error\nA,0.8,0.1\nB,0.7,0.2\nC,0.9,0.1\n"); await plan(page);
  await expect(page.locator("#columns")).toHaveAttribute("open", ""); await page.locator("#col-apply").click(); await expect(page.locator("#columns")).toContainText("Choose the kind of data first");
  await page.locator("#col-kind").selectOption("effect"); await page.locator("#col-label").selectOption("0"); await page.locator("#col-est").selectOption("1"); await page.locator("#col-apply").click(); await expect(page.locator("#columns")).toContainText("does not guess");
  await page.locator("#col-scale").selectOption("HR"); await page.locator("#col-apply").click(); await expect(page.locator("#out")).toContainText("Still to match: standard error"); await expect(page.locator("#col-est")).toHaveValue("1");
  await page.locator("#col-se").selectOption("2"); await page.locator("#col-apply").click(); await expect(page.locator("#out")).toContainText("Read as you matched the columns"); await page.locator("#plan-run").click(); await expect(page.locator("#plan-results")).toContainText("Pooled HR");
  await page.locator("#columns > summary").click(); await page.locator("#col-auto").click(); await expect(page.locator("#data")).toHaveValue(/^Paper,Result/);
});

test("a table of hazard ratios between several treatments is analysed as a network, or pooled when asked", async ({ page }) => {
  await page.locator("#data").fill(HR); await plan(page); await expect(page.locator("#out")).toContainText("a network"); await expect(page.locator("#out")).toContainText("A compared with C");
  await page.locator("#plan-run").click(); const main = page.locator("#plan-results .panel").first(); await expect(main).toContainText("4 studies, 3 treatments"); await expect(main).toContainText("lower hazard");
  await page.locator("#pool-one").click(); await expect(page.locator("#out")).toContainText("compare different treatments with each other"); await page.locator("#plan-run").click(); await expect(page.locator("#plan-results")).toContainText("Pooled HR");
});

test("the panel fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await page.locator("#file").setInputFiles(FILE); await page.locator("#columns > summary").click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test("every figure and table can be downloaded", async ({ page }) => {
  await page.locator("#data").fill(HR); await plan(page); await page.locator("#plan-run").click(); const main = page.locator("#plan-results .panel").first();
  const get = async (name) => { const [d] = await Promise.all([page.waitForEvent("download"), main.getByRole("button", { name }).click()]); const parts = []; for await (const c of await d.createReadStream()) parts.push(c); return [d.suggestedFilename(), Buffer.concat(parts)]; };
  const svg = await get(/figure \(SVG\)/), png = await get(/figure \(PNG\)/), csv = await get(/table \(CSV\)/);
  expect(svg[0]).toBe("network-estimates.svg"); expect(svg[1].toString()).toMatch(/^<svg [^>]*width="640"/); expect(svg[1].toString()).not.toContain("var(");
  expect(png[0]).toBe("network-estimates.png"); expect(png[1].subarray(1, 4).toString()).toBe("PNG"); expect(png[1].readUInt32BE(16)).toBe(1920); expect(csv[0]).toBe("network-estimates.csv"); expect(csv[1].toString()).toContain("Treatment,");
});

test("one column of people for two groups: the reader says which it is", async ({ page }) => {
  await page.locator("#data").fill("study,m1,sd1,m0,sd0,n\nA,10,2,8,2,20\nB,12,3,9,3,30\nC,11,3,9,3,40\n"); await plan(page); await expect(page.locator("#out")).toContainText("does not guess");
  await page.locator("#n-total").click(); await expect(page.locator("#out")).toContainText("split equally"); await page.locator("#columns > summary").click(); await expect(page.locator("#col-people")).toHaveValue("total"); await page.locator("#col-apply").click(); await expect(page.locator("#out")).toContainText("split equally");
  await page.locator("#columns > summary").click(); await page.locator("#col-people").selectOption(""); await page.locator("#col-apply").click(); await expect(page.locator("#out")).not.toContainText("split equally"); await page.locator("#plan-run").click(); await expect(page.locator("#plan-results")).toContainText("from 3 studies");
});
