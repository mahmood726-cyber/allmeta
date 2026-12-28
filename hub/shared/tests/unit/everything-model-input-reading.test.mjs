// everything-model page: how the data box is read, and what is shown.
// Found by driving the page while checking PR #1030 (all four were on main):
//  1. Decimal commas were misread without a word: "S1,2020,p,-0,30,0,010" became yi = -0, vi = 30 (parseFloat of
//     the 4th and 5th comma-separated fields), and the page showed a pooled effect of 0.0000 (SE 3.19).
//  2. parseFloat read "-0.2x" as -0.2 and "0.5kg" as 0.5; rows with a missing or non-numeric value vanished
//     without a word while the fit went on with the rest.
//  3. With effects in small units (1e-4) tau2 and the SEs were printed as 0.0000 (fixed 4 decimals).
//  4. After the data box was edited, the previous fit stayed on screen until Fit was pressed again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage } from './helpers/page-vm.mjs';

const page = () => {
  const p = loadPage('everything-model/index.html', { shared: ['shared/everything-model.js'], pick: (s) => /AlmEverythingModel\.fit/.test(s) });
  p.el('f-bias-scale').value = '0';
  return p;
};
const fit = (p, text) => { p.el('src').value = text; p.fire('btn-run'); };
const HEAD = 'study,time,outcome,yi,vi\n';

test('decimal commas are not read as other numbers: the lines are named and nothing is fitted from them', () => {
  const p = page();
  fit(p, HEAD + 'S1,2020,p,-0,30,0,010\nS2,2020,p,-0,25,0,011\nS3,2020,p,-0,40,0,014');
  assert.equal(p.el('qs:#mu tbody').innerHTML, '', 'no estimates from misread rows');
  assert.match(p.el('input-issues').textContent, /line 2: 7 fields/);
  assert.match(p.el('input-issues').textContent, /decimal point/i);
  assert.equal(p.ctx.__almLastEverything(), null);
  // 6 fields whose last one is a number is a split decimal too ("-0,3" and "0.01"), not a RoB label
  fit(p, HEAD + 'S1,2020,p,-0,3,0.01\nS2,2020,p,-0.25,0.011\nS3,2020,p,-0.40,0.014\nS4,2020,p,-0.10,0.014');
  assert.match(p.el('input-issues').textContent, /line 2: /);
  assert.equal(p.ctx.__almLastEverything(), null, 'one unreadable row refuses the whole fit');
  assert.match(p.el('meta').textContent, /Input refused/);
});

test('a value that is not a whole number field is refused by line, not truncated or dropped silently', () => {
  const p = page();
  fit(p, HEAD + 'S1,2020,p,-0.30,0.010\nS2,2020,p,abc,0.011\nS3,2020,p,-0.40,\nS4,2020,p,-0.2x,0.014\nS5,2020,p,-0.1,0.02\nS6,2020,p,-0.2,0\nS7,2020,p,-0.3,0.02\n# a comment\n\nS8,2020,p');
  const t = p.el('input-issues').textContent;
  for (const re of [/line 3: "abc" is not a number/, /line 4: /, /line 5: "-0\.2x" is not a number/, /line 7: variance not > 0/, /line 11: 3 fields/]) assert.match(t, re);
  assert.doesNotMatch(t, /line (2|6|8|9|10):/);
  assert.equal(p.ctx.__almLastEverything(), null);
  assert.equal(p.el('qs:#mu tbody').innerHTML, '');
  fit(p, HEAD + 'S1,2020,p,-0.30,0.010\nS5,2020,p,-0.1,0.02\nS7,2020,p,-3e-1,2E-2,low');
  assert.equal(p.el('input-issues').textContent, '', 'a clean input leaves no notice (scientific notation is a number)');
});

test('effects in small units: tau2, estimates and SEs are not printed as 0.0000', () => {
  const p = page();
  fit(p, HEAD + 'S1,2020,p,-0.00030,0.000000010\nS2,2020,p,-0.00025,0.000000011\nS3,2020,p,-0.00090,0.000000014\nS4,2020,p,0.0002,0.00000001');
  const r = p.ctx.__almLastEverything();
  assert.ok(r.tau2_delta > 1e-8 && r.tau2_delta < 1e-6);
  assert.doesNotMatch(p.el('meta').innerHTML, />0\.0000</, 'tau2');
  assert.ok(p.el('meta').innerHTML.includes('>' + r.tau2_delta.toPrecision(3) + '<'), p.el('meta').innerHTML);
  assert.ok(p.el('qs:#mu tbody').innerHTML.includes(r.mu.p.se.toPrecision(3)), p.el('qs:#mu tbody').innerHTML);
  // the default example is printed as before, and a tau2 of 0 (to rounding) is still 0.0000, not 1e-17
  fit(p, HEAD + 'S1,2020,p,-0.30,0.010\nS2,2020,p,-0.25,0.011\nS3,2021,p,-0.40,0.014\nS4,2021,p,-0.35,0.014');
  assert.match(p.el('meta').innerHTML, />0\.0000</);
  assert.doesNotMatch(p.el('meta').innerHTML + p.el('qs:#delta tbody').innerHTML, /e-\d/);
});

test('editing the data or the bias scale clears the previous fit', () => {
  const p = page();
  for (const id of ['src', 'f-bias-scale']) {
    fit(p, HEAD + 'S1,2020,p,-0.30,0.010\nS2,2020,p,-0.25,0.011\nS3,2020,p,-0.40,0.014');
    assert.notEqual(p.el('qs:#mu tbody').innerHTML, '');
    p.fire(id, 'input');
    for (const t of ['mu', 'gamma', 'delta']) assert.equal(p.el(`qs:#${t} tbody`).innerHTML, '');
    assert.equal(p.ctx.__almLastEverything(), null);
    assert.match(p.el('meta').innerHTML, /changed/i);
  }
});
