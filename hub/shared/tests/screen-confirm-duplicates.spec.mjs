import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

/* Screen used to set suspected duplicates aside by itself. On the 2,019 records of Nagtegaal et al. that was
 * 17 records, and three of them were different papers (Part 1 and Part 2 of a guideline, the thirteenth and
 * sixteenth review of a series, an article and its erratum). The page now lists pairs, and only the reviewer
 * sets a record aside. */
const DATA = new URL('../../../benchmark/data/nagtegaal_2019.csv', import.meta.url).pathname;
const RIS = [
  ['Aspirin after stroke', '10.1/a'], ['Aspirin after stroke', '10.1/A'],
  ['Contraception consensus document (Part 1 of 4)', ''], ['Contraception consensus document (Part 2 of 4)', ''],
  ['Email for clinical communication', ''], ['Email for clinical communication.', ''], ['Unrelated renal paper', ''],
].map(([t, d]) => `TY  - JOUR\nTI  - ${t}\n${d ? `DO  - ${d}\n` : ''}ER  - \n`).join('\n');
const state = (page) => page.evaluate(() => window.__almScreenpro.state());
const aside = async (page) => (await state(page)).records.filter((r) => r.dup).map((r) => r.title);
async function open(page) {
  await page.goto('/screen/index.html');
  await page.waitForFunction(() => window.__almScreenpro);
}
async function importRis(page) {
  await open(page);
  await page.setInputFiles('#file-import', { name: 'x.ris', mimeType: 'text/plain', buffer: Buffer.from(RIS) });
  await expect(page.locator('#dup-panel')).toBeVisible();
  await page.locator('#dup-summary').click();
}
const group = (page, name) => page.locator(`[data-dup-group="${name}"]`);

test('import lists exact and suspected duplicates apart and sets nothing aside', async ({ page }) => {
  await importRis(page);
  expect(await aside(page)).toEqual([]);
  await expect(page.locator('#workflow-status')).toContainText('1 with the same DOI or PubMed ID, 2 with similar titles. Nothing has been set aside.');
  await expect(group(page, 'exact').locator('.dup-pair')).toHaveCount(1);
  await expect(group(page, 'similar').locator('.dup-pair')).toHaveCount(2);
  await expect(group(page, 'similar')).toContainText('the numbers in the titles differ');
  await expect(page.locator('#card-host')).toContainText('possible duplicate, not checked yet');
});

test('one pair: either copy can be set aside, or both kept; the answer is not asked again', async ({ page }) => {
  await importRis(page);
  const parts = group(page, 'similar').locator('.dup-pair', { hasText: 'Part 1' });
  await parts.getByRole('button', { name: /^Different papers/ }).press('Enter');   // Enter must press the button, not move the card
  await group(page, 'exact').getByRole('button', { name: /^Set aside this copy/ }).first().click();
  expect((await state(page)).records.map((r) => r.dup)).toEqual([true, false, false, false, false, false, false]);
  await page.locator('#btn-dedup').click();
  await expect(page.locator('#dup-summary')).toHaveText('Possible duplicates to check: 1 with similar titles');
  // importing more records keeps both answers
  await page.setInputFiles('#file-import', { name: 'y.ris', mimeType: 'text/plain', buffer: Buffer.from('TY  - JOUR\nTI  - Something else entirely\nER  - \n') });
  await expect.poll(async () => (await state(page)).records.length).toBe(8);
  expect(await aside(page)).toEqual(['Aspirin after stroke']);
  await expect(page.locator('#dup-summary')).toHaveText('Possible duplicates to check: 1 with similar titles');
});

test('decisions survive a reload, the backup file and the CSV, and can be taken back', async ({ page }) => {
  await importRis(page);
  await group(page, 'exact').locator('[data-dup-bulk="all"]').click();
  await group(page, 'exact').locator('[data-dup-bulk="confirm"]').click();
  await group(page, 'similar').locator('.dup-pair', { hasText: 'Part 1' }).getByRole('button', { name: /^Different papers/ }).click();
  await page.reload();
  expect(await aside(page)).toEqual(['Aspirin after stroke']);
  const save = async (id) => { const d = page.waitForEvent('download'); await page.locator(id).click(); return readFile(await (await d).path(), 'utf8'); };
  const backup = await save('#btn-export-json'), csv = await save('#btn-export-csv');
  expect(JSON.parse(backup).dupDecisions.map((d) => d.verdict)).toEqual(['duplicate', 'different']);
  expect(csv).toContain('"duplicate_of","duplicate_review"');
  expect(csv).toMatch(/set aside as a copy of/); expect(csv).toMatch(/different paper from/); expect(csv).toMatch(/not reviewed: possible copy/);
  page.on('dialog', (d) => d.accept());
  await page.locator('#btn-reset').click();
  await expect(page.locator('#dup-panel')).toBeHidden();
  await page.setInputFiles('#file-import', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(backup) });
  await expect(page.locator('#dup-summary')).toHaveText('Possible duplicates to check: 1 with similar titles');
  expect(await aside(page)).toEqual(['Aspirin after stroke']);
  if (!(await page.locator('#dup-panel').evaluate((e) => e.open))) await page.locator('#dup-summary').click();
  await page.locator('#dup-done-summary').click();
  await page.locator('#dup-done').getByRole('button', { name: /^Take back: Set aside/ }).click();
  expect(await aside(page)).toEqual([]);
  expect((await state(page)).audit.map((e) => e.action)).toEqual(expect.arrayContaining(['duplicate-confirmed', 'duplicate-rejected', 'duplicate-withdrawn']));
});

test('the Duplicate key takes a confirmed duplicate back and lists the pair again', async ({ page }) => {
  await importRis(page);
  await group(page, 'exact').getByRole('button', { name: /^Set aside this copy/ }).last().click();
  await page.locator('#f-filter').selectOption('duplicate');
  await page.locator('[data-dec="duplicate"]').click();
  expect(await aside(page)).toEqual([]);
  await expect(page.locator('#dup-summary')).toContainText('1 with the same DOI');
});

test('the copy that was already screened is the one kept', async ({ page }) => {
  await open(page);
  const out = await page.evaluate(() => {
    const A = window.__almScreenpro;
    A.setState({ records: [{ id: 'a', title: 'Email for clinical communication' }, { id: 'b', title: 'Email for clinical communication', r1: { d: 'include' } }] });
    A.confirmPairs(A.dupsToCheck());
    return A.state().records.map((r) => [r.dup, r.dupOf]);
  });
  expect(out).toEqual([[true, 'b'], [false, null]]);
});

test('a project saved by the older page puts its automatic duplicates back on the list and says so', async ({ page }) => {
  await open(page);
  await page.evaluate(() => localStorage.setItem('screen-v1', JSON.stringify({ _schema: 'screen-v1', workflowVersion: 2, records: [
    { id: 'a', title: 'Contraception consensus document (Part 1 of 4)', r1: { d: 'include' } },
    { id: 'b', title: 'Contraception consensus document (Part 2 of 4)', dup: true, dupOf: 'a' },
    { id: 'c', title: 'Marked by hand', dup: true, dupManual: true, dupOf: '(manual)' }] })));
  await page.reload();
  expect((await state(page)).records.map((r) => r.dup)).toEqual([false, false, true]);
  await expect(page.locator('#workflow-status')).toContainText('1 record(s) that an earlier version had set aside');
  await expect(page.locator('#dup-summary')).toHaveText('Possible duplicates to check: 1 with similar titles');
});

test('PRISMA counts only confirmed duplicates and says how many pairs are unchecked', async ({ page }) => {
  await importRis(page);
  await group(page, 'exact').getByRole('button', { name: /^Set aside this copy/ }).last().click();
  await page.evaluate(() => { const A = window.__almScreenpro, s = A.state(); s.records.forEach((r) => { r.r1 = { d: 'exclude' }; }); A.restoreProject(s); });
  await page.locator('#btn-prisma').click();
  await expect(page.locator('#workflow-status')).toContainText('2 possible duplicate pair(s) have not been checked');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('prisma-flow-v1')))).toMatchObject({ db: 7, removed: 1, screened: 6 });
});

test('Nagtegaal et al.: 17 suspected, 14 without a warning set aside together, 3 different papers kept', async ({ page }) => {
  await open(page);
  await page.setInputFiles('#file-import', DATA);
  await expect(page.locator('#dup-summary')).toHaveText('Possible duplicates to check: 17 with similar titles', { timeout: 60_000 });
  expect(await aside(page)).toEqual([]);
  await page.locator('#dup-summary').click();
  await group(page, 'similar').getByRole('button', { name: 'Select the 14 without a warning' }).click();
  await group(page, 'similar').locator('[data-dup-bulk="confirm"]').click();
  await expect(page.locator('#dup-summary')).toHaveText('Possible duplicates to check: 3 with similar titles');
  await group(page, 'similar').locator('[data-dup-bulk="all"]').click();
  await group(page, 'similar').locator('[data-dup-bulk="reject"]').click();
  await expect(page.locator('#dup-summary')).toHaveText('Possible duplicates: all checked');
  const kept = (await state(page)).records.filter((r) => !r.dup).map((r) => r.title).join('\n');
  expect((await aside(page)).length).toBe(14);
  for (const t of ['Consensus (Part 1 of 4)', 'Consensus (Part 2 of 4)', 'Sixteenth Rheumatism', 'THIRTEENTH RHEUMATISM', 'Erratum to: Towards a common']) expect(kept).toContain(t);
});
