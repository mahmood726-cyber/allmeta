import { test, expect } from '@playwright/test';

// Paper Studio reports the pooled result sent to it. When that result carried no heterogeneity, I² and
// tau² were computed from whatever studies were last on the shared bus, even of another analysis; and
// the measure of an earlier result stayed on a later one that names none ("The combined OR was 0.27
// (-0.50 to 1.00)").

const STUDIES = [['A', -0.4, 0.1], ['B', 0.3, 0.1], ['C', 0.9, 0.1]].map(([label, est, se]) => ({ label, est, se }));

async function text(page, pooled) {
  await page.evaluate(([st, p]) => {
    localStorage.removeItem('ma-pooled-v1');
    MaStudies.write(st);
    if (!MaPooled.add(p)) throw new Error('not accepted');
  }, [STUDIES, pooled]);
  await page.reload();
  const canvas = page.locator('#paperCanvas');
  await expect(canvas).toContainText('Primary result.');
  return (await canvas.innerText()).replace(/\s+/g, ' ');
}

test('heterogeneity of other studies is not reported for the pooled result', async ({ page }) => {
  await page.goto('/paper/index.html');
  const t = await text(page, { pointEstimate: 0.8, ciLo: 0.7, ciHi: 0.92, scale: 'ratio', measure: 'OR', k: 12 });
  expect(t).toContain('0.80');
  expect(t).not.toContain('97.6');
  expect(t).not.toContain('0.413');
  // the same number of studies, but not these studies
  expect(await text(page, { pointEstimate: 0.8, ciLo: 0.7, ciHi: 0.92, scale: 'ratio', measure: 'OR', k: 3 })).not.toContain('97.6');
});

test('heterogeneity is still filled in when the shared studies are the ones pooled', async ({ page }) => {
  await page.goto('/paper/index.html');
  expect(await text(page, { pointEstimate: 0.267, ciLo: -0.47, ciHi: 1.0, scale: 'linear', k: 3 })).toContain('97.6');
});

test('another outcome of the same number of trials is not taken for the pooled one, even inside its interval', async ({ page }) => {
  await page.goto('/paper/index.html');
  // the shared studies pool to 0.27 (I² 97.6%); this result is 0.10 (-0.60 to 0.80) from three other estimates
  const t = await text(page, { pointEstimate: 0.1, ciLo: -0.6, ciHi: 0.8, scale: 'linear', k: 3 });
  expect(t).toContain('0.10');
  expect(t).not.toContain('97.6');
});

test('the measure of an earlier result does not stay on a later one', async ({ page }) => {
  await page.goto('/paper/index.html');
  expect(await text(page, { pointEstimate: 0.8, ciLo: 0.7, ciHi: 0.92, scale: 'ratio', measure: 'OR', k: 12 })).toMatch(/\bOR 0\.80/);
  const t = await text(page, { pointEstimate: 0.267, ciLo: -0.47, ciHi: 1.0, scale: 'linear', k: 3 });
  expect(t).toContain('0.27');
  expect(t).not.toMatch(/\bOR 0\.27/);
});
