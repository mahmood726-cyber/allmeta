// revman-importer against a file in the layout RevMan 5 writes, with meta::read.rm5 (meta 8.3-0, webR) as the
// reference for what the file holds: fixtures/meta-bench-E-inputs-revman5.json, made by meta-bench-E-inputs-revman5.R
// from fixtures/meta-bench-E-inputs-revman5.rm5 (made-up numbers; element and attribute names as in
// system.file("extdata", "Fleiss1993.rm5", package = "meta")).
// Found while testing allmeta against the audit of the R package meta (the class of register rows 79-80: studies
// lost on the way from one data layout to another). Before the fix the importer read 4 of the 7 study rows: the
// continuous outcome (CONT_OUTCOME / CONT_DATA, group sizes in TOTAL_n) was not read and nothing said so; outcome,
// comparison and treatment names (child elements in RevMan 5) became "Outcome", "Comparison", "Group 1", "Group 2";
// the year (YEAR) was lost; and only the first outcome of a comparison could be sent.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const fx = (name) => new URL('./fixtures/' + name, import.meta.url);
const REF = JSON.parse(readFileSync(fx('meta-bench-E-inputs-revman5.json'), 'utf8'));
const XML = readFileSync(fx('meta-bench-E-inputs-revman5.rm5'), 'utf8');
const FILE = { name: 'review.rm5', mimeType: 'application/xml', buffer: Buffer.from(XML) };
const strip = (s) => String(s).replace(/^[\d.]+\s+/, '');   // read.rm5 prefixes "1 " and "1.2 "

async function open(page) {
  await page.goto('/revman-importer/');
  await page.waitForFunction(() => window.RevmanReader && window.MaComparisons);
}

test('every study row meta::read.rm5 reads is read, with the same numbers, names, labels and year', async ({ page }) => {
  await open(page);
  expect(REF.meta).toBe('8.3.0');
  const parsed = await page.evaluate((xml) => window.RevmanReader._parseXmlString(xml), XML);
  expect(parsed.studyCount).toBe(REF.rows.length);
  expect(parsed.notReadRows).toBe(0);
  for (const r of REF.rows) {
    const comp = parsed.comparisons[r['comp.no'] - 1];
    expect(comp.name).toBe(strip(r.complab));
    const out = comp.outcomes.find((o) => o.name === strip(r.outclab));
    expect(out, 'outcome ' + r.outclab).toBeTruthy();
    expect(out.type).toBe(r.type === 'D' ? 'binary' : 'continuous');
    expect(out.effectMeasure).toBe(r.sm);
    const s = out.studies.find((x) => x.name === r.studlab);
    expect(s, r.studlab + ' in ' + r.outclab).toBeTruthy();
    expect(s.year).toBe(r.year);
    expect(s.arms.map((a) => a.treatment)).toEqual([r['label.e'], r['label.c']]);
    if (r.type === 'D') expect(s.arms.map((a) => [a.events, a.n])).toEqual([[r['event.e'], r['n.e']], [r['event.c'], r['n.c']]]);
    else expect(s.arms.map((a) => [a.mean, a.sd, a.n])).toEqual([[r['mean.e'], r['sd.e'], r['n.e']], [r['mean.c'], r['sd.c'], r['n.c']]]);
  }
});

test('page: both outcomes can be chosen, the preview shows the chosen one, and Push sends it with its labels', async ({ page }) => {
  await open(page);
  await page.locator('#picker').setInputFiles(FILE);
  await expect(page.locator('#status')).toContainText('7 study rows');
  const options = await page.locator('#comparison-pick option').allInnerTexts();
  expect(options).toHaveLength(2);
  expect(options[0]).toContain('Exercise versus usual care');
  expect(options[0]).toContain('Falls');
  expect(options[1]).toContain('Fear of falling score');

  await page.locator('#comparison-pick').selectOption({ index: 1 });
  await expect(page.locator('#preview-host tbody tr')).toHaveCount(3);
  await expect(page.locator('#preview-host')).toContainText('Eno 2015');
  await page.locator('#btn-push').click();
  await expect(page.locator('#push-status')).toContainText('3 studies');
  await expect(page.locator('#push-status')).toContainText('Fear of falling score');
  const bus = await page.evaluate(() => JSON.parse(localStorage.getItem('ma-comparisons-v1')));
  expect(bus.effectMeasure).toBe('MD');
  const want = REF.rows.filter((r) => r.type === 'C');
  expect(bus.studies.map((s) => s.id)).toEqual(want.map((r) => r.studlab));
  expect(bus.studies.map((s) => s.arms.map((a) => [a.treatment, a.mean, a.sd, a.n]))).toEqual(
    want.map((r) => [['Exercise', r['mean.e'], r['sd.e'], r['n.e']], ['Usual care', r['mean.c'], r['sd.c'], r['n.c']]]));

  await page.locator('#comparison-pick').selectOption({ index: 0 });
  await expect(page.locator('#preview-host tbody tr')).toHaveCount(4);
  await page.locator('#btn-push').click();
  await expect(page.locator('#push-status')).toContainText('4 studies');
  const bus2 = await page.evaluate(() => JSON.parse(localStorage.getItem('ma-comparisons-v1')));
  expect(bus2.effectMeasure).toBe('RR');
  expect(bus2.studies.map((s) => s.id)).toEqual(['Abel 2001', 'Berg-2', 'Cruz 2009', 'Diaz 2012']);
  expect(bus2.studies[1].arms).toEqual([{ treatment: 'Exercise', events: 7, n: 60 }, { treatment: 'Usual care', events: 9, n: 61 }]);
});

test('what is not read is said: a row without a count, an outcome type the importer has no code for, a study in two subgroups', async ({ page }) => {
  await open(page);
  const xml = XML
    .replace('EVENTS_1="3" EVENTS_2="8"', 'EVENTS_1="" EVENTS_2="8"')
    .replace('</COMPARISON>', '<IV_OUTCOME EFFECT_MEASURE="Hazard Ratio" ID="CMP-001.03" NO="3"><NAME>Time to first fall</NAME>'
      + '<IV_DATA EFFECT_SIZE="-0.2" SE="0.1" STUDY_ID="STD-Abel-2001"/></IV_OUTCOME></COMPARISON>');
  expect(xml).not.toBe(XML);
  await page.locator('#picker').setInputFiles({ ...FILE, buffer: Buffer.from(xml) });
  await expect(page.locator('#status')).toContainText('6 study rows');
  await expect(page.locator('#status')).toContainText('1 row was not read');
  await expect(page.locator('#status')).toContainText('IV_OUTCOME');

  // the same study in two subgroups of one outcome: sent, and the page says that it is there twice
  const sub = XML.replace(/(<DICH_DATA [^>]*STUDY_ID="STD-Abel-2001"[^>]*\/>)/, '<DICH_SUBGROUP ID="CMP-001.01.01" NO="1"><NAME>Low dose</NAME>$1</DICH_SUBGROUP>'
    + '<DICH_SUBGROUP ID="CMP-001.01.02" NO="2"><NAME>High dose</NAME>$1</DICH_SUBGROUP>');
  await page.locator('#picker').setInputFiles({ ...FILE, buffer: Buffer.from(sub) });
  await expect(page.locator('#status')).toContainText('8 study rows');
  await expect(page.locator('#comparison-pick option').first()).toContainText('Falls');   // not the subgroup's name
  await page.locator('#btn-push').click();
  await expect(page.locator('#push-status')).toContainText('more than once');
});

test('the attribute layout the reader was written for is still read', async ({ page }) => {
  await open(page);
  const parsed = await page.evaluate(() => window.RevmanReader._parseXmlString(
    '<COCHRANE_REVIEW VERSION="5.3"><STUDY ID="S1" NAME="One 2001" YEAR_OF_PUB="2001"/><COMPARISON NAME="A v B">'
    + '<CONTINUOUS_OUTCOME NAME="Pain" EFFECT_MEASURE="MD" GROUP_LABEL_1="A" GROUP_LABEL_2="B">'
    + '<CONTINUOUS_DATA STUDY_ID="S1" N_1="10" MEAN_1="1" SD_1="2" N_2="12" MEAN_2="3" SD_2="4"/></CONTINUOUS_OUTCOME></COMPARISON></COCHRANE_REVIEW>'));
  const o = parsed.comparisons[0].outcomes[0];
  expect([parsed.comparisons[0].name, o.name, o.studies[0].year]).toEqual(['A v B', 'Pain', 2001]);
  expect(o.studies[0].arms).toEqual([{ treatment: 'A', mean: 1, sd: 2, n: 10 }, { treatment: 'B', mean: 3, sd: 4, n: 12 }]);
});
