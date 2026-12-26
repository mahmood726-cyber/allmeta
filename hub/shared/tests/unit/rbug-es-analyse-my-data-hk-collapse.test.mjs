// analyse-my-data: a Hartung-Knapp interval that has collapsed (identical study estimates, Q = 0) or shrunk
// (Q < k - 1) was printed as "95% CI 0.500 to 0.500" followed by "The interval excludes 0, so the average effect is
// statistically distinguishable from no effect", and the caution said the adjustment "is wider and safer here".
// Fault class: a zero-width interval that claims certainty (effectsize register rows C010, C019, C020, C040).
// Reference: metafor 4.8-0 rma(test = "knha") and rma() (rbug-es-analyse-my-data-hk-collapse.R -> .json, R 4.5.1 in webR).
// metafor returns the same zero-width limits; the numbers on the page are unchanged by the fix, only the text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const A = require('../../../../shared/analyse-my-data.js');
const REF = JSON.parse(readFileSync(new URL('./rbug-es-analyse-my-data-hk-collapse.json', import.meta.url), 'utf8'));
const fxOf = (c, scale) => ({ studies: c.yi.map((y, i) => ({ label: 'S' + (i + 1), yi: y, vi: c.vi[i] })), scale: scale || 'identity', measure: scale === 'log' ? 'RR' : 'effect', type: 'effect-se' });
const close = (a, b, tol) => Math.abs(a - b) <= (tol || 1e-6) * Math.max(1, Math.abs(b));

test('numbers: Hartung-Knapp limits still equal metafor, and the unadjusted limits kept beside them equal metafor too', () => {
  for (const [name, c] of Object.entries(REF)) {
    const an = A.analyse(fxOf(c));
    assert.ok(close(an.mu, c.mu) && close(an.lo, c.hk_lo, 1e-5) && close(an.hi, c.hk_hi, 1e-5), name + ' HK');
    assert.ok(an.plain && close(an.plain.lo, c.z_lo, 1e-5) && close(an.plain.hi, c.z_hi, 1e-5), name + ' unadjusted');
  }
});

test('identical estimates: no significance claim from a zero-width interval; the unadjusted interval is given', () => {
  const fx = fxOf(REF.identical2), an = A.analyse(fx), text = A.interpret(fx, an).join(' ');
  assert.equal(an.hkCollapsed, true);
  assert.doesNotMatch(text, /statistically distinguishable/);
  assert.match(text, /Hartung-Knapp interval has no width because the study estimates are identical/);
  assert.match(text, /Without the adjustment the 95% CI is 0\.223 to 0\.777, which excludes 0\./);
});

test('identical ratios (three studies): same, on the ratio scale, and the collapsed prediction interval is not interpreted', () => {
  const fx = fxOf(REF.identical3, 'log'), an = A.analyse(fx), text = A.interpret(fx, an).join(' ');
  assert.equal(an.hkCollapsed, true);
  assert.doesNotMatch(text, /statistically distinguishable|stays on one side/);
  assert.match(text, /Without the adjustment the 95% CI is 2\.65 to 3\.81, which excludes 1\./);
  assert.match(text, /prediction interval \(3\.18 to 3\.18\) has collapsed for the same reason/);
});

test('almost identical estimates: flagged as almost no width', () => {
  const fx = fxOf(REF.close3), an = A.analyse(fx), text = A.interpret(fx, an).join(' ');
  assert.equal(an.hkCollapsed, true);
  assert.match(text, /almost no width because the study estimates are almost identical/);
  assert.doesNotMatch(text, /statistically distinguishable/);
});

test('narrower but not collapsed: says the wider interval is the cautious one', () => {
  const fx = fxOf(REF.close2), an = A.analyse(fx), text = A.interpret(fx, an).join(' ');
  assert.equal(an.hkNarrow, true); assert.equal(an.hkCollapsed, false);
  assert.match(text, /narrower here than the unadjusted interval \(0\.012 to 0\.597\)/);
  // unadjusted interval includes the null while the Hartung-Knapp one excludes it
  const fx2 = fxOf({ yi: [0.30, 0.31], vi: [0.09, 0.1] }), an2 = A.analyse(fx2), t2 = A.interpret(fx2, an2).join(' ');
  assert.ok(an2.lo > 0 && an2.plain.lo < 0);
  assert.match(t2, /not secure/);
  assert.doesNotMatch(t2, /statistically distinguishable/);
});

test('ordinary heterogeneous data: wording unchanged, no Hartung-Knapp remark', () => {
  const fx = fxOf(REF.spread4), an = A.analyse(fx), text = A.interpret(fx, an).join(' ');
  assert.equal(an.hkNarrow, false); assert.equal(an.hkCollapsed, false);
  assert.doesNotMatch(text, /Hartung-Knapp/);
  assert.match(text, /The interval includes 0 \(no effect\)/);
});

test('the caution no longer promises that Hartung-Knapp is wider', () => {
  const fx = fxOf(REF.identical2), rec = A.recommend({ type: 'effect-se' }, fx, A.analyse(fx), []);
  assert.doesNotMatch(JSON.stringify(rec), /which is wider and safer here/);
});

test('identical proportions: the collapsed interval is explained although there is no null value', () => {
  // logit(0.1) = -2.1972, vi = 1/10 + 1/90 = 1/9 each; unadjusted: -2.1972 +- 1.96 * sqrt(1/27) -> 0.0708 to 0.1394
  const t = A.parseTable('study,events,total\nA,10,100\nB,10,100\nC,10,100'), d = A.detect(t), fx = A.toEffects(t, d, {}), an = A.analyse(fx);
  const text = A.interpret(fx, an).join(' ');
  assert.equal(d.type, 'proportion'); assert.equal(an.hkCollapsed, true);
  assert.match(text, /interval has (almost )?no width because the study estimates are/);
  assert.match(text, /Without the adjustment the 95% CI is 0\.071 to 0\.139\./);
});
