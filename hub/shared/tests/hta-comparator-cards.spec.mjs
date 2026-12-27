// Base Case cards: one strategy was shown twice, as Intervention and as Comparator; a project without strategies gave
// "GBP 0" and "0.000" with "Simulation complete"; with two strategies marked as comparator the ICER was for the
// opposite comparison to the cards.
import { test, expect } from '@playwright/test';

test('the cards show the comparison that was made, and nothing that was not run', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('hta_tutorial_seen', 'true');
    localStorage.setItem('hta-tutorial-completed', 'true');
  });
  await page.goto('/HTA/index.html');
  await page.waitForFunction(() => window.app && window.advancedUI);
  const run = kind => page.evaluate(async kind => {
    const p = window.app.createDemoProject();
    const [first] = Object.keys(p.strategies);
    if (kind === 'none') p.strategies = {};
    if (kind === 'one') p.strategies = { [first]: p.strategies[first] };
    if (kind === 'unmarked') Object.values(p.strategies).forEach(s => { delete s.is_comparator; });
    if (kind === 'both') Object.values(p.strategies).forEach(s => { s.is_comparator = true; });
    window.app.loadProject(p);
    await window.app.runBaseCase();
    const t = id => document.getElementById(id).textContent;
    return [t('result-costs-int'), t('result-costs-comp'), t('result-qalys-int'), t('result-qalys-comp'), t('result-icer'), t('result-icer-quadrant')];
  }, kind);

  const demo = await run('demo');
  expect(demo.slice(0, 5)).toEqual(['GBP 55,413', 'GBP 39,547', '6.316', '5.208', 'GBP 14,321']);

  const one = await run('one');
  expect(one.slice(0, 5)).toEqual(['GBP 55,413', '-', '6.316', '-', '-']);
  expect(one[5]).toMatch(/one strategy/);

  expect((await run('none')).slice(0, 5)).toEqual(['-', '-', '-', '-', '-']);
  expect((await run('unmarked'))[5]).toMatch(/no strategy is marked as the comparator/);

  // both marked: the engine compares the second with the first (less costly, less effective), so do the cards
  const both = await run('both');
  expect(both.slice(0, 5)).toEqual(['GBP 39,547', 'GBP 55,413', '5.208', '6.316', 'GBP 14,321']);
  expect(both[5]).toMatch(/^SW quadrant/);
});
