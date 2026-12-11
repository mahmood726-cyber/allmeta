// node --test pubbias-tests/tests/metabias-binary.test.cjs
// The meta::metabias() tests for two-by-two data that the page lacked (Rucker arcsine, Schwarzer, Macaskill, Deeks,
// Pustejovsky), checked against R on the 114 two-by-two corpus configurations plus two refusal cases.
// Reference: pubbias-tests/validate/b3-metabias-binary.R -> b3-metabias-binary.json (meta 8.3-0 in webR).
// Rows come from the page's own parser and study-set rule (extracted from index.html), so R and the page analyse
// the same studies with the same log odds ratios.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(app, 'index.html'), 'utf8');
const a = html.indexOf('// ---- Engine (unchanged from pre-retrofit) ----'), b = html.indexOf('// ---- axis state ----');
const PAGE = vm.runInThisContext('(function(){"use strict";' + html.slice(a, b) + '\nreturn {parseBinary, binaryStudySet};})')();
const ref = JSON.parse(fs.readFileSync(path.join(app, 'validate', 'b3-metabias-binary.json'), 'utf8'));
const input = {};
for (const line of fs.readFileSync(path.join(app, 'validate', 'b3-metabias-binary-input.csv'), 'utf8').trim().split(/\r?\n/).slice(1)) {
  const m = line.match(/^"(.*)",(\d+),(\d+),(\d+),(\d+),(\d+)$/);
  (input[m[1]] = input[m[1]] || []).push(m.slice(3).join(', '));
}
const KEYS = ['rucker', 'schwarzer', 'macaskill', 'deeks', 'pustejovsky'];
// Tolerances: statistics and coefficients 1e-9 relative (max(1, |R|)); p-values 1e-10 absolute. Observed max ~2e-14.
const TOL = { rel: 1e-9, p: 1e-10 };
const engine = () => require(path.join(app, 'metabias-binary.js'));

test('reference covers the 114 two-by-two corpus configurations and 2 refusal cases', () => {
  const ids = Object.keys(ref.datasets);
  assert.strictEqual(ids.length, 116);
  assert.strictEqual(ids.filter(i => i.startsWith('synthetic/')).length, 2);
});

test('every metabias binary test agrees with meta::metabias on every configuration', () => {
  const M = engine();
  let checks = 0, refusalsAgreed = 0, worst = 0;
  for (const [id, R] of Object.entries(ref.datasets)) {
    const set = PAGE.binaryStudySet(PAGE.parseBinary(input[id].join('\n')));
    assert.strictEqual(set.rows.length, R.k, id + ': study set');
    if (R.k < 3) continue;
    set.rows.forEach((r, i) => {
      assert.ok(Math.abs(r.te - R.te[i]) <= 1e-12 * Math.max(1, Math.abs(R.te[i])), id + ': te');
      assert.ok(Math.abs(r.se - R.se[i]) <= 1e-12 * Math.max(1, R.se[i]), id + ': se');
    });
    const J = M.compute(set.rows);
    for (const key of KEYS) {
      if (key === 'macaskill') continue; // meta 8.3-0 does not use the published weights; own reference below
      const r = R[key], j = J.tests[key];
      const rRefused = !!r.error || r.statistic === null;
      if (rRefused || j.status !== 'ok') {
        assert.ok(rRefused && j.status === 'refused', id + ' ' + key + ': R ' + (r.error || 'NA') + ' vs app ' + (j.reason || 'ok'));
        refusalsAgreed++; continue;
      }
      for (const [q, rv] of Object.entries(r)) {
        if (q === 'warnings') continue;
        const jv = j.values[q];
        const d = q === 'p' ? Math.abs(jv - rv) : Math.abs(jv - rv) / Math.max(1, Math.abs(rv));
        assert.ok(d <= (q === 'p' ? TOL.p : TOL.rel), `${id} ${key}.${q}: app ${jv} vs R ${rv}`);
        worst = Math.max(worst, d); checks++;
      }
    }
  }
  assert.ok(checks >= 3000, 'checks ' + checks);
  assert.strictEqual(refusalsAgreed, 7);
  console.log(`# ${checks} numeric checks, ${refusalsAgreed} refusals shared with R, max difference ${worst.toExponential(2)}`);
});

test('the page loads the engine and its panel', () => {
  assert.match(html, /<script src="metabias-binary\.js"><\/script>/);
  assert.match(html, /<script src="metabias-binary-ui\.js"><\/script>/);
  assert.match(html, /id="alm-metabias-binary"/);
});

test('refuses rather than reports when there are fewer than 3 studies', () => {
  const M = engine();
  const rows = PAGE.parseBinary('4, 123, 11, 139\n6, 306, 29, 303');
  for (const key of KEYS) assert.strictEqual(M.compute(rows).tests[key].reason, 'k-below-3');
});

test('Macaskill uses the published FPV weights, as R lm() gives on every configuration', () => {
  const M = engine(), fpv = JSON.parse(fs.readFileSync(path.join(app, 'validate', 'b3-macaskill-fpv.json'), 'utf8')).datasets;
  let n = 0;
  for (const [id, R] of Object.entries(fpv)) {
    const j = M.macaskill(PAGE.binaryStudySet(PAGE.parseBinary(input[id].join('\n'))).rows);
    assert.strictEqual(j.status, 'ok', id);
    for (const [q, rv] of Object.entries(R)) assert.ok(Math.abs(j.values[q] - rv) <= 1e-9 * Math.max(1, Math.abs(rv)), `${id} ${q}: app ${j.values[q]} vs R ${rv}`);
    n++;
  }
  assert.ok(n >= 100, 'configurations ' + n);
  const ex = PAGE.parseBinary('12,150,18,150\n8,90,14,90\n20,220,35,220\n5,60,10,60\n15,180,22,180\n3,40,9,40\n25,300,32,300');
  assert.ok(Math.abs(M.macaskill(ex).values.p - 0.0477802) < 1e-6);
});
test('rounding noise is not ranked or fitted: values equal in exact arithmetic refuse', () => {
  const M = engine(), run = t => M.compute(PAGE.binaryStudySet(PAGE.parseBinary(t)).rows).tests;
  // every study has the same proportion in both arms, so every standardised residual is 0
  const zero = [19, 20, 21, 22, 23].map(e => `${e},${2 * e},${e},${2 * e}`);
  assert.strictEqual(run(zero.join('\n')).schwarzer.reason, 'rank-correlation-undefined');
  assert.strictEqual(run(zero.concat(zero).join('\n')).schwarzer.reason, 'rank-correlation-undefined');
  // identical margins: every hypergeometric variance is equal
  assert.strictEqual(run('5,50,10,50\n5,50,10,50\n5,50,10,50\n10,50,5,50\n10,50,5,50').schwarzer.reason, 'rank-correlation-undefined');
  // 1/n1 + 1/n2 = 1/9 in all three studies
  const same = run('5,10,30,90\n4,12,9,36\n4,18,3,18');
  assert.strictEqual(same.pustejovsky.reason, 'singular-design');
  assert.strictEqual(same.rucker.reason, 'same-precision');
});
