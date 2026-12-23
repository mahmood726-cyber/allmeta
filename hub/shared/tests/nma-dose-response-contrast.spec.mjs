/**
 * Regression for the 2026-05-31 nma-dose-response-app dark-theme contrast fix.
 *
 * The app is an intentional dark "Glass" theme, but the shared hub/app-style.css
 * (loaded after the app's <style>) imposes its OS-scheme palette by clobbering the
 * design tokens (--panel/--input-bg/--panel-raised=#fff under light, accent=teal
 * #6fa9a0 under dark, --ink/--muted), so its own rules painted mismatched surfaces —
 * 22 axe color-contrast nodes. Fixed by re-asserting the app's dark token values
 * (incl. --accent) on html:root so both stylesheets resolve dark, light panel
 * headings, and a dark-blue fill for the active tab/toggles.
 *
 * Asserted under BOTH OS colour-schemes (the fix is meant to be scheme-independent),
 * with the transient onboarding wizard overlay dismissed so the steady-state app is
 * what's graded (the wizard is removed by the app's own close handler).
 */
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

for (const scheme of ['light', 'dark']) {
  test.describe(`scheme=${scheme}`, () => {
    test.use({ colorScheme: scheme });
    test(`nma-dose-response-app: zero colour-contrast violations (${scheme})`, async ({ page }) => {
      test.setTimeout(60_000);
      await page.goto('/nma-dose-response-app/index.html', { waitUntil: 'load' });
      // Dismiss the transient onboarding wizard so the steady-state UI is graded.
      await page.evaluate(() => {
        document.querySelectorAll('.wizard-overlay, .tutorial-overlay').forEach(el => el.remove());
      });
      await page.waitForTimeout(900);
      const results = await new AxeBuilder({ page }).withTags(['wcag2aa', 'wcag21aa']).analyze();
      const nodes = results.violations.filter(v => v.id === 'color-contrast').flatMap(v => v.nodes.map(n => {
        const d = (n.any || []).find(x => x.id === 'color-contrast')?.data || {};
        return `${d.contrastRatio} fg=${d.fgColor} bg=${d.bgColor} ${n.target}`;
      }));
      expect(nodes, 'colour-contrast failures:\n' + nodes.join('\n')).toEqual([]);
    });

    // The chart tabs (Dose / Ranking / ...) are active on load only for a moment: index.html's
    // initializeTabs() clicks the first one and app.js's own tab setup then clears it, so the
    // steady-state check above can grade the Dose tab active or inactive depending on timing
    // (a slower machine graded it active: white on the shared dark-scheme teal accent #6fa9a0,
    // 2.67:1). Grade the ACTIVE state explicitly so that state is always checked.
    test(`nma-dose-response-app: active chart tab passes colour contrast (${scheme})`, async ({ page }) => {
      test.setTimeout(60_000);
      // The Quick Start overlay (#quickstart-overlay, shown 500 ms after load) covers the tabs; a user
      // dismisses it once ("Don't show again"). Do the same up front so the click cannot race it.
      await page.addInitScript(() => { try { localStorage.setItem('nma-quickstart-dismissed', 'true'); } catch (e) {} });
      await page.goto('/nma-dose-response-app/index.html', { waitUntil: 'load' });
      await page.evaluate(() => {
        document.querySelectorAll('.wizard-overlay, .tutorial-overlay').forEach(el => el.remove());
      });
      // Wait for app.js init() (it rebinds the tabs and clears the active one), then activate Dose.
      await expect(page.locator('#status')).toHaveText('Sample loaded.', { timeout: 30_000 });
      await page.evaluate(() => {
        document.querySelectorAll('.wizard-overlay, .tutorial-overlay, .quick-start-overlay, #quickstart-overlay').forEach(el => el.remove());
      });
      const dose = page.locator('#chartTabs [data-tab-button="dose"]');
      await dose.click();
      await expect(dose).toHaveClass(/\bactive\b/);
      await page.mouse.move(0, 0);
      await page.waitForTimeout(900); // let the 0.2 s background transition finish
      const results = await new AxeBuilder({ page }).include('#chartTabs').withTags(['wcag2aa', 'wcag21aa']).analyze();
      const nodes = results.violations.filter(v => v.id === 'color-contrast').flatMap(v => v.nodes.map(n => {
        const d = (n.any || []).find(x => x.id === 'color-contrast')?.data || {};
        return `${d.contrastRatio} fg=${d.fgColor} bg=${d.bgColor} ${n.target}`;
      }));
      expect(nodes, 'colour-contrast failures:\n' + nodes.join('\n')).toEqual([]);
    });
  });
}
