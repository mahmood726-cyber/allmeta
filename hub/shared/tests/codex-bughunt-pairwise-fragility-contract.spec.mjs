// Codex bug hunt: PairwisePro's fragility result was produced as {available, fragility_index, interpretation} but read
// as {ok, fi, reason}, and was computed from the TruthCert configuration instead of the pooled result. The first demo
// (binary OR) showed "N/A (non-binary)" in the ledger and a literal "undefined" in the sensitivity panel, and still
// added "Low fragility" +1 to the severity score.
import { test, expect } from '@playwright/test';
const PAGE = '/Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html';
async function open(page, demo) {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Skip Tutorial' }).click();
  await expect(page.locator('#quickStartModal.active')).toHaveCount(0);
  await page.locator('#loadDemoBtn').click();
  await page.locator('#demoPickerModal button', demo ? { hasText: demo } : undefined).first().click();
  await page.locator('#runAnalysisBtn').click();
  await page.waitForFunction(() => AppState.truthcert && AppState.truthcert.verdict && AppState.truthcert.verdict.severity);
  await page.locator('[data-tab="verdict"]').first().click();
}
const read = page => page.evaluate(() => {
  const fr = AppState.truthcert.results.fragilityIndex;
  const sev = AppState.truthcert.verdict.severity;
  return {
    fr, total: sev.total, low: sev.triggers.some(t => t.trigger === 'Low fragility'),
    panel: document.getElementById('fragilityResults').innerText,
    body: document.body.innerText,
  };
});
test('binary demo: fragility is computed from the pooled result and read with one contract', async ({ page }) => {
  await open(page);
  const r = await read(page);
  expect(r.body).not.toContain('undefined');
  expect(r.panel.trim()).not.toBe('');
  if (r.fr.available) {
    expect(Number.isFinite(r.fr.fragility_index)).toBe(true);
    expect(r.panel).toContain('FI = ' + r.fr.fragility_index);
    expect(r.low).toBe(r.fr.fragility_index < 3);
  } else {
    expect(r.low).toBe(false);
    expect(r.panel).toContain(r.fr.reason);
  }
  // "not significant" must not be reported as a computed FI of 0 that then counts as fragile
  const pooledP = await page.evaluate(() => AppState.results.pooled.p_value);
  if (pooledP >= 0.05) { expect(r.fr.available).toBe(false); expect(r.low).toBe(false); }
});
test('non-binary demo: fragility is not applicable, says so, and adds no severity', async ({ page }) => {
  await open(page, /Pre-calculated Effects \(Generic\)/);
  const r = await read(page);
  expect(r.fr.available).toBe(false);
  expect(r.low).toBe(false);
  expect(r.body).not.toContain('undefined');
  expect(r.panel).toMatch(/binary/i);
  const ledger = await page.evaluate(() => (AppState.truthcert.verdict.ledger || []).find(x => x.name === 'Fragility Index'));
  if (ledger) { expect(ledger.weight).toBe(0); expect(ledger.detail).toMatch(/^N\/A/); }
});
