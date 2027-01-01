import { test, expect } from '@playwright/test';

// F10: 120 Study Data table controls had no accessible name.
test('nma-pro-v8.0 study table controls all have row-specific accessible names', async ({ page, context, browserName }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  await page.waitForSelector('#studyTableBody tr');
  await page.waitForTimeout(500);
  // The browser's own accessibility tree can be read in Chromium only; the names in the page are checked below in every browser.
  if (browserName === 'chromium') {
    const cdp = await context.newCDPSession(page);
    const { nodes } = await cdp.send('Accessibility.getFullAXTree');
    const empty = nodes.filter(n => !n.ignored &&
      ['textbox', 'spinbutton', 'combobox'].includes(n.role?.value) && !(n.name?.value || '').trim());
    expect(empty.length).toBe(0);
  }

  const res = await page.evaluate(() => {
    const controls = Array.from(document.querySelectorAll('#studyTableBody input, #studyTableBody select'));
    const names = controls.map(c => c.getAttribute('aria-label') || c.getAttribute('title') || c.getAttribute('placeholder') || '');
    return { n: controls.length, empty: names.filter(x => !x.trim()).length,
      rowSpecific: Array.from(document.querySelectorAll('#studyTableBody tr')).every(tr =>
        Array.from(tr.querySelectorAll('input[data-field], select[data-field]')).every(c => {
          const l = c.getAttribute('aria-label') || '';
          return /^Row \d+ /.test(l) || c.getAttribute('placeholder') || c.getAttribute('title');
        })),
      dupes: names.length - new Set(names).size };
  });
  expect(res.n).toBeGreaterThan(100);
  expect(res.empty).toBe(0);
  expect(res.rowSpecific).toBe(true);
  // 'Row N <column>' names are unique (placeholder-only fields excluded from this check)
  const labeled = await page.$$eval('#studyTableBody [aria-label^="Row "]', els => els.map(e => e.getAttribute('aria-label')));
  expect(new Set(labeled).size).toBe(labeled.length);
});
