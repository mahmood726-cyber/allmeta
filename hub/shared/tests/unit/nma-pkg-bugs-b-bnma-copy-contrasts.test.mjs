// bayesian-nma, "Copy the contrasts above" (quick analysis box -> MCMC panel): a line the quick analysis refuses must
// not be copied as a different number or dropped.
// Class: a wrong number with no warning at data preparation (23 Dec audit of NMA packages, nmaINLA I01-I03 and
// BUGSnet B03 are faults of that kind in data-preparation helpers). The quick analysis refuses "A, B, -0,32, 0,08"
// (decimal commas) and "A, B, -0.32x, 0.08" by line number; the copy button read them with parseFloat as effect 0,
// SE 32 and as -0.32, and dropped unreadable lines, so the MCMC panel analysed other data than the box shows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadPage } from './helpers/page-vm.mjs';
const require = createRequire(import.meta.url);
const P = require('../../../../bayesian-nma/mcmc-panel.js');
const page = () => loadPage('bayesian-nma/index.html', { shared: ['shared/upper-tail.js'], pick: s => s.includes('function fitNMA(') });

const GOOD = 'treat1, treat2, TE, seTE\nA, B, -0.3, 0.1\nA, C, -0.5, 0.12\nB, C, -0.15, 0.1\n\nA, D, 1e-1, .2';
const REFUSED = {
  'decimal commas': 'A, B, -0,32, 0,08\nA, C, -0.5, 0.1',
  'trailing letter': 'A, B, -0.32x, 0.08\nA, C, -0.5, 0.1',
  'word for a number': 'A, B, -0.3, 0.1\nA, C, oops, 0.1\nB, C, -0.2, 0.1',
  'same treatment twice': 'A, B, -0.3, 0.1\nB, B, 1, 0.1\nB, C, -0.2, 0.1',
  'SE of zero': 'A, B, -0.3, 0\nA, C, -0.5, 0.1',
  'missing SE': 'A, B, -0.3\nA, C, -0.5, 0.1',
  'infinite effect': 'A, B, Infinity, 0.1\nA, C, -0.5, 0.1',
};

test('readable contrasts are copied exactly, one two-arm study per line, effect of the first treatment against the second', () => {
  const p = page();
  for (const parse of [p.ctx.__almBNMAParse, undefined]) {            // with the page's parser, and standing alone
    const out = P.fromPageContrasts(GOOD, parse);
    assert.equal(out, 'row1, B, NA, NA\nrow1, A, -0.3, 0.1\nrow2, C, NA, NA\nrow2, A, -0.5, 0.12\nrow3, C, NA, NA\nrow3, B, -0.15, 0.1\nrow4, D, NA, NA\nrow4, A, 0.1, 0.2');
    const parsed = P.parse(out, 'contrast');
    assert.deepEqual(parsed.errors, []);
    assert.equal(parsed.rows.length, 8);
  }
  assert.equal(P.fromPageContrasts('', p.ctx.__almBNMAParse), '');
  assert.equal(P.fromPageContrasts('# only a comment\n', p.ctx.__almBNMAParse), '');
});

test('a line the quick analysis refuses is not copied: nothing is, and the line is named', () => {
  const p = page();
  assert.equal(typeof p.ctx.__almBNMAParse, 'function', 'the page shares its parser with the MCMC panel');
  for (const [what, text] of Object.entries(REFUSED)) {
    assert.throws(() => p.ctx.__almBNMA(text, 'A', 'negative'), /line \d/, `${what}: the quick analysis refuses it`);
    for (const parse of [p.ctx.__almBNMAParse, undefined])
      assert.throws(() => P.fromPageContrasts(text, parse), /line \d/i, `${what}: copy must refuse it (${parse ? 'page parser' : 'standing alone'})`);
  }
});

test('copied contrasts give the MCMC panel the quick analysis\'s data: fixed-effect means agree with weighted least squares', () => {
  const p = page(), text = 'A, B, -0.3, 0.1\nA, C, -0.5, 0.12\nB, C, -0.15, 0.1\nA, D, -0.7, 0.2\nC, D, -0.1, 0.15\nB, D, -0.5, 0.2';
  const quick = p.ctx.__almBNMA(text, 'A', 'negative');
  assert.equal(quick.tau2, 0);
  const rep = P.analyse(P.fromPageContrasts(text, p.ctx.__almBNMAParse), 'contrast', { linearModel: 'fixed', reference: 'A', nChain: 4, nAdapt: 1000, nIter: 10000, seed: 4 });
  // "A, t, effect" is A against t, so both panels report t against the reference A with the opposite sign
  assert.ok(quick.estimates.B.est > 0.25, 'A against B is -0.3, so B against A is positive');
  for (const c of rep.vsRef) {
    const q = quick.estimates[c.t2];
    assert.ok(Math.abs(c.mean - q.est) < 5 * c.mcse + 1e-3 * q.se, `${c.name}: ${c.mean} vs ${q.est}`);
    assert.ok(Math.abs(c.sd / q.se - 1) < 0.03, `${c.name} sd ${c.sd} vs ${q.se}`);
  }
});
