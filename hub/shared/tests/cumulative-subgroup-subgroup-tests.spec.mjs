import { test, expect } from '@playwright/test';
// The "Tests of subgroup differences" panel: what a user sees equals the R-validated module
// (unit/b1-cumsub-subgroup-tests.test.mjs checks it against meta 8.3 and metafor 4.8), it reads the main
// input as the subgroup view does, and it never changes the subgroup view's own cards.
test.beforeEach(async ({ page }) => {
  await page.goto('/cumulative-subgroup/index.html');
  await page.evaluate(() => localStorage.clear());
  await page.click('#btn-example');
  await page.selectOption('#f-view', 'subgroup');
  await page.dispatchEvent('#f-view', 'input');
});

async function open(page) {
  await page.locator('#sgt-panel > summary').click();
  await expect(page.locator('#sgt-run')).toBeVisible();
}

test('keyboard user gets REML common tau^2 with the knha moderator test; cards unchanged', async ({ page }) => {
  const cards = await page.locator('#stats-wrap').innerHTML();
  await open(page);
  await expect(page.locator('#sgt-csv')).toBeDisabled();
  await page.selectOption('#sgt-ci', 'HK');
  await page.locator('#sgt-run').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#sgt-groups tbody tr')).toHaveCount(2);
  await expect(page.locator('#sgt-tests tbody tr')).toHaveCount(3);
  await expect(page.locator('#sgt-message')).toContainText('REML, common tau squared');
  const shown = await page.locator('#sgt-tests tbody tr:nth-child(2) td').allTextContents();
  const expected = await page.evaluate(() => {
    const st = window.__almReceiptStudies().map((s) => ({ yi: s.est, vi: s.v, group: s.group }));
    const m = AlmSubgroupTests.analyze(st, { method: 'REML', tau: 'common', ci: 'HK' }).moderator;
    return [m.F.toFixed(4), m.df1 + ', ' + m.df2];
  });
  expect(shown.slice(0, 2)).toEqual(expected);
  await expect(page.locator('#sgt-r')).toContainText('test = "knha"');
  await expect(page.locator('#sgt-csv')).toBeEnabled();
  expect(await page.locator('#stats-wrap').innerHTML()).toBe(cards);
});

test('PM, separate tau^2, Wald equals the subgroup view Q_bw; main-input edits clear stale results', async ({ page }) => {
  await open(page);
  await page.selectOption('#sgt-method', 'PM');
  await page.selectOption('#sgt-tau', 'separate');
  await page.click('#sgt-run');
  await expect(page.locator('#sgt-groups tbody tr')).toHaveCount(2);
  const [panel, main] = await page.evaluate(() => {
    const st = window.__almReceiptStudies();
    const r = AlmSubgroupTests.analyze(st.map((s) => ({ yi: s.est, vi: s.v, group: s.group || '(ungrouped)' })), { method: 'PM', tau: 'separate', ci: 'classic' });
    return [r.between.Q, window.__almSubgroup(st).Q_bw];
  });
  expect(Math.abs(panel - main)).toBeLessThan(1e-12);
  // Typing in the main input clears the panel.
  await page.locator('#f-data').press('End');
  await page.locator('#f-data').type('\nTrial J, -0.2, 0.1, 2024, Low-risk');
  await expect(page.locator('#sgt-groups tbody tr')).toHaveCount(0);
  await expect(page.locator('#sgt-csv')).toBeDisabled();
  await expect(page.locator('#sgt-message')).toContainText('Inputs changed');
  // Reloading the example (no input event) also clears it.
  await page.click('#sgt-run');
  await expect(page.locator('#sgt-groups tbody tr')).toHaveCount(2);
  await page.click('#btn-example');
  await expect(page.locator('#sgt-groups tbody tr')).toHaveCount(0);
});

test('CSV download carries full precision; a single subgroup is refused and clears the tables', async ({ page }) => {
  await open(page);
  await page.click('#sgt-run');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#sgt-csv')]);
  const text = await (await dl.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'));
  expect(text.split('\r\n')[0]).toContain('"scope","name","k","tau2"');
  expect(text).toMatch(/"moderator_QM",.*"\d\.\d{12,}/);
  await page.fill('#f-data', 'A, -0.2, 0.1, 2010, x\nB, -0.3, 0.12, 2011, x\nC, -0.5, 0.2, 2012, x');
  await page.dispatchEvent('#f-data', 'input');
  await page.click('#sgt-run');
  await expect(page.locator('#sgt-message')).toContainText('refused: Need at least 2 subgroups.');
  await expect(page.locator('#sgt-csv')).toBeDisabled();
  await expect(page.locator('#sgt-groups tbody tr')).toHaveCount(0);
});

test('loading a CSV (sets the input without an input event) clears the result', async ({ page }) => {
  await open(page);
  await page.click('#sgt-run');
  await expect(page.locator('#sgt-groups tbody tr')).toHaveCount(2);
  await page.locator('#alm-csv-mount input[type="file"]').setInputFiles({ name: 'three-groups.csv', mimeType: 'text/csv',
    buffer: Buffer.from('label,estimate,SE,year,group\nA,-0.2,0.1,2010,x\nB,-0.3,0.12,2011,x\nC,-0.5,0.2,2012,y\nD,0.1,0.15,2013,y\nE,0.2,0.2,2014,z\nF,0.0,0.1,2015,z\n') });
  await expect(page.locator('#f-data')).toHaveValue(/E, 0\.2, 0\.2, 2014, z/);
  await expect(page.locator('#sgt-groups tbody tr')).toHaveCount(0);
  await expect(page.locator('#sgt-csv')).toBeDisabled();
  await expect(page.locator('#sgt-message')).toContainText('Inputs changed');
  await page.click('#sgt-run');
  await expect(page.locator('#sgt-groups tbody tr')).toHaveCount(3);
});

test('Hartung-Knapp with identical effects within subgroups shows n/a where R gives NA', async ({ page }) => {
  await open(page);
  await page.fill('#f-data', 'A, 0.5, 0.1, 2010, x\nB, 0.5, 0.2, 2011, x\nC, 0.5, 0.15, 2012, x\nD, 0.2, 0.1, 2013, y\nE, 0.2, 0.3, 2014, y');
  await page.dispatchEvent('#f-data', 'input');
  await page.selectOption('#sgt-ci', 'HK');
  await page.click('#sgt-run');
  await expect(page.locator('#sgt-tests tbody tr')).toHaveCount(3);
  // Between-subgroup Q and the knha F: statistic and p are NA in meta 8.3 / metafor 4.8.
  await expect(page.locator('#sgt-tests tbody tr:nth-child(1) td')).toHaveText(['n/a', '1', 'n/a']);
  await expect(page.locator('#sgt-tests tbody tr:nth-child(2) td')).toHaveText(['n/a', '1, 3', 'n/a']);
});
