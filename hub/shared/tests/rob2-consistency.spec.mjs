// RoB 2 page: (1) the page's own algorithm equals shared/rob2-check.js for EVERY answer combination (82,125), (2) the consistency panel.
import { test, expect } from '@playwright/test';

test('page algorithm equals the checker module on every signalling-answer combination', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/rob2/index.html');
  const r = await page.evaluate(() => {
    const V = ['Y', 'PY', 'PN', 'N', 'NI'], C = window.AlmRoB2Check, out = { checked: 0, differ: [] };
    for (const d of C.ORDER) {
      const qs = C.DOMAINS[d].qs, n = qs.length, idx = Array(n).fill(0);
      for (;;) {
        const a = {}; qs.forEach((q, i) => (a[q] = V[idx[i]]));
        const pageV = window.__almRoB2({ [d]: a })[d], mod = C.derive(d, a).judgement;
        out.checked++; if (pageV !== mod && out.differ.length < 5) out.differ.push([d, a, pageV, mod]);
        let k = n - 1; while (k >= 0 && ++idx[k] === 5) { idx[k] = 0; k--; } if (k < 0) break;
      }
    }
    return out;
  });
  expect(r.differ).toEqual([]);
  expect(r.checked).toBe(82125);
});

const set = (page, d, q, v) => page.locator(`input[name="${d}-${q}"][value="${v}"]`).check({ force: true });

test('consistency panel: contradiction named with the deciding answer; consistent choice is clean', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/rob2/index.html');
  for (const d of ['D1']) { await page.locator('#dom-D1 summary').click(); }
  await set(page, 'D1', '1.1', 'Y'); await set(page, 'D1', '1.2', 'N'); await set(page, 'D1', '1.3', 'N');
  await page.locator('#man-D1').selectOption('low');
  await expect(page.locator('#consistency-issues')).toContainText('1.2=N');
  await expect(page.locator('#consistency-issues [data-code="DOMAIN_MISMATCH"]')).toContainText('lead to High');
  await page.locator('#man-D1').selectOption('high');
  await expect(page.locator('#cons-ok')).toBeVisible();
  await page.locator('#man-overall').selectOption('low');
  await expect(page.locator('#consistency-issues [data-code="OVERALL_TOO_LOW"]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('no sideways scroll on a phone with the panel', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 }); await page.goto('/rob2/index.html');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
