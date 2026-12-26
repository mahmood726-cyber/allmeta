// The threshold fallback is Oman's GDP per capita, 7,800 OMR. It was printed as "GBP 7,800/QALY" (or USD ...)
// with a cost-effectiveness verdict for any project without thresholds.
import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('hta_tutorial_seen', 'true');
    localStorage.setItem('hta-tutorial-completed', 'true');
  });
  await page.goto('/HTA/index.html');
  await page.waitForFunction(() => window.app && window.advancedUI);
});

async function run(page, settings) {
  return page.evaluate(async settings => {
    const p = window.app.createDemoProject();
    delete p.settings.wtp_thresholds;
    Object.assign(p.settings, settings);
    window.app.loadProject(p);
    await window.app.runBaseCase();
    const base = document.getElementById('result-icer-quadrant').textContent;
    document.getElementById('psa-iterations').value = '1000';
    await window.app.runPSA();
    return {
      base,
      label: document.getElementById('psa-prob-ce-label').textContent,
      prob: document.getElementById('psa-prob-ce').textContent,
      psa: document.getElementById('psa-icer-quadrant').textContent,
      lines: window.app.charts.cePlane.data.datasets.map(d => d.label)
    };
  }, settings);
}

test('a GBP or USD project without a threshold gets no verdict at the Omani GDP figure', async ({ page }) => {
  for (const currency of ['GBP', 'USD']) {
    const r = await run(page, { currency });
    expect(JSON.stringify(r)).not.toMatch(/7,?800/);
    expect(r.base).not.toMatch(/Intervention (not )?cost-effective/);
    expect(r.base).toMatch(/No verdict.*threshold/);
    expect(r.psa).toMatch(/No verdict.*threshold/);
    expect(r.label).toMatch(/no threshold set/);
    expect(r.prob).toBe('-');
    expect(r.lines).toEqual(['PSA Iterations']);
  }
});

test('an OMR project keeps the Oman fallback, and a stated threshold is used', async ({ page }) => {
  const omr = await run(page, { currency: 'OMR' });
  expect(omr.base).toMatch(/not cost-effective at OMR 7,800\/QALY/);
  const gbp = await run(page, { currency: 'GBP', wtp_thresholds: [20000, 30000] });
  // ICER 14,321 is below 20,000
  expect(gbp.base).toMatch(/Intervention cost-effective at GBP 20,000\/QALY/);
  expect(gbp.prob).toMatch(/%$/);
});

test('a threshold stated as wtp_base is used by the base case as well as by the PSA', async ({ page }) => {
  const r = await run(page, { currency: 'USD', wtp_base: 50000 });
  expect(r.base).toMatch(/Intervention cost-effective at USD 50,000\/QALY/);
  expect(r.psa).toMatch(/Intervention cost-effective at USD 50,000\/QALY/);
});
