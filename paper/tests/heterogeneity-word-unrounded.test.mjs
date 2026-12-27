// Run: node --test paper/tests/heterogeneity-word-unrounded.test.mjs
// The word for I² (low, moderate, substantial, considerable) follows the unrounded value, as in shared/analyse-my-data.js;
// only the printed number is rounded. 29.96 is printed as 30.0 but is below 30.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const src = fs.readFileSync(new URL('../assets/js/paper-studio.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const fn = (name, next) => src.slice(src.indexOf(`  function ${name}(`), src.indexOf(next, src.indexOf(`  function ${name}(`)));
function narrative(results, after) {
  const PS = { state: { analysis: {}, pico: {}, studentText: {} } };
  const ctx = vm.createContext({ PS, window: { RapidMeta: { state: { results } } }, document: { querySelector: () => null }, scrapeCertainty: () => '', round2: String, console });
  vm.runInContext(fn('fillFromRapidMeta', '\n  }\n') + '\n  }\n' + fn('buildResultsNarrative', '\n  }\n') + '\n  }\nthis.fill = fillFromRapidMeta; this.text = buildResultsNarrative;', ctx);
  ctx.fill();
  if (after) after(PS.state.analysis);
  return ctx.text();
}
const word = (i2, after) => narrative({ k: 6, or: 0.8, lci: 0.7, uci: 0.9, i2 }, after).match(/heterogeneity was (\w+) \(I² = ([\d.]+)%/).slice(1).join(' ');

test('just below a band limit the lower word is kept, with the rounded number', () => {
  assert.equal(word(29.96), 'low 30.0');
  assert.equal(word(59.96), 'moderate 60.0');
  assert.equal(word(74.96), 'substantial 75.0');
});
test('at and above the limits, and away from them', () => {
  assert.deepEqual([0, 30, 60, 75, 99].map(v => word(v)), ['low 0.0', 'moderate 30.0', 'substantial 60.0', 'considerable 75.0', 'considerable 99.0']);
});
test('a saved paper that holds only the printed value, or an edited value, is read from that value', () => {
  assert.equal(word(29.96, a => { delete a.i2Exact; }), 'moderate 30.0');
  assert.equal(word(29.96, a => { a.i2 = '80.0'; }), 'considerable 80.0');
});
