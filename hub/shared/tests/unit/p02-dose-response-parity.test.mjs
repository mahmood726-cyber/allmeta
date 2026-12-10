import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const fixture = JSON.parse(readFileSync(new URL('../fixtures/p02-dose-response-reference.json', import.meta.url), 'utf8'));
const context = vm.createContext({});
for (const file of ['ma-core.js', 'dose-response.js']) {
  vm.runInContext(readFileSync(new URL(`../../../../shared/${file}`, import.meta.url), 'utf8'), context, { filename: file });
}
const tolerance = 1e-6; // Absolute, including iterative fits. Never enlarged after observing results.
// Differences from R that are understood. Only the named fields are exempt, each up to its own limit; every other field
// of the same case must still match at 1e-6 (Codex #351: whole-case TODOs hid new regressions).
// dosresmeta's iterative Greenland-Longnecker reconstruction carries the residual 1e-6.
const knownFields = new Map([
  ['pool-k2-FE', { ciLo: 2e-6 }],
]);
// Cases the app treats differently on purpose: what it must do instead, pinned.
const policy = new Map([
  ['k1-2stage-fixed', { ok: false, error: 'at least 2 studies are needed (1 usable)' }],
  ['k1-1stage-fixed', { ok: false, error: 'at least 2 studies are needed (1 usable)' }],
  // a study with a zero count is excluded; R refuses the whole input (GL) or keeps the study (Hamling)
  ['zero-cell-gl', { ok: true, coef: [0.02426286417440177], vcov: [[0.0009655094353389818]], qtest: { Q: [2.1140055807733464], df: [1] } }],
  ['zero-cell-h', { ok: true, coef: [0.02269200444058492], vcov: [[0.0009396953411739745]], qtest: { Q: [2.1435195496066566], df: [1] } }],
]);

function differences(actual, expected, path = '', allowed = {}) {
  if (expected === null) return actual == null ? [] : [`${path}: app=${actual}, R=null`];
  if (typeof expected === 'number') {
    const delta = Math.abs(actual - expected);
    return typeof actual === 'number' && Number.isFinite(actual) && delta <= (allowed[path] ?? tolerance)
      ? [] : [`${path}: app=${actual}, R=${expected}, absDiff=${delta}`];
  }
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) return [`${path}: array shape differs`];
    return expected.flatMap((value, i) => differences(actual[i], value, `${path}[${i}]`, allowed));
  }
  return Object.entries(expected).flatMap(([key, value]) => differences(actual?.[key], value, path ? `${path}.${key}` : key, allowed));
}
function compare(actual, expected, allowed) {
  assert.deepEqual(differences(actual, expected, '', allowed), [], 'Native R parity at absolute tolerance 1e-6');
}
function run(c, engine = context.AlmDoseResponse) {
  const result = c.api === 'fit' ? engine.fit(c.studies.map(s => s.rows), c.options) : engine.fitDR(c.studies, c.options);
  if (c.api === 'fit') return { ok: Number.isFinite(result.slope) && Number.isFinite(result.se), ...result };
  if (!result.ok) return result;
  return { ...result,
    waldNonlin: result.waldNonlin ?? null,
    gof: { ...result.gof, residuals: result.gof.residuals.map(r => r.resid) },
    predictions: c.reference.predictions ? result.predict(c.prediction.doses, c.prediction.xref) : null };
}
test('P02 control: native R provenance and five gap families are recorded', () => {
  assert.equal(fixture.schema, 'p02-dose-response-r-parity-v1');
  assert.match(fixture.provenance.R, /^R version /);
  for (const name of ['dosresmeta', 'mixmeta', 'metafor']) {
    assert.ok(fixture.provenance.packages.find(p => p.package === name)?.version);
  }
  assert.equal(fixture.provenance.serialization, 'base R; 17 significant digits');
  assert.equal(new Set(fixture.cases.map(c => c.gap)).size, 5);
  assert.equal(new Set(fixture.cases.map(c => c.id)).size, fixture.cases.length);
});

function check(c, engine) {
  const actual = run(c, engine);
  if (policy.has(c.id)) {
    const want = policy.get(c.id);
    assert.equal(actual.ok, want.ok);
    if (want.error) assert.equal(actual.error, want.error);
    const { ok, error, ...numbers } = want;
    compare(actual, numbers);
    return;
  }
  assert.equal(actual.ok, c.reference.ok, `${c.id}: app=${actual.ok} (${actual.error ?? ''}), R=${c.reference.ok} (${c.reference.error ?? ''})`);
  if (!c.reference.ok) return; // Matched refusal; numeric outputs do not exist.
  const { ok, warnings, ...expected } = c.reference;
  compare(actual, expected, knownFields.get(c.id));
}
for (const c of fixture.cases) test(`P02 R parity: ${c.id}`, () => check(c));

test('P02 reference: the two-study PM tau2 is the closed form', () => {
  const c = fixture.cases.find(c => c.id === 'pool-k2-PM'), [p, q] = c.reference.perStudy;
  const tau2 = Math.max(0, ((p.beta - q.beta) ** 2 - p.varBeta - q.varBeta) / 2);
  assert.ok(Math.abs(c.reference.tau2 - tau2) < 1e-9, `${c.reference.tau2} vs ${tau2}`);
});

// Defects planted in what the engine returns must fail the real gate, including in the cases with known differences.
test('P02 planted engine defects fail the gate', () => {
  const E = context.AlmDoseResponse;
  const plant = (fit, fitDR) => ({ fit: (...a) => fit(E.fit(...a)), fitDR: (...a) => fitDR(E.fitDR(...a)) });
  const wrongSlope = plant(r => r.tau2 > 0 ? { ...r, slope: r.slope + 1 } : r, r => r);
  const wrongSE = plant(r => ({ ...r, se: r.se * 1.001, ciLo: r.ciLo - 1e-4 }), r => r.ok ? { ...r, coef: r.coef.map(x => x + 1e-4) } : { ...r, ok: true });
  for (const id of ['pool-k2-PM', 'pool-heterogeneous-PM']) assert.throws(() => check(fixture.cases.find(c => c.id === id), wrongSlope), /Native R parity/);
  for (const id of ['pool-k2-FE', 'pool-k2-PM', 'k1-2stage-fixed', 'zero-cell-gl', 'zero-cell-h'])
    assert.throws(() => check(fixture.cases.find(c => c.id === id), wrongSE), undefined, id);
});

// These plants exercise the same comparison used above. They do not mutate the
// engine or fixture, and cannot turn a real discrepancy into a passing test.
for (const [id, key] of [
  ['pool-heterogeneous-PM', 'tau2'],
  ['pool-k2-DL', 'ciLo'],
  ['boundary-2stage-fixed', 'coef'],
  ['positive-control-gl', 'vcov'],
  ['quadratic-2stage-gl', 'predictions'],
]) {
  test(`P02 planted-defect sensitivity: ${id}/${key}`, () => {
    const c = fixture.cases.find(c => c.id === id);
    assert.equal(c.reference.ok, true, 'Control must be an R fit');
    const { ok, warnings, ...reference } = c.reference;
    compare(reference, reference);
    const planted = structuredClone(reference);
    if (key === 'coef') planted.coef[0] += 1e-4;
    else if (key === 'vcov') planted.vcov[0][0] += 1e-4;
    else if (key === 'predictions') planted.predictions[0].ciHi += 1e-4;
    else planted[key] += 1e-4;
    assert.throws(() => compare(planted, reference), /Native R parity/);
  });
}
