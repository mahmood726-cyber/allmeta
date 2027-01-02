/** review-project: captures are current, are not lost to a second tab, and a failed save is reported. */
import { test, expect } from '@playwright/test';

const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const URL_ = BASE + '/review-project/';

const writeStudies = (page, est) => page.evaluate(e => {
  localStorage.setItem('ma-studies-v1', JSON.stringify({ _schema: 'ma-studies-v1', _savedAt: '2026-01-01T00:00:00Z',
    studies: [{ label: 'A 2020', est: e, se: 0.1 }, { label: 'B 2021', est: 0.2, se: 0.1 }] }));
}, est);
const writePico = page => page.evaluate(() => localStorage.setItem('sr-project-v1', JSON.stringify({ title: 'T', pico: { population: 'Adults' } })));
const outputs = page => page.evaluate(() => JSON.parse(localStorage.getItem('review-project-v1')).outputs);

test('a capture holds what the workspace holds now, after a tool in another tab changed it', async ({ context }) => {
  const tool = await context.newPage(), review = await context.newPage();
  await tool.goto(BASE + '/courses/');
  await writeStudies(tool, 0.5);
  await review.goto(URL_);
  await review.click('#tab-btn-extraction');
  await writeStudies(tool, 0.9);
  await review.waitForTimeout(300);
  await review.click('#panel-extraction button[data-use]');
  expect((await outputs(review)).extraction.studies ?? (await outputs(review)).extraction).toMatchObject([{ est: 0.9 }, { est: 0.2 }]);
});

test('stages captured in two tabs are both kept', async ({ context }) => {
  const a = await context.newPage(), b = await context.newPage();
  await a.goto(URL_);
  await writeStudies(a, 0.5); await writePico(a);
  await a.reload(); await b.goto(URL_);
  await a.click('#tab-btn-protocol');
  await a.click('#panel-protocol button[data-use]');
  await b.waitForTimeout(300);
  await b.click('#tab-btn-extraction');
  await b.click('#panel-extraction button[data-use]');
  expect(Object.keys(await outputs(a)).sort()).toEqual(['extraction', 'protocol']);
});

test('a capture that could not be saved says so', async ({ page }) => {
  await page.goto(URL_);
  await writePico(page);
  await page.reload();
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await page.click('#tab-btn-protocol');
  await page.click('#panel-protocol button[data-use]');
  await expect(page.locator('#save-note')).toContainText('Not saved');
});

test('one damaged entry in the workspace does not stop the page', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(BASE + '/courses/');
  await page.evaluate(() => {
    localStorage.setItem('ma-studies-v1', JSON.stringify({ _schema: 'ma-studies-v1', _savedAt: 'x', studies: [null, { label: 'A 2020', est: 0.1, se: 0.1 }, { label: 'B 2021', est: 0.2, se: 0.1 }] }));
    localStorage.setItem('sr-records-v1', JSON.stringify({ records: [null, { id: 1, title: 't' }] }));
    localStorage.setItem('rob-assess-v1', JSON.stringify({ studies: [null, { label: 'A 2020', domains: [] }] }));
  });
  await page.goto(URL_);
  await page.click('#tab-btn-synthesis');
  await expect(page.locator('#panel-synthesis .result-card')).toContainText('k=2');
  expect(errors).toEqual([]);
});
