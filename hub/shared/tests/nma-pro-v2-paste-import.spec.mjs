// NMA Pro, "Paste" button: a table copied from Excel must arrive with its counts, whatever usual header style it has.
import { test, expect } from '@playwright/test';

const paste = async (page, rows) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const text = rows.map(r => r.join('\t')).join('\r\n');
  await page.evaluate(t => {
    AppState.studies = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => t } });
    document.getElementById('pasteDataBtn').click();
  }, text);
  await page.waitForTimeout(300);
  return page.evaluate(() => ({
    rows: AppState.studies.map(s => [s.name, s.treatment1, s.events1, s.n1, s.treatment2, s.events2, s.n2]),
    direct: AppState.studies.map(s => [s.name, s.treatment1, s.treatment2, s.yi, s.se]), body: document.body.innerText }));
};
const want = [['s1', 'A', 10, 100, 'B', 15, 110], ['s2', 'A', 12, 150, 'C', 20, 140]];

test('headers "events1" (as in the CSV export) keep their counts', async ({ page }) => {
  const r = await paste(page, [['study', 'treatment1', 'events1', 'n1', 'treatment2', 'events2', 'n2'], ...want]);
  expect(r.rows).toEqual(want);
});

test('"Treatment 1, Treatment 2, Events 1, ..." is read by its headers, not by position', async ({ page }) => {
  const o = r => [r[0], r[1], r[4], r[2], r[3], r[5], r[6]];
  const r = await paste(page, [['Study', 'Treatment 1', 'Treatment 2', 'Events 1', 'N 1', 'Events 2', 'N 2'], ...want.map(o)]);
  expect(r.rows).toEqual(want);
});

test('without a header the first study is kept', async ({ page }) => {
  const r = await paste(page, want);
  expect(r.rows).toEqual(want);
});

test('a row with a missing count is named, and a table without counts is refused', async ({ page }) => {
  const h = ['study', 'treatment1', 'events1', 'n1', 'treatment2', 'events2', 'n2'];
  const r = await paste(page, [h, ...want, ['s3', 'A', 'NA', 90, 'B', 4, 80]]);
  expect(r.rows).toEqual(want);
  expect(r.body).toContain('s3: A vs B');
  const q = await paste(page, [['study', 'treatment1', 'treatment2', 'n1', 'n2'], ['s1', 'A', 'B', 100, 110]]);
  expect(q.rows).toEqual([]);
  expect(q.body).toContain('columns not found');
});

test('effect and standard error columns still work', async ({ page }) => {
  const r = await paste(page, [['studlab', 'treat1', 'treat2', 'TE', 'seTE'], ['s1', 'A', 'B', -0.5, 0.2]]);
  expect(r.direct).toEqual([['s1', 'A', 'B', -0.5, 0.2]]);
});

test('without a header, treatments named "Control" or "T1" are not taken for column names', async ({ page }) => {
  for (const [a, b] of [['Drug', 'Control'], ['T1', 'T2']]) {
    const rows = [['s1', a, 10, 100, b, 15, 110], ['s2', a, 12, 150, b, 20, 140]];
    expect((await paste(page, rows)).rows).toEqual(rows);
  }
  const r = await paste(page, [['s1', 'Drug', 'Control', -0.5, 0.2], ['s2', 'Drug', 'Control', -0.4, 0.3]]);
  expect(r.direct).toEqual([['s1', 'Drug', 'Control', -0.5, 0.2], ['s2', 'Drug', 'Control', -0.4, 0.3]]);
});

test('impossible counts and unreadable effects are left out and named, not changed', async ({ page }) => {
  const h = ['study', 'treatment1', 'events1', 'n1', 'treatment2', 'events2', 'n2'];
  const r = await paste(page, [h, ...want, ['s3', 'A', 120, 100, 'B', 4, 80], ['s4', 'A', 3, 100, 'B', -4, 80]]);
  expect(r.rows).toEqual(want);
  expect(r.body).toContain('Row 4 (s3: A vs B) not used: events1=120, n1=100');
  expect(r.body).toContain('Row 5 (s4: A vs B) not used: events2=-4, n2=80');
  const e = await paste(page, [['studlab', 'treat1', 'treat2', 'TE', 'seTE'], ['s1', 'A', 'B', -0.5, 0.2], ['s2', 'A', 'B', '-0,4', '0,3']]);
  expect(e.direct).toEqual([['s1', 'A', 'B', -0.5, 0.2]]);
  expect(e.body).toContain('Row 3 (s2: A vs B) not used: yi=-0,4, se=0,3');
});
