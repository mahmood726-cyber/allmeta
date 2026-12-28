import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../../../../Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html', import.meta.url), 'utf8');
const reference = JSON.parse(readFileSync(new URL('../fixtures/pairwise-selected-ci.json', import.meta.url), 'utf8'));
const context = vm.createContext({ AppState: { settings: { hksj: false } } });
for (const name of ['pwSel', 'pwRunSettings', 'pwCIMethodText']) {
  const code = source.match(new RegExp(`function ${name}\\([^]*?\\n\\}`));
  assert.ok(code, `${name} must be loaded from the page`);
  vm.runInContext(code[0], context);
}
function result() {
  const h = reference.fits.adhoc;
  return {
    analysisSettings: { hksj: true }, pooled: { ...reference.fits.z },
    hksj: { ...h, se_hksj: h.se, t_stat: h.statistic, q_hksj: h.q, q_bounded: true },
  };
}

test('finite HKSJ q values retain their stored-reference text and inference', () => {
  const r = result();
  assert.equal(context.pwCIMethodText(r),
    'HKSJ with floor max(1, Q/(k-1)); q = 1; raw q = 0.00903017 (floor applied). Q uses the fitted random-effects weights; t distribution with 1 degrees of freedom');
  const selected = context.pwSel(r);
  for (const key of ['ci_lower', 'ci_upper', 'p_value']) assert.equal(selected[key], reference.fits.adhoc[key]);
  r.hksj.q_hksj = 1.23456789;
  r.hksj.q_raw = 1.23456789;
  r.hksj.q_bounded = false;
  assert.match(context.pwCIMethodText(r), /q = 1\.23457; raw q = 1\.23457 \(floor not needed\)/);
});

for (const field of ['q_hksj', 'q_raw']) {
  test(`${field}: missing or non-finite q is unavailable without losing the selected interval`, () => {
    for (const value of [undefined, NaN, Infinity, -Infinity, null, '1']) {
      const r = result();
      r.hksj[field] = value;
      const text = context.pwCIMethodText(r);
      assert.match(text, field === 'q_hksj' ? /; q = unavailable; raw q = 0\.00903017/ : /; q = 1; raw q = unavailable/);
      assert.doesNotMatch(text, /NaN|Infinity|undefined/);
      assert.equal(context.pwSel(r).ci_lower, reference.fits.adhoc.ci_lower);
    }
  });
}

test('Wald selection ignores absent HKSJ metadata and follows saved settings', () => {
  const r = result();
  r.analysisSettings.hksj = false;
  delete r.hksj;
  context.AppState.settings.hksj = true;
  assert.equal(context.pwCIMethodText(r), 'Wald-type method with normal distribution approximation');
  assert.equal(context.pwRunSettings(r).hksj, false);
  assert.equal(context.pwSel(r).ci_lower, reference.fits.z.ci_lower);
});

test('missing selected HKSJ interval still fails closed', () => {
  const r = result();
  for (const hksj of [undefined, { ...r.hksj, ci_lower: NaN }, { ...r.hksj, ci_upper: Infinity }]) {
    assert.throws(() => context.pwCIMethodText({ ...r, hksj }), /Selected HKSJ inference is unavailable/);
  }
});
