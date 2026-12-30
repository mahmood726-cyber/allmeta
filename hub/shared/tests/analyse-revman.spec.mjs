import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { reviewXml, unknownOutcome } from './fixtures/analyse-revman-review.mjs';
const xml = readFileSync(new URL('./fixtures/analyse-revman.rm5', import.meta.url));
test.beforeEach(async ({context, baseURL}) => {
  const origin = new URL(baseURL).origin;
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
});

test('a two-review archive offers both files and accounts for the unselected review', async ({page}) => {
  await page.goto('/analyse-my-data/');
  const bytes = await page.evaluate(async documents => {
    const zip = new JSZip(); zip.file('a.rm5', documents[0]); zip.file('b.rm5', documents[1]);
    return Array.from(await zip.generateAsync({type:'uint8array', compression:'DEFLATE'}));
  }, [reviewXml(), reviewXml('Other outcome', 'second')]);
  await page.locator('#file').setInputFiles({name:'reviews.zip', mimeType:'application/zip', buffer:Buffer.from(bytes)});
  await expect(page.locator('#revman-choice option')).toHaveCount(3);
  await expect(page.locator('#revman-choice option').nth(1)).toContainText('a.rm5');
  await expect(page.locator('#revman-choice option').nth(2)).toContainText('b.rm5');
  for (const value of ['0', '1']) {
    await page.locator('#revman-choice').selectOption(value);
    await expect(page.locator('#revman-note')).toContainText('2 rows read; 2 rows left out across the archive');
    await expect(page.locator('#revman-note')).toContainText(value === '0' ? 'b.rm5' : 'a.rm5');
    await expect(page.locator('#data')).toHaveValue(value === '0' ? /"a","2","20","4","20"/ : /"second","2","20","4","20"/);
    await expect(page.locator('#mbin')).toHaveValue('RR');
  }
});

test('unknown outcome and data tags appear in the not-carried-over note', async ({page}) => {
  await page.goto('/analyse-my-data/');
  await page.locator('#file').setInputFiles({name:'unknown.rm5', mimeType:'application/xml', buffer:Buffer.from(reviewXml('Events', 'a', unknownOutcome))});
  await page.locator('#revman-choice').selectOption('0');
  const note = page.locator('#revman-note');
  await expect(note).toContainText('2 rows read; 1 rows left out');
  await expect(note).toContainText(/Not carried over:.*1 unrecognised outcome node.*UNKNOWN_OUTCOME.*Unsupported/);
  await expect(note).toContainText(/Not carried over:.*1 unrecognised data node.*UNKNOWN_DATA.*c/);
  await expect(page.locator('#data')).toHaveValue(/"a","2","20","4","20"/);
});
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


test('same-name subgroup choices select separate rows', async ({page}) => {
  await page.goto('/analyse-my-data/');
  const duplicate = xml.toString().replace('<DICH_SUBGROUP>', '<DICH_SUBGROUP NO="1">').replace('<DICH_SUBGROUP><NAME>Children</NAME>', '<DICH_SUBGROUP NO="2"><NAME>Adults</NAME>');
  await page.locator('#file').setInputFiles({name:'duplicate.rm5', mimeType:'application/xml', buffer:Buffer.from(duplicate)});
  const options = page.locator('#revman-choice option');
  await expect(options).toHaveCount(6);
  expect(await options.nth(1).textContent()).not.toBe(await options.nth(2).textContent());
  await page.locator('#revman-choice').selectOption('0');
  await expect(page.locator('#revman-note')).toContainText('2 rows read; 6 rows left out');
  await page.locator('#revman-choice').selectOption('1');
  await expect(page.locator('#revman-note')).toContainText('1 rows read; 7 rows left out');
});

test('ZIP metadata plus review.revman imports through the upload path', async ({page}) => {
  await page.goto('/analyse-my-data/');
  const bytes = await page.evaluate(async text => {
    const zip = new JSZip(); zip.file('metadata.xml', '<metadata/>'); zip.file('review.revman', text);
    return Array.from(await zip.generateAsync({type:'uint8array', compression:'DEFLATE'}));
  }, xml.toString());
  await page.locator('#file').setInputFiles({name:'review.zip', mimeType:'application/zip', buffer:Buffer.from(bytes)});
  await expect(page.locator('#revman-choice')).toBeVisible();
  await page.locator('#revman-choice').selectOption('0');
  await expect(page.locator('#revman-note')).toContainText('2 rows read; 6 rows left out');
});

test('small ZIP with XML over 40 MB is refused before inflation', async ({page}) => {
  await page.goto('/analyse-my-data/');
  const bytes = await page.evaluate(async () => {
    const zip = new JSZip(); zip.file('review.rm5', '<COCHRANE_REVIEW><!--' + 'x'.repeat(40000001) + '--></COCHRANE_REVIEW>');
    const bytes = Array.from(await zip.generateAsync({type:'uint8array', compression:'DEFLATE'}));
    const load = JSZip.loadAsync;
    window.inflatedReview = false;
    JSZip.loadAsync = async function (...args) {
      const z = await load.apply(this, args), entry = z.files['review.rm5'], inflate = entry.async;
      entry.async = function (...args) { window.inflatedReview = true; return inflate.apply(this, args); };
      return z;
    };
    return bytes;
  });
  expect(bytes.length).toBeLessThan(5e6);
  await page.locator('#file').setInputFiles({name:'large.zip', mimeType:'application/zip', buffer:Buffer.from(bytes)});
  await expect(page.locator('#out')).toContainText('40 MB');
  await expect(page.locator('#out')).toContainText('paste the study rows');
  expect(await page.evaluate(() => window.inflatedReview)).toBe(false);
  await expect(page.locator('#revman-row')).toBeHidden();
});
