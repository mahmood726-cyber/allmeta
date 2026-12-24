// RoBMA 5.0.0 fault-register benchmark, lane B, fault class F3 (reference level of a factor and its labelling).
// dta-sroc, bivariate meta-regression on a category in the last column. The model itself is sound (treatment coding
// WITH an intercept; pinned in robma-bench-b-factor-coding.test.mjs). What is wrong is how the reference is told:
//  * the hint says "the alphabetically first category as reference (as in R)", but the page sorts by code unit, so
//    every capital letter comes before every lower-case one: for the categories "a-US", "b-MRI", "CT" the reference
//    is CT, where a reader (and R's factor() in the usual locales: a-US < b-MRI < CT) expects a-US;
//  * the coefficient table has a row "(Intercept)" and rows "covariate = <category>", and nowhere names the
//    reference category the intercept stands for; neither does the JSON export.
// So the intercept (logit sensitivity 1.622 = sensitivity 0.835, CT) is read as the accuracy of a-US (0.357 = 0.588).
// Reference numbers: hand WLS in numpy, see robma-bench-b-factor-coding.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../../../../dta-sroc/index.html', import.meta.url), 'utf8');
const cut = (from, to) => html.slice(html.indexOf(from), html.indexOf(to, html.indexOf(from)));
const designFor = new Function(cut('function designFor(studies)', '// One analysis of the current state') + '; return designFor;')();
const coefTableHtml = new Function('fmt', 'escapeXml', 'METHOD_LABEL', cut('function coefTableHtml(mr', 'function hsrocHtml(b)') + '; return coefTableHtml;')(
  (v, d) => Number(v).toFixed(d), s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'), { reml: 'REML', fixed: 'fixed' });
const covs = ['b-MRI', 'CT', 'a-US', 'b-MRI', 'CT', 'a-US'];
const mr = { method: 'reml', coefTable: ['(Intercept)', 'covariate = a-US', 'covariate = b-MRI'].map((term, i) => ({ outcome: 'logit sensitivity', term, estimate: [1.6219, -1.2647, -0.7619][i], se: 0.15, ci: [0, 1], p: 0.01 })) };

test('the design names its reference category', () => {
  const d = designFor(covs.map(c => ({ cov: c })));
  assert.deepEqual(d.levels, ['CT', 'a-US', 'b-MRI']);
  assert.equal(d.reference, 'CT');
  assert.equal(designFor(['1', '2', '3'].map(c => ({ cov: c }))).reference, undefined, 'a numeric covariate has no reference category');
});

test('the coefficient table says which category the intercept stands for', () => {
  const d = designFor(covs.map(c => ({ cov: c })));
  const out = coefTableHtml(mr, d);
  assert.match(out, /Reference category: CT/, 'shown: ' + out.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 400));
  assert.match(out, /<caption>Bivariate meta-regression \(REML\): coefficients on the logit scale<\/caption>/, 'the caption is unchanged');
  // a numeric covariate: no such note
  assert.doesNotMatch(coefTableHtml(mr, designFor(['1', '2', '3'].map(c => ({ cov: c })))), /Reference category/);
  // a category name is escaped
  assert.match(coefTableHtml(mr, designFor(['<b>', 'x', '<b>', 'x'].map(c => ({ cov: c })))), /Reference category: &lt;b>/);
});

test('the hint states the real order, and the export carries the reference category', () => {
  assert.doesNotMatch(html, /alphabetically first category as reference \(as in R\)/);
  assert.match(html, /capital letters sort before lower-case ones/);
  assert.match(html, /reference_category:/);
});
