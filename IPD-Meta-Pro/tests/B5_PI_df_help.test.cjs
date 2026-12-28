'use strict';
// B5: the formula card must describe the main analysis, and help must distinguish
// the separate Enhanced and advanced-methods HKSJ prediction intervals.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(process.env.IPD_TEST_PAGE || path.join(root, 'ipd-meta-pro.html'), 'utf8');
const read = file => fs.readFileSync(path.join(root, 'dev/modules', file), 'utf8');

for (const [name, help, formula] of [
  ['shipped page', html, html],
  ['development modules', read('01_body_html.html'), read('02_20_virtual-scroller.js')],
]) {
  test(`${name}: help distinguishes the main PI from the k-2 panels`, () => {
    const line = help.match(/<li><strong>Prediction interval of the main analysis:<\/strong>(.*?)<\/li>/);
    assert.ok(line, 'prediction-interval help is present');
    assert.match(line[1], /t-distribution with k-1 df/);
    assert.match(line[1], /Enhanced prediction-interval panel uses t with max\(1, k-2\) df/);
    assert.match(line[1], /HKSJ prediction interval in the advanced-methods module uses t with k-2 df/);
  });

  test(`${name}: formula card uses k-1 for the main analysis`, () => {
    const card = formula.match(/predictionInterval:\s*\{\s*title: "Prediction Interval",([\s\S]*?)\n\s*\}/);
    assert.ok(card, 'prediction-interval formula card is present');
    assert.match(card[1], /t_\{k-1, 1-\\\\alpha\/2\}/);
    assert.match(card[1], /k-1 df \(main analysis/);
    assert.match(card[1], /Enhanced.*max\(1, k-2\).*HKSJ.*k-2/);
  });
}

test('the shipped main analysis actually uses k-1 df', () => {
  const code = html.match(/predictionInterval: \(result, confLevel = 0\.95\) => \{([\s\S]*?)\n\s*\},/);
  assert.ok(code, 'main analysis prediction-interval function is present');
  assert.match(code[1], /const k = result\.df \+ 1;/);
  assert.match(code[1], /Stats\.tQuantile\(1 - \(1 - confLevel\) \/ 2, k - 1\)/);
});
