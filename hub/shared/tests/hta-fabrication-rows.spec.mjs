// Fabrication panel: rows with the same study name overwrote each other, rows without an SD vanished without a
// message, and a FLAG raised by SPRITE did not say so. n = 20, mean 3.47 is impossible for whole numbers:
// 69/20 = 3.45, 70/20 = 3.50 (GRIM).
import { test, expect } from '@playwright/test';

test('every row gets its own result, and rows that were not tested are named', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('hta_tutorial_seen', 'true');
    localStorage.setItem('hta-tutorial-completed', 'true');
  });
  await page.goto('/HTA/index.html');
  await page.waitForFunction(() => window.app && window.advancedUI);
  const run = text => page.evaluate(async text => {
    document.getElementById('fabrication-data-input').value = text;
    document.getElementById('test-sprite').checked = true;
    await window.advancedUI.runFabricationDetection();
    return [...document.querySelectorAll('#fabrication-table-body tr')].map(tr => [...tr.cells].map(c => c.textContent.trim()));
  }, text);

  // Smith twice: the first row is impossible, the second is fine. Wide has no set of 1-7 answers with SD 4.
  const rows = await run('study,n,mean,sd\nSmith,20,3.47,1.10\nSmith,20,3.50,1.10\nWide,20,3.50,4.00\nNoSD,20,3.47,');
  expect(rows).toHaveLength(3);
  expect(rows[0].slice(0, 2)).toEqual(['Smith (row 1)', 'INCONSISTENT']);
  expect(rows[0].at(-1)).toBe('FLAG');
  expect(rows[1].slice(0, 2)).toEqual(['Smith (row 2)', 'OK']);
  expect(rows[2]).toContain('IMPOSSIBLE');
  await expect(page.locator('#fabrication-note')).toContainText('NoSD');

  await expect(page.locator('#section-fabrication')).toContainText('whole-number answers from 1 to 7');

  // StatCheck says "OK" only where there was a statistic to check, and "row n" counts every row that was entered
  await page.evaluate(() => { document.getElementById('test-statcheck').checked = true; });
  const stat = await run('study,n,mean,sd,t,df,p\nNoSD,20,3.47,,,,\nLee,20,3.50,1.10,2.5,24,0.0196\nLee,20,3.50,1.10,,,');
  expect(stat.map(r => [r[0], r[4]])).toEqual([['Lee (row 2)', 'OK'], ['Lee (row 3)', '-']]);

  // nothing usable: the previous table must not stay
  const none = await run('study,n,mean,sd\nNoSD,20,3.47,');
  expect(JSON.stringify(none)).not.toContain('Smith');
});
