// A reference typed into the multi-outcome NMA page that is not a treatment of the table is refused by name, and nothing is
// calculated. Until this fix the page replaced it with the first treatment by name without a word ("placebo" for a table
// with "Placebo" gave "Ref = Drug X"), so every effect was reported against a comparator the user had not chosen and
// the sign of every "vs reference" estimate was the wrong way round for what they asked. A blank box still means
// "first by name". The network pages nmi and bayesian-nma refuse in the same way.
// node --test hub/shared/tests/unit/multi-outcome-nma-reference.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

const DATA = [
  'S1,Drug X,Placebo,-0.30,0.10,0.20,0.10',
  'S2,Drug X,Drug Y,-0.20,0.12,0.10,0.12',
  'S3,Placebo,Drug Y,0.15,0.15,0.00,0.14',
  'S4,Drug Y,Drug X,0.25,0.20,-0.10,0.20',
].join('\n');

function run(ref) {
  const p = loadPage('multi-outcome-nma/index.html', { shared: ['shared/multi-outcome-nma.js'], pick: s => s.includes('AlmMultiOutcomeNMA.fit') });
  p.el('src').value = DATA; p.el('f-ref').value = ref; p.fire('btn-run');
  return { p, meta: text(p.el('meta').innerHTML), fit: p.ctx.__almLastMultiOutcomeNMA && p.ctx.__almLastMultiOutcomeNMA(),
    rows: text(p.ctx.document.querySelector('#effects tbody').innerHTML) };
}

test('multi-outcome-nma: a typed reference that is not in the table is refused, naming the treatments', () => {
  for (const ref of ['placebo', 'Pbo', 'Placebo ']) {   // wrong capitals, unknown name (the box is trimmed, so the last is the control)
    const r = run(ref);
    if (ref === 'Placebo ') { assert.ok(r.fit, 'a trailing space is trimmed, as before'); continue; }
    assert.equal(r.fit, null, ref + ': no fit may be kept');
    assert.match(r.meta, /Nothing was calculated/, ref);
    assert.ok(r.meta.includes(ref) && r.meta.includes('Drug X') && r.meta.includes('Placebo'), ref + ' -> ' + r.meta);
    assert.equal(r.rows, '', ref + ': no effects table beside a refusal');
    assert.ok(!/Ref = /.test(r.meta), ref + ': must not report a reference it did not use');
  }
});

test('multi-outcome-nma: a reference that is in the table is used; a blank box means the first by name', () => {
  const ok = run('Placebo');
  assert.ok(ok.fit && ok.fit.reference === 'Placebo', ok.meta);
  assert.match(ok.meta, /Ref = Placebo/);
  const auto = run('');
  assert.ok(auto.fit && auto.fit.reference === 'Drug X', auto.meta);
});
