// proportion-ma: REML and ML tau^2 options (metafor::rma's and meta::metaprop's default is REML). Before this
// change the page offered only PM, DL and FE, so an analysis run in R with the default estimator could not be
// reproduced here.
//
// Reference: hub/shared/tests/fixtures/proportion-reml-ml-reference.json, written by
// hub/shared/tests/r/proportion-reml-ml.R (metafor rma.uni, method = "REML" / "ML") on the twelve P09 cases
// (proportion-rpar-input.json) and all three transforms. The page runs through the same production-script
// harness as the P09 PM/DL/FE parity test, with the same contract and tolerance: 1e-6 absolute on every
// transformed value, pooled field, confidence and prediction limit and per-study value.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { html, loadEngine, replaceOnce, groups, differences, assertParity } from './proportion-rpar-harness.mjs';

const inputBytes = readFileSync(new URL('../fixtures/proportion-rpar-input.json', import.meta.url));
const input = JSON.parse(inputBytes);
const reference = JSON.parse(readFileSync(new URL('../fixtures/proportion-reml-ml-reference.json', import.meta.url), 'utf8'));
const engine = loadEngine();
const refs = new Map(reference.fits.map((r) => [r.id, r]));
const cases = new Map(input.cases.map((c) => [c.id, c]));
const METHODS = ['REML', 'ML'];
const get = (id, tr, method) => refs.get(`${id}|${tr}|${method}`);
const run = (id, tr, method, app = engine) => app.run(cases.get(id).rows, tr, method);

test('REML/ML provenance: R reference from the committed script on the P09 cases; the page offers both', () => {
  assert.deepEqual(reference.provenance.methods, METHODS);
  assert.equal(reference.provenance.input_md5, createHash('md5').update(inputBytes).digest('hex'));
  const script = readFileSync(new URL('../r/proportion-reml-ml.R', import.meta.url));
  assert.equal(reference.provenance.script_md5, createHash('md5').update(script).digest('hex'));
  assert.deepEqual(reference.input.cases, input.cases);
  assert.deepEqual(reference.input.transforms, input.transforms);
  const select = html.match(/<select id="tau-est"[^>]*>([\s\S]*?)<\/select>/);
  const offered = [...select[1].matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]);
  for (const m of METHODS) assert.ok(offered.includes(m), `offers ${m}`);
  assert.equal(refs.size, input.cases.length * input.transforms.length * METHODS.length);
});

for (const ca of input.cases) {
  test(`REML/ML R parity: ${ca.id} / every transform / every field group`, () => {
    for (const tr of input.transforms) for (const method of METHODS) {
      const ref = get(ca.id, tr, method);
      assert.ok(ref, `${ca.id}|${tr}|${method}`);
      const actual = run(ca.id, tr, method);
      for (const group of ca.rows.length < 2 ? ['refusal'] : Object.keys(groups)) {
        if (ca.id === 'large-counts' && tr === 'raw' && group === 'pooled') {
          // The P09 one-ULP Q difference on this case (P09-Q-1) is the same here; every other field is enforced.
          assert.deepEqual(differences(actual, ref, group).filter((f) => f.path !== 'Q'), [], `${ref.id} non-Q pooled fields`);
          continue;
        }
        assertParity(actual, ref, group);
      }
    }
  });
}

test('REML/ML controls: they differ from PM and DL on heterogeneous data and are 0 on identical studies', () => {
  for (const tr of input.transforms) {
    const reml = run('heterogeneous', tr, 'REML').values, ml = run('heterogeneous', tr, 'ML').values;
    const pm = run('heterogeneous', tr, 'PM').values, dl = run('heterogeneous', tr, 'DL').values;
    assert.ok(reml.tau2 > 0 && ml.tau2 > 0);
    assert.ok(ml.tau2 < reml.tau2, 'ML shrinks tau^2 relative to REML');
    for (const other of [pm, dl]) assert.notEqual(reml.tau2, other.tau2, `${tr}: REML is its own estimator`);
    if (tr === 'logit') for (const other of [pm, dl]) assert.ok(Math.abs(reml.tau2 - other.tau2) > 1e-2, 'logit: clearly distinct');
    for (const m of METHODS) assert.equal(run('identical', tr, m).values.tau2, 0);
  }
});

test('REML/ML planted defect: REML routed to PM is caught (with an unmodified control)', () => {
  const ref = get('heterogeneous', 'logit', 'REML');
  assertParity(run('heterogeneous', 'logit', 'REML'), ref, 'pooled');
  const mutated = loadEngine({ page: (c) => replaceOnce(c, 'var pooled = pool(transformed, tauEst);', "var pooled = pool(transformed, tauEst === 'REML' ? 'PM' : tauEst);") });
  assert.throws(() => assertParity(run('heterogeneous', 'logit', 'REML', mutated), ref, 'pooled'), assert.AssertionError);
});
// Codex #853: raw scale, two competing ML maxima. The local search stopped at tau2 = 0.000616502 (log-likelihood 3.42335827);
// the higher one is tau2 = 0.0205466 (3.54370479). Needs the global ML search of #896.
test('ML takes the higher of two likelihood maxima (raw scale 8/14, 60/528, 23223/143357)', () => {
  const v = engine.run([[8, 14], [60, 528], [23223, 143357]], 'raw', 'ML').values;
  assert.ok(Math.abs(v.tau2 - 0.0205466) < 1e-6, `tau2 ${v.tau2}`);
});
// meta 8.5-0: metaprop(c(5,10,20,3,40), c(50,60,70,80,90)) is a GLMM by default (pooled 0.168626); only
// method = "Inverse" is this page's REML fit (0.174492, tau2 1.12577551). The page must not promise the default.
test('REML is not presented as the metaprop default, which is a GLMM for logit proportions', () => {
  const rows = [[5, 50], [10, 60], [20, 70], [3, 80], [40, 90]];
  assert.ok(Math.abs(engine.run(rows, 'logit', 'REML').values.poolP - 0.174491918986001) < 1e-6);
  assert.doesNotMatch(html, /meta::metaprop default/);
  assert.doesNotMatch(html, /re-run here unchanged/);
  assert.match(html, /metaprop\(method = "Inverse"\)/);
});
test('fewer than 2 studies leaves no earlier heterogeneity line or forest plot on screen', () => {
  const guard = html.slice(html.indexOf('if (rows.length < 2) {'), html.indexOf('// transform\n') > 0 ? html.indexOf('// transform\n') : html.indexOf('// transform\r\n'));
  assert.match(guard, /getElementById\('forest'\)\.innerHTML = ''/);
  assert.match(guard, /getElementById\('het'\)\.innerHTML = ''/);
});
