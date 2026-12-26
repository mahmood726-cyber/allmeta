// Analyse my data, "Plan my analysis": the page proposes a plan, the reader changes it, and it runs what is ticked.
import { test, expect } from "@playwright/test";

const URL_ = "/analyse-my-data/index.html";
const load = async (page, key) => { await page.goto(URL_); await page.evaluate((k) => { document.getElementById("data").value = window.AlmAnalyseExamples[k].text; }, key); };
const planFor = async (page, key) => { await load(page, key); await page.locator("#go-plan").click(); await expect(page.locator("#plan")).toBeVisible(); };
const watch = (page) => { const bad = []; page.on("pageerror", (e) => bad.push(String(e))); page.on("console", (m) => { if (m.type() === "error" && !/frame-ancestors|favicon/.test(m.text())) bad.push(m.text()); }); return bad; };
const item = (page, id) => page.locator(`.plan-item[data-id="${id}"]`);
const result = (page, id) => page.locator(`[data-result="${id}"]`);

test("pasting data shows a plan with reasons and no result until it is run", async ({ page }) => {
  await load(page, "binary-bcg");
  await page.evaluate(() => document.getElementById("data").dispatchEvent(new Event("paste", { bubbles: true })));
  await expect(page.locator("#plan-count")).toHaveText(/^6 analyses ticked, for 13 studies/);
  expect(await page.locator("#out").innerText()).not.toMatch(/0\.47|Pooled OR|p = 0\.2/);
  for (const w of await page.locator(".plan-item > .hint").allInnerTexts()) expect(w.trim().length).toBeGreaterThan(8);
  await page.locator("#plan-run").click();
  await expect(result(page, "main")).toContainText("Pooled OR 0.475 (0.316 to 0.713) from 13 studies");
  await expect(page.locator("#plan-overview")).toBeVisible();
  expect(await page.locator("#plan-results svg").count()).toBeGreaterThanOrEqual(3);
});

test("ticking, options and the main analysis change what is run, and the plan records the change", async ({ page }) => {
  await planFor(page, "binary-bcg");
  await item(page, "loo").getByRole("checkbox").uncheck(); await item(page, "trimfill").getByRole("checkbox").check();
  await item(page, "main").getByLabel("Effect measure").selectOption("RR");
  await page.locator("#plan-run").click();
  await expect(result(page, "main")).toContainText("Pooled RR 0.489"); await expect(result(page, "trimfill")).toBeVisible(); await expect(result(page, "loo")).toHaveCount(0);
  await expect(page.locator("#plan-words")).toContainText("Changed before the page showed results");
  // a change after results: the results are marked as out of date and the record says when it was made
  await item(page, "rare").getByRole("radio").check();
  await expect(page.locator("#plan-stale")).toBeVisible(); await expect(item(page, "rare").getByRole("checkbox")).toBeDisabled();
  await page.locator("#plan-run").click(); await expect(page.locator("#plan-stale")).toHaveCount(0);
  await expect(page.locator("#plan-results .panel").first()).toContainText("Mantel-Haenszel");
  await expect(page.locator("#plan-words")).toContainText(/after/i);
});

test("a quick result seen first is written into the plan", async ({ page }) => {
  await load(page, "binary-bcg"); await page.locator("#go").click(); await expect(page.locator("#out")).toContainText("Pooled OR");
  await page.locator("#go-plan").click(); await expect(page.locator("#plan")).toContainText("already seen a result");
  await page.locator("#plan-run").click(); await expect(page.locator("#plan-words")).toContainText("already been shown on the page when the plan was made");
});

test("a saved plan can be used on updated data", async ({ page }) => {
  await planFor(page, "binary-bcg"); await item(page, "main").getByLabel("Effect measure").selectOption("RD"); await item(page, "loo").getByRole("checkbox").uncheck();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("#plan-save").click()]); const path = await dl.path();
  await page.evaluate(() => { const t = document.getElementById("data"); t.value = t.value.trim().split("\n").slice(0, -2).join("\n"); }); await page.locator("#go-plan").click();
  await expect(page.locator("#plan-count")).toContainText("11 studies");
  await page.locator("#plan-file").setInputFiles({ name: "p.json", mimeType: "application/json", buffer: (await import("node:fs")).readFileSync(path) });
  await expect(page.locator("#plan-status")).toContainText("made for 13 studies; these data have 11");
  await expect(item(page, "main").getByLabel("Effect measure")).toHaveValue("RD"); await expect(item(page, "loo").getByRole("checkbox")).not.toBeChecked();
  await page.locator("#plan-file").setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from("not a plan") });
  await expect(page.locator("#plan-status")).not.toBeEmpty(); await expect(item(page, "main").getByLabel("Effect measure")).toHaveValue("RD");
});

for (const [key, first] of [["binary-bcg", "main"], ["continuous", "main"], ["effect-ci-hr", "main"], ["correlation", "main"], ["proportion", "main"], ["dta", "main"], ["network", "main"], ["dose-response", "main"]])
  test(`everything ticked runs and fits a phone screen: ${key}`, async ({ page }) => {
    const bad = watch(page); await page.setViewportSize({ width: 390, height: 800 }); await planFor(page, key);
    await page.locator("#plan-all").click(); await page.locator("#plan-run").click();
    await expect(page.locator("#plan-status")).toHaveText(/^Done: (\d+) of \1 analyses run\.$/); await expect(result(page, first)).toBeVisible();
    expect(await page.locator("#plan-results svg").count()).toBeGreaterThan(0);
    expect(await page.locator("#plan-results").innerHTML()).not.toMatch(/NaN|undefined|Infinity/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    expect(bad).toEqual([]);
  });

test("names in the data are shown as text, in the figures too", async ({ page }) => {
  await page.goto(URL_); await page.locator("#data").fill("study,effect,se,group\n<img src=x onerror=window.hit=1>,0.2,0.1,<b>a</b>\nS2,0.5,0.15,<b>a</b>\nS3,0.1,0.2,c\nS4,0.3,0.1,c\n");
  await page.locator("#go-plan").click(); await page.locator("#plan-all").click(); await page.locator("#plan-run").click(); await expect(result(page, "main")).toContainText("<img src=x");
  expect(await page.evaluate(() => [window.hit, document.querySelectorAll("#out img, #out b").length])).toEqual([undefined, 0].map((x) => x));
});

test("data that cannot be planned gives a message, not an empty panel", async ({ page }) => {
  const bad = watch(page); await page.goto(URL_); await page.locator("#data").fill("name,colour\na,red\nb,blue\n"); await page.locator("#go-plan").click();
  await expect(page.locator("#plan")).toHaveCount(0); expect((await page.locator("#out").innerText()).length).toBeGreaterThan(40);
  await page.locator("#data").fill("study,effect,se\nS1,0.2,0.1\n"); await page.locator("#go-plan").click(); expect((await page.locator("#out").innerText()).length).toBeGreaterThan(40); expect(bad).toEqual([]);
});

test("the other checks of the page work next to the plan, and those that show estimates wait until it has been run", async ({ page }) => {
  const bad = watch(page); await planFor(page, "binary-bcg");
  await expect(page.locator("#sc")).toBeVisible(); await expect(page.locator("#cf")).toHaveCount(0); await expect(page.locator("#wc")).toHaveCount(0);
  await item(page, "main").getByLabel("Effect measure").selectOption("RR"); await page.locator("#plan-run").click(); await page.locator("#plan-run").click();
  await expect(page.locator("#cf")).toHaveCount(1); await expect(page.locator("#wc")).toHaveCount(1); await expect(page.locator("#out")).toContainText("use the standard analysis (RR,");
  const older = await page.evaluate(() => document.getElementById("data").value.trim().split("\n").slice(0, -1).join("\n"));
  await page.locator("#wc-old").fill(older); await page.locator("#wc-go").click(); await expect(page.locator("#wc-out")).toContainText("0.489");
  await page.locator("#cf-go").click(); await expect(page.locator("#cf-out p").first()).toBeVisible({ timeout: 30000 });
  await planFor(page, "network"); await page.locator("#plan-run").click(); await expect(page.locator("#plan-status")).toContainText("Done"); await expect(page.locator("#cf, #wc, #sc")).toHaveCount(0);
  expect(bad).toEqual([]);
});
test("after a plan has been run, a new plan for the same data says that results were seen", async ({ page }) => {
  await planFor(page, "binary-bcg"); await expect(page.locator("#plan")).toContainText("Nothing has been calculated"); await page.locator("#plan-run").click(); await expect(page.locator("#plan-status")).toContainText("Done");
  await page.locator("#mbin").selectOption("RR"); await expect(page.locator("#plan-results")).toBeEmpty(); await expect(page.locator("#plan")).toContainText("already seen a result"); // another measure is still the same data
  await page.locator("#go-plan").click(); await expect(page.locator("#plan")).toContainText("already seen a result"); await page.locator("#plan-run").click(); await expect(page.locator("#plan-words")).toContainText("already been shown");
  await planFor(page, "continuous"); await expect(page.locator("#plan")).toContainText("Nothing has been calculated");
});
test("a saved plan used after results were seen is recorded as a later change", async ({ page }) => {
  await planFor(page, "binary-bcg"); await item(page, "main").getByLabel("Between-study variance").selectOption("DL");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("#plan-save").click()]), file = await dl.path();
  await page.locator("#plan-reset").click(); await page.locator("#plan-run").click(); await expect(page.locator("#plan-words")).toContainText("Nothing in the proposal was changed before");
  await page.locator("#plan-file").setInputFiles(file); await expect(page.locator("#plan-status")).toContainText("Saved plan applied"); await page.locator("#plan-run").click();
  await expect(page.locator("#plan-words")).toContainText(/exploratory\): .*DerSimonian-Laird/); await expect(page.locator("#plan-words")).not.toContainText("Changed before the page showed results");
});
