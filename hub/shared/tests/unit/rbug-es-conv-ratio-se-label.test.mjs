// effect-size-converter conversion table: every ratio row (OR, RR, HR, IRR) shows the SE of the LOG ratio, and its
// note must say so. The "OR (logit approximation)" row made from an SMD did not: OR 2.477 with "SE 0.363" read as
// the SE of the odds ratio itself (which would be about 0.90 by the delta method).
// (Fault class "an SE carried over from another scale without a label" of a register of faults reported in the
// R package effectsize, row C066.) Numbers are unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { page } from './_rbug-es-conv-page.mjs';

const p = page();
const RATIO = /^(OR|RR|HR|IRR)(\b|\s|$)/;

test('every ratio row with an SE is labelled as a log-scale SE, for every input type', () => {
  const inputs = [
    { 'in-type': 'OR', 'in-est': 2, 'in-se': 0.2, 'ctx-p0': 0.2 },
    { 'in-type': 'RR', 'in-est': 1.5, 'in-se': 0.2, 'ctx-p0': 0.2 },
    { 'in-type': 'HR', 'in-est': 0.7, 'in-se': 0.1 },
    { 'in-type': 'IRR', 'in-est': 0.7, 'in-se': 0.1 },
    { 'in-type': 'SMD', 'in-smd-kind': 'd', 'in-est': 0.5, 'in-se': 0.2 },
    { 'in-type': 'SMD', 'in-smd-kind': 'g', 'in-est': 0.5, 'in-se': 0.2, 'der-n1': 12, 'der-n2': 14 },
  ];
  let checked = 0;
  for (const v of inputs) for (const r of p.convert(v)) {
    if (!RATIO.test(r.scale) || !Number.isFinite(r.se)) continue;
    assert.match(r.note, /log-scale SE/, `${v['in-type']} -> ${r.scale}: note "${r.note}"`);
    // and the limits are the log-scale Wald limits of that SE
    assert.ok(Math.abs(Math.log(r.hi / r.lo) - 2 * 1.959963984540054 * r.se) < 1e-12, r.scale);
    checked++;
  }
  assert.ok(checked >= 7, `ratio rows checked: ${checked}`);
});

test('the SMD -> OR row keeps its numbers: OR = exp(d pi / sqrt(3)), SE(ln OR) = SE(d) pi / sqrt(3)', () => {
  const r = p.row(p.convert({ 'in-type': 'SMD', 'in-est': 0.5, 'in-se': 0.2 }), 'OR (logit approximation)');
  assert.ok(Math.abs(r.point - Math.exp(0.5 * Math.PI / Math.sqrt(3))) < 1e-12);
  assert.ok(Math.abs(r.se - 0.2 * Math.PI / Math.sqrt(3)) < 1e-15);
  assert.match(r.note, /latent-logistic distributional assumption; not an observed binary odds ratio/);
});
