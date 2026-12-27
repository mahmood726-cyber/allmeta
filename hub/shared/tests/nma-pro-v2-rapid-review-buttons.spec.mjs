// NMA Pro, Rapid Review: the buttons of each found record. The quote of the record id ended the onclick attribute, so none worked.
import { test, expect } from '@playwright/test';

test('Inspect, Extract, In, Maybe, Out and the effect fields work for a found record', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof RapidReview !== 'undefined' && document.querySelector('.tab-btn[data-tab="rapidreview"]'));
  await page.evaluate(() => {
    const hr = 'Mortality was lower with Drug A than placebo (hazard ratio 0.70, 95% CI 0.50 to 0.98; P=0.04).';
    AppState.rapidReviewRecords = RapidReview.mergeRecords([[
      { id: 'pmid-1', pmid: '1', title: 'Drug A versus Placebo in asthma: randomized trial', abstract: hr, source: 'PubMed', year: 2020, authors: ['Smith J'] },
      { id: 'pmid-2', pmid: '2', title: 'Drug B versus Placebo in asthma', abstract: hr, source: 'PubMed', year: 2021, authors: ['Lee K'] }]]);
    RapidReview.render();
  });
  await page.locator('.tab-btn[data-tab="rapidreview"]').evaluate(b => b.click());
  const status = () => page.evaluate(() => Object.fromEntries(AppState.rapidReviewRecords.map(r => [r.pmid, r.screeningStatus])));
  const click = (title, name) => page.evaluate(([title, name]) => {
    const row = [...document.querySelectorAll('#panel-rapidreview tr')].find(tr => tr.textContent.includes(title));
    [...row.querySelectorAll('button')].find(b => b.textContent.trim() === name).click();
  }, [title, name]);
  await click('Drug A versus', 'In');
  await click('Drug B versus', 'Out');
  expect(await status()).toEqual({ 1: 'include', 2: 'exclude' });
  await click('Drug B versus', 'Maybe');
  expect((await status())[2]).toBe('maybe');
  await click('Drug A versus', 'Inspect');
  await expect(page.locator('#rapidReviewSelectedRecord')).toContainText('PMID 1');
  await click('Drug B versus', 'Inspect');
  await expect(page.locator('#rapidReviewSelectedRecord')).toContainText('PMID 2');
  await click('Drug A versus', 'Extract');
  const field = page.locator('#panel-rapidreview input[onchange*="lowerCI"]');
  await expect(field).toHaveValue('0.5');
  // correct a value that was read wrongly, then add the effect to the data
  await field.evaluate(el => { el.value = '0.6'; el.dispatchEvent(new Event('change')); });
  await page.evaluate(() => { document.getElementById('effectMeasureSelect').value = 'HR'; AppState.studies = []; document.getElementById('addCheckedRapidReviewBtn').click(); });
  const row = await page.evaluate(() => AppState.studies[0]);
  expect(row.treatment1).toBe('Drug A');
  expect(row.yi).toBeCloseTo(Math.log(0.7), 6);
  expect(row.se).toBeCloseTo(Math.log(0.98 / 0.6) / (2 * 1.959964), 4);
  expect(errors).toEqual([]);
});

test('a corrected effect is imported, not the event counts that it was first read from', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof RapidReview !== 'undefined');
  const row = await page.evaluate(() => {
    const record = RapidReview.mergeRecords([[{ id: 'pmid-1', pmid: '1', title: 'Drug A versus Placebo', abstract: '', source: 'PubMed', year: 2020, authors: ['Smith J'] }]])[0];
    record.extraction = { status: 'done', errors: [], outcomes: [{ id: 'k', source: 'abstract', checked: true, importAs: 'counts', effectType: 'OR', ...RapidReview.effectStatsFromCounts('OR', 10, 100, 20, 100), events1: 10, n1: 100, events2: 20, n2: 100, treatment1: 'Drug A', treatment2: 'Placebo', outcomeTitle: 'Death' }] };
    AppState.rapidReviewRecords = [record];
    AppState.rapidReviewSelectedId = record.id;
    RapidReview.render();
    for (const [field, value] of [['estimate', '0.8'], ['lowerCI', '0.5'], ['upperCI', '1.28']]) {
      const input = [...document.querySelectorAll('#panel-rapidreview input')].find(el => (el.getAttribute('onchange') || '').includes(field));
      input.value = value; input.dispatchEvent(new Event('change'));
    }
    AppState.studies = [];
    RapidReview.addCheckedOutcomesToStudies();
    return AppState.studies[0];
  });
  expect(row.events1).toBe('');
  expect(row.yi).toBeCloseTo(Math.log(0.8), 6);
});
