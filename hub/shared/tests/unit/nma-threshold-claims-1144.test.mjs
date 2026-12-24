import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const T = require('../../../../nma/threshold.js');
const read = file => fs.readFileSync(new URL('../../../../nma/validate/' + file, import.meta.url), 'utf8');
const ref = JSON.parse(read('threshold-reference.json'));
const doc = read('README-threshold.md');
const tableRows = doc.split('\n').filter(line => line.startsWith('|'))
  .map(line => line.split('|').slice(1, -1).map(cell => cell.trim()));

test('1144 claim correction: PR summary explicitly limits parity and reproduction claims', () => {
  const correction = doc.split('## PR description correction')[1]?.split('\n## ')[0];
  assert.ok(correction, 'keep replacement PR wording with the validation evidence');
  assert.match(correction, /Positive MCID thresholds and replacement treatments do not have numerical parity with the saved nmathresh fixtures/);
  assert.match(correction, /Generated R reproduces fitted effects, but does not reproduce the corrected MCID decision thresholds/);
  assert.match(correction, /No fresh nmathresh execution is claimed/);
});

test('1144 claim 1: documentation records the MCID discrepancy, including replacement treatments', () => {
  const s = ref.sets.find(s => s.name === 'Senn2013');
  const c = ref.th.find(c => c.set === s.name && c.tau2 === 0 && c.opts.optMax
    && c.opts.trtRank === 1 && c.opts.mcid === 0.5 && c.opts.mcidType === 'decision' && !c.opts.trtSub);
  assert.ok(c && !c.error);
  const rows = s.study.map((study, i) => ({ study, t1: s.t1[i], t2: s.t2[i], te: s.te[i], se: s.se[i] }));
  const r = T.analyse(rows, { ...c.opts, tau2: c.tau2, reference: 'acar' });
  assert.equal(r.fit.treatments[0], 'acar');
  const i = r.points.findIndex(p => p.study === 'DeFronzo1995');
  assert.ok(i >= 0);
  const p = r.points[i];
  assert.equal(p.lo.toFixed(9), '-2.387872689');
  assert.deepEqual(p.loNewKstar, ['plac', 'sulf']);
  assert.equal(c.lo[i].toFixed(9), '-3.455296728');
  assert.equal(c.loNew[i], 'metf, plac');
  assert.match(T.rCode(r), /warning\("MCID decision:.*does not reproduce/);
  for (const expected of [
    ['Page', p.lo.toFixed(9), p.loNewKstar.join(', ')],
    ['Saved R fixture', c.lo[i].toFixed(9), c.loNew[i]],
  ]) {
    assert.deepEqual(tableRows.find(row => row[0] === expected[0]), expected,
      'document the shift and next recommendation together, with their evidence source');
  }
});

test('1144 claim 2: documented simultaneous-crossing example names only the selected rank', () => {
  // Constructed review network, not clinical observations.
  const rows = T.parse('study,treat1,treat2,TE,seTE\ns1,B,A,2,1\ns2,C,A,1,1\ns3,C,B,-1,1').rows;
  const opts = { optMax: true, trtRank: 1, mcid: 0 };
  const r = T.analyse(rows, opts), p = r.points[0];
  assert.deepEqual(r.kstar, ['B']);
  assert.equal(p.lo, -3);
  assert.deepEqual(p.loNewKstar, ['A']);
  const beyond = rows.map((row, i) => ({ ...row, te: row.te + (i === 0 ? p.lo - 1e-6 : 0) }));
  assert.deepEqual(T.analyse(beyond, opts).kstar, p.loNewKstar);
  const crossing = doc.match(/2\. \*\*Two contrasts reaching[\s\S]*?(?=\n3\. )/)[0];
  assert.match(crossing, /B-A=2, C-A=1, C-B=-1/);
  assert.match(crossing, /rank 1 and MCID=0/);
  assert.match(crossing, /lower shift is -3, naming A only/);
  assert.doesNotMatch(crossing, /names both treatments/i);
});
