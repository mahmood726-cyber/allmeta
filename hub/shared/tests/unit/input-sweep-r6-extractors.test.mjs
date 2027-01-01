// Input sweep r6, extractors and checkers (claims Codex drafted, each run before the fix; every "fault" returned a number or [] with no warning on main).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url);
const S = (p) => require(resolve(fileURLToPath(new URL('../../../../shared/', import.meta.url)), p));

test('rct-regex-extract: a decimal-comma p or CI limit and a p range are not read as 0, 2 or 0.2', () => {
  const X = S('rct-regex-extract.js');
  const a = X.extract('HR 1.2 (95% CI 0.8 to 2,5)'); assert.equal(a.length, 0); assert.match(a.refused.join(' '), /decimal comma/);
  assert.equal(X.extract('HR 1.2 (95% CI 0.8 to 2.0), P=0,03')[0].p_value, null);
  assert.equal(X.extract('HR 1.2 (95% CI 0.8 to 2.0), P=0.2-0.8')[0].p_value, null);
  const ok = X.extract('HR 1.2 (95% CI 0.8 to 2.0), P=0.03')[0]; assert.equal(ok.p_value, 0.03); assert.equal(ok.ci.upper, 2);
});
test('data-checks checkEffectSE: a missing or non-numeric estimate or SE is reported, not returned as "no problem"', () => {
  const D = S('data-checks.js');
  const w = D.checkEffectSE([{ label: 'A', est: 0.5, se: 'NA' }, { label: 'B', est: 'NA', se: 0.1 }, { label: 'C', est: 0.5, se: 0.1 }]);
  assert.deepEqual(w.map((x) => x.code), ['ROW_NOT_USABLE', 'ROW_NOT_USABLE']); assert.deepEqual(w.map((x) => x.rows[0]), [1, 2]);
  assert.equal(D.checkEffectSE([{ label: 'C', est: 0.5, se: 0.1 }, { label: 'D', est: 0.4, se: 0.2 }]).length, 0);
});
test('personalised-te fit: a row with a missing effect is named in excluded and warnings', () => {
  const P = S('personalised-te.js');
  const r = P.fit([{ study: 'A', subgroup: 'G', yi: 0.2, vi: 0.04 }, { study: 'B', subgroup: 'G', yi: 0.4, vi: 0.09 }, { study: 'C', subgroup: 'G', yi: 'NA', vi: 0.04 }]);
  assert.equal(r.excluded.length, 1); assert.equal(r.excluded[0].study, 'C'); assert.match(r.warnings[0], /C \(missing or non-numeric effect\)/);
  const clean = P.fit([{ study: 'A', subgroup: 'G', yi: 0.2, vi: 0.04 }, { study: 'B', subgroup: 'G', yi: 0.4, vi: 0.09 }]); assert.equal(clean.excluded.length, 0);
});
test('vibration-of-effects parseTable: a vi column and a sei column that disagree are refused', () => {
  const V = S('vibration-of-effects.js');
  for (const t of ['study,yi,vi,sei\nA,0.5,0.04,0.9', 'study,yi,sei,vi\nA,0.5,0.1,0.25']) assert.throws(() => V.parseTable(t), /disagree/, t);
  assert.equal(V.parseTable('study,yi,vi,sei\nA,0.5,0.04,0.2').rows[0].vi, 0.04);
});
