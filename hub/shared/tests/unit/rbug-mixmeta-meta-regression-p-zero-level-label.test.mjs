// mixmeta 1.2.2 bug-bench, fault class J (register rows on display: a tiny p-value printed as 0, and a
// confidence level rounded in the column label, e.g. 99.9 shown as 100).
// meta-regression/index.html printed "p = 0.000" for the slope test, the residual Q test and the
// likelihood-ratio test; meta-regression/multimodel-panel.js labelled a 0.9999 interval "100% CI".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const html = readFileSync(path.join(root, 'meta-regression/index.html'), 'utf8');
const panel = readFileSync(path.join(root, 'meta-regression/multimodel-panel.js'), 'utf8');
const grab = (src, re, what) => { const m = src.match(re); assert.ok(m, what + ' not found'); return m[0]; };

test('main panel: a p-value below 0.001 is printed as "p < 0.001", not "p = 0.000"', () => {
  const src = grab(html, /function pTxt\(p\)[^\n]*\n\s*function pEq\(p\)[^\n]*/, 'pTxt/pEq');
  const { pTxt, pEq } = new Function(src + '; return { pTxt, pEq };')();
  assert.equal(pEq(1.2e-6), 'p < 0.001');      // residual Q 27.27 on 2 df
  assert.equal(pEq(0), 'p < 0.001');           // the engine's p underflows to 0 for a huge statistic
  assert.equal(pEq(0.0004), 'p < 0.001');
  assert.equal(pEq(0.001), 'p = 0.001');
  assert.equal(pEq(0.0314), 'p = 0.031');
  assert.equal(pEq(1), 'p = 1.000');
  assert.equal(pTxt(0.0002), '< 0.001');
  assert.equal(pTxt(NaN), '--');
});

test('main panel: no test statistic is still printed through fmt(p, 3)', () => {
  assert.ok(!/p = " \+ fmt\(/.test(html), 'a "p = " + fmt(...) remains');
  assert.ok(!/fmt\(perm\.p, 3\)/.test(html), 'the permutation p is still printed through fmt');
  assert.equal((html.match(/pEq\(/g) || []).length, 4);   // the definition and the three uses
});

test('multimodel panel: the interval label is the level that was typed (0.9999 is 99.99%, not 100%)', () => {
  const src = grab(panel, /const pcLabel = [^\n]*/, 'pcLabel');
  const pcLabel = new Function(src + '; return pcLabel;')();
  assert.equal(pcLabel(0.9999), '99.99');
  assert.equal(pcLabel(0.99999), '99.999');
  assert.equal(pcLabel(0.9999999999999), '99.99999999999');   // 13 nines: 12 significant digits still said 100 (review-b)
  assert.equal(pcLabel(0.57), '57'); assert.equal(pcLabel(0.29), '29'); assert.equal(pcLabel(0.07), '7');   // no binary noise such as 56.99999999999999
  assert.equal(pcLabel(0.95), '95');
  assert.equal(pcLabel(0.975), '97.5');
  assert.equal(pcLabel(0.995), '99.5');
  assert.equal(pcLabel(0.999), '99.9');
  assert.equal(pcLabel(0.9), '90');
  assert.equal(pcLabel(0.8), '80');
  assert.ok(/pc = pcLabel\(o\.level\)/.test(panel));
});

// Second review (review-b): the estimator panel and the factor panel of the same page printed "p = 0" when the
// p-value underflows (six studies with SE 0.001: "QE(df = 4) = 1776761.9048, p = 0"; shared/upper-tail.js is exact
// down to about 1e-320, so 0 there means "below 1e-300").
for (const file of ['estimator-panel.js', 'factor-panel.js']) {
  test(file + ': a p-value that underflows to 0 is printed as "< 1e-300", never as 0', () => {
    const src = readFileSync(path.join(root, 'meta-regression', file), 'utf8');
    const def = grab(src, /const fp = [^\n]*\n\s*const pe = [^\n]*/, 'fp/pe');
    const { fp, pe } = new Function(def + '; return { fp, pe };')();
    assert.equal(fp(0), '< 1e-300'); assert.equal(pe(0), 'p < 1e-300');
    assert.equal(pe(3.757e-42), 'p = 3.76e-42'); assert.equal(pe(0.1105), 'p = 0.1105'); assert.equal(fp(0.9059), '0.9059');
    assert.equal(fp(NaN), 'NA'); assert.equal(pe(NaN), 'p = NA');
    assert.equal((src.match(/p = ' \+ fp\(/g) || []).length, 1, 'only the definition of pe may print "p = " + fp(...)');
  });
}
