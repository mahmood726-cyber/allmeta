// B11 browser-sweep regressions: 390 px sideways scroll on living-rob-pool and living-meta (top bar),
// and the "allmeta" back link must not lie over the living-meta logo.
import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 } });

test('living-rob-pool: no sideways page scroll at 390 px', async ({ page }) => {
  await page.goto('/living-rob-pool/index.html');
  await expect(page.locator('#series tbody tr').first()).toBeVisible();
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(m.sw).toBeLessThanOrEqual(m.cw);
  // tables stay reachable (scroll inside their panel, not clipped away)
  const reach = await page.evaluate(() => { const p = document.querySelector('#series').closest('.panel'); return p.scrollWidth >= p.clientWidth; });
  expect(reach).toBe(true);
});

test('living-meta: top bar fits 390 px and back link does not cover logo', async ({ page }) => {
  await page.goto('/living-meta/living-meta-complete.html');
  await expect(page.locator('#new-project-btn')).toBeVisible();
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(m.sw).toBeLessThanOrEqual(m.cw);
  const r = await page.evaluate(() => {
    const b = document.getElementById('hub-back').getBoundingClientRect();
    const out = {};
    for (const [k, sel] of [['logo', '#app header a[aria-label="Living Meta-Analysis Home"]'], ['new', '#new-project-btn'], ['help', '#keyboard-help-btn']]) {
      const e = document.querySelector(sel).getBoundingClientRect();
      out[k] = { overlap: !(e.right <= b.left || e.left >= b.right || e.bottom <= b.top || e.top >= b.bottom), right: e.right };
    }
    return out;
  });
  expect(r.logo.overlap).toBe(false);
  expect(r.new.right).toBeLessThanOrEqual(390);
  expect(r.help.right).toBeLessThanOrEqual(390);
});

test.describe('everything-model RoB bias scale', () => {
  test.use({ viewport: { width: 1280, height: 900 } });
  const DATA = 'S1,2020,p,-0.3,0.01,low\nS2,2020,p,-0.5,0.01,high\nS3,2020,p,-0.4,0.01,some\nS4,2020,p,-0.4,0.01,weird';
  const mu = async (page) => (await page.locator('#mu tbody').innerText()).replace(/\s+/g, ' ');

  test('a bias scale outside 0 to 1 is refused, not applied (was: 5 and -1 shifted the pooled effect)', async ({ page }) => {
    await page.goto('/everything-model/index.html');
    await page.fill('#src', DATA);
    for (const v of ['5', '-1']) {
      await page.fill('#f-bias-scale', v);
      await page.click('#btn-run');
      await expect(page.locator('#mu tbody tr')).toHaveCount(0);
      await expect(page.locator('#meta')).toContainText(/0 (to|and) 1/);
    }
    await page.fill('#f-bias-scale', '0.5');
    await page.click('#btn-run');
    await expect(page.locator('#mu tbody tr')).toHaveCount(1);
  });

  test('a RoB label that is not in the map is named when the scale is above 0 (was: silently treated as no bias)', async ({ page }) => {
    await page.goto('/everything-model/index.html');
    await page.fill('#src', DATA);
    await page.fill('#f-bias-scale', '0.5');
    await page.click('#btn-run');
    await expect(page.locator('#input-issues')).toContainText('weird');
    await expect(page.locator('#input-issues')).not.toContainText('Not analysed');
    await page.fill('#f-bias-scale', '0');
    await page.click('#btn-run');
    await expect(page.locator('#input-issues')).not.toContainText('weird');
  });
});

test.describe('living-rob-pool refusals and silent drops', () => {
  test.use({ viewport: { width: 1280, height: 900 } });
  const GOOD_BELOW = ['#sens tbody tr', '#seq tbody tr'];

  for (const [name, text] of [
    ['one study', '-0.3,0.01,2021-01-15,2021-01-15|low'],
    ['decimal comma', '-0,3,0,01,2021-01-15,2021-01-15|low\n-0.2,0.01,2021-02-15,'],
    ['vi of 0', '-0.3,0,2021-01-15,2021-01-15|low\n-0.2,0.01,2021-02-15,2021-02-15|low'],
  ]) {
    test(`${name}: a refusal clears the bias-size and α-spending results of the earlier run (was: they stayed under the refusal)`, async ({ page }) => {
      await page.goto('/living-rob-pool/index.html');
      await expect(page.locator('#sens tbody tr').first()).toBeVisible();
      await expect(page.locator('#seq tbody tr').first()).toBeVisible();
      await page.fill('#src', text);
      await page.click('#btn-run');
      for (const sel of GOOD_BELOW) await expect(page.locator(sel)).toHaveCount(0);
      await expect(page.locator('#sens-tip')).toHaveText('');
      await expect(page.locator('#seq-note')).toHaveText('');
      expect(await page.evaluate(() => document.getElementById('seq-plot').children.length)).toBe(0);
      expect(await page.evaluate(() => document.getElementById('plot-host').children.length)).toBe(0);
    });
  }

  test('bias sizes that cannot be used are named, and the default sizes are said to be in use (was: "a,b" showed the defaults silently)', async ({ page }) => {
    await page.goto('/living-rob-pool/index.html');
    await page.fill('#f-scales', 'a,b');
    await page.click('#btn-run');
    await expect(page.locator('#sens-tip')).toContainText('a');
    await expect(page.locator('#sens-tip')).toContainText(/default/i);
    await page.fill('#f-scales', '-1, 2');
    await page.click('#btn-run');
    await expect(page.locator('#sens-tip')).toContainText('-1');
    await expect(page.locator('#sens tbody tr')).toHaveCount(1);
  });

  test('a RoB rating the map does not know is refused by name (was: counted as no bias without a word)', async ({ page }) => {
    await page.goto('/living-rob-pool/index.html');
    await expect(page.locator('#rob-issues')).toHaveText('');
    await page.fill('#src', '-0.3,0.01,2021-01-15,2021-01-15|low\n-0.2,0.01,2021-02-15,2021-02-15|bogus\n-0.1,0.02,2021-05-15,2021-05-15|hgh');
    await page.click('#btn-run');
    // since #934 an unknown rating is refused outright, not pooled as no bias
    const out = page.locator('#series tbody');
    await expect(out).toContainText('Not pooled');
    await expect(out).toContainText('"bogus" is not in the bias map');
    await expect(out).toContainText('"hgh" is not in the bias map');
    await expect(out.locator('tr')).toHaveCount(1);
  });
});

test.describe('evidenceos labels', () => {
  test.use({ viewport: { width: 1280, height: 900 } });
  test('the "Active trials" card (randomized core trials, 30) and the "Active trials" view (all core trials, 51) are not given the same name', async ({ page }) => {
    await page.goto('/evidenceos/index.html');
    await expect(page.locator('#trial-count')).not.toHaveText('0 shown');
    const card = await page.locator('#metric-active').locator('xpath=preceding-sibling::span').innerText();
    expect(card).toMatch(/randomi[sz]ed/i);
    const opt = await page.locator('#trial-filter option[value="active"]').innerText();
    expect(opt).toMatch(/core/i);
    // the card is the randomized subset of what the view lists
    await page.selectOption('#trial-filter', 'active');
    const shown = Number((await page.locator('#trial-count').innerText()).match(/\d+/)[0]);
    const metric = Number(await page.locator('#metric-active').innerText());
    expect(shown).toBeGreaterThanOrEqual(metric);
  });
});

test.describe('living-meta modal keyboard', () => {
  test.use({ viewport: { width: 1280, height: 900 } });
  test('Escape closes the New Project dialog, also while the name box has focus (was: it stayed open and covered the page)', async ({ page }) => {
    await page.goto('/living-meta/living-meta-complete.html');
    await page.click('#new-project-btn');
    await expect(page.locator('#project-name')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('#project-name')).toHaveCount(0);
    await expect(page.locator('#modal-container')).toHaveAttribute('aria-hidden', 'true');
    // and with focus on the dialog's Cancel button
    await page.click('#new-project-btn');
    await page.locator('button', { hasText: 'Cancel' }).focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('#project-name')).toHaveCount(0);
    // the page is usable again
    await page.click('#keyboard-help-btn', { timeout: 3000 });
  });
});

test.describe('living-rob-pool target delta', () => {
  test.use({ viewport: { width: 1280, height: 900 } });
  test('a target effect of 0 or below is refused with a message (was: silently treated as blank)', async ({ page }) => {
    await page.goto('/living-rob-pool/index.html');
    for (const v of ['0', '-1']) {
      await page.fill('#f-delta', v);
      await page.click('#btn-run');
      await expect(page.locator('#seq-note')).toContainText(/target effect.*(above|greater than) 0/i);
      await expect(page.locator('#seq tbody tr')).toHaveCount(0);
    }
    await page.fill('#f-delta', '0.1');
    await page.click('#btn-run');
    await expect(page.locator('#seq tbody tr').first()).toBeVisible();
    await page.fill('#f-delta', '');
    await page.click('#btn-run');
    await expect(page.locator('#seq tbody tr').first()).toBeVisible();
  });
});
