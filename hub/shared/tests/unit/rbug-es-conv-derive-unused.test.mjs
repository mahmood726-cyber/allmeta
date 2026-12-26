// effect-size-converter, "Derive estimate / SE": the button uses one source (a complete CI, else t, else F, else the
// Wald p-value). Other sources that were filled in were dropped without a word, and a t or F silently replaced the
// point estimate already entered. (Fault class "an argument that is silently ignored" of a register of faults
// reported in the R package effectsize, rows C008 and C025.) The derived numbers are unchanged; the result now
// names what was not used.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { page } from './_rbug-es-conv-page.mjs';

const p = page();

test('a single source gives the same numbers and no "not used" note', () => {
  const rows = p.derive({ 'in-type': 'SMD', 'der-t': 2.1, 'der-n1': 10, 'der-n2': 10 });
  assert.ok(Math.abs(p.row(rows, "SMD (Hedges' g)").point - 0.8993722538786262) < 1e-15);
  assert.doesNotMatch(p.warn(), /not used|replaced/);
  p.derive({ 'in-type': 'OR', 'in-est': 2, 'der-lo': 1.2, 'der-hi': 3.3, 'der-scale': 'log' });
  assert.doesNotMatch(p.warn(), /not used|replaced/);
  p.derive({ 'in-type': 'MD', 'in-est': 1, 'der-p': 0.05 });
  assert.doesNotMatch(p.warn(), /not used|replaced/);
});

test('t and a contradicting F: t is used, and the result says the F-statistic was not', () => {
  const rows = p.derive({ 'in-type': 'SMD', 'der-t': 2.1, 'der-f': 9, 'der-f-sign': '-1', 'der-n1': 10, 'der-n2': 10 });
  assert.ok(Math.abs(p.row(rows, "SMD (Hedges' g)").point - 0.8993722538786262) < 1e-15, 'numbers unchanged');
  assert.match(p.warn(), /Derived Hedges' g/);
  assert.match(p.warn(), /Used the t-statistic only; not used: the F-statistic/);
});

test('a CI with a p-value and a t: the CI is used and both others are named', () => {
  const rows = p.derive({ 'in-type': 'SMD', 'in-est': 0.4, 'der-t': 2.1, 'der-p': 0.5, 'der-lo': 0.1, 'der-hi': 0.7, 'der-scale': 'raw', 'der-n1': 10, 'der-n2': 10 });
  assert.ok(Math.abs(rows[0].se - 0.6 / (2 * 1.959963984540054)) < 1e-15, 'SE from the CI, as before');
  assert.match(p.warn(), /Used a complete CI only; not used: the t-statistic, the Wald p-value/);
  assert.match(p.warn(), /logit OR conversion assumes/, 'the standing note is kept');
  const or = p.derive({ 'in-type': 'OR', 'in-est': 2, 'der-lo': 1.2, 'der-hi': 3.3, 'der-p': 0.5, 'der-scale': 'log' });
  assert.ok(Math.abs(p.row(or, 'OR').se - Math.log(3.3 / 1.2) / (2 * 1.959963984540054)) < 1e-15);
  assert.match(p.warn(), /Used a complete CI only; not used: the Wald p-value/);
});

test('t with a p-value, and an estimate entered before: p is named and the replaced estimate is reported', () => {
  p.derive({ 'in-type': 'SMD', 'in-est': 0.4, 'der-t': 2.1, 'der-p': 0.5, 'der-n1': 10, 'der-n2': 10 });
  assert.match(p.warn(), /Used the t-statistic only; not used: the Wald p-value/);
  assert.match(p.warn(), /The point estimate entered before \(0\.4\) was replaced by the derived Hedges' g/);
  assert.equal(p.el('in-est').value, String(0.8993722538786262));
});

test('a refusal still shows only the refusal', () => {
  assert.equal(p.derive({ 'in-type': 'SMD', 'der-t': 2.1, 'der-f': 9, 'der-n1': 1, 'der-n2': 10 }).length, 0);
  assert.match(p.warn(), /^Error: Both independent group sizes/);
  assert.doesNotMatch(p.warn(), /not used/);
});

test('the E-value widget says which measures its rare-outcome box changes', () => {
  const html = readFileSync(new URL('../../../../effect-size-converter/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="ev-rare" type="checkbox"> rare outcome \(changes OR and HR only\)/);
});
