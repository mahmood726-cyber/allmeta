// prediction-interval-ma: the "HK (Partlett-Riley, Hartung-Knapp)" interval holds the Hartung-Knapp factor q at 1 or
// above (as pimeta does), so its variance is never below the classic 1/sum(w). That is meta's
// adhoc.hakn.ci = "se", not plain Hartung-Knapp, and the page's method note said only "Hartung variance": the label
// said less than what was computed (the class of rows 24, 25 and 102 of the register of faults reported for R package
// meta, where a label and the computed interval differ). The numbers are kept; the note now says it.
// Reference: meta 8.3-0 in webR, metagen(y, se, method.tau = "REML", method.random.ci = "HK", adhoc.hakn.ci = <a>,
// control = list(threshold = 1e-12, tol = 1e-12, maxiter = 10000)) for five homogeneous studies (q < 1):
//   a = "se": SE 0.10646601614815142, CI [-0.18276329625582965, 0.40843080255305886]
//   a = "":   SE 0.0063017143976861869, CI [0.095337389054804336, 0.13033011724242488]
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../../../../shared/pima.js');
const html = readFileSync(new URL('../../../../prediction-interval-ma/index.html', import.meta.url), 'utf8');
const y = [.1, .12, .11, .13, .1], se = [.2, .3, .25, .2, .3];
const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-9, `${what}: page ${a} vs R ${b}`);

test('HK on homogeneous studies is the floored Hartung-Knapp interval (meta adhoc.hakn.ci = "se"), not the plain one', () => {
  const r = P.pima(y, se, { method: 'HK', tight: true });
  near(r.muhat, 0.11283375314861462, 'estimate');
  near(Math.sqrt(r.vmuhat), 0.10646601614815142, 'SE'); near(r.lci, -0.18276329625582965, 'CI lower'); near(r.uci, 0.40843080255305886, 'CI upper');
  assert.ok(Math.abs(Math.sqrt(r.vmuhat) - 0.0063017143976861869) > 0.09, 'not the plain Hartung-Knapp SE');
});

test('the method note says that the HK variance is held at the classic variance or above', () => {
  const note = html.match(/<p class="footer-note"><strong>Method\.<\/strong>[\s\S]*?<\/p>/)[0];
  assert.match(note, /never below the classic variance 1\/Σw/);
  assert.match(note, /adhoc\.hakn\.ci = "se"/);
});
