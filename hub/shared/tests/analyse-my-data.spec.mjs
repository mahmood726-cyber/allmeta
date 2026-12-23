// "Analyse my data" in the browser: every example is recognised, the checks speak, the numbers shown equal the engine,
// pasted messy data is caught, and the page does not scroll sideways on a phone.
import { test, expect } from '@playwright/test';

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) errors.push(m.text()); });
  await page.goto('/analyse-my-data/index.html');
  await expect(page.locator('#example')).toBeVisible();
  return errors;
}
const want = { 'binary-bcg': 'Binary outcome in two groups', continuous: 'Continuous outcome', 'effect-se': 'Effect sizes with standard errors',
  'effect-ci-hr': 'Effect sizes with confidence limits', correlation: 'Correlations', dta: 'Diagnostic test accuracy', network: 'Network of treatments',
  'dose-response': 'Dose-response', proportion: 'Single-group proportions' };

test('each example is recognised, analysed or routed, with no script error', async ({ page }) => {
  const errors = await open(page);
  for (const [k, title] of Object.entries(want)) {
    await page.locator('#example').selectOption(k);
    await expect(page.locator('#out .panel').first()).toContainText(title);
    await expect(page.locator('#out')).toContainText('Recommended analysis');
  }
  expect(errors).toEqual([]);
});

test('BCG example: pooled odds ratio, a prediction interval, a methods paragraph and an R script appear', async ({ page }) => {
  const errors = await open(page);
  await page.locator('#example').selectOption('binary-bcg');
  await expect(page.locator('#out')).toContainText('Pooled OR: 0.475 (95% CI 0.316 to 0.713)');
  await expect(page.locator('#out')).toContainText('prediction interval');
  await expect(page.locator('#methods')).toContainText('REML');
  await expect(page.locator('#out pre').first()).toContainText('rma(measure = "OR"');
  await page.locator('#mbin').selectOption('RR');
  await expect(page.locator('#out')).toContainText('Pooled RR: 0.4');
  expect(errors).toEqual([]);
});

test('messy pasted data is caught with the rows named, and rows that cannot be used are left out', async ({ page }) => {
  await open(page);
  await page.locator('#example').selectOption('messy');
  const out = page.locator('#out');
  await expect(out).toContainText('More events than participants');
  await expect(out).toContainText('non-numeric');
  await expect(out).toContainText('more than once');
  await expect(out).toContainText('could not be used and were left out');
});

test('unrecognised data is told so, not guessed', async ({ page }) => {
  await open(page);
  await page.locator('#data').fill('foo,bar\n1,2\n3,4');
  await page.locator('#go').click();
  await expect(page.locator('#out')).toContainText('Not recognised');
  await expect(page.locator('#out')).toContainText('Expected columns');
});

test('no sideways scroll on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page);
  await page.locator('#example').selectOption('binary-bcg');
  await expect(page.locator('#out')).toContainText('Pooled OR');
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(w[0]).toBeLessThanOrEqual(w[1] + 1);
});

test('methods paragraph comes from the shared writer: results sentence, items still to add, references', async ({ page }) => {
  const errors = await open(page);
  await page.locator('#example').selectOption('binary-bcg');
  const m = page.locator('#methods');
  await expect(m).toContainText('restricted maximum likelihood');
  await expect(m).toContainText('Hartung-Knapp');
  await expect(m).toContainText('pooled OR was 0.47');
  await expect(m).not.toContainText('checked against R'); // not claimed before the R check has run
  await expect(page.locator('#methods-notes')).toContainText('Still to add');
  await expect(page.locator('#methods-notes')).toContainText('reporting bias');
  await expect(page.locator('#methods-notes details')).toContainText('Viechtbauer');
  expect(errors).toEqual([]);
});

test('an extra check from the shared checker names the right pasted row (arms swapped)', async ({ page }) => {
  const errors = await open(page);
  const rows = ['study,events_treatment,n_treatment,events_control,n_control'];
  for (let i = 0; i < 10; i++) rows.push(`S${i + 1},${20 + i % 3},200,${50 + i % 4},200`);
  rows[7] = 'S7,52,200,22,200'; // row 7 has its arms the wrong way round
  await page.locator('#data').fill(rows.join('\n'));
  await page.locator('#go').click();
  await expect(page.locator('#out')).toContainText('opposite way');
  await expect(page.locator('#out')).toContainText('Row 7');
  expect(errors).toEqual([]);
});

// ---- file import (.xlsx, RevMan) ----
function storedZip(files) {
  const parts = [], cd = []; let off = 0;
  for (const [name, txt] of Object.entries(files)) {
    const raw = Buffer.from(txt), nm = Buffer.from(name), h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(raw.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(nm.length, 26);
    parts.push(h, nm, raw);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(raw.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nm.length, 28); c.writeUInt32LE(off, 42);
    cd.push(c, nm); off += 30 + nm.length + raw.length;
  }
  const cdb = Buffer.concat(cd), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(cd.length / 2, 8); e.writeUInt16LE(cd.length / 2, 10); e.writeUInt32LE(cdb.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cdb, e]);
}
const cell = (r, c, v) => typeof v === 'number' ? `<c r="${c}${r}"><v>${v}</v></c>` : `<c r="${c}${r}" t="inlineStr"><is><t>${v}</t></is></c>`;
const sheetXml = rows => `<worksheet><sheetData>${rows.map((row, i) => `<row r="${i + 1}">${row.map((v, j) => cell(i + 1, 'ABCDEFG'[j], v)).join('')}</row>`).join('')}</sheetData></worksheet>`;

test('importing an .xlsx file fills the box and analyses it; a legacy .xls is refused in words', async ({ page }) => {
  const errors = await open(page);
  const xlsx = storedZip({ 'xl/workbook.xml': '<workbook><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': sheetXml([['study', 'yi', 'sei'], ['A', 0.3, 0.1], ['B', 0.1, 0.15], ['C', 0.45, 0.2]]) });
  await page.locator('#file').setInputFiles({ name: 'data.xlsx', mimeType: 'application/octet-stream', buffer: xlsx });
  await expect(page.locator('#out')).toContainText('Imported from data.xlsx');
  await expect(page.locator('#out')).toContainText('Effect sizes with standard errors');
  await expect(page.locator('#out')).toContainText('Pooled');
  await page.locator('#file').setInputFiles({ name: 'old.xls', mimeType: 'application/vnd.ms-excel', buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0]) });
  await expect(page.locator('#out')).toContainText('Old .xls files are not supported');
  expect(errors).toEqual([]);
});

test('importing a RevMan file: first outcome analysed as binary data, other outcome selectable', async ({ page }) => {
  const errors = await open(page);
  const rm5 = `<COCHRANE_REVIEW><STUDY ID="a" NAME="Aronson 1948"/><STUDY ID="b" NAME="Ferguson 1949"/><STUDY ID="c" NAME="Rosenthal 1960"/>
<DICH_OUTCOME><NAME>TB</NAME><DICH_DATA STUDY_ID="a" EVENTS_1="4" TOTAL_1="123" EVENTS_2="11" TOTAL_2="139"/><DICH_DATA STUDY_ID="b" EVENTS_1="6" TOTAL_1="306" EVENTS_2="29" TOTAL_2="303"/><DICH_DATA STUDY_ID="c" EVENTS_1="3" TOTAL_1="231" EVENTS_2="11" TOTAL_2="220"/></DICH_OUTCOME>
<CONT_OUTCOME><NAME>Weight</NAME><CONT_DATA STUDY_ID="a" MEAN_1="10" SD_1="2" TOTAL_1="20" MEAN_2="8" SD_2="2" TOTAL_2="20"/><CONT_DATA STUDY_ID="b" MEAN_1="9" SD_1="3" TOTAL_1="30" MEAN_2="8.5" SD_2="3" TOTAL_2="30"/></CONT_OUTCOME></COCHRANE_REVIEW>`;
  await page.locator('#file').setInputFiles({ name: 'review.rm5', mimeType: 'text/xml', buffer: Buffer.from(rm5) });
  await expect(page.locator('#out')).toContainText('Binary outcome in two groups');
  await expect(page.locator('#out')).toContainText('Aronson 1948');
  await page.locator('#import-outcome').selectOption('1');
  await expect(page.locator('#out')).toContainText('Continuous outcome in two groups');
  expect(errors).toEqual([]);
});
