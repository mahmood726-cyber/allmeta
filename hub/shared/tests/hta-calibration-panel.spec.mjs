// HTA Pro calibration panel, demo model. "stable" after 5 cycles is (1 - p - 0.02)^5, so an observed 0.30 needs
// p_progression_drugA = 0.98 - 0.3^(1/5) = 0.193996 (closed form).
import { test, expect } from '@playwright/test';

const TRUE_P = 0.98 - Math.pow(0.3, 1 / 5);
const PARAM = ['p_progression_drugA', '0.01', '0.6'];
const TARGET = ['stable', 'state_proportion', '5', '0.3', '1'];

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('hta_tutorial_seen', 'true'); localStorage.setItem('hta-tutorial-completed', 'true'); });
  await page.goto('/HTA/index.html');
  await page.waitForFunction(() => !!window.advancedUI && !!window.app);
  await page.evaluate(() => window.app.loadDemoModel());
});

async function calibrate(page, params, targets, method = 'nelder-mead') {
  await page.evaluate(({ params, targets, method }) => {
    window.app.navigateToSection('calibration');
    document.getElementById('toast-container').innerHTML = '';
    const fill = (containerId, add, rows, classes) => {
      const box = document.getElementById(containerId);
      box.querySelectorAll('.calibration-param-row, .calibration-target-row').forEach(r => r.remove());
      for (const row of rows) { add(); classes.forEach((c, i) => { box.lastElementChild.querySelector(c).value = row[i]; }); }
    };
    fill('calibration-params-container', window.addCalibrationParam, params, ['.calib-param-name', '.calib-param-lower', '.calib-param-upper']);
    fill('calibration-targets-container', window.addCalibrationTarget, targets,
      ['.calib-target-name', '.calib-target-type', '.calib-target-time', '.calib-target-observed', '.calib-target-weight']);
    document.getElementById('calibration-method').value = method;
  }, { params, targets, method });
  await page.locator('#btn-run-calibration').click();
  const toast = page.locator('#toast-container .toast');
  await expect(toast).toHaveCount(1);
  return { toast: await toast.innerText(), shown: await page.locator('#calibration-results').isVisible(),
    converged: await page.locator('#calib-converged').innerText().catch(() => ''),
    value: await page.evaluate(() => Number(document.querySelector('#calib-param-results-body tr td:nth-child(3)')?.textContent)) };
}

test('HTA calibration: simplex and grid search find the closed-form value', async ({ page }) => {
  const simplex = await calibrate(page, [PARAM], [TARGET]);
  expect(simplex.converged).toBe('Yes');
  expect(Math.abs(simplex.value - TRUE_P)).toBeLessThan(1e-5);
  await expect(page.locator('#calib-note')).toContainText('Drug A');
  await expect(page.locator('#calib-note')).toContainText('10% of each observed value');
  // the grid used five points whatever "Max Iterations" said (0.1575 here) and reported "Converged: Yes"
  const grid = await calibrate(page, [PARAM], [TARGET], 'grid');
  expect(Math.abs(grid.value - TRUE_P)).toBeLessThan(0.59 / 999 / 2 + 1e-6);
  expect(grid.converged).toContain('Not applicable');
});

test('HTA calibration: a parameter that moves no target is refused, not returned as calibrated', async ({ page }) => {
  for (const method of ['nelder-mead', 'mcmc', 'grid']) {
    const r = await calibrate(page, [['p_progression_soc', '0.01', '0.6']], [TARGET], method);
    expect(r.toast).toContain('does not change any target');
    expect(r.shown).toBe(false);
  }
});

test('HTA calibration: unusable rows are reported, and an earlier result does not stay on screen', async ({ page }) => {
  await calibrate(page, [PARAM], [TARGET]);
  const cases = [
    [[PARAM], [TARGET, ['stable', 'state_proportion', '10', '0.9', '0']], 'weight must be above 0'],
    [[PARAM, ['p_death_stable', '', '0.2']], [TARGET], 'lower and an upper bound'],
    [[PARAM], [TARGET, ['dead', 'state_proportion', '5', '', '1']], 'observed value'],
    [[PARAM], [['os', 'survival', '100', '0.3', '1']], 'after the end of the model'],
    [[PARAM], [['stable', 'state_proportion', '2.5', '0.3', '1']], 'not a whole number of model cycles']
  ];
  for (const [params, targets, message] of cases) {
    const r = await calibrate(page, params, targets);
    expect(r.toast).toContain(message);
    expect(r.shown).toBe(false);
  }
});
