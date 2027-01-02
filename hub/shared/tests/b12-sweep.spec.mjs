/**
 * b12-sweep.spec.mjs — faults found by the B12 browser sweep (judgement-instrument / PRISMA pages).
 *  - layout: no sideways scroll at 390px (grade-sof, cerqual, prisma-screen) or 1280px (grade-sof)
 *  - prisma-flow: impossible counts are flagged even when a neighbouring stage is 0; non-whole-number input is named
 *  - cerqual: the heat-map label follows edits to a finding's text
 *  - thematic-synthesis: a theme or code named like an Object property is not lost
 *  - rob2 / robins-i / robins-e / quadas-2: the judgement does not go stale after an answer changes
 */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const url = p => BASE + '/' + p + '/index.html';

for (const [p, w] of [['grade-sof', 390], ['grade-sof', 1280], ['cerqual', 390], ['prisma-screen', 390]]) {
  test(`${p} has no sideways scroll at ${w}px`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto(url(p));
    await page.waitForTimeout(300);
    const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    expect(o.sw).toBeLessThanOrEqual(o.cw + 1);
  });
}

const Z = { db: 0, reg: 0, removed: 0, screened: 0, excludedScreen: 0, sought: 0, notRetrieved: 0, assessed: 0, excludedEligible: 0, studies: 0, reports: 0 };
test.describe('prisma-flow impossible counts', () => {
  const warn = async (page, o) => page.evaluate(s => window.__almPrisma(s), { ...Z, ...o });
  test.beforeEach(async ({ page }) => { await page.goto(url('prisma-flow')); });
  test('removed exceeds identified', async ({ page }) => {
    expect((await warn(page, { db: 100, removed: 150 })).join(' ')).toMatch(/removed.*exceeds.*identified/i);
  });
  test('not retrieved exceeds sought', async ({ page }) => {
    expect((await warn(page, { sought: 10, notRetrieved: 15 })).join(' ')).toMatch(/not retrieved.*exceeds.*sought/i);
  });
  test('a stage with records but an empty stage before it', async ({ page }) => {
    expect((await warn(page, { sought: 10 })).join(' ')).toMatch(/sought.*no records screened/i);
    expect((await warn(page, { studies: 5 })).join(' ')).toMatch(/included.*no reports assessed/i);
  });
  test('a consistent flow raises nothing', async ({ page }) => {
    expect(await warn(page, { db: 100, removed: 10, screened: 90, excludedScreen: 70, sought: 20, notRetrieved: 2, assessed: 18, excludedEligible: 10, reports: 8, studies: 6 })).toEqual([]);
  });
  test('1e3, negative and decimal entries are named, not silently changed', async ({ page }) => {
    for (const v of ['1e3', '-5', '12.7']) {
      await page.fill('#f-db', v);
      await expect(page.locator('#warn-banner'), v).toContainText(/whole number/i);
    }
    await page.fill('#f-db', '120');
    await expect(page.locator('#warn-banner')).not.toContainText(/whole number/i);
  });
});

test('cerqual heat-map label follows an edit to the finding text', async ({ page }) => {
  await page.goto(url('cerqual'));
  await page.fill('input[data-i="0"][data-k="finding"]', 'Renamed finding zzz');
  await expect(page.locator('#heat')).toContainText('Renamed finding zzz');
});

test('thematic-synthesis keeps a theme named like an Object property', async ({ page }) => {
  await page.goto(url('thematic-synthesis'));
  await page.fill('#q-text', 'a quote'); await page.fill('#q-code', 'code one'); await page.fill('#q-theme', 'constructor');
  await page.click('#btn-add');
  await page.fill('#q-text', 'second'); await page.fill('#q-code', 'code two'); await page.fill('#q-theme', '__proto__');
  await page.click('#btn-add');
  await expect(page.locator('#tree')).toContainText('constructor');
  await expect(page.locator('#tree')).toContainText('__proto__');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btn-export')]);
  const txt = await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8');
  const j = JSON.parse(txt);
  expect(Object.keys(j).sort()).toEqual(['__proto__', 'constructor']);
});

for (const p of ['rob2', 'robins-i', 'robins-e', 'quadas-2']) {
  test(`${p}: judgement updates when an answer changes without pressing Evaluate`, async ({ page }) => {
    await page.goto(url(p));
    // answer the first question of every domain "N" (a real click on the visible label), no Evaluate
    const snap = () => page.evaluate(() => document.querySelector('#summary, #summary-tbl').innerText + '|' + [...document.querySelectorAll('#domains summary')].map(s => s.innerText).join('/'));
    await page.evaluate(() => document.querySelectorAll('#domains details').forEach(d => d.open = true));
    const names = await page.evaluate(() => [...new Set([...document.querySelectorAll('#domains input[type=radio]')].map(r => r.name))]);
    for (const n of names) await page.locator(`#domains input[name="${n}"][value="N"]`).locator('xpath=..').click();
    const live = await snap();
    await page.click('#btn-eval');
    expect(live, 'shown judgement must already equal the evaluated one').toBe(await snap());
  });
}

for (const p of ['rob2', 'robins-i', 'robins-e']) {
  test(`${p}: the overall judgement states the unanswered-domain rule`, async ({ page }) => {
    await page.goto(url(p));
    await expect(page.locator('#overall-note')).toContainText(/(Serious|High) domain sets the overall judgement even while other domains are unanswered/i);
  });
}
