// Treatment labels that read the same on screen but are different strings must be named, not silently analysed
// as two treatments.
//
// Class: the mirror image of labels merged by punctuation (reported for multinma, rows 13/14 of the 23 Dec 2026
// audit). Here nothing is merged, but "Drug A" typed with a non-breaking space (as pasted from Word, Excel or a PDF),
// "Café" stored as letter + combining accent, or "placebo" against "Placebo" each became a second treatment with an
// identical-looking row in the league table and ranking, with no message on the nma page. nma-inconsistency already
// named case and spacing; it now also names the stored form of an accented letter.
// The labels are still analysed as typed (netmeta does the same); the page now says so.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { loadPage } from './helpers/page-vm.mjs';

const nma = () => loadPage('nma/index.html', {
  shared: ['shared/ma-studies-v1.js', 'shared/ma-comparisons-v1.js', 'shared/nma-multiarm-v1.js'],
  pick: s => s.includes('__almNmaCompute'),
}).ctx;

const NBSP = 'Drug\u00a0A', NFD = 'Cafe\u0301', NFC = 'Caf\u00e9';

test('nma: a non-breaking space, a decomposed accent and letter case are each named', () => {
  const c = nma();
  const r = c.__almNmaCompute([
    's1, Drug A, B, -0.5, 0.2', `s2, ${NBSP}, B, -0.9, 0.3`, 's3, Drug A, C, 0.1, 0.2', 's4, B, C, 0.5, 0.2',
    `s5, ${NFC}, B, 0.1, 0.2`, `s6, ${NFD}, C, 0.2, 0.2`, 's7, placebo, B, 0.1, 0.2', 's8, Placebo, C, 0.1, 0.2',
  ].join('\n'));
  assert.equal(r.error, undefined);
  assert.equal(r.treatments.length, 8, 'labels are analysed as typed');
  assert.equal(r.notes.length, 3);
  const all = r.notes.join('\n');
  assert.ok(all.includes(`\u201cDrug A\u201d and \u201c${NBSP}\u201d`), all);
  assert.ok(all.includes(NFC) && all.includes(NFD));
  assert.ok(/\u201cplacebo\u201d and \u201cPlacebo\u201d/.test(all));
  assert.ok(r.notes.every(n => /2 different treatments/.test(n)));
});

test('nma: distinct labels get no note (prefixes, punctuation, numerals)', () => {
  const c = nma();
  const r = c.__almNmaCompute(['s1, Drug A, Drug AB, -0.5, 0.2', 's2, Drug A, A:1, -0.9, 0.3', 's3, A_1, A[1], 0.1, 0.2',
    's4, A:1, A_1, 0.5, 0.2', 's5, I, II, 0.1, 0.2', 's6, II, III, 0.1, 0.2', 's7, I, Drug A, 0.1, 0.2', 's8, 1, 10, 0.1, 0.2', 's9, 10, I, 0.1, 0.2'].join('\n'));
  assert.equal(r.error, undefined);
  assert.deepEqual([...r.notes], []);
});

test('nma-inconsistency: the input message also names a decomposed accent', () => {
  const p = loadPage('nma-inconsistency/index.html', { pick: s => s.includes('function fitNMA(') });
  for (const f of ['nma-inconsistency/plus-core.js', 'nma-inconsistency/plus-ui.js'])
    vm.runInContext(readFileSync(new URL('../../../../' + f, import.meta.url), 'utf8'), p.ctx, { filename: f });
  const ui = p.ctx.AlmIncoPlusUI || p.ctx.AlmIncoPlus;
  assert.ok(ui && typeof ui.issueMessage === 'function', 'plus-ui exposes issueMessage');
  const msg = ui.issueMessage(`${NFC},B,0.5,0.2,s1\n${NFD},C,0.9,0.25,s2\nB,C,0.2,0.22,s3\n${NFC},C,0.3,0.3,s4`);
  assert.ok(msg.includes(NFC) && msg.includes(NFD) && /different treatments/.test(msg), msg);
  assert.ok(!/different treatments/.test(ui.issueMessage('A,B,0.5,0.2,s1\nA,C,0.9,0.25,s2\nB,C,0.2,0.22,s3')));
});
