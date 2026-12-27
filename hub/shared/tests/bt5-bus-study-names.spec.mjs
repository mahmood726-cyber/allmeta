/**
 * Loading studies from the shared list keeps every study and its name.
 *  - A name that starts with "#" ("#4 Trial") made the page read the study as a comment: it was left out of the analysis.
 *  - A name with a comma ("Smith, 2010") was cut to "Smith" (so Smith 2010 and Smith 2012 became one name) or made the
 *    page refuse the whole list.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const STUDIES = [
  { label: 'Smith, 2010', est: -0.5, se: 0.2 }, { label: 'Smith, 2012', est: -0.1, se: 0.15 },
  { label: 'Lee, A, 2012', est: 0.2, se: 0.25 }, { label: '#4 Trial', est: -0.3, se: 0.1 }, { label: 'Quote "X" 2005', est: 0.05, se: 0.3 },
];
const noHash = (s) => s.replace(/^#+\s*/, ''), noComma = (s) => noHash(s).replace(/\s*,\s*/g, ' ');
// How each page can write the name: as given, without a leading "#", or also without commas.
const PAGES = {
  'forest-plot': noHash, 'funnel-plot': noHash, heterogeneity: noHash, tsa: noHash, 'cumulative-subgroup': noHash,
  'bayesian-ma': noHash, 'bma-tau-priors': noComma, gosh: noComma, 'bayesian-mcmc': (s) => s, copas: (s) => s, influence: (s) => s,
};
const put = (page) => page.evaluate((studies) => localStorage.setItem('ma-studies-v1',
  JSON.stringify({ _schema: 'ma-studies-v1', _savedAt: '2026-12-26T00:00:00.000Z', studies })), STUDIES);

for (const [app, name] of Object.entries(PAGES)) {
  test(`${app}: load then save returns the same studies`, async ({ page }) => {
    page.on('dialog', (d) => d.accept());
    await page.goto(`${ALM_BASE_URL}/${app}/`);
    await page.waitForLoadState('load');
    await put(page);
    await page.evaluate(() => document.getElementById('btn-bus-load').click());
    await page.waitForFunction(() => /Quote/.test((document.getElementById('f-data') || document.getElementById('src')).value));
    await page.evaluate(() => localStorage.removeItem('ma-studies-v1'));
    await expect.poll(() => page.evaluate(() => {
      document.getElementById('btn-bus-save').click();
      return (JSON.parse(localStorage.getItem('ma-studies-v1') || '{"studies":[]}').studies || []).map((s) => [s.label, s.est, +s.se.toFixed(12)]);
    })).toEqual(STUDIES.map((s) => [name(s.label), s.est, s.se]));
  });
}

test('webr-validator and meta-regression do not turn a "#" name into a comment line', async ({ page }) => {
  for (const app of ['webr-validator', 'meta-regression']) {
    await page.goto(`${ALM_BASE_URL}/${app}/`);
    await put(page);
    await page.evaluate(() => document.getElementById('btn-bus-load').click());
    await expect(page.locator('#f-data')).toHaveValue(/^4 Trial, -0\.3, 0\.1/m);
  }
});

test('cross-design keeps a study whose name starts with a space or more than one "#"', async ({ page }) => {
  const rows = [' # x', '## #', 'Smith, 2010'].map((label, i) => ({ label, est: 0.1 * (i + 1), se: 0.2 }));
  await page.goto(`${ALM_BASE_URL}/cross-design/`);
  await page.evaluate((studies) => localStorage.setItem('ma-studies-v1', JSON.stringify({ _schema: 'ma-studies-v1', _savedAt: 'x', studies })), rows);
  await page.evaluate(() => { document.getElementById('btn-bus-load').click(); localStorage.removeItem('ma-studies-v1'); document.getElementById('btn-bus-save').click(); });
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ma-studies-v1')).studies.map((s) => s.label))).toEqual(['x', 'Study', 'Smith 2010']);
});
