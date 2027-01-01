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
const iv = '<IV_OUTCOME EFFECT_MEASURE="OR" ID="CMP-001.04" NO="4"><NAME>Adjusted odds</NAME><GROUP_LABEL_1>Aspirin</GROUP_LABEL_1><GROUP_LABEL_2>Placebo</GROUP_LABEL_2><IV_DATA CI_END="0.0" CI_START="-0.4" EFFECT_SIZE="-0.2" ESTIMABLE="YES" ORDER="1" SE="0.1" STUDY_ID="STD-CDP" WEIGHT="100.0"/></IV_OUTCOME>';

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
  const opts = await page.locator("#outcome-pick option").allTextContents();
  expect(opts).toEqual(["Death (binary, OR, 2 studies)", "Symptoms (continuous, SMD, 3 studies)"]);
  await expect(page.locator("#preview-host")).toContainText("Aspirin: 246/2267 vs Placebo: 219/2257");
  await expect(page.locator("#preview-host tbody tr")).toHaveCount(2);

  await page.click("#btn-push");
  let env = await bus(page);
  expect(env.effectMeasure).toBe("OR");
  expect(env.studies.map((s) => [s.year, s.arms[0].treatment, s.arms[0].events, s.arms[1].treatment, s.arms[1].n])).toEqual([[1980, "Aspirin", 246, "Placebo", 2257], [1976, "Aspirin", 44, "Placebo", 771]]);

  await page.selectOption("#outcome-pick", { index: 1 });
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
  const opts = await page.locator("#outcome-pick option").allTextContents();
  expect(opts.length).toBe(4);
  for (const [i, words] of [[2, "O–E"], [3, "inverse-variance"]]) {
    await page.selectOption("#outcome-pick", { index: i });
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

// SWAP_EVENTS="YES": RevMan (and meta::metacr, swap.events) analyse the NON-events, n - events. The bus got the raw
// events, so a consumer pooled the other outcome. A study in two subgroups of one outcome went onto the bus twice
// under one id, which consumers group as one (multi-arm) study.
const sub = (name, rows) => `<DICH_SUBGROUP><NAME>${name}</NAME>${rows.map((d) => `<DICH_DATA EVENTS_1="${d[1]}" EVENTS_2="${d[3]}" STUDY_ID="STD-${d[0]}" TOTAL_1="${d[2]}" TOTAL_2="${d[4]}"/>`).join("")}</DICH_SUBGROUP>`;
const swapped = `<DICH_OUTCOME EFFECT_MEASURE="RR" SWAP_EVENTS="YES" ID="CMP-001.05" NO="5"><NAME>Alive</NAME><GROUP_LABEL_1>Aspirin</GROUP_LABEL_1><GROUP_LABEL_2>Placebo</GROUP_LABEL_2>${sub("All", dich)}</DICH_OUTCOME>`;
const bySex = `<DICH_OUTCOME EFFECT_MEASURE="OR" SUBGROUPS="YES" ID="CMP-001.06" NO="6"><NAME>Death by sex</NAME><GROUP_LABEL_1>Aspirin</GROUP_LABEL_1><GROUP_LABEL_2>Placebo</GROUP_LABEL_2>${sub("Men", [["AMIS", 150, 1400, 130, 1390], ["CDP", 44, 758, 64, 771]])}${sub("Women", [["AMIS", 96, 867, 89, 867]])}</DICH_OUTCOME>`;

test("SWAP_EVENTS outcomes are pushed as RevMan analyses them (non-events), and are named so", async ({ page }) => {
  await load(page, Buffer.from(rm5(swapped)));
  const opt = page.locator("#outcome-pick option", { hasText: "Alive" });
  await expect(opt).toContainText("non-events");
  await page.selectOption("#outcome-pick", await opt.getAttribute("value"));
  await page.click("#btn-push");
  const env = await bus(page);
  expect(env.studies.map((s) => [s.arms[0].events, s.arms[0].n, s.arms[1].events, s.arms[1].n])).toEqual([[2021, 2267, 2038, 2257], [714, 758, 707, 771]]);
});

test("a study in two subgroups of one outcome goes onto the bus as two studies", async ({ page }) => {
  await load(page, Buffer.from(rm5(bySex)));
  await page.selectOption("#outcome-pick", await page.locator("#outcome-pick option", { hasText: "by sex" }).getAttribute("value"));
  await page.click("#btn-push");
  const ids = (await bus(page)).studies.map((s) => s.id);
  expect(ids.length).toBe(3);
  expect(new Set(ids).size).toBe(3);
  expect(ids).toContain("STD-CDP");   // a study in one subgroup keeps its id
  expect(ids.filter((i) => /AMIS/.test(i))).toEqual(["STD-AMIS (Men)", "STD-AMIS (Women)"]);
});

// Two doses against ONE placebo group, entered as two subgroups: the placebo arm (same study, same counts) is used
// twice. Pushed as two independent studies, a downstream pool counts those placebo patients twice and overstates
// precision. Decision: the rows are still pushed, but flagged by study name; the shared arm is not modelled.
const byDose = `<DICH_OUTCOME EFFECT_MEASURE="OR" SUBGROUPS="YES" ID="CMP-001.07" NO="7"><NAME>Death by dose</NAME><GROUP_LABEL_1>Aspirin</GROUP_LABEL_1><GROUP_LABEL_2>Placebo</GROUP_LABEL_2>${sub("Low dose", [["AMIS", 120, 1130, 219, 2257], ["CDP", 44, 758, 64, 771]])}${sub("High dose", [["AMIS", 126, 1137, 219, 2257]])}</DICH_OUTCOME>`;

test("two subgroup rows of one study that share a control arm are flagged by name, not passed off as independent", async ({ page }) => {
  await load(page, Buffer.from(rm5(byDose + bySex)));
  await page.selectOption("#outcome-pick", await page.locator("#outcome-pick option", { hasText: "by dose" }).getAttribute("value"));
  await expect(page.locator("#preview-host")).toContainText("share one Placebo arm");
  await expect(page.locator("#preview-host")).toContainText("AMIS");
  await page.click("#btn-push");
  await expect(page.locator("#push-status")).toContainText("Saved");
  await expect(page.locator("#push-status")).toContainText("not independent");
  await expect(page.locator("#push-status")).toContainText("AMIS");
  await expect(page.locator("#push-status")).not.toContainText("CDP");
  expect((await bus(page)).studies.length).toBe(3);

  // Men and women: different placebo groups, so no flag.
  await page.selectOption("#outcome-pick", await page.locator("#outcome-pick option", { hasText: "by sex" }).getAttribute("value"));
  await expect(page.locator("#preview-host")).not.toContainText("share one");
  await page.click("#btn-push");
  await expect(page.locator("#push-status")).toContainText("Saved");
  await expect(page.locator("#push-status")).not.toContainText("not independent");
});

test("text from the file cannot run as script in the not-pushed message", async ({ page }) => {
  // EFFECT_MEASURE is upper-cased by the reader; numeric entities in an attribute survive that.
  const js = [..."window.__x=1"].map((c) => `&amp;#${c.charCodeAt(0)};`).join("");
  await load(page, Buffer.from(rm5(ipd.replace('EFFECT_MEASURE="HR"', `EFFECT_MEASURE="&lt;img src=x onerror=&quot;${js}&quot;&gt;"`))));
  await page.selectOption("#outcome-pick", { index: 2 });
  await page.click("#btn-push");
  await expect(page.locator("#push-status")).toContainText("Not pushed");
  await expect(page.locator("#push-status img")).toHaveCount(0);
  expect(await page.evaluate(() => window.__x)).toBeUndefined();
});

test("a count that is not a plain number is reported as not read, not cut to its first digits", async ({ page }) => {
  await load(page, Buffer.from(rm5().replace('TOTAL_1="2267"', 'TOTAL_1="2,267"').replace('EVENTS_1="246"', 'EVENTS_1="1,246"')));
  await expect(page.locator("#status")).toContainText("1 data row was not read");
  await expect(page.locator("#preview-host tbody tr")).toHaveCount(1);
  await expect(page.locator("#preview-host")).not.toContainText("1/2");
});

test("a zipped ISO-8859-1 review keeps its accents", async ({ page }) => {
  await page.goto("/revman-importer/index.html");
  await page.waitForFunction(() => window.RevmanReader && window.JSZip);
  const latin1 = Buffer.from(rm5("", "ISO-8859-1"), "latin1").toString("base64");
  const title = await page.evaluate(async (b64) => {
    const zip = new JSZip();
    zip.file("review.rm5", b64, { base64: true });
    return (await RevmanReader.parse(await zip.generateAsync({ type: "arraybuffer" }))).title;
  }, latin1);
  expect(title).toBe("Müller examples");
});


test("subgroup identity metadata preserves importer arm rows and bus values", async ({page}) => {
  const groups = dich.map((d, i) => `<DICH_SUBGROUP NO="${i + 1}"><NAME>Adults</NAME><DICH_DATA STUDY_ID="STD-${d[0]}" EVENTS_1="${d[1]}" TOTAL_1="${d[2]}" EVENTS_2="${d[3]}" TOTAL_2="${d[4]}"/></DICH_SUBGROUP>`).join('');
  const source = rm5().replace(/<DICH_SUBGROUP[\s\S]*?<\/DICH_SUBGROUP>/, groups);
  await load(page, Buffer.from(source));
  await expect(page.locator('#preview-host tbody tr')).toHaveCount(2);
  const identities = await page.evaluate(text => RevmanReader._parseXmlString(text).comparisons[0].outcomes[0].studies.map(s => s.subgroupId), source);
  expect(new Set(identities).size).toBe(2);
  await page.click('#btn-push');
  const env = await bus(page);
  expect(env.effectMeasure).toBe('OR');
  expect(env.studies.map(s => s.arms.flatMap(a => [a.events, a.n]))).toEqual(dich.map(d => d.slice(1)));
});
