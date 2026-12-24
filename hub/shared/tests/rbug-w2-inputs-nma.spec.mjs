// R-package bug bench, input-variant round: the nma page, its displays panel and its partial-order panel.
// netmeta register rows: 21 (a CI method chosen for the analysis is not carried into later displays),
// 75 (a partial order of many treatments loses or renames treatments), and the general class of
// results that depend on row order or on characters in treatment names.
import { test, expect } from '@playwright/test';
import { CFG, VARIANTS, renameTreatments, snap, classify, tokens } from './rbug-w2-inputs-lib.mjs';

test('nma: row order and awkward treatment names leave the numbers alone; odd cells are refused by row', async ({ page }) => {
  test.setTimeout(60_000);
  const base = await snap(page, 'nma', null);
  expect(classify(base, await snap(page, 'nma', VARIANTS.reverse)).kind).toBe('same');
  expect(classify(base, await snap(page, 'nma', (t) => renameTreatments(t, CFG.nma.trt))).kind).toBe('same');
  for (const v of ['uminus', 'deccomma', 'nacell', 'pct']) {
    const got = classify(base, await snap(page, 'nma', VARIANTS[v]));
    expect(got.kind, `${v}: ${JSON.stringify(got)}`).toBe('msg');
    expect(got.msg).toMatch(/^Row \d+/);
  }
});

const displays = (page) => page.evaluate(() => {
  const host = document.getElementById('alm-nma-displays') || document.querySelector('[id^=nd-]').closest('section,div');
  return host.innerText;
});
async function computeDisplays(page) {
  await page.click('#btn-run');
  await page.waitForTimeout(500);
  await page.click('#nd-run');
  await page.waitForTimeout(800);
  return displays(page);
}

test('nma displays: the CI method and the direction of benefit are carried in, and old displays are cleared', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/nma/index.html');
  await page.waitForTimeout(300);
  await page.selectOption('#f-example', 'Senn2013');
  await page.waitForTimeout(300);
  await page.selectOption('#f-model', 're');
  await page.selectOption('#f-ci', 'classic');
  const classic = await computeDisplays(page);
  await page.selectOption('#f-ci', 't-dist');
  const tdist = await computeDisplays(page);
  expect(tokens(classic).length).toBeGreaterThan(50);
  expect(tokens(tdist).length).toBe(tokens(classic).length);
  expect(tokens(tdist).join()).not.toBe(tokens(classic).join()); // row 21: intervals follow the chosen method

  await page.selectOption('#f-ci', 'classic');
  await page.selectOption('#f-dir', 'undesirable');
  const undesirable = await computeDisplays(page);
  expect(undesirable).toMatch(/small\.values\s*=\s*"undesirable"/);

  await page.selectOption('#f-ci', 't-dist'); // change an input without computing again
  await page.waitForTimeout(400);
  const stale = await displays(page);
  expect(stale).toMatch(/Inputs changed\. Compute the displays again\./);
  expect(tokens(stale).length).toBeLessThan(tokens(undesirable).length);
});

test('nma partial order: 30 treatments keep their names in either row order; input with no heading is refused', async ({ page }) => {
  await page.goto('/nma/index.html');
  await page.waitForTimeout(300);
  const rows = Array.from({ length: 30 }, (_, i) => `T${i + 1} ${(0.03 * i + 0.05).toFixed(2)} ${(0.95 - 0.03 * ((i * 7) % 30)).toFixed(2)}`);
  const run = async (lines) => {
    await page.fill('#np-data', lines.join('\n'));
    await page.click('#np-run');
    await page.waitForTimeout(600);
    return page.evaluate(() => ({ out: document.getElementById('np-out').innerText, status: document.getElementById('np-status').innerText, shown: document.getElementById('np-out').offsetParent !== null }));
  };
  // Per-treatment summary rows (treatment, level, two counts, directly above, same values as).
  // The relation matrix follows the input order, so only these rows are compared.
  const lineSet = (s) => s.split('\n').map((x) => x.trim().split('\t')).filter((f) => f.length === 6 && /^T\d+$/.test(f[0]))
    .map((f) => f.map((x) => x.split(', ').sort().join(', ')).join('\t')).sort().join('\n');
  const a = await run(['treatment O1 O2', ...rows]);
  const b = await run(['treatment O1 O2', ...rows.slice().reverse()]);
  for (let i = 1; i <= 30; i++) expect(a.out).toMatch(new RegExp(`\\bT${i}\\b`));
  expect(a.out).not.toMatch(/\bNA\b|undefined|NaN/);
  expect(lineSet(a.out).split('\n').length).toBe(30);
  expect(lineSet(b.out)).toBe(lineSet(a.out));
  const c = await run(rows); // no heading line
  expect(c.status + c.out).toMatch(/Not calculated/);
});
