// Pages that calculate on a button press must say when the results shown belong to earlier inputs. On main,
// bayesian-nma kept its ranking unmarked after "Preferred direction" was switched, so the best treatment stood under
// the opposite label; bma-tau-priors and bayesian-mcmc kept the posterior of the earlier studies.
import { test, expect } from '@playwright/test';

const PAGES = [
  { page: 'bayesian-nma', button: '#btn-run', done: '#eff-body tr', settings: [['#direction', 'positive']] },
  { page: 'bma-tau-priors', button: '#btn-run', done: '#per-model tr', settings: [] },
  { page: 'bayesian-mcmc', button: '#btn-run', done: '#body tr', settings: [['#tau-prior', '0.2'], ['#tau-prior-type', 'uniform']] },
];
const NOTE = '.alm-stale-note';
const TEXT = 'the results below are for the earlier input';

for (const c of PAGES) {
  test(`${c.page}: results of an earlier input are marked`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto(`/${c.page}/index.html`);
    const run = async () => { await page.click(c.button); await expect(page.locator(c.button)).toBeEnabled({ timeout: 60_000 });
      await expect(page.locator(c.done).first()).toBeVisible({ timeout: 60_000 }); };
    await run();
    const note = page.locator(NOTE).filter({ hasText: TEXT, visible: true });
    await expect(note).toHaveCount(0);
    const src = page.locator('#src'), before = await src.inputValue();
    await src.fill(before.replace(/0\.(\d)/, (m, d) => '0.' + ((+d + 1) % 10)));
    await expect(note).toHaveCount(1);
    await src.fill(before);                       // put back: the results are right again
    await expect(note).toHaveCount(0);
    for (const [id, value] of c.settings) {
      const el = page.locator(id);
      if (await el.evaluate(e => e.tagName) === 'SELECT') await el.selectOption(value); else await el.fill(value);
      await expect(note).toHaveCount(1);
      await run();
      await expect(note).toHaveCount(0);
    }
  });
}
