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

test('the advice names the covariates the table calls predictive, not only the one with the largest difference', async ({ page }) => {
  await page.goto('/IPD-Meta-Pro/ipd-meta-pro.html');
  await page.waitForFunction(() => typeof displayPredictiveResults === 'function');
  const show = (bmiSE, ageSE, name = 'age') => page.evaluate(([bmiSE, ageSE, name]) => {
    const cate = (interaction, interactionSE) => ({ median: 60, interaction, interactionSE, lowEffect: { effect: -0.05 }, highEffect: { effect: 0.05 } });
    const by = { bmi: cate(0.12, bmiSE), [name]: cate(0.08, ageSE) };
    displayPredictiveResults({
      covariates: ['bmi', name], sortedCovs: ['bmi', name], bestPredictor: 'bmi', bestCate: by.bmi, cateByCovariate: by, predictions: [],
      validation: { nBenefiters: 10, nNonBenefiters: 10, effectInBenefiters: 0.1, effectInNonBenefiters: 0 }
    });
    const modal = [...document.querySelectorAll('.modal-overlay')].at(-1);
    const boxes = [...modal.querySelectorAll('.alert')].map(b => b.textContent.replace(/\s+/g, ' ').trim());
    const injected = modal.querySelectorAll('img').length;
    modal.remove();
    return { top: boxes[0], advice: boxes.at(-1), injected };
  }, [bmiSE, ageSE, name]);

  // bmi: 0.12 / 0.10, not clear; age: 0.08 / 0.02, clear
  const mixed = await show(0.10, 0.02);
  expect(mixed.advice).toContain('The effect differs by age in these data');
  expect(mixed.advice).toContain('Covariates tried: 2');
  expect(mixed.advice).not.toContain('No covariate');
  expect(mixed.top).not.toContain('Best Predictor of Benefit');
  expect(mixed.top).toContain('This difference is not clear');

  expect((await show(0.02, 0.02)).advice).toContain('The effect differs by bmi, age in these data');

  const none = await show(0.10, 0.10);
  expect(none.advice).toContain('No covariate clearly changes the treatment effect');
  expect(none.top).toContain('This difference is not clear');

  // Covariate names come from the header of the user's file.
  expect((await show(0.02, 0.02, 'age<img src=x>')).injected).toBe(0);
});
