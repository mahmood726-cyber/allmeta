// webr-studio sweep: when the WebR package repo cannot be reached, the page must say the package
// could not be installed (not just "there is no package called"), and must retry on the next click.
import { test, expect } from '@playwright/test';

// Service workers off so the hub SW cannot serve the module around the route.
test.use({ serviceWorkers: 'block' });

test.describe('webr-studio package-install failure', () => {
  test('unreachable package repo gives a clear install message and a later click retries', async ({ page }) => {
    test.setTimeout(150_000);
    // Inject the failure inside the page (network interception of worker requests differs per browser):
    // WebR's real installPackages() resolves without installing anything, exactly what it does when the
    // package repo is unreachable. The module is served with a patch appended (self-import gives the same
    // module record), and every call is counted on globalThis.
    await page.route(/\/r-shiny\/shinylive\/webr\/webr\.mjs(\?.*)?$/, async (route) => {
      const res = await route.fetch();
      const body = await res.text();
      const patch = '\nimport { WebR as __WebRPatched } from ' + JSON.stringify(route.request().url()) + ';\n'
        + '__WebRPatched.prototype.installPackages = async function () { globalThis.__installCalls = (globalThis.__installCalls || 0) + 1; };\n';
      await route.fulfill({ response: res, body: body + patch });
    });
    await page.goto('/webr-studio/');
    await expect(page.locator('#btn-run')).toBeEnabled({ timeout: 90_000 });
    await page.click('#btn-run');
    const out = page.locator('#r-output');
    await expect(out).toContainText('Could not install R package', { timeout: 90_000 });
    await expect(out).toContainText('metafor');
    await expect(page.locator('#btn-run')).toBeEnabled();
    const first = await page.evaluate(() => globalThis.__installCalls);
    expect(first).toBeGreaterThan(0);
    await page.click('#btn-run');
    await expect(out).toContainText('Could not install R package', { timeout: 90_000 });
    expect(await page.evaluate(() => globalThis.__installCalls)).toBeGreaterThan(first); // not remembered as installed
  });
});
