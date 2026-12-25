// B8: a comparison with a binary and a continuous outcome. The importer used to preview the rows of both, push only
// the first compatible outcome, and say nothing about the other. The user now chooses the outcome (default: first),
// and the preview and the push status name what is pushed and what is not carried over, with the reason.
import { test, expect } from "@playwright/test";

const dich = (s, e1, n1, e2, n2) => `<DICH_DATA STUDY_ID="${s}" EVENTS_1="${e1}" TOTAL_1="${n1}" EVENTS_2="${e2}" TOTAL_2="${n2}"/>`;
const cont = (s, n1, m1, sd1, n2, m2, sd2) => `<CONTINUOUS_DATA STUDY_ID="${s}" N_1="${n1}" MEAN_1="${m1}" SD_1="${sd1}" N_2="${n2}" MEAN_2="${m2}" SD_2="${sd2}"/>`;
const study = (id) => `<STUDY ID="${id}" NAME="${id}" YEAR_OF_PUB="2000"/>`;
const rm = (comparison) => `<?xml version="1.0"?><COCHRANE_REVIEW><COVER_SHEET><TITLE>T</TITLE></COVER_SHEET>
<STUDIES_AND_REFERENCES><STUDIES>${["A", "B", "C"].map(study).join("")}</STUDIES></STUDIES_AND_REFERENCES>
<ANALYSES_AND_DATA><COMPARISON NAME="Drug vs placebo">${comparison}</COMPARISON></ANALYSES_AND_DATA></COCHRANE_REVIEW>`;
const binary = `<DICH_OUTCOME NAME="Mortality" EFFECT_MEASURE="OR" GROUP_LABEL_1="Drug" GROUP_LABEL_2="Placebo">${dich("A", 5, 50, 10, 52)}${dich("B", 7, 60, 9, 61)}${dich("C", 2, 30, 6, 31)}</DICH_OUTCOME>`;
const continuous = `<CONTINUOUS_OUTCOME NAME="Symptom score" EFFECT_MEASURE="SMD" GROUP_LABEL_1="Drug" GROUP_LABEL_2="Placebo">${cont("A", 20, 4.9, 1.7, 22, 6.1, 2.3)}${cont("B", 30, 5.5, 2.0, 31, 6.0, 2.1)}</CONTINUOUS_OUTCOME>`;
const oe = `<O_E_AND_VARIANCE_OUTCOME NAME="Survival" EFFECT_MEASURE="HR"><O_E_AND_VARIANCE_DATA STUDY_ID="A" O_MINUS_E="-4.2" VARIANCE="11"/></O_E_AND_VARIANCE_OUTCOME>`;

async function load(page, xml) {
  await page.goto("/revman-importer/index.html");
  await page.waitForFunction(() => window.RevmanReader && window.MaComparisons);
  await page.evaluate(() => localStorage.removeItem("ma-comparisons-v1"));
  await page.locator("#picker").setInputFiles({ name: "r.rm5", mimeType: "application/xml", buffer: Buffer.from(xml) });
  await expect(page.locator("#status")).toContainText("Parsed");
}
const bus = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("ma-comparisons-v1") || "null"));

test("default pushes the first outcome and says so, naming the outcome it did not carry over and why", async ({ page }) => {
  await load(page, rm(binary + continuous));
  await expect(page.locator("#outcome-pick")).toBeEnabled();
  const sel = page.locator("#outcome-summary");
  await expect(sel).toContainText("Will push: Mortality");
  await expect(sel).toContainText("3 rows");
  await expect(sel).toContainText("Not carried over: 1 outcome");
  await expect(sel).toContainText("Symptom score");
  await expect(sel).toContainText("different data type");
  await page.click("#btn-push");
  const st = page.locator("#push-status");
  await expect(st).toContainText("Saved");
  await expect(st).toContainText("Mortality");
  await expect(st).toContainText("3 studies");
  await expect(st).toContainText("Not carried over: 1 outcome");
  await expect(st).toContainText("Symptom score");
  const env = await bus(page);
  expect(env.effectMeasure).toBe("OR");
  expect(env.studies.length).toBe(3);
});

test("the user can choose the continuous outcome; the preview and the push follow", async ({ page }) => {
  await load(page, rm(binary + continuous));
  await page.selectOption("#outcome-pick", await page.locator("#outcome-pick option", { hasText: "Symptom score" }).getAttribute("value"));
  await expect(page.locator("#outcome-summary")).toContainText("Will push: Symptom score");
  await expect(page.locator("#outcome-summary")).toContainText("2 rows");
  await expect(page.locator("#outcome-summary")).toContainText("Mortality");
  await expect(page.locator("#preview-host tbody tr")).toHaveCount(2);
  await expect(page.locator("#preview-host")).not.toContainText("Mortality");
  await page.click("#btn-push");
  await expect(page.locator("#push-status")).toContainText("Symptom score");
  await expect(page.locator("#push-status")).toContainText("Not carried over: 1 outcome");
  await expect(page.locator("#push-status")).toContainText("Mortality");
  const env = await bus(page);
  expect(env.effectMeasure).toBe("SMD");
  expect(env.studies.length).toBe(2);
  expect(env.studies[0].arms[0].mean).toBe(4.9);
});

test("an O-E outcome in the comparison is listed as not carried, with its own reason", async ({ page }) => {
  await load(page, rm(binary + oe));
  await expect(page.locator("#outcome-summary")).toContainText("Survival");
  await expect(page.locator("#outcome-summary")).toContainText("O–E");
});

test("a comparison with one outcome has nothing to report as not carried", async ({ page }) => {
  await load(page, rm(binary));
  await expect(page.locator("#outcome-summary")).toContainText("Will push: Mortality");
  await expect(page.locator("#outcome-summary")).not.toContainText("Not carried over");
  await page.click("#btn-push");
  await expect(page.locator("#push-status")).not.toContainText("Not carried over");
});

test("the importer says what it does not carry: study and arm names given as child elements fall back to IDs and defaults", async ({ page }) => {
  await load(page, rm(binary));
  await expect(page.locator("#carry-note")).toContainText("arm labels");
  await expect(page.locator("#carry-note")).toContainText("one outcome");
});
