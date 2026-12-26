// shared/upper-tail.js and shared/stats-qt.js at very large degrees of freedom and at non-finite input.
// Found while testing allmeta's own distribution helpers against the distribution-function fault
// classes of the brms audit (tail precision, values at the edge of the support, NaN passed through).
// Reference values: 80-digit continued fractions / series (Python decimal), independent of the page code.
//   AlmTail.ptUpper(2, 1e15) was 0.0235 (true 0.02275), ptUpper(10, 1e18) was 5e-1 instead of 7.6e-24;
//   AlmTail.pfUpper(4, 1, 1e15) was 0.0470 (true 0.0455);
//   AlmStats.pchisq(1e5, 1e5) was 0.316 (true 0.5006): its series stopped after 200 terms;
//   AlmStats.qt(NaN, 3) returned -0.99999 and AlmStats.pt(2, Infinity) returned NaN.
// Large degrees of freedom come from Satterthwaite-type formulas when a variance component is ~0.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const T = require(path.join(ROOT, 'shared/upper-tail.js'));
const S = require(path.join(ROOT, 'shared/stats-qt.js'));
const rel = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${msg}: got ${a}, reference ${b}, rel ${Math.abs(a - b) / Math.abs(b)}`);

test('AlmTail.ptUpper keeps its accuracy for df from 1e7 to 1e18', () => {
  const R = [[3, 1e7, 0.0013499013555185806, 1e-9], [3, 1e8, 0.0013498983640187472, 1e-9], [2, 1e9, 0.022750132083156623, 1e-10],
    [0.5, 1e10, 0.3085375387314879, 1e-10], [2, 1e12, 0.022750131948314184, 1e-10], [-2, 1e12, 0.9772498680516858, 1e-12],
    [30, 1e12, 4.906714922964663e-198, 1e-8], [2, 1e15, 0.022750131948179344, 1e-10], [5, 1e15, 2.8665157187924225e-07, 1e-10],
    [10, 1e18, 7.619853024160546e-24, 1e-10]];
  for (const [t, df, ref, tol] of R) rel(T.ptUpper(t, df), ref, tol, `ptUpper(${t}, ${df})`);
  // continuity across the switch to the large-df formula and towards the normal limit
  rel(T.ptUpper(2, 0.99e8), T.ptUpper(2, 1.01e8), 5e-9, 'ptUpper continuous at df = 1e8');   // the two true values differ by 1e-9
  rel(T.ptUpper(2, 1e300), T.pnormUpper(2), 1e-14, 'ptUpper(2, 1e300) is the normal tail');
});

test('AlmTail.pfUpper keeps its accuracy for df2 from 1e9 to 1e15', () => {
  const R = [[3, 2, 1e9, 0.049787068815947556, 1e-7], [4, 1, 1e10, 0.0455002639233539, 5e-7], [1.2, 50, 1e11, 0.15724202731506465, 5e-7],
    [3, 2, 1e12, 0.049787068368312024, 1e-8], [1.5, 10, 1e12, 0.13206185628963465, 1e-8], [30, 3, 1e12, 2.190570123624236e-19, 1e-7],
    [4, 1, 1e15, 0.04550026389635869, 1e-9]];
  for (const [f, d1, d2, ref, tol] of R) rel(T.pfUpper(f, d1, d2), ref, tol, `pfUpper(${f}, ${d1}, ${d2})`);
});

test('AlmStats.pchisq is right for large df and at the ends of the support', () => {
  const R = [[10, 3, 0.9814338645369568], [0.5, 7, 0.0005535186095750345], [50, 2, 0.9999999999861121], [1000, 1000, 0.5059471461707603],
    [2100, 2000, 0.9413288886226819], [5000, 5000, 0.5026596211076548], [20000, 20000, 0.5013298083399552], [100000, 100000, 0.5005947081047933]];
  for (const [x, df, ref] of R) rel(S.pchisq(x, df), ref, df >= 5000 ? 1e-10 : 1e-12, `pchisq(${x}, ${df})`);
  assert.equal(S.pchisq(0, 3), 0); assert.equal(S.pchisq(-1, 3), 0); assert.equal(S.pchisq(Infinity, 3), 1);
  assert.ok(Number.isNaN(S.pchisq(NaN, 3))); assert.ok(Number.isNaN(S.pchisq(3, NaN))); assert.ok(Number.isNaN(S.pchisq(3, -1)));
});

test('AlmStats.qt and pt do not turn NaN or infinite df into a plausible number', () => {
  assert.ok(Number.isNaN(S.qt(NaN, 3)), `qt(NaN, 3) = ${S.qt(NaN, 3)}`);
  assert.ok(Number.isNaN(S.qt(0.975, NaN)));
  // a probability outside [0, 1] has no quantile (qnorm(1.5) and qt(1.5, 3) returned Infinity, qnorm(-0.2) -Infinity)
  for (const v of [S.qnorm(1.5), S.qnorm(-0.2), S.qt(1.5, 3), S.qt(-0.2, 3)]) assert.ok(Number.isNaN(v), String(v));
  assert.equal(S.qnorm(0), -Infinity); assert.equal(S.qnorm(1), Infinity); assert.equal(S.qt(0, 3), -Infinity); assert.equal(S.qt(1, 3), Infinity);
  rel(S.pt(2, Infinity), 0.9772498680518208, 1e-12, 'pt(2, Inf)');
  rel(S.pt(-2, Infinity), 0.02275013194817921, 1e-12, 'pt(-2, Inf)');
  rel(S.pt(2, 1e15), 0.9772498680518207, 1e-12, 'pt(2, 1e15)');
  rel(S.pt(-2, 1e12), 0.022750131948314184, 1e-10, 'pt(-2, 1e12)');
  rel(S.pt(-10, 1e18), 7.619853024160546e-24, 1e-9, 'pt(-10, 1e18)');
  rel(S.qt(0.975, Infinity), 1.959963984540054, 1e-12, 'qt(0.975, Inf)');
  rel(S.qt(0.975, 1e15), 1.959963984540054, 1e-9, 'qt(0.975, 1e15)');
  // unchanged ordinary values
  rel(S.pt(2, 5), 0.9490302605850708, 1e-12, 'pt(2, 5)'); rel(S.qt(0.975, 3), 3.182446305284263, 1e-9, 'qt(0.975, 3)');
});
