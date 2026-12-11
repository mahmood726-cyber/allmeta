// RevMan 5 files as RevMan writes them: names and group labels are child elements, continuous outcomes are
// CONT_OUTCOME / CONT_DATA with TOTAL_1 / TOTAL_2, studies carry YEAR. Layout and numbers follow the Fleiss1993.rm5
// file shipped with R package meta (8.5-0); meta::read.rm5 reads 7 + 5 studies from it.
import { test, expect } from "@playwright/test";

const dich = [["AMIS", 246, 2267, 219, 2257], ["CDP", 44, 758, 64, 771]];
const cont = [["Davis", 13, 5, 4.7, 13, 6.5, 3.8], ["Florell", 30, 4.9, 1.71, 50, 6.1, 2.3], ["Gruen", 35, 22.5, 3.44, 35, 24.9, 10.65]];
const study = (n, y) => `<STUDY DATA_SOURCE="PUB" ID="STD-${n}" NAME="${n}" YEAR="${y}"/>`;
const rm5 = (extra = "", enc = "UTF-8") => `<?xml version="1.0" encoding="${enc}"?>
<COCHRANE_REVIEW REVMAN_SUB_VERSION="5.0.23" REVMAN_VERSION="5" VERSION_NO="0.0"><COVER_SHEET><TITLE>Müller examples</TITLE></COVER_SHEET>
<STUDIES_AND_REFERENCES><STUDIES><INCLUDED_STUDIES>${study("AMIS", 1980)}${study("CDP", 1976)}${study("Davis", 1973)}${study("Florell", 1971)}${study("Gruen", 1975)}</INCLUDED_STUDIES></STUDIES></STUDIES_AND_REFERENCES>
<ANALYSES_AND_DATA><COMPARISON ID="CMP-001" NO="1"><NAME>Examples from Fleiss (1993)</NAME>
<DICH_OUTCOME EFFECT_MEASURE="OR" ID="CMP-001.01" NO="1"><NAME>Death</NAME><GROUP_LABEL_1>Aspirin</GROUP_LABEL_1><GROUP_LABEL_2>Placebo</GROUP_LABEL_2>
<DICH_SUBGROUP ID="CMP-001.01.01" NO="1"><NAME>All trials</NAME>${dich.map((d) => `<DICH_DATA EVENTS_1="${d[1]}" EVENTS_2="${d[3]}" STUDY_ID="STD-${d[0]}" TOTAL_1="${d[2]}" TOTAL_2="${d[4]}"/>`).join("")}</DICH_SUBGROUP></DICH_OUTCOME>
<CONT_OUTCOME EFFECT_MEASURE="SMD" ID="CMP-001.02" NO="2"><NAME>Symptoms</NAME><GROUP_LABEL_1>Treatment</GROUP_LABEL_1><GROUP_LABEL_2>Control</GROUP_LABEL_2>
${cont.map((d) => `<CONT_DATA MEAN_1="${d[2]}" MEAN_2="${d[5]}" SD_1="${d[3]}" SD_2="${d[6]}" STUDY_ID="STD-${d[0]}" TOTAL_1="${d[1]}" TOTAL_2="${d[4]}"/>`).join("")}</CONT_OUTCOME>
${extra}</COMPARISON></ANALYSES_AND_DATA></COCHRANE_REVIEW>`;
const ipd = '<IPD_OUTCOME EFFECT_MEASURE="HR" ID="CMP-001.03" NO="3"><NAME>Survival</NAME><GROUP_LABEL_1>Aspirin</GROUP_LABEL_1><GROUP_LABEL_2>Placebo</GROUP_LABEL_2><IPD_DATA O_E="-4.2" VAR="11" STUDY_ID="STD-AMIS" TOTAL_1="10" TOTAL_2="10"/></IPD_OUTCOME>';
const iv = '<IV_OUTCOME EFFECT_MEASURE="OR" ID="CMP-001.04" NO="4"><NAME>Adjusted odds</NAME><GROUP_LABEL_1>Aspirin</GROUP_LABEL_1><GROUP_LABEL_2>Placebo</GROUP_LABEL_2><IV_DATA ESTIMATE="-0.2" SE="0.1" STUDY_ID="STD-CDP"/></IV_OUTCOME>';

async function load(page, buffer) {
  await page.goto("/revman-importer/index.html");
  await page.waitForFunction(() => window.RevmanReader && window.MaComparisons);
  await page.evaluate(() => localStorage.removeItem("ma-comparisons-v1"));
  await page.locator("#picker").setInputFiles({ name: "review.rm5", mimeType: "application/xml", buffer });
  await expect(page.locator("#status")).toContainText("Parsed");
}
const bus = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("ma-comparisons-v1") || "null"));

test("a RevMan 5 file: names, arms and continuous studies are all read, and each outcome can be pushed", async ({ page }) => {
  await load(page, Buffer.from(rm5()));
  await expect(page.locator("#status")).toContainText("5 study rows");
  const opts = await page.locator("#comparison-pick option").allTextContents();
  expect(opts).toEqual(["Examples from Fleiss (1993): Death", "Examples from Fleiss (1993): Symptoms"]);
  await expect(page.locator("#preview-host")).toContainText("Aspirin: 246/2267 vs Placebo: 219/2257");
  await expect(page.locator("#preview-host tbody tr")).toHaveCount(2);

  await page.click("#btn-push");
  let env = await bus(page);
  expect(env.effectMeasure).toBe("OR");
  expect(env.studies.map((s) => [s.year, s.arms[0].treatment, s.arms[0].events, s.arms[1].treatment, s.arms[1].n])).toEqual([[1980, "Aspirin", 246, "Placebo", 2257], [1976, "Aspirin", 44, "Placebo", 771]]);

  await page.selectOption("#comparison-pick", { index: 1 });
  await expect(page.locator("#preview-host")).toContainText("Treatment: 4.9±1.71 (n=30) vs Control: 6.1±2.3 (n=50)");
  await page.click("#btn-push");
  env = await bus(page);
  expect(env.effectMeasure).toBe("SMD");
  expect(env.studies.length).toBe(3);
  // R: metafor::escalc("SMD", ...) on these three rows
  const te = await page.evaluate((e) => MaComparisons.toContrasts(e).map((r) => [r.te, r.se]), env);
  const R = [[-0.339876087, 0.395053934], [-0.565889664, 0.235233454], [-0.299908863, 0.240385781]];
  te.forEach((t, i) => { expect(t[0]).toBeCloseTo(R[i][0], 6); expect(t[1]).toBeCloseTo(R[i][1], 6); });
});

test("O-E and inverse-variance outcomes are listed and refused, not dropped without a word", async ({ page }) => {
  await load(page, Buffer.from(rm5(ipd + iv)));
  const opts = await page.locator("#comparison-pick option").allTextContents();
  expect(opts.length).toBe(4);
  for (const [i, words] of [[2, "O–E"], [3, "inverse-variance"]]) {
    await page.selectOption("#comparison-pick", { index: i });
    await page.click("#btn-push");
    await expect(page.locator("#push-status")).toContainText("Not pushed");
    await expect(page.locator("#push-status")).toContainText(words);
    expect(await bus(page)).toBeNull();
  }
});

test("a file declared ISO-8859-1 keeps its accents", async ({ page }) => {
  await load(page, Buffer.from(rm5("", "ISO-8859-1"), "latin1"));
  await expect(page.locator("#meta")).toContainText("Müller examples");
});
