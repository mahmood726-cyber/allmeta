// DTA panel: with the page's own study,test,... format, Bivariate and HSROC pooled different tests as one test.
// R (mada 0.5.12, reitsma, REML) on the data below:
//   TestA 0.8808 / 1 - 0.1009, AUC 0.944;  TestB 0.6209 / 1 - 0.2609, AUC 0.738;  both mixed 0.789 / 0.843
import { test, expect } from '@playwright/test';

const A = [[85, 10, 15, 90], [92, 8, 8, 92], [78, 14, 12, 110], [88, 6, 9, 75], [45, 9, 7, 60]];
const B = [[60, 25, 40, 75], [55, 30, 45, 70], [70, 22, 31, 88], [64, 28, 36, 66]];
const csv = ['study,test,tp,fp,fn,tn', ...A.map((r, i) => `S${i + 1},TestA,${r}`), ...B.map((r, i) => `S${i + 1},TestB,${r}`)].join('\n');

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('hta_tutorial_seen', 'true');
    localStorage.setItem('hta-tutorial-completed', 'true');
  });
  await page.goto('/HTA/index.html');
  await page.waitForFunction(() => window.app && window.advancedUI);
});

const run = (page, text, model, reference = '') => page.evaluate(async ([text, model, reference]) => {
  document.getElementById('dta-data-input').value = text;
  document.getElementById('dta-model').value = model;
  document.getElementById('dta-reference').value = reference;
  await window.advancedUI.runDTAMetaAnalysis();
  return {
    cards: ['sensitivity', 'specificity', 'auc'].map(k => document.getElementById(`dta-${k}`).textContent),
    rows: [...document.querySelectorAll('#dta-by-test tbody tr')].map(tr => [...tr.cells].map(c => c.textContent)),
    text: document.getElementById('dta-by-test')?.textContent ?? ''
  };
}, [text, model, reference]);

test('each test is pooled on its own and named', async ({ page }) => {
  for (const model of ['bivariate', 'hsroc', 'network-dta']) {
    const r = await run(page, csv, model, model === 'network-dta' ? 'TestB' : '');
    expect(r.cards, model).toEqual(['0.881', '0.899', '0.944']);
    expect(r.text).toMatch(/figures above are for TestA/);
    expect(r.rows[0].slice(0, 5)).toEqual(['TestA', '5', '0.881', '0.899', '0.944']);
    expect(r.rows[1].slice(0, 5)).toEqual(['TestB', '4', '0.621', '0.739', '0.738']);
    if (model === 'network-dta') expect(r.rows[0].slice(5)).toEqual(['0.260', '0.160']);
  }
});

test('impossible rows are left out by name, and old results do not stay', async ({ page }) => {
  const r = await run(page, csv + '\nBad,TestA,-5,10,5,20\nBlank,TestB,5,,5,20', 'bivariate');
  expect(r.cards).toEqual(['0.881', '0.899', '0.944']);
  expect(r.text).toMatch(/Left out.*Bad, TestA; Blank, TestB/);
  expect((await run(page, csv, 'network-dta', 'histopathology')).cards).toEqual(['-', '-', '-']);
  expect((await run(page, 'study,test,tp,fp,fn,tn\nBad,TestA,-5,10,5,20', 'bivariate')).cards).toEqual(['-', '-', '-']);
});

test('one test without a test column: same numbers, no extra table', async ({ page }) => {
  const r = await run(page, ['study,tp,fp,fn,tn', ...A.map((r, i) => `S${i + 1},${r}`)].join('\n'), 'bivariate');
  expect(r.cards).toEqual(['0.881', '0.899', '0.944']);
  expect(r.rows).toEqual([]);
});

test('a test with fewer than four studies in the table brings the "simplified" note', async ({ page }) => {
  await run(page, csv, 'bivariate');
  await expect(page.locator('#dta-method-note')).toBeHidden();
  const r = await run(page, csv + '\nS1,TestC,30,5,6,40\nS2,TestC,20,5,6,40', 'bivariate');
  expect(r.cards).toEqual(['0.881', '0.899', '0.944']);
  expect(r.rows[2][1]).toBe('2');
  await page.evaluate(() => window.app.navigateToSection('dta-meta'));
  await expect(page.locator('#dta-method-note')).toContainText('fewer than 4 studies');
});

test('bivariate: the 95% intervals are shown under the two estimates; other models and empty runs show none', async ({ page }) => {
  const ci = () => page.locator('#dta-sensitivity-ci, #dta-specificity-ci').allTextContents();
  // three studies of 80/20/20/80: expit(ln(80.5/20.5) -+ 1.96 sqrt((1/80.5 + 1/20.5) / 3))
  await run(page, 'study,tp,fp,fn,tn\nS1,80,20,20,80\nS2,80,20,20,80\nS3,80,20,20,80', 'bivariate');
  expect(await ci()).toEqual(['95% CI 0.748 to 0.839', '95% CI 0.748 to 0.839']);
  await run(page, csv, 'network-dta', 'TestB'); expect(await ci()).toEqual(['', '']);
  await run(page, csv, 'bivariate');
  for (const t of await ci()) expect(t).toMatch(/^95% CI 0\.\d{3} to 0\.\d{3}$/);
  await run(page, csv, 'hsroc'); expect(await ci()).toEqual(['', '']);
});
