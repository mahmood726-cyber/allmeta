import { test, expect } from '@playwright/test';
// "Load from bus" must work for any study name and from either input mode. The page's parser is strict: a comma in a name
// ("Smith, 2010") made 4 fields, a numeric name ("1") made three numbers, and in 2x2 mode every line was refused.
const EST = [0.41, -0.12, 0.33, 0.08, 0.52], SE = [0.21, 0.18, 0.3, 0.07, 0.26];
const NAMES = {
  'a comma in a name': ['Smith, 2010', 'Lee; 2011', 'Kim', 'Diaz', 'Ott'],
  'numeric names': ['1', '2', '3', '4', '2010'],
  'plain names': ['Smith 2010', 'Lee & Co', 'Kim', 'Diaz', 'Ott'],
};
for (const [what, names] of Object.entries(NAMES)) for (const mode of ['te-se', 'binary']) {
  test(`Load from bus: ${what}, page in ${mode} mode`, async ({ page }) => {
    await page.goto('/pubbias-tests/index.html');
    await page.evaluate(([l, e, s]) => window.MaStudies.write(l.map((label, i) => ({ label, est: e[i], se: s[i] }))), [names, EST, SE]);
    await page.selectOption('#format', mode);
    await page.click('#btn-bus-load');
    await expect(page.locator('#format')).toHaveValue('te-se');
    await expect(page.locator('#body')).toContainText('Egger');
    await expect(page.locator('#body')).not.toContainText('Input not used');
    const rows = await page.evaluate(() => window.__almPubBiasEngine.parseTESE(document.getElementById('src').value).map((r) => [r.te, r.se]));
    expect(rows).toEqual(EST.map((e, i) => [e, SE[i]]));
    // Save after Load keeps the studies and a recognisable name for each
    await page.click('#btn-bus-save');
    const back = await page.evaluate(() => window.MaStudies.read().map((s) => [s.label, s.est, s.se]));
    expect(back.map((r) => r.slice(1))).toEqual(rows);
    back.forEach((r, i) => expect(r[0]).toContain(names[i].split(/[,;]/)[0]));
  });
}
