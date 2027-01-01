// New differentiator (from registry-ipd): registry-native pseudo-IPD —
// reconstruct survival IPD from CT.gov/AACT tables, no figure, tiered + fail-closed.
import { test, expect } from "@playwright/test";

test('QP reports table and total constraints, including conflicts', async ({ page }) => {
  await page.goto('/registry-survival/index.html');
  await expect(page.locator('script[src="../shared/survival-reconstruction.js"]')).toHaveCount(1);
  const trial = { nct_id:'SYNTHETIC-QP-CONSTRAINT-TEST', arms:[{
    arm_id:'a', N:100, follow_up_max:6, total_events:47,
    km_points:[0,1,2,3,4,5,6].map(t=>({t,S:1-.1*t})),
    nar_points:[{t:0,n:100},{t:2.3,n:70},{t:2.4,n:60},{t:6,n:20}]
  }] };
  for (const total of [47,90,0]) {
    trial.arms[0].total_events=total;
    await page.locator('#f-trial').fill(JSON.stringify(trial));
    const r=await page.evaluate(()=>window.__almRegistryIpd.run());
    expect(r.arms[0].constraints.nar.met).toBe(true);
    expect(r.arms[0].constraints.curve.max_deviation).toBeLessThanOrEqual(.01+1e-12);
    expect(r.arms[0].constraints.unmet).toEqual(total===47?[]:['total_events']);
    expect(r.arms[0].constraints.total_events.difference).toBe(r.arms[0].ipd.reduce((s,x)=>s+x.status,0)-total);
    await expect(page.locator('#verdict-box')).toContainText(total===47?'All three constraints met':'Constraint not met: total_events');
    await expect(page.locator('#verdict-box')).toContainText('difference (rebuilt minus posted)');
    await expect(page.locator('#verdict-box')).not.toContainText('The number at risk was not used');
  }
});

test("registry-native survival reconstructs tiers and fails closed at Tier C", async ({ page }) => {
  await page.goto("/registry-survival/index.html");
  const ready = await page.evaluate(() => ({
    eng: !!(window.RIPD && window.RIPD.reconstruct),
    ex: !!(window.RIPD_EXAMPLES && window.RIPD_EXAMPLES.tierA),
  }));
  expect(ready).toEqual({ eng: true, ex: true });

  // Tier A → exportable pseudo-IPD + a reconstructed KM curve
  await page.click("#btn-ex-a");
  const a = await page.evaluate(() => window.__almRegistryIpd.run());
  expect(a.tier).toBe("A");
  expect(a.exportable).toBe(true);
  expect(a.arms.length).toBeGreaterThanOrEqual(2);
  await expect(page.locator("#verdict-box")).toContainText("Tier A");
  await expect(page.locator("#km svg").first()).toBeVisible();
  // survival summary (RMST + median + RMST difference) from the pseudo-IPD
  await expect(page.locator("#surv-summary")).toContainText(/RMST/);
  await expect(page.locator("#surv-summary")).toContainText(/RMST difference/);

  // Tier C → refused, fail-closed (no fabricated IPD)
  await page.click("#btn-ex-c");
  const c = await page.evaluate(() => window.__almRegistryIpd.run());
  expect(c.tier).toBe("C");
  expect(c.exportable).toBe(false);
  await expect(page.locator("#verdict-box")).toContainText(/Refused|insufficient/i);

  // Competing-risks mode → Aalen-Johansen CIF panel, naive 1−KM over-estimates
  await page.click("#btn-ex-cr");
  const cr = await page.evaluate(() => window.__almRegistryIpd.run());
  expect(cr.competing_risks).toBe(true);
  expect(cr.arms[0].cif.length).toBeGreaterThan(0);
  await expect(page.locator("#cif-panel")).toBeVisible();
  await expect(page.locator("#cif")).toContainText("Aalen-Johansen");
  await expect(page.locator("#cif svg").first()).toBeVisible();
});
