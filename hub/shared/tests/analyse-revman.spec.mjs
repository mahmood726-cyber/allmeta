import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const xml = readFileSync(new URL('./fixtures/analyse-revman.rm5', import.meta.url));
test('upload RevMan, choose subgroup and outcome, disclose every exclusion', async ({page}) => {
  await page.goto('/analyse-my-data/');
  await page.locator('#file').setInputFiles({name:'review.rm5', mimeType:'application/xml', buffer:xml});
  await expect(page.locator('#revman-choice')).toBeVisible();
  await page.locator('#revman-choice').selectOption('0');
  await expect(page.locator('#data')).toHaveValue(/Trial Alpha.*2001/);
  await expect(page.locator('#revman-note')).toContainText('2 rows read; 6 rows left out');
  await expect(page.locator('#revman-note')).toContainText('treatment = Active; control = Placebo');
  await expect(page.locator('#revman-note')).toContainText('generic inverse-variance');
  await expect(page.locator('#mbin')).toHaveValue('RR');
  await page.locator('#revman-choice').selectOption('2');
  await expect(page.locator('#out')).toContainText('Continuous outcome');
  await expect(page.locator('#mbin')).toHaveValue('MD');
  await page.locator('#revman-choice').selectOption('3');
  await expect(page.locator('#data')).toHaveValue('');
  await expect(page.locator('#out')).toContainText('Not carried over');
});
test('the real Fleiss fixture carries its seven binary or five continuous rows', async ({page}) => {
  await page.goto('/analyse-my-data/');
  await page.locator('#file').setInputFiles({name:'Fleiss1993.rm5', mimeType:'application/xml', buffer:readFileSync(new URL('../../../tests/fixtures/revman/Fleiss1993.rm5', import.meta.url))});
  await page.locator('#revman-choice').selectOption('0');
  await expect(page.locator('#revman-note')).toContainText('7 rows read; 5 rows left out');
  await expect(page.locator('#data')).toHaveValue(/AMIS 1980/);
  await page.locator('#revman-choice').selectOption('1');
  await expect(page.locator('#revman-note')).toContainText('5 rows read; 7 rows left out');
  await expect(page.locator('#mbin')).toHaveValue('SMD');
  await page.locator('#clear').click();
  await expect(page.locator('#revman-row')).toBeHidden();
  await expect(page.locator('#revman-note')).toBeEmpty();
});
for (const name of ['unknown.xml','review.rm6','review.rm5','review.revman','unknown.zip']) {
  test('content recognition and reader ZIP path: ' + name, async ({page}) => {
    await page.goto('/analyse-my-data/');
    let buffer = xml;
    if (name !== 'unknown.xml') {
      const bytes = await page.evaluate(async text => { const z = new JSZip(); z.file('review.rm5', text); return Array.from(await z.generateAsync({type:'uint8array', compression:'DEFLATE'})); }, xml.toString());
      buffer = Buffer.from(bytes);
    }
    await page.locator('#file').setInputFiles({name, mimeType:'application/octet-stream', buffer});
    await expect(page.locator('#revman-choice')).toBeVisible();
    await page.locator('#revman-choice').selectOption('0');
    await expect(page.locator('#data')).toHaveValue(/Trial Beta 2002/);
  });
}
