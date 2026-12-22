// nma "Threshold analysis" panel in a real browser: thresholds on the page against nmathresh
// (threshold-reference.json), every example, stale results, refusals, CSV, R code, keyboard use,
// and that the page's own analysis is left alone.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const REF = JSON.parse(fs.readFileSync(path.join(here, '..', '..', '..', 'nma', 'validate', 'threshold-reference.json'), 'utf8'));
const SETS = Object.fromEntries(REF.sets.map(s => [s.name, s]));
const open = async (page) => { await page.goto('/nma/index.html'); await page.waitForSelector('#alm-nmathresh #thr-run'); };
const attr = (page, key) => page.locator(`#alm-nmathresh [data-key="${key}"]`).first().getAttribute('data-value');
const num = (v) => (v === 'Infinity' ? Infinity : v === '-Infinity' ? -Infinity : Number(v));
const rv = (x) => (x === 'Inf' ? Infinity : x === '-Inf' ? -Infinity : x);
const close = (a, b, tol = 1e-8) => a === b || Math.abs(a - b) <= tol * Math.max(1e-9, Math.abs(b));
const boxText = (s) => ['studlab; treat1; treat2; TE; seTE'].concat(s.study.map((st, i) => [st, s.t1[i], s.t2[i], s.te[i], s.se[i]].join('; '))).join('\n');
const refTh = (set, tau2, pred) => REF.th.find(c => c.set === set && c.tau2 === tau2 && !c.error && pred(c.opts));
async function checkAgainst(page, c, label) {
  expect(await attr(page, 'kstar'), label).toBe(c.kstar.join('|'));
  // MCID decision defects also occur in the saved package output. Check the
  // rendered bounds against the full decision rule on the shifted fitted effects.
  if (c.opts.mcid > 0 && c.opts.mcidType === 'decision') {
    const r = await page.evaluate(() => window._almNmaThresh());
    const choice = (j, shift) => {
      const d = [0, ...r.fit.meanDk.map((v, i) => v + shift * r.thresh.H[i][j])];
      const directed = d.map(v => r.optMax ? v : -v), best = Math.max(...directed);
      return r.fit.treatments.filter((_, i) => directed[i] >= r.mcid && best - directed[i] <= r.mcid);
    };
    for (const [j, p] of r.points.entries()) for (const side of ['lo', 'hi']) {
      const shift = p[side], next = p[side + 'NewKstar'];
      expect(num(await attr(page, `p.${j}.${side}`)), label).toBe(shift);
      expect(await attr(page, `p.${j}.${side}new`), label).toBe(next ? next.join('|') : '');
      if (Number.isFinite(shift)) {
        expect(choice(j, shift * (1 - 1e-6)), label + ' inside').toEqual(r.kstar);
        expect(choice(j, shift * (1 + 1e-6)), label + ' beyond').toEqual(next);
      } else expect(next).toBeNull();
    }
    return;
  }
  for (let i = 0; i < c.lo.length; i++) {
    for (const [side, r, nw] of [['lo', rv(c.lo[i]), c.loNew[i]], ['hi', rv(c.hi[i]), c.hiNew[i]]]) {
      const js = num(await attr(page, `p.${i}.${side}`));
      if (Math.abs(r) > 1e8 && isFinite(r)) { expect(isFinite(js), `${label} #${i} ${side}`).toBe(false); continue; }   // rounding noise in R
      expect(close(js, r), `${label} #${i} ${side}: page ${js}, R ${r}`).toBe(true);
      expect(await attr(page, `p.${i}.${side}new`), `${label} #${i} ${side} new`).toBe(nw === 'NA' ? '' : nw.split(', ').join('|'));
    }
  }
}

test('default example (glucose-lowering drugs): thresholds equal nma_thresh', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await open(page);
  await expect(page.locator('#thr-out')).toBeHidden();
  await expect(page.locator('#thr-csv')).toBeDisabled();
  await expect(page.locator('#thr-opt')).toHaveValue('min');
  await page.fill('#thr-data', boxText(SETS.Senn2013));
  await page.click('#thr-run');
  const c = refTh('Senn2013', 0, o => !o.optMax && o.trtRank === 1 && o.mcid === 0 && !o.trtSub);
  await expect(page.locator('#thr-table tbody tr')).toHaveCount(c.lo.length);
  await checkAgainst(page, c, 'Senn2013');
  await expect(page.locator('#thr-plot svg')).toHaveCount(1);
  await expect(page.locator('#thr-plot svg circle, #thr-plot svg path')).toHaveCount(c.lo.length);
  // treatment effects against netmeta
  const nm = REF.nm.find(n => n.set === 'Senn2013');
  await page.locator('#thr-out details').first().locator('summary').click();
  for (let i = 0; i < nm.d.length; i++) expect(close(Number(await attr(page, 'd.' + (i + 1))), nm.d[i], 1e-9)).toBe(true);
  expect(errors).toEqual([]);
});

test('other networks: R parity or corrected MCID decision boundaries', async ({ page }) => {
  await open(page);
  const cases = [
    ['smokingcessation', 0, o => o.optMax && o.trtRank === 1 && o.mcid === 0 && !o.trtSub, { opt: 'max' }],
    ['smokingcessation', 0, o => o.optMax && o.trtRank === 2 && o.mcid === 0 && !o.trtSub, { opt: 'max', rank: 2 }],
    ['Franchini2012', 0, o => !o.optMax && o.trtRank === 1 && o.mcid > 0 && o.mcidType === 'change' && !o.trtSub, { opt: 'min', mcidType: 'change' }],
    ['Stowe2010', 0, o => !o.optMax && o.trtRank === 1 && o.mcid > 0 && o.mcidType === 'decision' && !o.trtSub, { opt: 'min', mcidType: 'decision' }],
    ['Linde2015', 't', o => o.optMax && o.trtRank === 1 && o.mcid === 0 && !o.trtSub, { opt: 'max' }],
  ];
  for (const [set, tauSel, pred, ui] of cases) {
    const tau2 = tauSel === 't' ? REF.nm.find(n => n.set === set).tau2 : 0;
    const c = refTh(set, tau2, pred);
    expect(c, set).toBeTruthy();
    await page.fill('#thr-data', boxText(SETS[set]));
    if (ui.mcidType === 'decision') await page.selectOption('#thr-reference', [...new Set([...SETS[set].t1, ...SETS[set].t2])].sort()[0]);
    await page.selectOption('#thr-opt', ui.opt);
    await page.fill('#thr-rank', String(ui.rank || 1));
    await page.fill('#thr-tau2', String(tau2));
    await page.fill('#thr-mcid', String(c.opts.mcid));
    if (ui.mcidType) await page.selectOption('#thr-mcidtype', ui.mcidType);
    await page.click('#thr-run');
    await expect(page.locator('#thr-status')).toHaveText(`Thresholds for ${c.lo.length} study results.`);
    await checkAgainst(page, c, set + ' ' + JSON.stringify(c.opts));
  }
});

test('every example loads, sets the direction and computes', async ({ page }) => {
  await open(page);
  const names = await page.locator('#thr-example option').evaluateAll(os => os.map(o => o.value));
  expect(names).toEqual(['Senn2013', 'smokingcessation', 'Dong2013']);
  const dir = { Senn2013: 'min', smokingcessation: 'max', Dong2013: 'min' };
  for (const n of names) {
    await page.selectOption('#thr-example', n);
    await expect(page.locator('#thr-opt')).toHaveValue(dir[n]);
    await expect(page.locator('#thr-out')).toBeHidden();
    await page.click('#thr-run');
    const c = refTh(n, 0, o => o.optMax === (dir[n] === 'max') && o.trtRank === 1 && o.mcid === 0 && !o.trtSub);
    expect(await attr(page, 'kstar'), n).toBe(c.kstar.join('|'));
    await expect(page.locator('#thr-table tbody tr')).toHaveCount(c.lo.length);
  }
});

test('results are cleared when an input changes', async ({ page }) => {
  await open(page);
  for (const change of [
    () => page.selectOption('#thr-reference', 'A'),
    () => page.selectOption('#thr-opt', 'max'), () => page.fill('#thr-rank', '2'), () => page.fill('#thr-tau2', '0.01'),
    () => page.fill('#thr-mcid', '0.05'), () => page.selectOption('#thr-mcidtype', 'change'), () => page.locator('#thr-data').pressSequentially('\n')]) {
    await page.selectOption('#thr-example', 'smokingcessation');
    await page.fill('#thr-rank', '1'); await page.fill('#thr-tau2', '0'); await page.fill('#thr-mcid', '0');
    await page.click('#thr-run');
    await expect(page.locator('#thr-out')).toBeVisible();
    await change();
    await expect(page.locator('#thr-out')).toBeHidden();
    await expect(page.locator('#thr-csv')).toBeDisabled();
    await expect(page.locator('#thr-status')).toContainText('Inputs changed');
    expect(await page.evaluate(() => window._almNmaThresh())).toBeNull();
  }
});

test('bad lines and impossible requests are refused with a reason; nothing is calculated on partial data', async ({ page }) => {
  await open(page);
  await page.fill('#thr-data', 'study,treat1,treat2,TE,seTE\ns1, B, A, 0.5, 0.2\ns2, C, A, 0,8, 0,25\n');
  await page.click('#thr-run');
  await expect(page.locator('#thr-notice')).toContainText('1 line left out');
  await expect(page.locator('#thr-notice')).toContainText('decimal commas');
  await expect(page.locator('#thr-out')).toBeHidden();
  await page.fill('#thr-data', 'study,treat1,treat2,TE,seTE\ns1, B, A, 0.5, 0.2\ns2, D, C, 0.8, 0.25\n');
  await page.click('#thr-run');
  await expect(page.locator('#thr-notice')).toContainText('not connected');
  await page.fill('#thr-data', 'study,treat1,treat2,TE,seTE\ns1, B, A, 0.5, 0.2\ns1, C, A, 0.8, 0.25\n');
  await page.click('#thr-run');
  await expect(page.locator('#thr-notice')).toContainText('needs all 3 comparisons');
  await page.fill('#thr-data', 'study,treat1,treat2,TE,seTE\ns1, B, A, 0.5, 0.2\ns2, C, A, 0.8, 0.25\n');
  await page.fill('#thr-rank', '5');
  await page.click('#thr-run');
  await expect(page.locator('#thr-notice')).toContainText('rank cannot be above');
  await page.fill('#thr-rank', '2'); await page.fill('#thr-mcid', '0.1');
  await page.selectOption('#thr-reference', 'A');
  await page.click('#thr-run');
  await expect(page.locator('#thr-notice')).toContainText('only the best treatment');
  await page.fill('#thr-rank', '1'); await page.fill('#thr-mcid', '0'); await page.fill('#thr-tau2', '-1');
  await page.click('#thr-run');
  await expect(page.locator('#thr-notice')).toContainText('τ² must be 0 or above');
  await page.fill('#thr-tau2', '0'); await page.fill('#thr-data', '');
  await page.click('#thr-run');
  await expect(page.locator('#thr-notice')).toContainText('Enter a heading line');
  await page.fill('#thr-data', 'study,treat1,treat2,TE,seTE\ns1, B, A, 0.5, 0.2\ns2, C, A, 0.8, 0.25\n');
  await page.locator('#thr-run').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#thr-status')).toHaveText('Thresholds for 2 study results.');
  expect(await attr(page, 'kstar')).toBe('A');   // The threshold panel labels every estimate as treatment 1 minus treatment 2; smallest effect is best.
});

test('MCID control is explicit, survives renaming, and clears stale results', async ({ page }) => {
  await open(page);
  await page.selectOption('#thr-opt', 'max');
  await page.fill('#thr-mcid', '0.2');
  for (const reference of ['Placebo', 'APlacebo', 'A, <control>']) {
    await page.fill('#thr-data', `study;treat1;treat2;TE;seTE\ns1;Drug;${reference};0.5;0.1`);
    await page.click('#thr-run');
    await expect(page.locator('#thr-notice')).toContainText('Select a control / reference');
    await expect(page.locator('#thr-out')).toBeHidden();
    await page.selectOption('#thr-reference', reference);
    await page.click('#thr-run');
    expect(await attr(page, 'kstar')).toBe('Drug');
    expect(await page.evaluate(() => window._almNmaThresh().fit.treatments[0])).toBe(reference);
    await page.selectOption('#thr-reference', 'Drug');
    await expect(page.locator('#thr-out')).toBeHidden();
    await expect(page.locator('#thr-csv')).toBeDisabled();
    await page.selectOption('#thr-reference', '');
  }
});

test('simultaneous crossings render only an actual rank change', async ({ page }) => {
  await open(page);
  await page.fill('#thr-data', 'study,treat1,treat2,TE,seTE\ns1,B,A,2,1\ns2,C,A,1,1\ns3,C,B,-1,1');
  await page.selectOption('#thr-opt', 'max');
  await page.fill('#thr-rank', '2');
  await page.click('#thr-run');
  expect(await attr(page, 'kstar')).toBe('C');
  expect(await attr(page, 'p.0.lo')).toBe('-Infinity');
  expect(await attr(page, 'p.0.lonew')).toBe('');
  await page.fill('#thr-mcid', '0.2');
  await page.selectOption('#thr-mcidtype', 'change');
  await page.click('#thr-run');
  expect(await attr(page, 'p.0.lo')).toBe('-Infinity');
  expect(await attr(page, 'p.0.lonew')).toBe('');
  await page.fill('#thr-mcid', '0');
  await page.fill('#thr-rank', '1');
  await page.click('#thr-run');
  expect(await attr(page, 'p.0.lo')).toBe('-3');
  expect(await attr(page, 'p.0.lonew')).toBe('A');
});

test('CSV and R code carry the analysis', async ({ page }) => {
  await open(page);
  await page.selectOption('#thr-example', 'smokingcessation');
  await page.click('#thr-run');
  const lo0 = await attr(page, 'p.0.lo');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#thr-csv')]);
  expect(dl.suggestedFilename()).toBe('nma-thresholds.csv');
  const csv = fs.readFileSync(await dl.path(), 'utf8').split('\n');
  expect(csv[0].startsWith('study,treatment,baseline,effect,se')).toBe(true);
  expect(csv[1].split(',')[7]).toBe(lo0 === '-Infinity' ? '-Inf' : lo0);
  await page.locator('#thr-out details').nth(1).locator('summary').click();
  const code = await page.locator('#thr-rcode').textContent();
  expect(code).toContain('library(nmathresh)');
  expect(code).toContain('nma_thresh(mean.dk = d, lhood = V, post = post, nmatype = "fixed", X = X, opt.max = TRUE, trt.code = trt)');
  expect(code).toContain('trt <- c("A", "B", "C", "D")');
});

test('the page keeps its own analysis', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await open(page);
  const before = await page.locator('main > section').first().innerHTML();
  await page.click('#thr-run');
  await page.fill('#thr-tau2', '0.02');
  expect(await page.locator('main > section').first().innerHTML()).toBe(before);
  expect(await page.evaluate(() => document.querySelector('main').nextElementSibling === document.getElementById('alm-nmathresh'))).toBe(true);
  expect(await page.locator('#alm-nmathresh').count()).toBe(1);
  expect(errors).toEqual([]);
});

test('phone width: the panel does not make the page wider than it already is', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page);
  const base = await page.evaluate(() => { const s = document.getElementById('alm-nmathresh'); s.style.display = 'none'; const w = document.documentElement.scrollWidth; s.style.display = ''; return w; });
  // nothing of the page's own sticky results panel may lie over this panel's controls
  await page.locator('#thr-run').scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => { const b = document.getElementById('thr-run'), r = b.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && (t === b || b.contains(t)); })).toBe(true);
  await page.click('#thr-run');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(Math.max(390, base));
});

test('axe: no violations in the panel', async ({ page }) => {
  let AxeBuilder;
  try { AxeBuilder = (await import('@axe-core/playwright')).default; } catch (e) { test.skip(true, 'axe-core is not installed here'); }
  await open(page);
  await page.click('#thr-run');
  const r = await new AxeBuilder({ page }).include('#alm-nmathresh').analyze();
  expect(r.violations.map(v => v.id + ': ' + v.nodes.length)).toEqual([]);
});


test('MCID R comparison explicitly discloses the threshold limitation', async ({ page }) => {
  await open(page);
  await page.selectOption('#thr-example', 'Senn2013');
  await page.selectOption('#thr-reference', 'acar');
  await page.selectOption('#thr-opt', 'max');
  await page.fill('#thr-mcid', '0.5');
  await page.click('#thr-run');
  await page.locator('#thr-out details').nth(1).locator('summary').click();
  await expect(page.locator('#thr-out details').nth(1)).toContainText('thresholds may differ');
  await expect(page.locator('#thr-rcode')).toContainText('# LIMITATION: MCID decision: nma_thresh() does not reproduce');
  await expect(page.locator('#thr-rcode')).toContainText('warning("MCID decision:');
});
