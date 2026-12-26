// NMA Pro: what loading an example dataset sets and says.
import { test, expect } from '@playwright/test';

test('examples set the outcome direction, can be undone and are labelled illustrative', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const load = key => page.evaluate(async k => {
    BenchmarkDatasets.loadDataset(k);
    await runAnalysis();
    return {
      best: AppState.ranking[0].treatment,
      direction: document.querySelector('input[name="direction"]:checked').value,
      measure: document.getElementById('effectMeasureSelect').value
    };
  }, key);

  // Abstinence and response are good outcomes: no contact and placebo have the fewest and must not rank first.
  const smoking = await load('smoking');
  expect(smoking.direction).toBe('higher');
  expect(smoking.best).toBe('Group counselling');
  const depression = await load('depression');
  expect(depression.direction).toBe('higher');
  expect(depression.best).not.toBe('Placebo');
  const pain = await load('painkillers');
  expect(pain).toMatchObject({ direction: 'lower', measure: 'SMD' });
  expect(pain.best).not.toBe('Placebo');
  // Deaths after an SMD example
  expect(await load('thrombolytics')).toMatchObject({ direction: 'lower', measure: 'OR' });

  const note = page.locator('#exampleDataNote');
  await expect(note).toContainText('not the published counts');
  const names = await page.evaluate(() => {
    AppState.studies = [{ name: 'My trial', treatment1: 'A', treatment2: 'B', events1: 1, n1: 10, events2: 2, n2: 10 }];
    renderStudyTable();
    const hidden = document.getElementById('exampleDataNote').hidden;
    BenchmarkDatasets.loadDataset('smoking');
    UndoRedo.undo();
    return { hidden, after: AppState.studies.map(s => s.name), list: BenchmarkDatasets.getList().map(d => d.name) };
  });
  expect(names.hidden).toBe(true);
  expect(names.after).toEqual(['My trial']);
  expect(names.list.every(n => n.includes('illustrative'))).toBe(true);
});

test('undoing an example gives back the measure, direction and reference of the own trials', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined' && document.getElementById('studyTableBody'));
  const r = await page.evaluate(() => {
    const state = () => [AppState.studies.length, document.getElementById('effectMeasureSelect').value, document.querySelector('input[name="direction"]:checked').value, document.getElementById('referenceSelect').value, document.getElementById('exampleDataNote').hidden];
    const out = {};
    for (const [key, direction] of [['smoking', 'lower'], ['thrombolytics', 'higher']]) {
      AppState.studies = [1, 2, 3].map(i => ({ name: 'Own ' + i, treatment1: 'X', treatment2: 'Y', yi: -0.2 * i, vi: 0.05 }));
      document.getElementById('effectMeasureSelect').value = 'HR';
      document.querySelector(`input[name="direction"][value="${direction}"]`).checked = true;
      AppState.reference = 'Y'; renderStudyTable();
      const own = state();
      BenchmarkDatasets.loadDataset(key); const example = state();
      UndoRedo.undo(); const undone = state();
      UndoRedo.redo(); const redone = state();
      out[key] = { own, example, undone, redone };
    }
    // an ordinary step still leaves the settings alone
    document.querySelector('input[name="direction"][value="higher"]').checked = true;
    addStudy(); UndoRedo.undo();
    out.plain = state();
    const cell = document.querySelector('#studyTableBody input[data-field="events1"]');
    cell.value = 999; cell.dispatchEvent(new Event('change', { bubbles: true }));
    out.edited = state();
    return out;
  });
  expect(r.smoking.own).toEqual([3, 'HR', 'lower', 'Y', true]);
  expect(r.smoking.example).toEqual([24, 'OR', 'higher', 'No contact', false]);
  expect(r.thrombolytics.example.slice(0, 3)).toEqual([10, 'OR', 'lower']);
  for (const key of ['smoking', 'thrombolytics']) {
    expect(r[key].undone).toEqual(r[key].own);
    expect(r[key].redone).toEqual(r[key].example);
  }
  expect(r.plain).toEqual([10, 'OR', 'higher', '', false]);
  // an edited cell: no longer the unchanged example
  expect(r.edited[4]).toBe(true);
});

test('a data set without a direction keeps the current direction setting', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined' && document.getElementById('studyTableBody'));
  const r = await page.evaluate(async () => {
    const studies = [['s1', 10, 20], ['s2', 12, 25]].map(([name, events1, events2]) => ({ name, treatment1: 'P', events1, n1: 100, treatment2: 'A', events2, n2: 100 }));
    BenchmarkDatasets.datasets.t = { name: 't', description: '', effectMeasure: 'OR', reference: 'P', studies };
    const out = {};
    for (const direction of ['higher', 'lower']) {
      document.querySelector(`input[name="direction"][value="${direction}"]`).checked = true;
      BenchmarkDatasets.loadDataset('t');
      const checked = document.querySelector('input[name="direction"]:checked').value, state = AppState.direction;
      await runAnalysis();
      out[direction] = [checked, state, AppState.studies.length, AppState.ranking[0].treatment];
    }
    return out;
  });
  // A has more events than P
  expect(r).toEqual({ higher: ['higher', 'higher', 2, 'A'], lower: ['lower', 'lower', 2, 'P'] });
});
