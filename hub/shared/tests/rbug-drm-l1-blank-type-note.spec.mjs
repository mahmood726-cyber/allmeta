// dose-response-ma: a blank type cell is read as case-control (cc). The type sets the reconstructed
// covariance, so cohort data pasted without the type column were analysed as case-control without a word
// (nearest page analogue of dosresmeta register I094, "study type is not validated"). The default stays;
// the page now says which studies it applied to. No number changes.
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const APP = ALM_BASE_URL + '/dose-response-ma/index.html';

async function analyse(page, change, cov) {
  await page.goto(APP, { waitUntil: 'load' });
  const example = await page.locator('#f-data').inputValue();
  await page.locator('#f-data').fill(change(example));
  if (cov) await page.locator('#f-cov').selectOption(cov);
  await page.locator('#btn-run').click();
  return page.evaluate(() => ({ last: window._almLastDoseResponse(), msg: document.getElementById('msgs').textContent }));
}
// studies 5 and 6 of the example are cumulative-incidence cohorts
const blankCohorts = (ex) => ex.replace(/, ci$/gm, ', ');
const sixColumns = (ex) => ex.split('\n').map((l) => (l[0] === '#' ? l : l.split(',').slice(0, 6).join(','))).join('\n');

test('blank type on two cohort studies: the fit is the case-control one and the page says so', async ({ page }) => {
  const typed = await analyse(page, (ex) => ex), blank = await analyse(page, blankCohorts);
  expect(typed.msg).not.toContain('Type was blank');
  expect(typed.last.slope).toBeCloseTo(-0.0043654166, 9);
  expect(blank.last.slope).toBeCloseTo(-0.0041152527, 9); // 5.7% smaller: read as cc
  expect(blank.msg).toContain('Type was blank for studies 5, 6: read as case-control (cc)');
  expect(blank.last.warnings.join(' ')).toContain('Type was blank for studies 5, 6');
});

test('six-column data (no type column) names every study; independent covariance needs no note', async ({ page }) => {
  const six = await analyse(page, sixColumns);
  expect(six.msg).toContain('Type was blank for studies 1, 2, 3, 4, 5, 6');
  const indep = await analyse(page, sixColumns, 'indep'), indepTyped = await analyse(page, (ex) => ex, 'indep');
  expect(indep.msg).not.toContain('Type was blank');
  expect(indep.last.slope).toBe(indepTyped.last.slope); // the type is not used
});

test('the data note states the default', async ({ page }) => {
  await page.goto(APP, { waitUntil: 'load' });
  await expect(page.locator('#data-note')).toContainText('A blank type is read as cc');
});
