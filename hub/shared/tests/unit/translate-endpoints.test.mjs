// multivariate-ma/translate.js against validation/translate-endpoints/reference.json (metafor, mixmeta, explicit matrices and optim in R).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
const root = new URL('../../../../', import.meta.url), at = p => fileURLToPath(new URL(p, root)), require = createRequire(import.meta.url);
require(at('shared/multivariate-ma.js')); require(at('shared/stats-qt.js'));
const MV = globalThis.AlmMultivariate, T = require(at('multivariate-ma/translate.js'));
const json = f => JSON.parse(readFileSync(at('validation/translate-endpoints/' + f), 'utf8'), (k, v) => v === 'Inf' ? Infinity : v === '-Inf' ? -Infinity : v);
const data = json('datasets.json'), ref = json('reference.json').sets;
const rowsOf = a => a.map(r => ({ y: [r[0], r[2]], v: [r[1], r[3]], cov: r[4] }));
const fit = rows => MV.fit(rows.map(r => ({ y: r.y, S: [[r.v[0], r.cov], [r.cov, r.v[1]]] })));
const run = (rows, x, o = {}, E = T) => E.compute(rows, fit(rows), { x, ...o });
const close = (a, b, tol, what) => assert.ok(a === b || Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`);
// sim4 is a flat likelihood (tau11 almost zero, eta about 32); R and the page stop at slightly different points there.
const tol = id => id === 'sim4' ? 5e-4 : 2e-5;
function check(E) {
  for (const [id, d] of Object.entries(data)) {
    const r = ref[id], q = run(rowsOf(d.rows), d.x, { profile: true }, E); assert.equal(q.status, 'ok', id);
    for (const [k, v] of [['eta', q.eta], ['mean', q.mean], ['meanSE', q.meanSE], ['etaSE', q.etaSE], ['s2', q.s2]]) close(v, r[k], tol(id), id + ' ' + k);
    for (const i of [0, 1]) { close(q.ci[i], r.deltaCI[i], tol(id), id + ' ci'); close(q.pi[i], r.deltaPI[i], tol(id), id + ' pi'); close(q.paper[i], r.paper[i], tol(id), id + ' paper'); close(q.profile.ci[i], r.profileCI[i], 2e-4, id + ' profile'); }
    assert.equal(q.t11Unclear, r.lrTau11Zero <= r.cut, id + ' tau11 = 0 not ruled out');
  }
}
test('ten data sets agree with R', () => { assert.equal(Object.keys(ref).length, 10); check(T); });
test('planted defects are caught by the reference', () => {
  const src = readFileSync(at('multivariate-ma/translate.js'), 'utf8');
  for (const [a, b] of [['var eta = t12 / t11', 'var eta = t12 / t22'], ['- tr(mul(mul(w2, ea), mul(wcw, eb)))', ''], ['f = (k - 1) / (k - 2)', 'f = 1'], ['v = v0 + d * d * varEta', 'v = v0']]) {
    assert.ok(src.includes(a), a); const m = { exports: {} };
    vm.runInNewContext(src.replace(a, b), { module: m, AlmStats: globalThis.AlmStats, require }); assert.throws(() => check(m.exports), /vs/, a);
  }
});
test('with no sampling error the intervals are the ordinary regression intervals', () => {
  const e = 1e-9, k = 12, rows = Array.from({ length: k }, (_, i) => ({ y: [i * .3 + i % 3, i * .2 + Math.sin(i * 7)], v: [e, e], cov: 0 })), q = run(rows, 4, { profile: true });
  const X = rows.map(r => r.y[0]), Y = rows.map(r => r.y[1]), s = a => a.reduce((p, c) => p + c, 0), mx = s(X) / k, my = s(Y) / k, sxx = s(X.map(v => (v - mx) ** 2)), b = s(X.map((v, i) => (v - mx) * (Y[i] - my))) / sxx;
  const s2 = s(X.map((v, i) => (Y[i] - my - b * (v - mx)) ** 2)) / (k - 2), m = my + b * (4 - mx), se2 = s2 * (1 / k + (4 - mx) ** 2 / sxx), t = globalThis.AlmStats.qt(.975, k - 2);
  close(q.mean, m, 1e-6, 'mean');
  for (const [i, g] of [[0, -1], [1, 1]]) { close(q.ci[i], m + g * t * Math.sqrt(se2), 1e-6, 'ci'); close(q.pi[i], m + g * t * Math.sqrt(se2 + s2), 1e-6, 'pi'); close(q.profile.ci[i], m + g * t * Math.sqrt(se2), 1e-6, 'profile'); }
});
test('study order, sign changes and units', () => {
  const rows = rowsOf(data.sim7.rows), a = run(rows, 1.5), rev = run(rows.slice().reverse(), 1.5);
  for (const k of ['eta', 'mean', 'meanSE']) close(rev[k], a[k], 1e-8, k);
  const neg = run(rows.map(r => ({ y: [-r.y[0], -r.y[1]], v: r.v, cov: r.cov })), -1.5);                  // arms swapped in every study
  close(neg.eta, a.eta, 1e-7, 'eta'); close(neg.mean, -a.mean, 1e-7, 'mean'); close(neg.ci[0], -a.ci[1], 1e-7, 'ci');
  const u = run(rows.map(r => ({ y: [r.y[0] * 100, r.y[1]], v: [r.v[0] * 1e4, r.v[1]], cov: r.cov * 100 })), 150);
  close(u.eta * 100, a.eta, 1e-6, 'eta units'); close(u.mean, a.mean, 1e-6, 'mean units'); close(u.pi[1], a.pi[1], 1e-6, 'pi units');
});
test('unusable input is refused with a reason, never NaN', () => {
  const rows = rowsOf(data.hyp.rows), f = fit(rows), no = (q, re) => { assert.equal(q.status, 'refused'); assert.match(q.reason, re); };
  for (const x of ['', ' ', 'abc', NaN, Infinity, null, undefined]) no(T.compute(rows, f, { x }), /Enter the change/);
  for (const level of ['', 0, 100, 'x', NaN]) no(T.compute(rows, f, { x: 1, level }), /level/);
  no(T.compute(rows.slice(1), f, { x: 1 }), /No fitted model/); no(T.compute(rows, null, { x: 1 }), /No fitted model/);
  no(run(rows.slice(0, 3), 1), /At least 4/);
  const same = [0, 1, 2, 3, 4, 5].map(i => ({ y: [1 + 1e-3 * (i % 2), i], v: [1, .1], cov: 0 })); no(run(same, 1), /do not differ/);
});
test('the paper\'s own table is consistent with one slope of about 0.66 log rupture risk per mm/yr', () => {
  // Pooled growth rate and rupture risk (SLIM column of Table 1) and the printed change for -10, -20, -30% growth.
  const slopes = [[1.20, [-7.62, -14.67, -21.17]], [2.01, [-12.44, -23.34, -32.88]], [2.44, [-14.93, -27.63, -38.43]], [3.05, [-18.28, -33.22, -45.43]], [3.77, [-22.08, -39.28, -52.69]]]
    .flatMap(([g, c]) => c.map((v, i) => Math.log(1 + v / 100) / (-(i + 1) * g / 10)));
  assert.ok(Math.min(...slopes) > 0.655 && Math.max(...slopes) < 0.67, slopes.map(s => s.toFixed(4)).join(' '));
});
