// [B4] nma-inconsistency, KNOWN_BUGS B22. Run in three browsers: npx playwright test -c b4.config.mjs b4-nma-inconsistency
// (1) treatment names containing " vs " ("A vs B combo", "B combo vs C"): every node-split comparison is shown once,
//     under its own label, with netmeta's values, in the main table and in the plus panel (graph, model comparison,
//     sensitivity detail, netsplit table);
// (2) the same network in other units (effects and SEs x3e7): DerSimonian-Laird verdicts, z and p are unchanged;
// (3) regression: the same network with plain names at the original units matches netmeta as displayed.
// Reference values: tests/fixtures/b4-nma-inconsistency-reference.R (netmeta 3.6.1).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('../fixtures/b4-nma-inconsistency-reference.json', import.meta.url), 'utf8'));
const BENIGN = /frame-ancestors' is ignored when delivered via/;
// Each test runs the page's full plus panel (FE/DL/PM fits and every leave-one-out refit); a cold WebKit
// start on a loaded machine took 58 s, above the shared config's 45 s, so allow more here.
test.describe.configure({ timeout: 120_000 });
const PLAIN = { 'A': 'A', 'A vs B combo': 'B', 'B combo vs C': 'C', 'C': 'D' };
const text = (s, plain = false) => ref.rows.map(r =>
  [plain ? PLAIN[r.A] : r.A, plain ? PLAIN[r.B] : r.B, r.te * s, r.se * s, r.study].join(',')).join('\n');
const refCase = (scale, model) => ref.cases.find(c => c.scale === scale && c.model === model);
const fmt = (x, d = 3) => x.toFixed(d);
const fmtP = p => p < 0.001 ? '< 0.001' : p.toFixed(3);
// The main table row exactly as the page writes it for a netmeta split.
const expectedRow = (label, s) => [label, `${fmt(s.direct)} (${fmt(s.direct_se)})`, `${fmt(s.indirect)} (${fmt(s.indirect_se)})`,
  `${fmt(s.diff)} (${fmt(s.diff_se)})`, fmt(s.z, 2), fmt(s.p, 3), s.p < 0.05 ? 'inconsistent' : 'consistent'];

async function open(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGE: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  await page.goto('/nma-inconsistency/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => typeof window._almLastInco === 'function' && window._almLastInco() && window.AlmIncoPlus, null, { timeout: 15000 });
  return errors;
}
async function analyse(page, model, data) {
  await page.locator('#f-model').selectOption(model);
  await page.locator('#src').fill(data);
  await page.locator('#btn-run').click();
  await expect(page.locator('#ns-body tr').first()).toBeVisible();
}
const tableRows = (page) => page.locator('#ns-body tr').evaluateAll(trs =>
  trs.map(tr => [...tr.querySelectorAll('td')].map(td => td.textContent.trim())));

for (const model of ['FE', 'DL']) {
  test(`${model}: treatment names containing " vs " give six distinct comparisons with netmeta's values`, async ({ page }) => {
    const errors = await open(page);
    await analyse(page, model, text(1));
    const R = refCase(1, model);
    const rows = await tableRows(page);
    const labels = rows.map(r => r[0]);
    expect(new Set(labels).size, `distinct labels: ${JSON.stringify(labels)}`).toBe(6);
    for (const s of R.splits) {
      const got = rows.filter(r => r[0] === s.label);
      expect(got.length, `one row for ${s.a} versus ${s.b}`).toBe(1);
      expect(got[0]).toEqual(expectedRow(s.label, s));
    }
    // Plus panel: network graph edges, FE/DL/PM comparison rows and the netsplit table, one per comparison.
    await expect(page.locator('#plus-graph g.plus-edge')).toHaveCount(6);
    const edgeLabels = await page.locator('#plus-graph g.plus-edge').evaluateAll(gs => gs.map(g => g.getAttribute('aria-label')));
    for (const s of R.splits) {
      const k = refCase(1, 'FE').splits.find(x => x.label === s.label).k;
      const pFE = refCase(1, 'FE').splits.find(x => x.label === s.label).p;
      expect(edgeLabels, `graph edge for ${s.label}`).toContain(`${s.label}: ${k} stud${k === 1 ? 'y' : 'ies'}; node-split p = ${fmtP(model === 'FE' ? pFE : s.p)}`);
    }
    const cmp = await page.locator('#plus-cmp-body tr th').allTextContents();
    for (const s of R.splits) expect(cmp.filter(x => x === s.label).length, `model comparison row for ${s.label}`).toBe(1);
    await expect(page.locator('#plus-ns-table tbody tr')).toHaveCount(6);
    const nsLabels = await page.locator('#plus-ns-table tbody th').allTextContents();
    expect([...nsLabels].sort()).toEqual(R.splits.map(s => s.label).sort());
    // Sensitivity detail: "p, all studies" must be each comparison's own full-data p.
    await expect(page.locator('#plus-loo-body button.plus-row')).toHaveCount(9, { timeout: 20000 });
    await page.locator('#plus-loo-body button.plus-row').first().click();
    const detail = await page.locator('#plus-detail tbody tr').evaluateAll(trs =>
      trs.map(tr => [tr.querySelector('th').textContent.trim(), tr.querySelector('td:last-child').textContent.trim()]));
    expect(detail.length).toBeGreaterThan(0);
    for (const [label, pAll] of detail) {
      const s = R.splits.find(x => x.label === label);
      expect(s, `detail row ${label} is a netmeta comparison`).toBeTruthy();
      expect(pAll, `full-data p for ${label}`).toBe(fmtP(s.p));
    }
    expect(errors).toEqual([]);
  });
}

test('DL in other units (x3e7): verdicts, z and p are unchanged and tau2 scales by the factor squared', async ({ page }) => {
  const errors = await open(page);
  const read = async (s) => {
    await analyse(page, 'DL', text(s, true));
    const rows = await tableRows(page);
    const dbt = (await page.locator('#dbt p').first().textContent()).replace(/\s+/g, ' ').trim();
    const tau2 = await page.evaluate(() => window._almLastInco().tau2);
    return { rows: rows.map(r => [r[0], r[4], r[5], r[6]]), dbt, tau2 };
  };
  const one = await read(1), far = await read(3e7);
  expect(far.rows).toEqual(one.rows);
  expect(far.dbt).toEqual(one.dbt);
  expect(one.dbt).toContain('no evidence of inconsistency');
  const R = refCase(1, 'DL');
  expect(Math.abs(one.tau2 - R.tau2) / Math.max(1, R.tau2)).toBeLessThanOrEqual(1e-9);
  const t = R.tau2 * 9e14;
  expect(Math.abs(far.tau2 - t) / t, `tau2 at x3e7: page ${far.tau2}, netmeta x1 times 9e14 = ${t}`).toBeLessThanOrEqual(1e-9);
  expect(errors).toEqual([]);
});

test('regression: plain treatment names at the original units match netmeta as displayed (FE)', async ({ page }) => {
  const errors = await open(page);
  await analyse(page, 'FE', text(1, true));
  const R = refCase(1, 'FE');
  const rows = await tableRows(page);
  expect(rows.length).toBe(6);
  for (const s of R.splits) {
    const label = `${PLAIN[s.a]} vs ${PLAIN[s.b]}`;
    expect(rows.find(r => r[0] === label), `row ${label}`).toEqual(expectedRow(label, s));
  }
  const dbt = (await page.locator('#dbt p').first().textContent()).replace(/\s+/g, ' ');
  expect(dbt).toContain(`Q = ${R.global.Q.toFixed(2)}, df = ${R.global.df}, p = ${R.global.p.toFixed(3)}`);
  expect(dbt).toContain('evidence of inconsistency');
  expect(errors).toEqual([]);
});
