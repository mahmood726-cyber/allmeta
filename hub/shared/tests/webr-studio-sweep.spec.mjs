// webr-studio sweep: when the WebR package repo cannot be reached, the page must say the package
// could not be installed (not just "there is no package called"), and must retry on the next click.
import { test, expect } from '@playwright/test';

test.describe('webr-studio package-install failure', () => {
  test('unreachable package repo gives a clear install message and a later click retries', async ({ page }) => {
    test.setTimeout(150_000);
    let repoHits = 0;
    await page.route(/repo\.r-wasm\.org/, (route) => { repoHits++; route.abort(); });
    await page.goto('/webr-studio/');
    await expect(page.locator('#btn-run')).toBeEnabled({ timeout: 90_000 });
    await page.click('#btn-run');
    const out = page.locator('#r-output');
    await expect(out).toContainText('Could not install R package', { timeout: 90_000 });
    await expect(out).toContainText('metafor');
    await expect(page.locator('#btn-run')).toBeEnabled();
    const first = repoHits;
    await page.click('#btn-run');
    await expect(out).toContainText('Could not install R package', { timeout: 90_000 });
    expect(repoHits).toBeGreaterThan(first); // not remembered as installed
  });
});
