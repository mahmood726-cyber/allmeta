import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The "Rainforest and thick forest plots" panel of the forest-plot page: what a user sees equals R (metaviz 0.4.0
// viz_rainforest / viz_thickforest; forest-plot/validate/rainforest-reference.json), the plot clears when an input
// changes, bad input is refused with a reason, and the forest plot above is untouched.
const ref = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'forest-plot', 'validate', 'rainforest-reference.json'), 'utf8'));
// The reference leaves out what repeats (see its note): put it back.
{ const byId = new Map(ref.cases.map((c) => [c.id, c])), SHARED = ['x', 'se', 'ID', 'xmin', 'xmax', 'relw', 'ylabels', 'ybreaks', 'xbreaks', 'xlabels', 'xlim', 'ylim', 'diamond.x', 'diamond.y', 'ci.text', 'ci.header', 'tight', 'tick'];
  for (const c of ref.cases) if (c.rows) { const t = byId.get(c.rows); for (const k of SHARED) if (t[k] !== undefined) c[k] = t[k]; }
  for (const c of ref.cases) { if (c.error) continue; const s = ref.sets[c.set];
    if (c.x === undefined) { c.x = s.es; c.se = s.se; }
    if (c.ylabels === undefined) c.ylabels = (c.type === 'summary_only' ? [] : s.labels).concat(c.type === 'study_only' ? [] : ['Summary']); } }
const get = (id) => { const c = ref.cases.find((x) => x.id === id); if (!c) throw new Error('no case ' + id); return c; };
const text = (s) => s.es.map((y, i) => `${s.labels[i]}, ${y}, ${s.se[i]}`).join('\n');
const rel = (a, b) => (a === b ? 0 : Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300));
test.beforeEach(async ({ page }) => { await page.goto('/forest-plot/index.html'); await expect(page.locator('#rf-run')).toBeVisible(); });
const run = (page) => page.getByRole('button', { name: 'Draw plot', exact: true });
const rows = (page, kind) => page.locator(`#rf-body tr[data-kind="${kind}"]`).evaluateAll((trs) => trs.map((tr) => ({ label: tr.querySelector('th').textContent,
  x: Number(tr.querySelector('[data-key="estimate"]').dataset.value), lo: Number(tr.querySelector('[data-key="interval"]').dataset.lo), hi: Number(tr.querySelector('[data-key="interval"]').dataset.hi),
  w: Number(tr.querySelector('[data-key="weight"]').dataset.value) })));

test('keyboard user: a rainforest plot of five studies shows R\'s rows, weights, summary, axis and interval column', async ({ page }) => {
  const c = get('mozart5/rain/standard/FE/u'), s = ref.sets.mozart5;
  await expect(page.locator('#rf-out')).toBeHidden(); await expect(page.locator('#rf-csv')).toBeDisabled(); await expect(page.locator('#rf-svgdl')).toBeDisabled();
  await page.locator('#f-data').fill(text(s)); await run(page).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#rf-status')).toHaveText('Drawn for 5 studies.');
  const got = await rows(page, 'row'); expect(got.length).toBe(5);
  got.forEach((g, i) => { expect(g.label).toBe(s.labels[i]); expect(g.x).toBe(c.x[i]); expect(rel(g.lo, c.xmin[i])).toBeLessThan(1e-13); expect(rel(g.hi, c.xmax[i])).toBeLessThan(1e-13); expect(rel(g.w, c.relw[i])).toBeLessThan(1e-13); });
  const sm = await rows(page, 'summary'); expect(sm.length).toBe(1); expect(sm[0].label).toBe('Summary');
  expect(rel(sm[0].lo, c['diamond.x'][0])).toBeLessThan(1e-12); expect(rel(sm[0].x, c['diamond.x'][1])).toBeLessThan(1e-12); expect(rel(sm[0].hi, c['diamond.x'][2])).toBeLessThan(1e-12);
  // the drawing: one raindrop per study from limit to limit (R's polygon stops just inside), peak 0.45 x relative weight
  const drops = await page.locator('#rf-svg g[data-drop]').evaluateAll((gs) => gs.map((g) => ({ lo: Number(g.dataset.lo), hi: Number(g.dataset.hi), h: Number(g.dataset.h), row: Number(g.dataset.row), strips: g.querySelectorAll('polygon').length })));
  expect(drops.length).toBe(5);
  drops.forEach((d, i) => { const o = c.drops[i]; expect(d.row).toBe(c.ID[i]); expect(rel(d.lo, c.xmin[i])).toBeLessThan(1e-13); expect(rel(d.hi, c.xmax[i])).toBeLessThan(1e-13); expect(o.h).toBeLessThanOrEqual(d.h + 1e-15); expect(rel(d.h, o.h)).toBeLessThan(1e-4); expect(d.strips).toBe(40);   // R's highest polygon point is a grid point next to the peak
    expect(o.lo).toBeGreaterThan(d.lo); expect(o.hi).toBeLessThan(d.hi); expect((o.lo - d.lo) / (d.hi - d.lo)).toBeLessThan(0.006); });
  await expect(page.locator('#rf-svg polygon[data-diamond]')).toHaveCount(1); await expect(page.locator('#rf-svg line[data-tick]')).toHaveCount(5); await expect(page.locator('#rf-svg line[data-line="null"]')).toHaveCount(1);
  expect(await page.locator('#rf-svg text[data-xbreak]').allTextContents()).toEqual(c.xlabels);
  expect(await page.locator('#rf-svg text[data-ylabel]').allTextContents()).toEqual(c.ylabels);
  expect(await page.locator('#rf-svg text[data-ci]').allTextContents()).toEqual(c['ci.text']);
  await page.locator('#alm-rainforest details summary').click();
  await expect(page.locator('#rf-rcode')).toContainText('viz_rainforest(dat, type = "standard", method = "FE", study_labels = labels, confidence_level = 0.95, col = "Blues", annotate_CI = TRUE)');
});

test('thick forest plot with subgroups equals R: bars and row order; a random-effects summary per subgroup equals converged metafor', async ({ page }) => {
  const c = get('mozart5/thick/standard/FE/g'), s = ref.sets.mozart5;
  await page.locator('#f-data').fill(text(s)); await page.locator('#rf-variant').selectOption('thick'); await page.locator('#rf-groups').fill(s.group.join('\n'));
  await run(page).click(); await expect(page.locator('#rf-status')).toHaveText('Drawn for 5 studies in 2 subgroups.');
  const got = await rows(page, 'row'); got.forEach((g, i) => { expect(rel(g.w, c.relw[i])).toBeLessThan(1e-13); });
  const bars = await page.locator('#rf-svg rect[data-bar]').evaluateAll((bs) => bs.map((b) => ({ lo: Number(b.dataset.lo), hi: Number(b.dataset.hi), ymin: Number(b.dataset.ymin), ymax: Number(b.dataset.ymax), fill: b.getAttribute('fill') })));
  expect(bars.length).toBe(5);
  bars.forEach((b, i) => { expect(rel(b.lo, c.xmin[i])).toBeLessThan(1e-13); expect(rel(b.hi, c.xmax[i])).toBeLessThan(1e-13); expect(Math.abs(b.ymin - c.ymin[i])).toBeLessThan(1e-13); expect(Math.abs(b.ymax - c.ymax[i])).toBeLessThan(1e-13); expect(b.fill).toBe(c['bar.fill']); });
  let sm = await rows(page, 'summary'); expect(sm.map((x) => x.label)).toEqual(['Subgroup: a', 'Subgroup: b']);
  sm.forEach((x, j) => { expect(rel(x.lo, c['diamond.x'][j])).toBeLessThan(1e-12); expect(rel(x.x, c['diamond.x'][2 + j])).toBeLessThan(1e-12); expect(rel(x.hi, c['diamond.x'][4 + j])).toBeLessThan(1e-12); });
  expect(await page.locator('#rf-svg text[data-ylabel]').allTextContents()).toEqual(c.ylabels);
  expect(await page.locator('#rf-svg text[data-ci]').allTextContents()).toEqual(c['ci.text']);
  await expect(page.locator('#rf-notes')).toBeHidden();
  const d = get('mozart5/thick/standard/DL/g'); await page.locator('#rf-method').selectOption('DL'); await expect(page.locator('#rf-out')).toBeHidden(); await run(page).click();
  sm = await rows(page, 'summary'); sm.forEach((x, j) => { expect(rel(x.x, d.tight.es[j])).toBeLessThan(1e-9); expect(rel((x.hi - x.lo) / 2, d.tight.se[j] * 1.959963984540054)).toBeLessThan(1e-9); expect(rel(x.x, d['diamond.x'][2 + j])).toBeLessThan(1e-6); });
  (await rows(page, 'row')).forEach((g, i) => { expect(Math.abs(g.w - d.relw[i])).toBeLessThan(1e-6); });
  await expect(page.locator('#rf-notes')).toContainText('iterated to convergence');
});

test('ratios: axis labels and interval column are exponentiated as R does with x_trans_function = exp', async ({ page }) => {
  const c = get('exrehab/rain/standard/DL/g/exp'), s = ref.sets.exrehab;
  await page.locator('#f-data').fill(text(s)); await page.locator('#rf-method').selectOption('DL'); await page.locator('#rf-groups').fill(s.group.join('\n')); await page.locator('#rf-exp').check();
  await run(page).click(); await expect(page.locator('#rf-status')).toHaveText('Drawn for 14 studies in 2 subgroups.');
  expect(await page.locator('#rf-svg text[data-xbreak]').allTextContents()).toEqual(c.xlabels);
  expect(await page.locator('#rf-svg text[data-ci]').allTextContents()).toEqual(c['ci.text']);
  await page.locator('#alm-rainforest details summary').click(); await expect(page.locator('#rf-rcode')).toContainText('x_trans_function = exp');
});

test('the plot clears when anything changes, and bad input is refused with a reason', async ({ page }) => {
  const s = ref.sets.mozart5; await page.locator('#f-data').fill(text(s));
  const status = page.locator('#rf-status'), out = page.locator('#rf-out');
  await run(page).click(); await expect(out).toBeVisible();
  await page.locator('#rf-level').fill('0.9'); await expect(out).toBeHidden(); await expect(status).toHaveText('Not drawn for the current input.'); await expect(page.locator('#rf-csv')).toBeDisabled();
  await run(page).click(); await expect(out).toBeVisible();
  await page.locator('#f-data').fill(text(s) + '\nExtra, 0.2, 0.3'); await expect(out).toBeHidden();
  await run(page).click(); await expect(status).toHaveText('Drawn for 6 studies.');
  await page.locator('#rf-type').selectOption('cumulative'); await expect(out).toBeHidden();
  await page.locator('#rf-level').fill('0,95'); await run(page).click(); await expect(status).toHaveText('Not drawn: write the confidence level with a decimal point, not a comma.'); await expect(out).toBeHidden();
  await page.locator('#rf-level').fill('1'); await run(page).click(); await expect(status).toHaveText('Not drawn: the confidence level must be above 0 and below 1.');
  await page.locator('#rf-level').fill('0.95'); await page.locator('#rf-detail').fill('0'); await run(page).click(); await expect(status).toHaveText('Not drawn: the level of detail must be between 0.1 and 10.');
  await page.locator('#rf-detail').fill('1'); await page.locator('#rf-groups').fill('a\nb'); await run(page).click(); await expect(status).toHaveText('Not drawn: the subgroup box has 2 labels for 6 studies; give one per study, in the same order.');
  await page.locator('#rf-groups').fill('a\na\na\na\na\nb'); await page.locator('#rf-type').selectOption('sensitivity'); await run(page).click();
  await expect(status).toHaveText('Not drawn: leaving one study out needs at least two studies in every subgroup (subgroup b has one).');
  await page.locator('#rf-groups').fill(''); await page.locator('#f-data').fill('A, 0.1, 0.2\nB, x, 0.1'); await run(page).click(); await expect(status).toContainText('Not drawn: correct the studies at the top of the page first');
  await page.locator('#f-data').fill(''); await run(page).click(); await expect(status).toHaveText('Not drawn: enter studies in the box at the top of the page first.'); await expect(out).toBeHidden();
});

test('intervals far from zero: the missing no-effect line is said, and the axis can be extended to it', async ({ page }) => {
  const c = get('far/rain/standard/FE/u'), s = ref.sets.far;
  await page.locator('#f-data').fill(text(s)); await run(page).click();
  await expect(page.locator('#rf-notes')).toContainText('lies outside the axis, as in metaviz'); await expect(page.locator('#rf-svg line[data-line="null"]')).toHaveCount(0);
  expect(await page.locator('#rf-svg text[data-xbreak]').allTextContents()).toEqual(c.xlabels);
  await page.locator('#rf-null').check(); await run(page).click();
  await expect(page.locator('#rf-svg line[data-line="null"]')).toHaveCount(1); await expect(page.locator('#rf-notes')).toContainText('The axis has been extended to the dashed no-effect line');
});

test('downloads: the CSV holds the rows at full precision and the SVG is the plot', async ({ page }) => {
  const c = get('mozart5/rain/cumulative/FE/u'), s = ref.sets.mozart5;
  await page.locator('#f-data').fill(text(s)); await page.locator('#rf-type').selectOption('cumulative'); await run(page).click(); await expect(page.locator('#rf-out')).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#rf-csv').click()]);
  expect(dl.suggestedFilename()).toBe('rainforest-plot-rows.csv');
  const lines = readFileSync(await dl.path(), 'utf8').trim().split('\n');
  expect(lines[0]).toBe('row,kind,subgroup,label,estimate,standard_error,ci_low,ci_high,relative_weight,plot_row,drop_half_height,drop_from,drop_to'); expect(lines.length).toBe(8);
  for (let i = 0; i < 5; i++) { const f = lines[i + 1].split(','); expect(f[1]).toBe('cumulative summary'); expect(rel(Number(f[4]), c.x[i])).toBeLessThan(1e-12); expect(rel(Number(f[5]), c.se[i])).toBeLessThan(1e-12); expect(rel(Number(f[8]), c.relw[i])).toBeLessThan(1e-12); expect(Number(f[9])).toBe(c.ID[i]); }
  expect(lines[6].split(',')[1]).toBe('summary'); expect(lines[7]).toMatch(/^# rainforest plot; display cumulative; pooling FE/);
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.locator('#rf-svgdl').click()]);
  expect(dl2.suggestedFilename()).toBe('rainforest-plot.svg');
  const svg = readFileSync(await dl2.path(), 'utf8'); expect(svg).toMatch(/^<\?xml/); expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"'); expect((svg.match(/data-drop=/g) || []).length).toBe(5);
});

test('narrow screen: the panel does not widen the page, and the forest plot above is not changed by it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const s = ref.sets.mozart5; await page.locator('#f-data').fill(text(s));
  const before = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, plot: document.querySelector('.preview-wrap').innerHTML, stats: document.getElementById('stats-wrap').innerHTML }));
  await page.locator('#rf-groups').fill(s.group.join('\n')); await run(page).click(); await expect(page.locator('#rf-out')).toBeVisible();
  const after = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, plot: document.querySelector('.preview-wrap').innerHTML, stats: document.getElementById('stats-wrap').innerHTML, panel: document.getElementById('alm-rainforest').getBoundingClientRect().right }));
  expect(after.w).toBeLessThanOrEqual(before.w); expect(after.panel).toBeLessThanOrEqual(391); expect(after.plot).toBe(before.plot); expect(after.stats).toBe(before.stats);
});
