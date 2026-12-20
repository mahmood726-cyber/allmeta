import { test, expect } from '@playwright/test';
// pc2 round 13: the CSV downloads of the hybrid and p-uniform* panels must not carry a study label that a spreadsheet
// would run as a formula (a label starting with = + - @ tab or CR); plain labels and numbers stay as they are.
for (const [name, dataId, runId, csvId] of [['hybrid', '#hyb-data', '#hyb-run', '#hyb-csv'], ['p-uniform*', '#pst-data', '#pst-run', '#pst-csv']]) {
  test(`${name}: a study label that starts with = is guarded in the CSV download`, async ({ page }) => {
    await page.addInitScript(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
    await page.goto('/p-curve/index.html');
    await expect(page.locator(runId)).toBeVisible();
    let lines = (await page.inputValue(dataId)).split(/\r?\n/);
    const isRow = (l) => l.trim() && !/^#/.test(l) && !/^\s*(study|name|label)/i.test(l);
    if (lines.filter(isRow).length < 3) lines = ['Trial 1, 0.62, 0.04', 'Trial 2, 0.35, 0.05', 'Trial 3, 0.48, 0.03', 'Trial 4, 0.71, 0.06', 'Trial 5, 0.12, 0.04', 'Trial 6, 0.55, 0.05', 'Trial 7, 0.40, 0.04', 'Trial 8, 0.66, 0.05'];
    const at = lines.findIndex(isRow);
    const first = lines[at].split(',');
    first[0] = '=HYPERLINK("http://x")';
    lines[at] = first.join(',');
    await page.fill(dataId, lines.join('\n'));
    await page.click(runId);
    await expect(page.locator(csvId)).toBeEnabled();
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator(csvId).click()]);
    const text = (await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8')));
    expect(text).toContain('"\'=HYPERLINK(""http://x"")"');
    expect(text).not.toMatch(/(^|,)"?=HYPERLINK/m);
  });
}
