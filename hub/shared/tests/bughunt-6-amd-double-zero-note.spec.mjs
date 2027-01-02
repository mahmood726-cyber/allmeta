import { test, expect } from '@playwright/test';
const URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '') + '/analyse-my-data/index.html';
async function checks(page, csv) {
  await page.goto(URL);
  await page.locator('#data').fill(csv);
  await page.getByRole('button', { name: 'Analyse' }).click();
  await expect(page.locator('main')).toContainText('CHECKS ON YOUR DATA', { ignoreCase: true });
  return page.locator('main').innerText();
}
test('when every study has no events in either arm the note does not promise a correction that cannot help', async ({ page }) => {
  const t = await checks(page, 'study,e1,n1,e2,n2\nA,0,50,0,50\nB,0,60,0,60\nC,0,40,0,40');
  expect(t).toContain('Could not analyse');
  expect(t).not.toContain('A 0.5 continuity correction is applied');
  expect(t).toContain('cannot give a pooled relative effect');
});
test('with some informative studies the usual correction note stays', async ({ page }) => {
  const t = await checks(page, 'study,e1,n1,e2,n2\nA,0,50,3,50\nB,2,60,5,60\nC,0,40,0,40\nD,4,80,9,80');
  expect(t).toContain('A 0.5 continuity correction is applied');
});
