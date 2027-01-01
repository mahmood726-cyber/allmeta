// PR 1739: exercise the current page's PM/DL adapter, including both covariance modes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ctx = vm.createContext({});
for (const f of ['ma-core.js', 'dose-response.js']) {
  vm.runInContext(readFileSync(new URL('../../shared/' + f, import.meta.url), 'utf8'), ctx);
}
const DR = ctx.AlmDoseResponse;
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
vm.runInContext(html.slice(html.indexOf('      function pmdl('), html.indexOf('      if (M === "PM" || M === "DL") pmdl(r, exact);')), ctx);
ctx.DR = DR;
const row = (dose, cases, n, logrr, se, type = 'cc') => ({ dose, cases, n, logrr, se, type });
const A = [row(0, 126, 414, 0, null), row(9.06, 61, 261, -0.223144, 0.223338), row(27, 69, 228, -0.0001, 0.233752)];
const B = [row(0, 77, 258, 0, null), row(16.05, 88, 413, -0.430783, 0.221305), row(46.425, 24, 202, -1.07881, 0.297565)];
const X = [row(0, 3, 100, 0, null), row(1, 50, 100, -4, Math.sqrt(0.1)), row(2, 60, 100, -5, Math.sqrt(0.1))];
const studies = (rows) => rows.map((r, i) => ({ id: ['A', 'B', 'X', 'Y'][i], rows: r }));
function pool(input, method, exact, result = {}) {
  ctx.studies = input; ctx.M = method;
  ctx.pmdl(result, exact);
  return result;
}

test('the main engine fits all three studies but the legacy pool silently uses two', () => {
  const r = DR.fitDR(studies([A, B, X]), { method: 'fixed' });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.k, 3);
  assert.equal(r.excluded.length, 0);
  assert.equal(DR.fit([A, B, X], { method: 'DL' }).k, 2);
});

for (const method of ['DL', 'PM']) for (const exact of [false, true]) {
  test(`${method}, exact=${exact}: refuse before replacing the main fit and name every missing study`, () => {
    const r = { coef: [123], vcov: [[456]], Psi: [[789]] };
    assert.throws(() => pool(studies([A, B, X, X]), method, exact, r), /study X, Y.*Nothing was pooled/);
    assert.deepEqual(r, { coef: [123], vcov: [[456]], Psi: [[789]] });
  });
  test(`${method}, exact=${exact}: usable studies retain the existing pooled result and predictions`, () => {
    const expected = DR.fit([A, B], { method, exactCovariance: exact });
    const actual = pool(studies([A, B]), method, exact);
    assert.equal(actual.coef[0], expected.slope);
    assert.equal(actual.vcov[0][0], expected.se ** 2);
    assert.equal(actual.Psi[0][0], expected.tau2);
    assert.equal(actual.predict([1], 0)[0].logRR, expected.slope);
  });
}

test('zero cells, missing reference and impossible counts are named by the page guard too', () => {
  const zero = [row(0, 0, 100, 0, null), row(1, 50, 100, 0.2, 0.3), row(2, 60, 100, 0.3, 0.3)];
  const noRef = A.map(r => ({ ...r, se: 0.2 }));
  const over = [row(0, 150, 100, 0, null), ...zero.slice(1)];
  for (const bad of [zero, noRef, over]) {
    assert.throws(() => pool(studies([A, B, bad]), 'DL', false), /study X.*Nothing was pooled/);
  }
});

test('the draft baseline slope, SE and tau squared are unchanged', () => {
  const r = pool(studies([A, B]), 'DL', false);
  const near = (value, expected) => assert.ok(Math.abs(value / expected - 1) < 1e-12);
  near(r.coef[0], -0.0123678808933075);
  near(Math.sqrt(r.vcov[0][0]), 0.011693193313631601);
  near(r.Psi[0][0], 0.00021658993146121615);
});

// Run the page's parser, analysis and refusal handler with minimal DOM outputs.
// Rendering is captured; actual browser layout still requires Playwright.
function pageHarness() {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, { value: '', checked: false, textContent: '', innerHTML: '' });
    return elements.get(id);
  };
  const page = vm.createContext({ document: { getElementById: element }, AlmDoseResponse: DR });
  page.window = page;
  vm.runInContext(html.slice(html.indexOf('    var EXAMPLE ='), html.indexOf('    function syncControls(')), page);
  vm.runInContext(html.slice(html.indexOf('    function clearOut('), html.indexOf('    run = window.alm.analysisLifecycle')), page);
  vm.runInContext(html.slice(html.indexOf('    function run()'), html.indexOf('    function covarianceComparison(')), page);
  vm.runInContext('function syncControls() {} function render(r, opts) { _last = r; lastOptions = opts; }', page);
  for (const [id, value] of Object.entries({ 'f-shape': 'linear', 'f-proc': '2stage', 'f-cov': 'gl', 'f-xref': '0', 'f-pdoses': '1', 'f-data': page.EXAMPLE })) element(id).value = value;
  return { page, element };
}
const csvX = '\nX,0,3,100,0,,cc\nX,1,50,100,-4,0.316228,cc\nX,2,60,100,-5,0.316228,cc';
for (const method of ['DL', 'PM']) for (const exact of [false, true]) {
  test(`page ${method}, exact=${exact}: seven-study refusal clears stale results and recovery succeeds`, () => {
    const { page, element } = pageHarness();
    element('f-method').value = method;
    element('f-exactcov').checked = exact;
    page.run();
    assert.equal(page._last.k, 6);
    if (!exact) {
      const expected = method === 'DL' ? -0.004371862286860238 : -0.0042818188124840485;
      assert.ok(Math.abs(page._last.coef[0] / expected - 1) < 1e-12);
    }
    element('headline').textContent = 'Previous result';
    element('coef-body').innerHTML = 'Previous coefficients';
    element('f-data').value += csvX;
    page.run();
    assert.equal(page._last, null);
    assert.equal(page._lastValidation, null);
    assert.match(element('msgs').innerHTML, /study X.*Nothing was pooled/);
    assert.equal(element('headline').textContent, '');
    assert.equal(element('coef-body').innerHTML, '');
    element('f-method').value = 'REML';
    page.run();
    assert.equal(page._last.k, 7);
  });
}

test('an omission only in the alternate covariance becomes an unavailable comparison', () => {
  const { page, element } = pageHarness();
  page.DR = { ...DR, fit: (rows, opts) => opts.exactCovariance ? { k: 0 } : DR.fit(rows, opts) };
  element('f-method').value = 'DL';
  page.run();
  assert.equal(page._last.k, 6);
  assert.equal(page.lastOptions.other.ok, false);
  assert.match(page.lastOptions.other.error, /study 1, 2, 3, 4, 5, 6.*Nothing was pooled/);
});

test('R 4.6.0 confirms the retained pools and the main engine fit including X', () => {
  const ref = JSON.parse(readFileSync(new URL('./pmdl-reference.json', import.meta.url), 'utf8'));
  const near = (actual, expected, tolerance) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} versus R ${expected}`);
  for (const method of ['DL', 'PM']) {
    const r = pool(studies([A, B]), method, false), expected = ref.pooled[method];
    // The legacy GL Newton loop uses a tighter stopping tolerance than dosresmeta.
    near(r.coef[0], expected.slope, 5e-9);
    near(Math.sqrt(r.vcov[0][0]), expected.se, 5e-9);
    near(r.Psi[0][0], expected.tau2, 2e-10);
  }
  const r = DR.fitDR(studies([A, B, X]), { method: 'fixed' });
  assert.equal(r.k, ref.all_fixed.k);
  near(r.coef[0], ref.all_fixed.slope, 1e-10);
  near(Math.sqrt(r.vcov[0][0]), ref.all_fixed.se, 1e-10);
});
