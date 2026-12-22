import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The "Several outcomes: partial order of the treatments" panel of the nma page: what a user sees equals netmeta 3.4
// netposet() (nma/validate/netposet-reference.json, produced by netposet-reference.R), results clear when the data
// change, bad input is refused with a reason, and the analysis above is untouched.
const ref = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'nma', 'validate', 'netposet-reference.json'), 'utf8'));
const get = (id) => ref.cases.find((c) => c.id === id);
const text = (c) => 'treatment\t' + c.outcomes.join('\t') + '\n' + c.P.map((r, i) => c.treatments[i] + '\t' + r.map((v) => (v === null ? 'NA' : String(v))).join('\t')).join('\n');
test.beforeEach(async ({ page }) => { await page.goto('/nma/index.html'); });
const run = (page) => page.getByRole('button', { name: 'Order the treatments', exact: true });
const matrix = (page, attr) => page.locator('#np-mbody tr').evaluateAll((rows, a) => rows.map((tr) => [...tr.querySelectorAll('td')].map((td) => Number(td.getAttribute(a)))), attr);
const edges = (page, svg) => page.locator(`#${svg} line[data-from]`).evaluateAll((ls) => ls.map((l) => l.dataset.from + ' > ' + l.dataset.to).sort());

test('keyboard user: the help-page matrix gives netposet\'s relation, counts and Hasse steps', async ({ page }) => {
  const c = get('help: Ribassin-Majed 2017, four outcomes');
  await expect(page.locator('#np-out')).toBeHidden(); await expect(page.locator('#np-csv')).toBeDisabled();
  await run(page).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#np-status')).toHaveText('Calculated for 7 treatments and 4 outcomes.');
  expect(await matrix(page, 'data-m')).toEqual(c.M); expect(await matrix(page, 'data-cover')).toEqual(c.M0);
  for (let i = 0; i < c.n; i++) { const row = page.locator(`#np-body tr[data-treatment="${c.treatments[i]}"]`);
    await expect(row.locator('td[data-key="inferior"]')).toHaveAttribute('data-value', String(c.inferior[i])); await expect(row.locator('td[data-key="superior"]')).toHaveAttribute('data-value', String(c.superior[i])); }
  const want = []; c.M0.forEach((r, i) => r.forEach((v, j) => { if (v === 1) want.push(c.treatments[i] + ' > ' + c.treatments[j]); })); want.sort();
  expect(await edges(page, 'np-hasse')).toEqual(want); expect(await edges(page, 'np-scatter')).toEqual(want);
  await expect(page.locator('#np-hasse g[data-node]')).toHaveCount(7);
  expect(await page.locator('#np-hasse g[data-level="0"]').evaluateAll((g) => g.map((x) => x.dataset.node))).toEqual(['IC-CRT', 'CRT-AC', 'IC-RT-AC']);
  await expect(page.locator('#np-summary')).toHaveText('7 treatments, 4 outcomes. 8 of 21 pairs of treatments can be ordered. Not beaten on every outcome by any other: IC-CRT, CRT-AC, IC-RT-AC.');
  // a node is drawn above every node it is joined to
  const ys = await page.locator('#np-hasse g[data-node]').evaluateAll((g) => Object.fromEntries(g.map((x) => [x.dataset.node, Number(x.querySelector('rect').getAttribute('y'))])));
  for (const e of want) { const [a, b] = e.split(' > '); expect(ys[a]).toBeLessThan(ys[b]); }
  // scatter plot: the values of the two chosen outcomes
  let pts = await page.locator('#np-scatter circle').evaluateAll((cs) => cs.map((x) => [x.dataset.treatment, Number(x.dataset.x), Number(x.dataset.y)]));
  expect(pts).toEqual(c.treatments.map((t, i) => [t, c.P[i][0], c.P[i][1]]));
  await page.locator('#np-x').selectOption({ label: 'LC' }); await page.locator('#np-y').selectOption({ label: 'DC' });
  pts = await page.locator('#np-scatter circle').evaluateAll((cs) => cs.map((x) => [x.dataset.treatment, Number(x.dataset.x), Number(x.dataset.y)]));
  expect(pts).toEqual(c.treatments.map((t, i) => [t, c.P[i][2], c.P[i][3]]));
  // principal components: R's scores up to the sign of a component, component 2 across and 1 up
  await page.locator('#np-x').selectOption('pc'); await expect(page.locator('#np-y')).toBeDisabled();
  pts = await page.locator('#np-scatter circle').evaluateAll((cs) => cs.map((x) => [Number(x.dataset.x), Number(x.dataset.y)]));
  const sg = (k, col) => Math.sign(pts.reduce((a, p, i) => a + p[col] * c['pc.x'][i][k], 0));
  pts.forEach((p, i) => { expect(Math.abs(p[0] - sg(1, 0) * c['pc.x'][i][1])).toBeLessThan(1e-12); expect(Math.abs(p[1] - sg(0, 1) * c['pc.x'][i][0])).toBeLessThan(1e-12); });
  await expect(page.locator('#np-rcode')).toContainText('po <- netposet(P)'); await expect(page.locator('#np-rcode')).toContainText('plot(po, "biplot")');
  await expect(page.locator('#np-hasse')).toHaveAttribute('role', 'img');
});

test('P-scores of five outcomes from netmeta (Linde2015, one missing): same relation as R; no principal components, with the reason', async ({ page }) => {
  const c = get('Linde2015, five outcomes, random effects P-scores');
  await page.locator('#np-data').fill(text(c)); await run(page).click();
  await expect(page.locator('#np-status')).toHaveText('Calculated for 9 treatments and 5 outcomes.');
  expect(await matrix(page, 'data-m')).toEqual(c.M); expect(await matrix(page, 'data-cover')).toEqual(c.M0);
  await expect(page.locator('#np-notes')).toContainText('with a missing value cannot be compared with any other (as in netmeta)');
  await expect(page.locator('#np-notes')).toContainText('No principal components: Principal components need a value for every treatment and outcome.');
  await expect(page.locator('#np-x option[value="pc"]')).toHaveCount(0);
  expect(c.plot).toBe("infinite or missing values in 'x'");                                             // R's biplot of the same matrix stops
});

test('identical treatments are one node and keep their steps (netmeta drops them)', async ({ page }) => {
  const c = get('three identical treatments in the middle');
  await page.locator('#np-data').fill(text(c)); await run(page).click();
  await expect(page.locator('#np-status')).toHaveText('Calculated for 5 treatments and 3 outcomes.');
  expect(await matrix(page, 'data-m')).toEqual(c.M);
  expect(c.M0.flat().filter((v) => v === 1).length).toBe(0);                                            // R: no step at all
  expect(await edges(page, 'np-hasse')).toEqual(['A > B = C = D', 'B = C = D > E']);
  await expect(page.locator('#np-hasse g[data-node]')).toHaveCount(3);
  await expect(page.locator('#np-notes')).toContainText('drawn as one node: B = C = D'); await expect(page.locator('#np-notes')).toContainText('-1 on the diagonal');
  await expect(page.locator('#np-body tr[data-treatment="C"] td[data-key="ties"]')).toHaveText('B, D');
  await expect(page.locator('#np-rcode')).toContainText('B and C and D have the same values on every outcome');
});

test('a changed input clears the result; bad input is refused with a reason; the download holds the order', async ({ page }) => {
  const before = await page.locator('#main > section').first().innerHTML();
  await run(page).click(); await expect(page.locator('#np-out')).toBeVisible();
  await page.locator('#np-data').press('End'); await page.locator('#np-data').pressSequentially(' ');
  await expect(page.locator('#np-status')).toHaveText('Not calculated for the current input.'); await expect(page.locator('#np-out')).toBeHidden(); await expect(page.locator('#np-csv')).toBeDisabled();
  const refuse = async (t, re) => { await page.locator('#np-data').fill(t); await run(page).click(); await expect(page.locator('#np-status')).toHaveText(re); await expect(page.locator('#np-out')).toBeHidden(); await expect(page.locator('#np-csv')).toBeDisabled(); };
  await refuse('t A B\nx 0,1 0,3\nz 0,5 0,2', /^Not calculated: line 2 \("x 0,1 0,3"\) has a comma between digits/);
  await refuse('t A B\nx 15 33\nz 63 70', /if these are percentages, divide them by 100/);
  await refuse('t A B\nx 0.1 -0.3\nz 0.5 0.2', /All values must be between 0 and 1/);
  await refuse('t A\nx 0.1\nz 0.5', /at least two outcomes/);
  await refuse('t A B\nx 0.1 0.2\nx 0.5 0.2', /Two treatments have the same name/);
  await refuse('t A B\nx 0.1 zz\ny 0.5 0.2', /"zz" is not a plain number/);
  await page.getByRole('button', { name: 'Load ranking example', exact: true }).click(); await expect(page.locator('#np-status')).toHaveText('Example loaded. Not calculated.');
  await run(page).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#np-csv').click()]);
  expect(dl.suggestedFilename()).toBe('partial-order.csv');
  const csv = readFileSync(await dl.path(), 'utf8').trim().split('\n');
  expect(csv[0]).toBe('table,treatment,item,value'); expect(csv).toContain('at least as good on every outcome,CRT-AC,CRT,direct step'); expect(csv.filter((l) => l.startsWith('ranking,')).length).toBe(28);
  expect(await page.locator('#main > section').first().innerHTML()).toBe(before);
});

test('phone width: the panel stays inside its section', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 }); const before = await page.evaluate(() => document.documentElement.scrollWidth);
  await run(page).click(); await expect(page.locator('#np-status')).toHaveText('Calculated for 7 treatments and 4 outcomes.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(before + 1);
  const sec = await page.locator('#alm-netposet').boundingBox();
  for (const id of ['#np-hasse', '#np-scatter', '#np-data']) { const b = await page.locator(id).boundingBox(); expect(b.x + b.width).toBeLessThanOrEqual(sec.x + sec.width + 0.5); expect(b.width).toBeGreaterThan(200); }
});
