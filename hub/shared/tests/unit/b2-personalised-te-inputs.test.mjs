// personalised-te [B2]: engine input validation (shared/personalised-te.js, used only by personalised-te).
//  1. fit() filtered rows with `r.study && r.subgroup`, so a subgroup or study coded 0 (sex 0/1, arm 0/1) was
//     dropped silently: two subgroups 0 and 1 were fitted as ONE subgroup "1" with half the rows.
//  2. It filtered with the global isFinite(), which coerces: yi = null or "" became 0 and was pooled as an effect of 0.
//  3. A whitespace-only subgroup passed the filter and became a subgroup named "".
// Reference for test 1: metafor 5.2.1 two-stage PM fit (same model as the page) of the same data labelled "a"/"b";
// the engine is label-agnostic so it must equal its own fit with string labels (and that fit is R-checked, see
// unit/b2-personalised-te.test.mjs and personalised-te-parity.spec.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const ROOT = new URL('../../../../', import.meta.url);
const require = createRequire(import.meta.url);
const ENG = require(new URL('shared/personalised-te.js', ROOT).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const ENGINE_SRC = readFileSync(new URL('shared/personalised-te.js', ROOT), 'utf8');

const DATA = [['A', 0.10, 0.04], ['B', 0.25, 0.05], ['C', 0.18, 0.03], ['A', 0.55, 0.04], ['B', 0.40, 0.05], ['C', 0.62, 0.06]];
const rows = labels => DATA.map((d, i) => ({ study: d[0], subgroup: labels[i < 3 ? 0 : 1], yi: d[1], vi: d[2] }));

test('a subgroup coded 0 is a subgroup (numeric 0/1 labels give the same fit as "0"/"1")', () => {
  const num = ENG.fit(rows([0, 1])), str = ENG.fit(rows(['0', '1']));
  assert.ok(str.ok && str.n_subgroups === 2 && str.n_rows === 6, 'control: string labels fit both subgroups');
  assert.equal(num.n_rows, 6, 'rows of subgroup 0 are not dropped');
  assert.equal(num.n_subgroups, 2);
  assert.deepEqual(Object.keys(num.subgroups).sort(), ['0', '1']);
  assert.equal(num.overall.mu, str.overall.mu);
  assert.equal(num.sigma2_between, str.sigma2_between);
  assert.equal(ENG.predict(num, '0').basis, 'subgroup-shrunk');
});

test('a study coded 0 is a study', () => {
  const r = ENG.fit(rows(['x', 'y']).map((x, i) => i === 0 ? { ...x, study: 0 } : x));
  assert.equal(r.n_rows, 6);
});

test('yi or vi that is null, empty or blank is not read as 0', () => {
  for (const bad of [null, '', '  ', undefined, true, []]) {
    const base = rows(['x', 'y']);
    const withBadYi = ENG.fit([...base, { study: 'D', subgroup: 'x', yi: bad, vi: 0.04 }]);
    assert.equal(withBadYi.n_rows, 6, 'row with yi=' + JSON.stringify(bad) + ' is dropped, not pooled as 0');
    const withBadVi = ENG.fit([...base, { study: 'D', subgroup: 'x', yi: 0.3, vi: bad }]);
    assert.equal(withBadVi.n_rows, 6, 'row with vi=' + JSON.stringify(bad) + ' is dropped');
  }
  // numeric strings stay accepted (control) and give the same fit as numbers
  const s = ENG.fit(rows(['x', 'y']).map(x => ({ ...x, yi: String(x.yi), vi: String(x.vi) })));
  assert.equal(s.n_rows, 6);
  assert.equal(s.overall.mu, ENG.fit(rows(['x', 'y'])).overall.mu);
});

test('a blank subgroup label is not a subgroup', () => {
  const r = ENG.fit([...rows(['x', 'y']), { study: 'D', subgroup: '   ', yi: 0.3, vi: 0.04 }]);
  assert.equal(r.n_rows, 6);
  assert.deepEqual(Object.keys(r.subgroups).sort(), ['x', 'y']);
});

test('header does not attribute the t_{k-1} prediction interval to Higgins, Thompson & Spiegelhalter 2009 (they use k-2)', () => {
  const head = ENGINE_SRC.slice(0, ENGINE_SRC.indexOf('(function'));
  assert.doesNotMatch(head, /§10\.10\.4\.3; Higgins, Thompson & Spiegelhalter 2009\)/);
  assert.match(head, /k\s*[−-]\s*2/, 'the header states the HTS 2009 / Riley convention uses k - 2');
});
