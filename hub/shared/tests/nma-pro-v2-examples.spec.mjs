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
