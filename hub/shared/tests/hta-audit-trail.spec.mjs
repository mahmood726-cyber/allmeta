// HTA page: the audit trail (Export tab, audit file, NICE report) must record the runs and every clamped probability.
import { test, expect } from '@playwright/test';

const audit = page => page.evaluate(() => {
  let text = null;
  app.downloadFile = content => { text = content; };
  app.exportAuditLog();
  return JSON.parse(text);
});

test('a clamped probability and the runs are in the audit trail', async ({ page }) => {
  await page.goto('/HTA/index.html');
  await page.waitForFunction(() => window.app && app.engines);
  await page.evaluate(async () => {
    const project = app.createDemoProject();
    const t = Object.values(project.transitions).find(t => t.from === 'stable' && t.to === 'progressed');
    t.probability = 'p_death_progressed * 8'; // 1.2
    await app.loadProject(project);
    await app.runBaseCase();
    await app.runBaseCase();
  });
  const a = await audit(page);
  expect(a.metadata.modelId).toBe('demo_markov_oncology');
  expect(a.summary.clampingEvents).toBe(2); // one per strategy, not doubled by the second run
  expect(a.clampingEvents[0].originalValue).toBeCloseTo(1.2, 10);
  expect(a.clampingEvents[0].clampedValue).toBe(1);
  const messages = a.entries.map(e => e.message);
  expect(messages).toContain('Model initialized');
  expect(messages.filter(m => m === 'Simulation completed').length).toBe(4);
  await expect(page.locator('#audit-clamping')).toHaveText('2');
  expect(await page.evaluate(() => app.generateNICEReport())).toContain('Probability Clamping Events: 2');
});

test('a model without problems has no clamping events, and a new model starts a new trail', async ({ page }) => {
  await page.goto('/HTA/index.html');
  await page.waitForFunction(() => window.app && app.engines);
  await page.evaluate(async () => { await app.loadProject(app.createDemoProject()); await app.runBaseCase(); await app.runPSA(); await app.loadProject(app.createDemoProject()); await app.runBaseCase(); });
  const a = await audit(page);
  expect(a.summary.clampingEvents).toBe(0);
  expect(a.entries.filter(e => e.message === 'Simulation completed').length).toBe(2);
  expect(a.entries.filter(e => e.category === 'psa').length).toBe(0);
});
