'use strict';
// mixmeta 1.2.2 fault register, class G (rows 11, 13, 19: AIC / BIC / logLik that look comparable and are not).
// On this page the numbers are right for what they are (parameter counts and log(n) are pinned elsewhere), but two
// tables invited a comparison without a note:
//  1. the estimator table prints "logLik 3.6918" (REML) and "logLik 5.8407" (ML) in one column;
//  2. the meta-regression table prints REML logLik, AIC and BIC on mvmeta's scale, which has no + 1/2 log|X'X| term.
//     That value depends on the units of a moderator. Berkey 1998 on publication year, REML, R 4.5.1 under webR:
//       mvmeta  x = year       logLik -3.539954  AIC 21.0799  BIC 19.6222
//       mvmeta  x = year/1000  logLik 10.275556  AIC -6.5511  BIC -8.0088   (same fit, same Psi)
//       mixmeta either         logLik  2.073174  AIC  9.8537  BIC  8.3960
//       ML, either package and either unit: logLik 6.004296  AIC 1.9914  BIC 4.1095
// The page keeps mvmeta's numbers (they are the documented reference) and now says what must not be compared.
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
require('../../shared/multivariate-ma.js'); require('../../shared/stats-qt.js');
const mr = require('../metareg.js');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, what + ': ' + a + ' vs ' + b);
const B = [[0.47, 0.0075, -0.32, 0.0077, 0.0030], [0.20, 0.0057, -0.60, 0.0008, 0.0009], [0.40, 0.0021, -0.12, 0.0014, 0.0007], [0.26, 0.0029, -0.31, 0.0015, 0.0009], [0.56, 0.0148, -0.39, 0.0304, 0.0072]];
const YEAR = [1983, 1982, 1979, 1987, 1988];
const fit = (x, method) => mr.fit({ y: B.map(r => [r[0], r[2]]), S: B.map(r => [r[1], r[4], r[3]]), X: x.map(v => [v]), names: ['x'] }, { method });

test('the page reproduces R: mvmeta-scale REML fit statistics change with the unit of a moderator; ML and the mixmeta-scale logLik do not', () => {
  const a = fit(YEAR, 'REML'), b = fit(YEAR.map(v => v / 1000), 'REML'), c = fit(YEAR.map(v => v - 1980), 'REML');
  near(a.logLik, -3.539954, 2e-6, 'REML logLik, year'); near(a.AIC, 21.0799, 1e-4, 'AIC'); near(a.BIC, 19.6222, 1e-4, 'BIC');
  near(b.logLik, 10.275556, 2e-6, 'REML logLik, year/1000'); near(b.AIC, -6.5511, 1e-4, 'AIC'); near(b.BIC, -8.0088, 1e-4, 'BIC');
  near(c.logLik, a.logLik, 1e-6, 'a shift of the moderator changes nothing');
  for (const r of [a, b, c]) near(r.logLikMixmeta, 2.073174, 2e-6, 'mixmeta-scale REML logLik');
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) near(b.Psi[i][j], a.Psi[i][j], 1e-8, 'same Psi');
  const m1 = fit(YEAR, 'ML'), m2 = fit(YEAR.map(v => v / 1000), 'ML');
  near(m1.logLik, 6.004296, 2e-6, 'ML logLik'); near(m2.logLik, m1.logLik, 1e-7, 'ML logLik does not depend on units');
  near(m1.AIC, 1.9914, 1e-4, 'ML AIC'); near(m2.AIC, m1.AIC, 1e-6, 'ML AIC'); near(m1.BIC, 4.1095, 1e-4, 'ML BIC');
});

test('the meta-regression fit-statistics caption says what must not be compared', () => {
  const m = html.match(/<caption class="note" id="mr-fit-caption">([\s\S]*?)<\/caption>/);
  assert.ok(m, 'caption with id mr-fit-caption');
  assert.match(m[1], /With REML, the mvmeta-scale logLik, AIC and BIC change when a moderator is rescaled/);
  assert.match(m[1], /AIC 21\.08 with the year, &minus;6\.55 with the year divided by 1000/);
  assert.match(m[1], /no REML value may be compared between models with different moderators or with an ML value/);
  assert.match(m[1], /To compare sets of moderators, fit them with ML\./);
});

test('the estimator table caption says that the REML and ML log-likelihoods are not comparable', () => {
  const m = html.match(/<caption class="note" id="est-g-caption">([\s\S]*?)<\/caption>/);
  assert.ok(m, 'caption with id est-g-caption');
  assert.match(m[1], /The REML and ML log-likelihoods in the Note column are on different scales \(restricted and full likelihood\): do not compare one with the other\./);
});
