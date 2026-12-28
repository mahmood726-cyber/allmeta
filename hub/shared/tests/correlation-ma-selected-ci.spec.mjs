import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Supplied metadat_molloy2014 rows, cross-checked against the existing independent
// metafor archive below (labels differ; r and n match in the same order).
const rows = readFileSync(new URL('fixtures/correlation-molloy2014.txt', import.meta.url), 'utf8');
const corpus = JSON.parse(readFileSync(new URL('../../../correlation-ma/validate/plus-corpus/reference-plus.json', import.meta.url), 'utf8'));
const reference = corpus.inputs.find(x => x.id === 'dat.molloy2014::ri::ni');
const interval = c => `[${c.r_lo.toFixed(3)}, ${c.r_hi.toFixed(3)}]`;
const choose = (page, ci) => page.locator(`input[name=alm-plus-test][value=${ci}]`).check();
async function open(page) {
  await page.goto('/correlation-ma/index.html');
  await page.waitForFunction(() => window._almCorrPlus?.());
  await page.locator('#f-data').fill(rows);
  await page.locator('#f-method').selectOption('REML');
}
async function download(page, button) {
  const [d] = await Promise.all([page.waitForEvent('download'), button.click()]);
  return readFileSync(await d.path(), 'utf8');
}

for (const ci of ['knha', 'adhoc', 'z']) {
  test(`selected ${ci} interval reaches headline, forest, every export and methods`, async ({ page }) => {
    test.setTimeout(90_000);
    await open(page);
    const before = await page.evaluate(() => ({ main: _almLastCorrMA(), cells: _almCorrPlus().cells }));
    expect(before.main.studies.map(({ r, n }) => [r, n])).toEqual(reference.studies.map(({ r, n }) => [r, n]));
    // Start away from Wald even for the z case, so both directions are exercised.
    await choose(page, 'knha');
    await choose(page, ci);
    const current = reference.sensitivity.find(c => c.method === 'REML' && c.test === ci);
    const state = await page.evaluate(() => ({ main: _almLastCorrMA(), cells: _almCorrPlus().cells }));
    expect(state.cells).toEqual(before.cells); // sensitivity calculation is unchanged
    expect(state.main.r).toBe(before.main.r);
    await expect.soft(page.locator('#headline')).toContainText(`pooled r = ${current.r.toFixed(3)} ${interval(current)}`);
    await expect.soft(page.locator('#alm-plus-sens tr[aria-current=true]')).toContainText(interval(current));
    await expect.soft(page.locator('#res-body .pooled-row')).toContainText(interval(current));
    await expect.soft(page.locator('#forest-host svg')).toHaveAttribute('aria-label', new RegExp(interval(current).replace(/[\[\].]/g, '\\$&')));
    const points = await page.locator('#forest-host svg polygon').getAttribute('points');
    const plot = await page.locator('#forest-host svg').evaluate(svg => ({
      left: +[...svg.querySelectorAll('text')].find(t => t.textContent === '-1').getAttribute('x'),
      right: +[...svg.querySelectorAll('text')].find(t => t.textContent === '1').getAttribute('x'),
    }));
    const diamond = points.split(' ').map(p => +p.split(',')[0]);
    for (const [i, value] of [[0, current.r_lo], [2, current.r_hi]])
      expect.soft((diamond[i] - plot.left) / (plot.right - plot.left) * 2 - 1).toBeCloseTo(value, 6);
    const bar = page.locator('#alm-export-mount');
    const json = JSON.parse(await download(page, bar.locator('[data-action=json]')));
    expect.soft(json.test).toBe(ci);
    for (const key of ['r', 'r_lo', 'r_hi', 'se_z', 'r_pi_lo', 'r_pi_hi'])
      expect.soft(json[key], key).toBeCloseTo(current[key], 6);
    for (const action of ['csv', 'md', 'report-md', 'report-txt']) {
      const text = await download(page, bar.locator(`[data-action=${action}]`));
      for (const key of ['r_lo', 'r_hi']) expect.soft(text, action + '/' + key).toContain(String(json[key]));
      if (action.startsWith('report')) expect.soft(text).toContain(ci === 'z' ? 'Wald' : 'HKSJ');
    }
    await expect.soft(page.locator('#alm-plus-methods')).toContainText(ci === 'z' ? 'Wald' : 'HKSJ');
    const script = await download(page, page.locator('#alm-plus-r'));
    expect(script).toContain(`method = "REML", test = "${ci}"`);
  });
}

test('CI choice survives data/estimator changes and refuses FE/HKSJ without exporting Wald', async ({ page }) => {
  await open(page);
  await choose(page, 'knha');
  await page.locator('#f-data').fill(rows.trim() + '\n');
  await page.locator('#f-method').selectOption('DL');
  const ref = reference.sensitivity.find(c => c.method === 'DL' && c.test === 'knha');
  await expect(page.locator('#headline')).toContainText(interval(ref));
  await page.locator('#f-method').selectOption('FE');
  await expect(page.locator('#headline')).toContainText('not applicable');
  const out = JSON.parse(await download(page, page.locator('#alm-export-mount [data-action=json]')));
  expect(out).toMatchObject({ method: 'FE', test: 'knha', applicable: false });
  expect(out.r_lo ?? null).toBeNull();
  expect(out.r_hi ?? null).toBeNull();
  await expect(page.locator('#forest-host svg polygon')).toHaveCount(0);
  await expect(page.locator('#alm-plus-sens tr[aria-current=true]')).toContainText('not applicable');
  await choose(page, 'z');
  await expect(page.locator('#headline')).toContainText('pooled r');
  await page.locator('#f-method').selectOption('REML');
  await choose(page, 'knha');
  await expect(page.locator('#headline')).toContainText(interval(reference.sensitivity.find(c => c.method === 'REML' && c.test === 'knha')));
});

test('the main analysis applies the ad-hoc floor when q is below one', async ({ page }) => {
  const ref = corpus.inputs.find(x => x.id === 'plus-probe::homogeneous-q-lt-1');
  await open(page);
  await page.locator('#f-data').fill(ref.studies.map(s => `${s.label}, ${s.r}, ${s.n}`).join('\n'));
  const bounds = [];
  for (const ci of ['knha', 'adhoc']) {
    await choose(page, ci);
    const expected = ref.sensitivity.find(c => c.method === 'REML' && c.test === ci);
    const actual = await page.evaluate(() => _almLastCorrMA());
    expect(actual.r_lo).toBeCloseTo(expected.r_lo, 6);
    expect(actual.r_hi).toBeCloseTo(expected.r_hi, 6);
    await expect(page.locator('#headline')).toContainText(interval(expected));
    bounds.push(actual);
  }
  expect(bounds[1].r_hi - bounds[1].r_lo).toBeGreaterThan(bounds[0].r_hi - bounds[0].r_lo);
  expect(bounds[1].r).toBe(bounds[0].r);
});

test('validation preserves the selected analysis and builds its matching R script offline', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  await choose(page, 'knha');
  const before = await page.evaluate(() => _almLastCorrMA());
  const live = await page.evaluate(() => {
    const adapter = AlmCorrValidationAdapter.live;
    const state = adapter.currentState();
    return { state, script: adapter.buildScript(state) };
  });
  expect(live.state.test).toBe('knha');
  expect(live.script).toContain("test='knha'");
  const result = await page.evaluate(async () => {
    const r = await AlmCorrValidation.runCorpus();
    return { checks: r.checks, passed: r.passed, failed: r.failed };
  });
  expect(result.failed).toEqual([]);
  expect(result.passed).toBe(result.checks);
  expect(await page.evaluate(() => _almLastCorrMA())).toEqual(before);
  await expect(page.locator('input[name=alm-plus-test][value=knha]')).toBeChecked();
  await expect(page.locator('#headline')).toContainText(interval(before));
});
