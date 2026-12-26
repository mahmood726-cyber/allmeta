/** Extract and Screen read the file types they offer, and the column names common tools export. */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const NBIB = 'PMID- 123\r\nTI  - Drug A, a randomized\r\n      controlled trial.\r\nAB  - Hazard ratio 0.80 (95% CI 0.70-0.91).\r\nAU  - Smith J\r\nDP  - 2020 Jan\r\nTA  - Lancet\r\n';
const BIB = '@article{smith2020,\n  title = {Drug A, a randomized controlled trial.},\n  author = {Smith, John and Doe, Jane},\n  year = {2020},\n  abstract = {Hazard ratio 0.80 (95% CI 0.70-0.91).}\n}\n';
const SEMI = 'id;title;abstract;year\n1;"Drug A, a randomized controlled trial.";Hazard ratio 0.80 (95% CI 0.70-0.91).;2020\n';
const file = (name, text) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });

for (const [name, text] of [['pubmed.nbib', NBIB], ['zotero.bib', BIB], ['excel.csv', SEMI]]) {
  test('Extract reads ' + name, async ({ page }) => {
    await page.goto(BASE + '/extract/');
    await page.setInputFiles('#file-import', file(name, text));
    await expect(page.locator('#etable tbody tr')).toHaveCount(1);
    await expect(page.locator('#etable tbody')).toContainText('Drug A, a randomized controlled trial.');
    await expect(page.locator('#etable tbody')).toContainText('HR 0.8 (0.7–0.91)');
  });
  test('Screen reads ' + name, async ({ page }) => {
    await page.goto(BASE + '/screen/');
    await page.waitForFunction(() => window.__almScreenpro);
    await page.setInputFiles('#file-import', file(name, text));
    await expect.poll(() => page.evaluate(() => window.__almScreenpro.state().records.map(r => [r.title, r.abstract, r.year])))
      .toEqual([['Drug A, a randomized controlled trial.', 'Hazard ratio 0.80 (95% CI 0.70-0.91).', '2020']]);
  });
}

test('Screen keeps the abstract of a Zotero CSV and the journal of a Scopus CSV', async ({ page }) => {
  await page.goto(BASE + '/screen/');
  await page.waitForFunction(() => window.__almScreenpro);
  const r = await page.evaluate(() => window.__almScreenpro.parse('"Key","Publication Year","Author","Title","Publication Title","DOI","Abstract Note"\n"K1","2020","Müller, J.; Øst, K.","A, b","Lancet","10.1/a","two\nlines 你好"\n', 'z.csv'));
  expect([r[0].title, r[0].abstract, r[0].journal, r[0].authors]).toEqual(['A, b', 'two lines 你好', 'Lancet', ['Müller, J.', 'Øst, K.']]);
  const s = await page.evaluate(() => window.__almScreenpro.parse('"Authors","Title","Year","Source title","Abstract"\n"Smith J.","T","2020","BMJ","x"\n', 's.csv'));
  expect(s[0].journal).toBe('BMJ');
});

test('Extract: a line break inside a quoted abstract does not start a new record', async ({ page }) => {
  await page.goto(BASE + '/extract/');
  await page.setInputFiles('#file-import', file('r.csv', '\uFEFFId;Title;Abstract;Year\r\n1;"A; ""quoted"" title";"BACKGROUND: x\r\n\r\nRESULTS: hazard ratio 0.74; 95% CI, 0.65 to 0.85";2020\r\n2;Second 5" probe;y;2021\r\n'));
  await expect.poll(() => page.evaluate(() => window.__almExtract.envelope().records.map((r) => [r.id, r.title, r.year]))).toEqual([['1', 'A; "quoted" title', '2020'], ['2', 'Second 5" probe', '2021']]);
  await expect(page.locator('#etable tbody')).toContainText('HR 0.74 (0.65\u20130.85)');
});
