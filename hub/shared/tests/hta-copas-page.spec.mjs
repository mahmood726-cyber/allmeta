/**
 * HTA page, publication-bias panel, Copas selection model.
 *  - the page's scripts all load (a stray apostrophe in one string made advancedUI.js a syntax error and none of it ran);
 *  - the note that R's residual-selection-bias p-value can be too large appears when the second start was better (sim03);
 *  - the 8-study HTA unit-test data (hta_unit) gives no adjusted estimate, as metasens::copas() does.
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const URL = ALM_BASE_URL + '/HTA/index.html';
const sets = JSON.parse(fs.readFileSync(path.join(here, 'unit/hta-copas-page-sets.json'), 'utf8'));
const csv = (s) => 'study,effect,se\n' + s.y.map((y, i) => `S${i + 1},${y},${s.se[i]}`).join('\n');

async function open(page, errors) {
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => { try { localStorage.setItem('hta-tutorial-completed', 'true'); localStorage.setItem('hta_tutorial_seen', 'true'); } catch (e) { /* storage unavailable */ } });
    await page.goto(URL, { waitUntil: 'domcontentloaded' });
    await expect.poll(() => page.evaluate(() => !!document.getElementById('btn-run-advanced-pb') && typeof AdvancedPublicationBias === 'function')).toBe(true);
    await page.click('#btn-demo');
    await expect(page.locator('#main-content')).toBeVisible();
    await page.locator('.nav-item[data-section="advanced-pb"]').click();
    await expect(page.locator('#section-advanced-pb')).toBeVisible();
    await page.selectOption('#pb-method', 'copas');
}
async function run(page, set) {
    // the panel reads its studies from the pairwise-data box of the meta-analysis section
    await page.evaluate((text) => { document.getElementById('ma-data-input').value = text; }, csv(set));
    await page.click('#btn-run-advanced-pb');
}

test('the HTA page loads without script errors', async ({ page }) => {
    const errors = [];
    await open(page, errors);
    expect(errors).toEqual([]);
});

test('Copas panel: the note on R stopping short appears where the second start is better (sim03)', async ({ page }) => {
    const errors = [];
    await open(page, errors);
    await run(page, sets.sim03);
    await expect(page.locator('#pb-detailed-results')).toContainText('residual-selection-bias p-value can be too large when its optimiser stops early');
    await expect(page.locator('#pb-adjusted')).not.toHaveText('-');
    expect(errors).toEqual([]);
});

test('Copas panel: the 8-study unit-test data has no adjusted estimate, as in metasens', async ({ page }) => {
    const errors = [];
    await open(page, errors);
    await run(page, sets.hta_unit);
    await expect(page.locator('#pb-adjusted')).toHaveText('Not estimable');
    expect(errors).toEqual([]);
});
