// IPD-Meta-Pro: the advice under "Patient Selection" must follow from its own test.
import { test, expect } from '@playwright/test';

test('no covariate is recommended for treatment decisions when no interaction is clear', async ({ page }) => {
  await page.goto('/IPD-Meta-Pro/ipd-meta-pro.html');
  await page.waitForFunction(() => typeof displayPredictiveResults === 'function');
  const show = se => page.evaluate(interactionSE => {
    const cate = { median: 60, interaction: 0.10, interactionSE, lowEffect: { effect: -0.05 }, highEffect: { effect: 0.05 } };
    displayPredictiveResults({
      covariates: ['age'], sortedCovs: ['age'], bestPredictor: 'age', bestCate: cate, cateByCovariate: { age: cate }, predictions: [],
      validation: { nBenefiters: 10, nNonBenefiters: 10, effectInBenefiters: 0.1, effectInNonBenefiters: 0 }
    });
    const modal = [...document.querySelectorAll('.modal-overlay')].at(-1);
    const text = modal.textContent.replace(/\s+/g, ' ');
    modal.remove();
    return text;
  }, se);
  const unclear = await show(0.20);
  expect(unclear).not.toContain('key factor in treatment decisions');
  expect(unclear).toContain('No covariate clearly changes the treatment effect');
  expect(await show(0.02)).toContain('needs confirming before it guides treatment');
});
