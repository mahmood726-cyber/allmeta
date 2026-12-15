// extract: the effect-size reader only knew "." decimals and the ASCII "-" sign. Lancet-style
// abstracts write decimals with a middle dot (0·75) and many journals write minus as U+2212
// (or an en dash); those effects were silently not extracted, and a CI whose lower bound used
// U+2212 was dropped too. The page's own extractEffects is run here (pulled from index.html).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../../../extract/index.html', import.meta.url), 'utf8');
function grab(name) {
  const i = html.indexOf('function ' + name + '(');
  assert.ok(i >= 0, name);
  let d = 0;
  for (let p = html.indexOf('{', i); p < html.length; p++) {
    if (html[p] === '{') d++;
    else if (html[p] === '}' && --d === 0) return html.slice(i, p + 1);
  }
}
const src = html.slice(html.indexOf('var MEASURE_CANON'), html.indexOf('function extractEffects'));
const extractEffects = new Function(grab('num') + '\n' + src + '\n' + grab('extractEffects') + '\nreturn extractEffects;')();
const got = t => extractEffects(t).map(e => [e.measure, e.point, e.lo, e.hi]);

test('Lancet middle-dot decimals are read', () => {
  assert.deepEqual(got('hazard ratio 0\u00b775 (95% CI 0\u00b762\u20130\u00b791)'), [['HR', 0.75, 0.62, 0.91]]);
  assert.deepEqual(got('odds ratio 1\u00b734 (95% CI 1\u00b710 to 1\u00b763)'), [['OR', 1.34, 1.1, 1.63]]);
});

test('U+2212 and en-dash minus signs are read', () => {
  assert.deepEqual(got('mean difference \u22122.3 (95% CI \u22124.1 to \u22120.5)'), [['MD', -2.3, -4.1, -0.5]]);
  assert.deepEqual(got('MD 1.2 (95% CI \u22120.4 to 2.8)'), [['MD', 1.2, -0.4, 2.8]]);
  assert.deepEqual(got('SMD \u20130\u00b742 (95% CI \u20130\u00b761 to \u20130\u00b723)'), [['SMD', -0.42, -0.61, -0.23]]);
});

test('ASCII forms are unchanged', () => {
  assert.deepEqual(got('HR 0.75 (95% CI 0.62-0.91)'), [['HR', 0.75, 0.62, 0.91]]);
  assert.deepEqual(got('mean difference -2.3 (95% CI -4.1 to -0.5)'), [['MD', -2.3, -4.1, -0.5]]);
  assert.deepEqual(got('odds ratio 1.5 (95% CI 1.1\u20132.0)'), [['OR', 1.5, 1.1, 2]]);
});
