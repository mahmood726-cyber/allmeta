import { test, expect } from '@playwright/test';

// Requirement (Pairwise AI, Freeman-Tukey proportions; review of #906): a study is back-transformed at its own n,
// a value pooled from some of the studies at the harmonic mean n of those studies (here the leave-one-out rows),
// and the R export shows the proportion, not the analysis-scale value. Three studies of 10% (1/10, 100/1000,
// 30/300): R 4.6.0 / metafor 5.2.1, r <- rma(measure="PFT", xi=c(1,100,30), ni=c(10,1000,300)); l <- leave1out(r);
// transf.ipft.hm(<l row i>, targs=list(ni=ni[-i])) = 0.099749 (0.083967, 0.116713), 0.083162 (0.051077, 0.120682),
// 0.081894 (0.063542, 0.101919); transf.ipft(r$yi, ni) = 0.1 each. At the n of all three studies (28.8) the
// leave-one-out rows were 12.1%, 8.7% and 8.8%, and the range read 8.7% to 12.1%.
// A subgroup at the harmonic mean n of its studies: R, rma(measure="PFT", xi=c(1,100), ni=c(10,1000)) ->
// transf.ipft.hm(.., targs=list(ni=c(10,1000))) = 0.081894 (0.063542, 0.101919); xi=c(30,3), ni=c(300,30) ->
// 0.095210 (0.064459, 0.130689). At the n of all four studies: 8.8% and 8.9%.
const PAGES = ['TruthCert-PairwisePro-v1.0-bundle.html', 'TruthCert-PairwisePro-v1.0-fast.html', 'TruthCert-PairwisePro-v1.0-dist.html',
  'pairwise-pro-v2_2_evalue (5).html', 'TruthCert-PairwisePro-v1.0-optimized.html', 'e156-submission/assets/Main screen.html'];

for (const f of PAGES) {
  test(`Freeman-Tukey studies and leave-one-out rows at their own n: ${f}`, async ({ page }) => {
    test.setTimeout(150000);
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('dialog', d => d.dismiss());
    await page.addInitScript(() => localStorage.setItem('truthcert_visited', 'true'));
    await page.goto('/Pairwiseai/' + f, { waitUntil: 'load' });
    await page.waitForFunction(() => typeof loadDemoDataset === 'function' && typeof runAnalysis === 'function');
    const got = await page.evaluate(async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      DEMO_DATASETS.__T = { name: 't', dataType: 'proportion', category: 'proportion', measure: 'PFT',
        studies: [[1, 10], [100, 1000], [30, 300]].map(([events, n], i) => ({ name: `S${i + 1} ${2000 + i}`, events, n })) };
      loadDemoDataset('__T'); AppState.settings.effectMeasure = 'PFT'; await wait(400);
      const prev = AppState.results; runAnalysis();
      for (let i = 0; i < 300 && (!AppState.results || AppState.results === prev); i++) await wait(100);
      await wait(800);
      if (typeof runFullAnalysis === 'function') try { runFullAnalysis(); await wait(2000); } catch (e) {}
      const text = {};
      for (const t of ['analysis', 'bias', 'code']) {
        const b = document.querySelector(`[data-tab="${t}"]`); if (b) { b.click(); await wait(600); }
        text[t] = (document.getElementById('panel-' + t) || {}).innerText || '';
      }
      return text;
    });
    for (const s of ['S1 2000', 'S2 2001', 'S3 2002']) expect(got.analysis).toMatch(new RegExp(`${s}\\s+10\\.0%`));
    expect(got.bias).toMatch(/S1 2000\s+10\.0%\s+8\.4%\s*.\s*11\.7%/);
    expect(got.bias).toMatch(/S2 2001\s+8\.3%\s+5\.1%\s*.\s*12\.1%/);
    expect(got.bias).toMatch(/S3 2002\s+8\.2%\s+6\.4%\s*.\s*10\.2%/);
    expect(got.bias).toMatch(/each study removed:\s*8\.2%\s*.\s*10\.0%/);
    // the R export: the proportion at the harmonic mean n, each study at its own n. (Main screen.html's Code tab is
    // a short script on the analysis scale, from a later updateCodePanel; it back-transforms nothing.)
    if (f.includes('Main screen')) return expect(errors).toEqual([]);
    expect(got.code).toContain('bt <- function(x)');
    expect(got.code).toMatch(/transf\.ipft\.hm\(x \/ 2, targs = list\(ni = ni\)\)/);
    expect(got.code).not.toMatch(/\bidentity\(coef\(res\)\)|round\(exp\(coef\(res\)\)/);
    expect(errors).toEqual([]);
  });
}

for (const f of ['TruthCert-PairwisePro-v1.0-bundle.html', 'TruthCert-PairwisePro-v1.0-fast.html', 'pairwise-pro-v2_2_evalue (5).html']) {
  test(`Freeman-Tukey subgroups at the n of their own studies: ${f}`, async ({ page }) => {
    test.setTimeout(150000);
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('dialog', d => d.dismiss());
    await page.addInitScript(() => localStorage.setItem('truthcert_visited', 'true'));
    await page.goto('/Pairwiseai/' + f, { waitUntil: 'load' });
    await page.waitForFunction(() => typeof loadDemoDataset === 'function' && typeof runAnalysis === 'function');
    const text = await page.evaluate(async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      DEMO_DATASETS.__G = { name: 'g', dataType: 'proportion', category: 'proportion', measure: 'PFT',
        studies: [[1, 10, 'G1'], [100, 1000, 'G1'], [30, 300, 'G2'], [3, 30, 'G2']].map(([events, n, subgroup], i) => ({ name: `S${i + 1} ${2000 + i}`, events, n, subgroup })) };
      loadDemoDataset('__G'); AppState.settings.effectMeasure = 'PFT'; await wait(400);
      const prev = AppState.results; runAnalysis();
      for (let i = 0; i < 300 && (!AppState.results || AppState.results === prev); i++) await wait(100);
      await wait(800);
      if (typeof runFullAnalysis === 'function') try { runFullAnalysis(); await wait(2000); } catch (e) {}
      const out = [];
      for (const t of ['analysis', 'heterogeneity', 'bias']) {
        const b = document.querySelector(`[data-tab="${t}"]`); if (b) { b.click(); await wait(600); }
        out.push((document.getElementById('panel-' + t) || {}).innerText || '');
      }
      return out.join('\n');
    });
    expect(text).toMatch(/G1\s+2\s+8\.2%\s+6\.4%\s*.\s*10\.2%/);
    expect(text).toMatch(/G2\s+2\s+9\.5%\s+6\.4%\s*.\s*13\.1%/);
    expect(errors).toEqual([]);
  });
}
