// On a 390 px screen the floating Charts panel (fixed, 351 x 450 px) sat on top of the page title,
// the navigation tabs and the Data Intake form, so they could not be tapped.
import { test, expect } from '@playwright/test';

async function dismissStartup(page) {
  await page.goto('/nma-dose-response-app/index.html');
  await page.waitForTimeout(1300);
  await page.evaluate(() => {
    document.getElementById('quickstart-overlay')?.remove();
    document.getElementById('wizardOverlay')?.classList.remove('active');
  });
}

test('nma-dose-response-app: Charts panel does not cover the title or tabs at 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await dismissStartup(page);
  const m = await page.evaluate(() => {
    const hit = (el) => { const r = el.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!(h && h.closest('#chartsPanel')); };
    return {
      position: getComputedStyle(document.getElementById('chartsPanel')).position,
      h1Blocked: hit(document.querySelector('h1')),
      tabBlocked: hit(document.querySelector('.main-nav-tab')),
      docW: document.documentElement.scrollWidth, vw: window.innerWidth,
    };
  });
  expect(m.h1Blocked, 'title covered by Charts panel').toBe(false);
  expect(m.tabBlocked, 'first navigation tab covered by Charts panel').toBe(false);
  expect(m.position).not.toBe('fixed');
  expect(m.docW).toBeLessThanOrEqual(m.vw);
});

test('nma-dose-response-app: Charts panel stays a floating window on a desktop screen', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await dismissStartup(page);
  const pos = await page.evaluate(() => getComputedStyle(document.getElementById('chartsPanel')).position);
  expect(pos).toBe('fixed');
});
