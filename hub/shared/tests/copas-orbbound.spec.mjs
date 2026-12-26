import { test, expect } from '@playwright/test';
// The copas page's "Bound for outcome reporting bias" panel (metasens::orbbound): what a user sees equals the
// R-validated module (unit/b3-copas-orbbound.test.mjs checks it against metasens 1.5-3), and the selection-model
// outputs above it are untouched.
test.setTimeout(90_000);
const fitDone = (page) => page.waitForFunction(() => {
  const p = document.getElementById('par-panel');
  return p && p.getAttribute('data-state') !== 'fitting' && document.querySelectorAll('#summary tr').length > 0;
}, null, { timeout: 60_000 });
test.beforeEach(async ({ page }) => { await page.goto('/copas/index.html'); await fitDone(page); });

test('keyboard user gets the bound for k.suspect 0..3, matching the module, with the main outputs unchanged', async ({ page }) => {
  await expect(page.locator('#orb-common tr')).toHaveCount(0);
  await expect(page.locator('#orb-csv')).toBeDisabled();
  const before = await page.evaluate(() => ['summary', 'body', 'par-summary', 'par-unadj'].map((id) => document.getElementById(id).innerHTML));
  await page.fill('#orb-ks', '1, 2, 3');
  await page.getByRole('button', { name: 'Calculate the ORB bound', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#orb-common tr')).toHaveCount(4);
  await expect(page.locator('#orb-random tr')).toHaveCount(4);
  const shown = await page.locator('#orb-random tr td:nth-child(3)').allTextContents();
  const expected = await page.evaluate(() => {
    const rows = document.getElementById('src').value.trim().split('\n').map((l) => l.split(',').map(Number));
    const r = AlmCopasOrbbound.fit(rows.map((x) => x[0]), rows.map((x) => x[1]), { method_tau: 'REML', level_ma: 0.95, settings: { k_suspect: [1, 2, 3] } });
    return r.random.TE.map((v) => v.toFixed(4));
  });
  expect(shown).toEqual(expected);
  await expect(page.locator('#orb-rcall')).toContainText('orbbound(m, k.suspect = c(1, 2, 3))');
  const after = await page.evaluate(() => ['summary', 'body', 'par-summary', 'par-unadj'].map((id) => document.getElementById(id).innerHTML));
  expect(after).toEqual(before);
  await expect(page.locator('#orb-csv')).toBeEnabled();
});

test('CSV download carries both models with full precision; changing an input clears the results', async ({ page }) => {
  await page.getByRole('button', { name: 'Calculate the ORB bound', exact: true }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#orb-csv').click()]);
  expect(download.suggestedFilename()).toBe('copas-orbbound.csv');
  const text = await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'));
  const lines = text.trim().split(/\r?\n/);
  expect(lines[0]).toBe('model,k.suspect,maxbias,estimate,se,lower,upper,z,p,tau,left,level.ma,method.tau');
  expect(lines.slice(1).map((l) => l.split(',')[0])).toEqual(['common', 'common', 'random', 'random']);
  await page.selectOption('#orb-left', 'false');
  await expect(page.locator('#orb-common tr')).toHaveCount(0);
  await expect(page.locator('#orb-status')).toHaveText('Not calculated for the current input.');
  await expect(page.locator('#orb-csv')).toBeDisabled();
});

test('where R stops (equal SEs, automatic side) the panel refuses with a reason; an explicit side answers', async ({ page }) => {
  await page.fill('#src', '0.1, 0.2\n0.3, 0.2\n0.2, 0.2\n0.5, 0.2\n-0.1, 0.2');
  await page.getByRole('button', { name: 'Calculate the ORB bound', exact: true }).click();
  await expect(page.locator('#orb-status')).toContainText('Not calculated:');
  await expect(page.locator('#orb-common tr')).toHaveCount(0);
  await page.selectOption('#orb-left', 'true');
  await page.getByRole('button', { name: 'Calculate the ORB bound', exact: true }).click();
  await expect(page.locator('#orb-common tr')).toHaveCount(2);
});

test('loading a CSV (no input event on #src) clears a bound computed on the old studies', async ({ page }) => {
  await page.getByRole('button', { name: 'Calculate the ORB bound', exact: true }).click();
  await expect(page.locator('#orb-common tr')).toHaveCount(2);
  await expect(page.locator('#orb-csv')).toBeEnabled();
  await page.locator('#alm-csv-mount input[type="file"]').setInputFiles({ name: 'new.csv', mimeType: 'text/csv',
    buffer: Buffer.from('yi,sei\n0.4,0.1\n0.1,0.2\n0.3,0.15\n0.6,0.3\n') });
  await expect(page.locator('#src')).toHaveValue('0.4, 0.1\n0.1, 0.2\n0.3, 0.15\n0.6, 0.3');
  await expect(page.locator('#orb-common tr')).toHaveCount(0);
  await expect(page.locator('#orb-csv')).toBeDisabled();
  await expect(page.locator('#orb-status')).toHaveText('Not calculated for the current input.');
});

test('Egger intercept 0 within rounding: the panel says the direction is undetermined and shows both sides (R values)', async ({ page }) => {
  // te 0.30, 0.21, 0.38, se 0.1, 0.2, 0.3: R's metabias estimate is -0 .. +1.6e-16 by study order, so its automatic
  // left flips; orbbound(m, left = TRUE) gives 0.23292992164040527, left = FALSE 0.34707007835959469 (metasens 1.5-3).
  await page.fill('#src', '0.30, 0.1\n0.21, 0.2\n0.38, 0.3');
  await page.getByRole('button', { name: 'Calculate the ORB bound', exact: true }).click();
  const st = page.locator('#orb-status');
  await expect(st).toContainText('direction undetermined: Egger’s intercept is 0 within rounding; choose the side');
  await expect(st).toContainText('left = TRUE gives random effects 0.2329');
  await expect(st).toContainText('left = FALSE gives random effects 0.3471');
  await expect(page.locator('#orb-common tr')).toHaveCount(0);
  await expect(page.locator('#orb-csv')).toBeDisabled();
  await page.selectOption('#orb-left', 'false');
  await page.getByRole('button', { name: 'Calculate the ORB bound', exact: true }).click();
  await expect(page.locator('#orb-random tr:nth-child(2) td:nth-child(3)')).toHaveText('0.3471');
});
