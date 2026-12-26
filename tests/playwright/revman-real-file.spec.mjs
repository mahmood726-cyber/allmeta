/**
 * Real RevMan 5 file (Fleiss1993.rm5, shipped with R package meta, GPL-2+): RevMan writes names as child elements,
 * continuous outcomes as CONT_OUTCOME / CONT_DATA with TOTAL_1 / TOTAL_2, and ISO-8859-1 text. The importer used to
 * read only the 7 binary rows, call the outcome "Outcome" and the arms "Group 1" / "Group 2", and say nothing about
 * the 5 continuous rows. It also named the first outcome as "sent" whichever outcome was picked.
 * meta::read.rm5 reads 7 + 5 studies from this file.
 */
import { test, expect } from '@playwright/test';
import path from 'node:path';
import { readFileSync } from 'node:fs';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');
const URL = ALM_BASE_URL + '/revman-importer/index.html';
const FILE = path.resolve(import.meta.dirname, '../fixtures/revman/Fleiss1993.rm5');
// Independent reference: the numbers straight from the XML text (no importer code), as meta::read.rm5 reads them.
const XML = readFileSync(FILE, 'latin1');
const rowsOf = (tag) => [...XML.matchAll(new RegExp('<' + tag + ' ([^>]*?)/>', 'g'))].map(m =>
  Object.fromEntries([...m[1].matchAll(/([A-Z_0-9]+)="([^"]*)"/g)].map(a => [a[1], a[2]])));
const DICH = rowsOf('DICH_DATA'), CONT = rowsOf('CONT_DATA');
const bus = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('ma-comparisons-v1') || 'null'));

test('real RevMan 5 file: 7 binary + 5 continuous rows read, named, and each outcome pushable', async ({ page }) => {
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => window.RevmanReader && window.MaComparisons);
  await page.evaluate(() => localStorage.removeItem('ma-comparisons-v1'));
  await page.setInputFiles('#picker', FILE);
  await expect(page.locator('#status')).toContainText('12 study rows');
  const opts = await page.locator('#outcome-pick option').allTextContents();
  expect(opts).toHaveLength(2);
  expect(opts[0]).toContain('Aspirin for Preventing Death after Myocardial Infarction');
  expect(opts[0]).toContain('7 studies');
  expect(opts[1]).toContain('5 studies');
  await expect(page.locator('#preview-host')).toContainText('Aspirin:');

  // binary outcome (default)
  await page.click('#btn-push');
  let env = await bus(page);
  expect(env.studies).toHaveLength(7);
  expect(DICH).toHaveLength(7);
  expect(env.studies.map(s => s.arms.map(a => [a.events, a.n]))).toEqual(
    DICH.map(r => [[+r.EVENTS_1, +r.TOTAL_1], [+r.EVENTS_2, +r.TOTAL_2]]));
  expect(env.studies[0].arms.map(a => a.treatment)).toEqual(['Aspirin', 'Control']);
  await expect(page.locator('#push-status')).toContainText('Outcome sent: Aspirin for Preventing Death');

  // continuous outcome: the status names it, not the binary one
  await page.selectOption('#outcome-pick', '1');
  await page.click('#btn-push');
  env = await bus(page);
  expect(['MD', 'SMD']).toContain(env.effectMeasure);
  expect(env.studies).toHaveLength(5);
  expect(CONT).toHaveLength(5);
  expect(env.studies.map(s => s.arms.map(a => [a.mean, a.sd, a.n]))).toEqual(
    CONT.map(r => [[+r.MEAN_1, +r.SD_1, +r.TOTAL_1], [+r.MEAN_2, +r.SD_2, +r.TOTAL_2]]));
  const st = await page.locator('#push-status').textContent();
  expect(st).toContain('Outcome sent: ' + (opts[1].split(' (')[0]));
  expect(st).toContain('Not sent (one outcome per push): Aspirin for Preventing Death');
  expect(st).not.toContain('Outcome sent: Aspirin for Preventing Death');
});

test('a data row the importer cannot read is counted and said, not dropped without a word', async ({ page }) => {
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => window.RevmanReader && window.MaComparisons);
  const bad = XML.replace(/(<CONT_DATA [^>]*?)SD_1="[^"]*"/, '$1SD_1=""');
  expect(bad).not.toBe(XML);
  await page.setInputFiles('#picker', { name: 'bad.rm5', mimeType: 'application/xml', buffer: Buffer.from(bad, 'latin1') });
  await expect(page.locator('#status')).toContainText('11 study rows');
  await expect(page.locator('#status')).toContainText('1 data row was not read');
});
