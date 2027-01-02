// Pins: fault classes of mixmeta 1.2.2 (register rows 31, 32, 36, 41, 46, 70) that these pages do not show on the
// tested inputs. Numbers: mixmeta 1.2.2 (webR, R 4.5.1), berkey98 with within-study r rounded to 4 decimals.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), R = '../../../../';
globalThis.AlmMultivariate = require(R + 'shared/multivariate-ma.js');
const MV = globalThis.AlmMultivariate, I = require(R + 'multivariate-ma/input.js'), MR = require(R + 'multivariate-ma/metareg.js'), X = require(R + 'shared/crossed-ma.js');
const B = [[.47, .0075, -.32, .0077, .3948], [.2, .0057, -.6, .0008, .4215], [.4, .0021, -.12, .0014, .4082], [.26, .0029, -.31, .0015, .4315], [.56, .0148, -.39, .0304, .3394]];
const text = b => b.map((x, i) => 's' + i + ',' + x.join(',')).join('\n');
const near = (a, b, tol) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < tol, x + ' vs ' + b[i]));
const design = x => { const r = I.parse(text(B), 'r').rows; return { y: r.map(q => q.y), S: r.map(q => [q.v[0], q.cov, q.v[1]]), X: x.map(v => [v]) }; };

test('row 36: a study left out for a missing effect does not shift the other studies\' correlations', () => {
  const b = B.map(x => [...x]); b[1][0] = '';
  const p = I.parse(text(b), 'r');
  assert.deepEqual(p.rows.map(q => q.r), [.3948, .4082, .4315, .3394]);
  const f = MV.fit(p.rows.map(q => ({ y: q.y, S: [[q.v[0], q.cov], [q.cov, q.v[1]]] })));
  near(f.mu, [0.405232648, -0.2622305854], 1e-6);
});
test('row 41: a moderator that singles out one study is fitted (REML)', () => {
  const m = MR.fit(design([0, 0, 0, 0, 1]));
  near(m.beta, [0.3166837423, 0.2433162577, -0.3374501146, -0.05254988537], 1e-6);
});
test('rows 32 and 70: constant moderator and a level outside (0, 100) are refused with a reason', () => {
  for (const m of [MR.fit(design([0, 0, 0, 0, 0])), MR.fit(design([1, 2, 3, 4, 7]), { level: 150 })]) { assert.notEqual(m.status, 'ok'); assert.ok(m.reason.length > 10); }
});
test('row 31: a within-study correlation outside [-1, 1] is refused with a reason', () => {
  const p = I.parse('a,.1,.1,.2,.1,1.2', 'r'); assert.equal(p.rows.length, 0); assert.equal(p.omitted.length, 1);
});
test('row 46: group labels that contain "|" are only labels', () => {
  const F = g => X.fit({ yi: [.1, .4, .2, .9, .3, .5], vi: [.01, .02, .012, .01, .02, .02], columns: { s: g }, terms: ['s'], mods: {}, method: 'REML', profile: false }).sigma2[0];
  assert.equal(F(['a|b', 'a|b', 'a', 'a', 'b|a', 'b|a']), F(['1', '1', '2', '2', '3', '3']));
});
test('row 46: two-column groups that read the same when joined with "|" stay apart', () => {
  // (a|b, c) and (a, b|c) are different groups; numbered groups 1, 2, 3 in one column are the same partition
  const yi = [.1, .4, .2, .9, .3, .5], vi = [.01, .02, .012, .01, .02, .02], o = { mods: {}, method: 'REML', profile: false };
  const two = X.fit({ yi, vi, columns: { s: ['a|b', 'a|b', 'a', 'a', 'x', 'x'], t: ['c', 'c', 'b|c', 'b|c', 'y', 'y'] }, terms: ['s:t'], ...o });
  const one = X.fit({ yi, vi, columns: { g: ['1', '1', '2', '2', '3', '3'] }, terms: ['g'], ...o });
  assert.equal(two.terms[0].levels, 3);
  assert.equal(two.sigma2[0], one.sigma2[0]);
});
