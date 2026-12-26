// component-nma: "Interaction between components" panel (netmeta createC(comb.ia) + discomb / netcomb with C.matrix).
// Browser check against the archived R reference (component-nma/validate/interactions-reference.json), downloads,
// edits, refusals and phone width. All reference fits are checked in hub/shared/tests/unit/cnma-interactions.test.mjs.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const root = new URL('../../../', import.meta.url), app = '/component-nma/index.html';
const ref = JSON.parse(readFileSync(new URL('component-nma/validate/interactions-reference.json', root), 'utf8'));
const textOf = (inp) => 'study | treat1 | treat2 | TE | seTE\n' + inp.studlab.map((s, i) => [s, inp.treat1[i], inp.treat2[i], inp.TE[i], inp.seTE[i]].join(' | ')).join('\n');
const norm = (x) => x.split(' * ').map((s) => s.trim().toLowerCase()).sort().join(' * ');

test('panel sits after the multi-arm panel, is not the last child of main and starts empty', async ({ page }) => {
  await page.goto(app);
  const info = await page.evaluate(() => {
    const s = document.getElementById('cia-panel');
    return { prev: s.previousElementSibling.id, last: s.parentElement.lastElementChild === s, pos: getComputedStyle(s).position, noauto: s.hasAttribute('data-alm-noautosave') };
  });
  expect(info).toEqual({ prev: 'cma-panel', last: false, pos: 'static', noauto: true });
  await expect(page.locator('#cia-status')).toHaveText('Not calculated.');
  await expect(page.locator('#cia-out')).toBeHidden();
  await expect(page.locator('#cia-cands')).toContainText('drug+exercise');
});

test('the built-in example fits with the drug+exercise interaction and shows the test of the interaction', async ({ page }) => {
  await page.goto(app);
  await page.click('#cia-run');
  await expect(page.locator('#cia-out')).toBeVisible();
  await expect(page.locator('#cia-comp-body tr')).toHaveCount(4);
  await expect(page.locator('#cia-comp-body')).toContainText('drug * exercise');
  await expect(page.locator('#cia-test')).toContainText('df = 1');
  const s = await page.evaluate(() => AlmCnmaInteractions.last());
  expect(s.cmp.df).toBe(1);
  expect(Math.abs(s.cmp.Q - (s.additive.Q_additive - s.res.Q_additive))).toBeLessThan(1e-12);
});

for (const pick of [{ id: 'sim-abc-multi', n: 1, setting: 'S1' }, { id: 'sim-abcd-multi', n: 2, setting: 'S2' }, { id: 'sim-island', n: 1, setting: 'S1' }]) {
  test(`${pick.id} ${pick.setting}, ${pick.n} interaction(s): the page equals netmeta`, async ({ page }) => {
    const c = ref.cases.find((x) => x.id === pick.id && x.setting === pick.setting && x.interactions.length === pick.n && !x.comps_unident.length && x.added.length === pick.n);
    expect(c).toBeTruthy();
    const net = ref.networks.find((n) => n.id === c.id);
    await page.goto(app);
    await page.fill('#cma-src', textOf(net));
    await page.fill('#cma-inactive', c.inactive || '');
    await page.fill('#level', String(c.level));
    await page.fill('#tau-preset', c.tau_preset === null ? '' : String(c.tau_preset));
    await page.selectOption('#model', 'random');
    await page.fill('#cia-src', c.interactions.join('\n'));
    await page.click('#cia-run');
    await expect(page.locator('#cia-out')).toBeVisible();
    const s = await page.evaluate(() => AlmCnmaInteractions.last().res);
    let worst = 0;
    for (const model of ['common', 'random']) c.comps.forEach((name, i) => {
      const g = s[model].components.find((x) => norm(x.name) === norm(name));
      for (const k of ['est', 'se', 'lower', 'upper']) worst = Math.max(worst, Math.abs(g[k] - c[model].components[k][i]) / Math.max(1, Math.abs(c[model].components[k][i])));
    });
    expect(worst).toBeLessThanOrEqual(1e-9);
    expect(Math.abs(s.Q_additive - c.Q_additive)).toBeLessThanOrEqual(1e-9 * Math.max(1, c.Q_additive));
    await expect(page.locator('#cia-comp-body tr')).toHaveCount(c.comps.length);
  });
}

test('refusals are explained: unknown component, components never combined, and a bad line', async ({ page }) => {
  await page.goto(app);
  await page.fill('#cia-src', 'drug+yoga');
  await page.click('#cia-run');
  await expect(page.locator('#cia-status')).toContainText('"yoga" is not an active component');
  await page.fill('#cia-src', 'drug*exercise');
  await page.click('#cia-run');
  await expect(page.locator('#cia-status')).toContainText('separated by +');
  await page.fill('#cia-src', '');
  await page.click('#cia-run');
  await expect(page.locator('#cia-status')).toContainText('Give at least one interaction');
  await expect(page.locator('#cia-out')).toBeHidden();
});

test('edits withdraw the result; the multi-arm and main panels are unchanged by the interaction fit', async ({ page }) => {
  await page.goto(app);
  await page.click('#cma-run');
  const before = await page.evaluate(() => document.getElementById('cma-comp-body').innerHTML + document.getElementById('comp-body').innerHTML);
  await page.click('#cia-run');
  await expect(page.locator('#cia-out')).toBeVisible();
  expect(await page.evaluate(() => document.getElementById('cma-comp-body').innerHTML + document.getElementById('comp-body').innerHTML)).toBe(before);
  await page.fill('#cia-src', 'drug+education');
  await expect(page.locator('#cia-out')).toBeHidden();
  await expect(page.locator('#cia-csv')).toBeDisabled();
});

test('downloads: CSV marks the interaction rows; R code builds the C matrix with createC', async ({ page }) => {
  await page.goto(app);
  await page.click('#cia-run');
  const [d1] = await Promise.all([page.waitForEvent('download'), page.click('#cia-csv')]);
  expect(d1.suggestedFilename()).toBe('cnma-interactions.csv');
  expect(readFileSync(await d1.path(), 'utf8')).toMatch(/random,interaction,drug \* exercise,/);
  const [d2] = await Promise.all([page.waitForEvent('download'), page.click('#cia-r')]);
  const code = readFileSync(await d2.path(), 'utf8');
  expect(code).toContain('createC(C, comb.ia = "drug+exercise")'); expect(code).toContain('C.matrix = C');
});

test('phone width (390 px): the panel is no wider than the panel above it and does not widen the page (compared with the page loaded without the panel script)', async ({ browser }) => {
  const width = async (withPanel) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } });
    const page = await ctx.newPage();
    if (!withPanel) await page.route('**/cnma-interactions.js', (r) => r.abort());
    await page.goto(app);
    if (withPanel) { await page.click('#cia-run'); await expect(page.locator('#cia-out')).toBeVisible(); }
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    const out = withPanel ? await page.evaluate(() => [...document.querySelectorAll('#cia-panel, #cia-panel > *')].filter((e) => e.getBoundingClientRect().right > document.getElementById('cia-panel').previousElementSibling.getBoundingClientRect().right + 1).map((e) => e.id || e.tagName)) : [];
    await ctx.close();
    return { w, out };
  };
  const base = await width(false), mine = await width(true);
  expect(mine.out).toEqual([]);
  expect(mine.w).toBeLessThanOrEqual(base.w);
});
