// HTA page, publication-bias panel: the Copas and Andrews-Kasy models through the page itself.
// The numbers shown must be R's: metasens::copas and the Andrews-Kasy authors' code, from
// hub/shared/tests/unit/hta-copas-r-validation.json and andrews-kasy-r-validation.json
// (data set bangertdrowns2004, 48 studies).
import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const copasFx = JSON.parse(await readFile(new URL('../../hub/shared/tests/unit/hta-copas-r-validation.json', import.meta.url), 'utf8'));
const akFx = JSON.parse(await readFile(new URL('../../hub/shared/tests/unit/andrews-kasy-r-validation.json', import.meta.url), 'utf8'));
const set = copasFx.cases.find(c => c.data === 'bangertdrowns2004');
const rows = set.y.map((y, i) => ({ study: `Study ${i + 1}`, effect: y, se: set.se[i] }));
const f = (v, d) => Number(v).toFixed(d);

async function open(page) {
  await page.addInitScript(() => { localStorage.setItem('hta_tutorial_seen', 'true'); localStorage.setItem('hta-tutorial-completed', 'true'); });
  await page.goto('/HTA/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.advancedUI?.synthesis);
  await page.getByRole('button', { name: 'Load demo model', exact: true }).click();
  await page.locator('[data-section="meta-methods"]').first().click();
  const chooser = page.waitForEvent('filechooser');
  await page.locator('#btn-import-ma-data').click();
  const csv = ['study,effect,se', ...rows.map(r => `${r.study},${r.effect},${r.se}`)].join('\r\n');
  await (await chooser).setFiles({ name: 'studies.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.locator('#ma-analysis-message')).toContainText('Imported');
  await page.locator('[data-section="advanced-pb"]').first().click();
  await expect(page.locator('#section-advanced-pb')).toBeVisible();
}
async function run(page, method, { cutoffs, shape } = {}) {
  await page.locator('#pb-method').selectOption(method);
  if (cutoffs !== undefined) await page.locator('#pb-cutoffs').fill(cutoffs);
  if (shape) await page.locator('#pb-ak-shape').selectOption(shape);
  await page.locator('#btn-run-advanced-pb').click();
}

test('the dropdown names the three published methods and keeps the simplified one labelled', async ({ page }) => {
  await open(page);
  await expect(page.locator('#pb-method option')).toHaveText([
    'Copas selection model',
    'Model-averaged estimate, BIC weights (simplified, RoBMA-style)',
    'Andrews-Kasy publication-probability model',
    'Mathur-VanderWeele sensitivity analysis (selection ratio, S-value, E-value)'
  ]);
  await expect(page.locator('#pb-method-note')).toContainText('metasens');
  await page.locator('#pb-method').selectOption('robma');
  await expect(page.locator('#pb-method-note')).toContainText('Simplified: not RoBMA');
});

test('Copas: the page shows the metasens adjusted estimate and orthogonal line', async ({ page }) => {
  await open(page);
  await run(page, 'copas');
  const R = set.copas;
  await expect(page.locator('#pb-adjusted')).toHaveText(f(R.TE_adjust, 3));
  await expect(page.locator('#pb-unadjusted')).toHaveText(f(R.TE_random, 3));
  await expect(page.locator('#pb-unadjusted-label')).toHaveText('Unadjusted Estimate (random effects, REML)');
  const details = page.locator('#pb-detailed-results');
  await expect(details).toContainText(`Adjusted estimate: ${f(R.TE_adjust, 4)} (SE ${f(R.seTE_adjust, 4)}; 95% CI ${f(R.lower_adjust, 4)} to ${f(R.upper_adjust, 4)})`);
  await expect(details).toContainText(`residual selection bias p = ${f(R.pval_rsb_adj, 4)}`);
  await expect(details.locator('tbody tr')).toHaveCount(R.publprob.length);
  for (let i = 0; i < R.publprob.length; i++) {
    const cells = details.locator('tbody tr').nth(i).locator('td');
    await expect(cells.nth(0)).toHaveText(f(R.publprob[i], 3));
    await expect(cells.nth(1)).toHaveText(f(R.TE_slope[i], 4));
    await expect(cells.nth(3)).toHaveText(f(R.pval_rsb[i], 4));
    await expect(cells.nth(4)).toHaveText(f(R.N_unpubl[i], 1));
  }
  await expect(page.locator('#pb-chart-title')).toHaveText('Copas estimate by probability of publishing the least precise study');
  await expect(page.locator('#pb-sensitivity-chart')).toBeVisible();
});

test('Andrews-Kasy: symmetric and asymmetric fits equal the authors\' code', async ({ page }) => {
  await open(page);
  for (const [shape, spec] of [['symmetric', 'sym196'], ['asymmetric', 'asym']]) {
    const R = akFx.cases.find(c => c.data === 'bangertdrowns2004' && c.spec === spec).ak;
    await run(page, 'andrews-kasy', { cutoffs: '0.05', shape });
    const details = page.locator('#pb-detailed-results');
    await expect(details).toContainText('Adjusted mean effect:');
    await expect(page.locator('#pb-unadjusted-label')).toHaveText('Unadjusted Estimate (random effects, ML)');
    // The fixture's R runs use the cutoff 1.96; the page derives it from p = 0.05 exactly
    // (1.959964), and R's optimiser stops at a tolerance of 1e-8 in the objective. The page prints
    // 4 decimals (3 in the table), so the comparison allows about one unit in the last printed place.
    const text = await details.innerText();
    const mean = Number(text.match(/Adjusted mean effect: (-?[\d.]+)/)[1]);
    const tau = Number(text.match(/Between-study SD \(tau\): ([\d.]+)/)[1]);
    expect(Math.abs(mean - R.psi[0])).toBeLessThan(1.5e-4);
    expect(Math.abs(tau - R.psi[1])).toBeLessThan(1.5e-4);
    expect(Math.abs(Number(await page.locator('#pb-adjusted').textContent()) - R.psi[0])).toBeLessThan(1.5e-3);
    const body = details.locator('tbody tr');
    await expect(body).toHaveCount(R.psi.length - 1);
    for (let m = 0; m < R.psi.length - 2; m++) {
      const shown = Number(await body.nth(m).locator('td').nth(2).textContent());
      expect(Math.abs(shown - R.psi[2 + m])).toBeLessThan(1.5e-3);
    }
    await expect(body.last().locator('td').nth(2)).toHaveText('1 (reference)');
  }
});

test('a refused analysis shows no number', async ({ page }) => {
  await open(page);
  await run(page, 'andrews-kasy', { cutoffs: '0.05, abc', shape: 'symmetric' });
  await expect(page.locator('#pb-detailed-results')).toContainText('No result. Every p-value cutoff must be a number between 0 and 1');
  await expect(page.locator('#pb-adjusted')).toHaveText('-');
  await expect(page.locator('#pb-unadjusted')).toHaveText('-');
  await run(page, 'andrews-kasy', { cutoffs: '0.0000001' });
  await expect(page.locator('#pb-detailed-results')).toContainText('No study falls in the reference cell');
  await expect(page.locator('#pb-adjusted')).toHaveText('-');
  // and a later valid run replaces the refusal
  await run(page, 'andrews-kasy', { cutoffs: '0.05' });
  await expect(page.locator('#pb-detailed-results')).toContainText('Adjusted mean effect');
  await expect(page.locator('#pb-adjusted')).not.toHaveText('-');
});
