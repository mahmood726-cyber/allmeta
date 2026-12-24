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
  assert.equal(pcLabel(0.95), '95');
  assert.equal(pcLabel(0.975), '97.5');
  assert.equal(pcLabel(0.995), '99.5');
  assert.equal(pcLabel(0.999), '99.9');
  assert.equal(pcLabel(0.9), '90');
  assert.equal(pcLabel(0.8), '80');
  assert.ok(/pc = pcLabel\(o\.level\)/.test(panel));
});
