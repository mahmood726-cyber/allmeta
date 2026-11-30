const { test } = require('node:test');
const assert = require('node:assert/strict');
const { page } = require('./held-page.cjs');
test('F20: describe the proposed UWLS role without an unconditional recommendation', () => {
  const { html, el } = page();
  console.log('Built-in interpretation:', el('interp').innerHTML);
  console.log('Built-in table:', el('out').innerHTML);
  assert.ok(el('interp').innerHTML.startsWith('<strong>Multiplicative (UWLS) is highlighted.</strong> '));
  assert.ok(html.includes('UWLS has been proposed as a primary estimator, notably for observational evidence (Stanley &amp; Doucouliagos 2015); this page compares the estimators and does not assess which assumptions or bias mechanisms apply to your data.'));
  assert.ok(html.includes('UWLS (multiplicative) has been proposed as the primary estimate for observational syntheses;'));
  assert.doesNotMatch(html, /Recommended as the primary estimator|recommended as the <strong>primary<\/strong>|make UWLS \(multiplicative\) the primary estimate/);
});
