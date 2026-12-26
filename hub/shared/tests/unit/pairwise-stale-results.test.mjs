// A refused Run, and an edit of the inputs, must not leave the previous results on screen unmarked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('@playwright/test');
const root = new URL('../../../../', import.meta.url);
const origin = 'http://127.0.0.1:8000';

// The bundle keeps the old results on screen after a refusal; the Truthcert1 page already replaces them.
for (const [path, keepsOld] of [['Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html', true], ['Truthcert1/TruthCert-PairwisePro-v1.0-production.html', false]]) {
  test(path + ': old results are not left unmarked after an edit or a refused run', async () => {
    const browser = await chromium.launch({ headless: true });
    try {
      const context = await browser.newContext({ serviceWorkers: 'block' });
      await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        const file = new URL('.' + url.pathname, root);
        if (!file.href.startsWith(root.href)) return route.abort();
        try { await route.fulfill({ path: fileURLToPath(file) }); }
        catch { await route.fulfill({ status: 404, body: 'Not found' }); }
      });
      const page = await context.newPage();
      const alerts = [];
      page.on('dialog', d => { alerts.push(d.message()); d.accept(); });
      await page.goto(origin + '/' + path, { waitUntil: 'load' });

      // what a reader can see: the warning banner, and the label on the Analysis panel
      const marked = () => page.evaluate(() => {
        const b = document.getElementById('tcStaleBanner');
        const p = document.getElementById('panel-analysis');
        const banner = !!b && !b.hidden && /Out of date/.test(b.textContent);
        const label = getComputedStyle(p, '::before').content.includes('OUT OF DATE');
        return banner && label ? b.dataset.reason : (banner || label ? 'partly' : null);
      });
      const numbers = () => page.evaluate(() => JSON.stringify([AppState.results.pooled.theta, AppState.results.pooled.se, AppState.results.tau2, AppState.results.k]));
      const run = async () => {
        await page.evaluate(() => document.getElementById('runAnalysisBtn').click());
        await page.waitForFunction(() => !document.getElementById('runAnalysisBtn').classList.contains('btn--loading'), null, { timeout: 60000 });
      };
      const firstCell = () => page.locator('#studyTableBody tr').first().locator('input[type=number], input[inputmode=decimal], input').nth(1);
      const setCell = value => firstCell().evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, value);

      await page.evaluate(() => loadDemoDataset('BCG'));
      await run();
      await page.waitForFunction(() => AppState.results);
      await page.waitForTimeout(300);
      assert.equal(await marked(), null, 'a fresh result is not marked');
      const before = await numbers();
      const original = await firstCell().inputValue();

      // edit -> marked; the numbers themselves are untouched; undoing the edit -> unmarked
      await setCell(String(Number(original) + 1));
      await page.waitForTimeout(100);
      assert.equal(await marked(), 'inputs');
      assert.equal(await numbers(), before);
      await setCell(original);
      await page.waitForTimeout(100);
      assert.equal(await marked(), null);

      // a successful re-run after an edit clears the mark
      await setCell(String(Number(original) + 1));
      await run();
      await page.waitForTimeout(300);
      assert.equal(await marked(), null);
      const second = await numbers();

      // refused run: only one study left
      await page.evaluate(() => { const rows = document.querySelectorAll('#studyTableBody tr'); for (let i = rows.length - 1; i >= 1; i--) rows[i].remove(); });
      await page.waitForTimeout(100);
      assert.equal(await marked(), 'inputs', 'removing studies marks the results');
      await run();
      await page.waitForTimeout(300);
      assert.match(alerts.join(' | '), /At least 2 valid studies/);
      if (keepsOld) {
        assert.equal(await marked(), 'run', 'old results behind the refusal are marked');
        assert.equal(await numbers(), second);
      } else {
        assert.equal(await page.evaluate(() => AppState.results), null);
        assert.match(await page.locator('#panel-analysis').textContent(), /^\s*No results:/);
        assert.equal(await marked(), null, 'nothing old is left to mark');
      }

      // a new successful run clears the mark
      await page.evaluate(() => loadDemoDataset('BCG'));
      await run();
      await page.waitForTimeout(300);
      assert.equal(await marked(), null);
    } finally { await browser.close(); }
  });
}
