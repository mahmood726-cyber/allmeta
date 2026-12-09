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
for (const line of fs.readFileSync(path.join(app, 'validate', 'b3-metabias-binary-input.csv'), 'utf8').trim().split('\n').slice(1)) {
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
  assert.ok(checks >= 4000, 'checks ' + checks);
  assert.strictEqual(refusalsAgreed, 9);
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
