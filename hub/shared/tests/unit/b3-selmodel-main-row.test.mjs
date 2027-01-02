// The main results table's selection-model row (shared/selmodel.js, steps = 0.025) against the
// metafor-validated selection-model panel on the whole limit-ma corpus, and its on-page label.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.window = globalThis;
const Panel = require('../../../../pubbias-tests/selmodel-panel.js');
require('../../../../shared/selmodel.js');
const Main = globalThis.AlmSelModel;
const corpus = JSON.parse(read('limit-ma/validate/corpus/corpus.json'));
const cfg = JSON.parse(read('hub/shared/tests/fixtures/selmodel-panel-reference.json')).provenance.configs.step1;

// delta (the selection weight) is only estimable when studies fall on both sides of the cut-point. With every study
// on one side (one-sided p all below, or all at or above, 0.025) the likelihood either pushes delta to a bound or is
// flat in it, and the two optimisers stop at different values (dat.bartos2023::003: 96.6 against 0.8), so delta is
// compared on the two-sided sets only and the label says so.
const Z975 = 1.959963984540054;
test('main-table selection row agrees with the metafor-validated selmodel engine on every corpus set', () => {
  let n = 0, nDelta = 0, nOneSided = 0, nOneSidedDiffer = 0, nOneSidedSe = 0, worstMu = 0, worstP = 0;
  for (const d of corpus) {
    if (d.te.length < 4) continue;
    const vi = d.se.map((s) => s * s);
    const a = Main.fit(d.te, vi, { steps: [0.025], method: 'REML' }), b = Panel.fit(d.te, vi, cfg);
    if (!isFinite(a.mu) || !isFinite(b.mu)) continue;
    n++;
    // Known difference, to be removed with the repair of shared/selmodel.js (not changed here: open draft #2711 edits
    // it). On dat.chiarito2020 the face delta = 100 holds two maxima; the panel's second pass finds the higher one
    // (tau^2 0.02916, logLik -0.66371, as metafor with 36 starts), the main row still stops at tau^2 = 0 (-0.66496).
    // The main row's value is pinned so that this exception fails as soon as the main row changes.
    if (d.id === 'dat.chiarito2020::001' || d.id === 'dat.chiarito2020::002') {
      assert.ok(a.tau2 < 1e-10 && Math.abs(a.mu - (-0.08526)) < 1e-4, d.id + ': main row no longer at the lower maximum (mu ' + a.mu + ', tau2 ' + a.tau2 + '): remove this exception');
      assert.ok(Math.abs(b.tau2 - 0.02916204) < 1e-6 && Math.abs(b.mu - 0.000481) < 1e-5, d.id + ': panel mu ' + b.mu + ', tau2 ' + b.tau2);
      nOneSided++;   // every study on one side of p = 0.025
      continue;
    }
    worstMu = Math.max(worstMu, Math.abs(a.mu - b.mu));
    // The panel returns delta as objects ({ estimate, se, ... }); the main row returns plain numbers.
    const da = a.delta[1], db = b.delta[1].estimate;
    assert.ok(isFinite(da) && isFinite(db), d.id + ': delta not finite');
    const sig = d.te.filter((y, i) => y / d.se[i] > Z975).length;
    const seDiffers = isFinite(a.se) && isFinite(b.se) && Math.abs(a.se - b.se) > 1e-3;
    if (sig > 0 && sig < d.te.length) {
      nDelta++;
      assert.ok(Math.abs(da - db) < 1e-3, d.id + ': delta ' + da + ' vs ' + db);
      assert.ok(!seDiffers, d.id + ': SE ' + a.se + ' vs ' + b.se);
    } else { nOneSided++; if (Math.abs(da - db) >= 1e-3) nOneSidedDiffer++; if (seDiffers) nOneSidedSe++; }
    assert.ok(Math.abs(a.tau2 - b.tau2) <= 1e-5 * Math.max(1, b.tau2), d.id + ': tau2 ' + a.tau2 + ' vs ' + b.tau2);
    if (isFinite(a.LRTp) && isFinite(b.LRTp)) worstP = Math.max(worstP, Math.abs(a.LRTp - b.LRTp));
  }
  assert.equal(n, 169);
  assert.equal(nDelta, 80, 'delta compared on every set with studies on both sides of p = 0.025');
  assert.equal(nOneSided, 89);
  assert.ok(nOneSidedDiffer > 0, 'delta is not claimed to agree when every study is on one side (it differs in ' + nOneSidedDiffer + ' sets)');
  assert.ok(nOneSidedSe > 0, 'the SE is not claimed to agree on the one-sided sets (it differs in ' + nOneSidedSe + ')');
  assert.ok(worstMu < 1e-3, 'mu ' + worstMu);
  assert.ok(worstP < 1e-4, 'LRT p ' + worstP);
});

test('page label no longer says "not validated against metafor" for the selection row', () => {
  assert.doesNotMatch(read('pubbias-tests/index.html'), /not validated against metafor/);
  assert.doesNotMatch(read('shared/selmodel.js'), /not validated against metafor/);
  assert.match(read('pubbias-tests/index.html'), /agrees with metafor <code>selmodel<\/code>/);
  // delta agreement is claimed only where it was checked
  assert.doesNotMatch(read('pubbias-tests/index.html'), /for &#956;, &#948; and the LRT p \(169 corpus data sets\)/);
  assert.match(read('pubbias-tests/index.html'), /for &#948; when studies fall on both sides of p = 0\.025/);
  assert.doesNotMatch(read('shared/selmodel.js'), /delta2 identical/);
  // the SE differences are in the one-sided sets, where tau2 is not near 0
  assert.doesNotMatch(read('pubbias-tests/index.html'), /can differ when &#964;&#178; is at 0/);
});

test('the at-a-glance panel and its R check say the same about the selection model as the results row', () => {
  for (const f of ['pubbias-tests/bias-dashboard.js', 'pubbias-tests/dashboard-rcheck.js'])
    assert.doesNotMatch(read(f), /not validated against metafor|model experimental|"experimental"|experimental on the page/, f);
});
