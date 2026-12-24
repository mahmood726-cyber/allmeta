// nma-pro-v2: the "TACC" and "Sweeting" zero-cell options must not depend on which arm is entered first.
//
// Class: row/arm-order dependence of a pooled input (reported for BUGSnet pma() in the 23 Dec 2026 audit of NMA
// packages, row B01) crossed with the zero-event correction class (nmaINLA row I01). On the page, until this test,
// both options added ONE increment n1/(n1+n2) to all four cells, n1 being whichever arm was typed first, so the same
// trial entered as "T, C" or "C, T" gave two different log odds ratios (2.1907 and -2.8491 for 10/100 vs 0/50).
// The treatment-arm continuity correction adds n_arm/(n1+n2) to the cells of each arm (the two increments sum to 1).
//
// Reference: R 4.5.1, meta 8.3-0:
//   m <- metabin(ee, ne, ec, nc, sm = sm, incr = "TACC", method = "Inverse"); m$TE; m$seTE
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadNmaPro, countsRow } from './helpers/nma-pro-vm.mjs';

const F = loadNmaPro()('FrequentistNMA');
const one = (t1, e1, n1, t2, e2, n2, sm, zc) => F.calcEffects([countsRow('s', t1, e1, n1, t2, e2, n2)], sm, zc)[0];

// ee, ne, ec, nc, measure, TE, seTE  (metabin, incr = "TACC")
const R = [
  [10, 100, 0, 50, 'OR', 2.87721367331865, 1.76766709576028],
  [0, 50, 10, 100, 'OR', -2.87721367331865, 1.76766709576028],
  [0, 30, 4, 120, 'OR', -1.82543268433464, 2.29128949719375],
  [25, 25, 20, 40, 'OR', 4.18965474202643, 1.65420943799964],
  [10, 100, 0, 50, 'RR', 2.77258872223978, 1.75041385834799],
  [0, 50, 10, 100, 'RR', -2.77258872223978, 1.75041385834799],
  [0, 30, 4, 120, 'RR', -1.79175946922805, 2.27309098032976],
  [25, 25, 20, 40, 'RR', 0.678109303195405, 0.154551773090298],
];

for (const zc of ['tacc', 'sweeting']) {
  test(`nma-pro-v2 ${zc}: entering a trial as (T, C) or (C, T) gives the same effect with the opposite sign`, () => {
    for (const [ee, ne, ec, nc, sm] of R) {
      const a = one('T', ee, ne, 'C', ec, nc, sm, zc), b = one('C', ec, nc, 'T', ee, ne, sm, zc);
      assert.ok(Math.abs(a.yi + b.yi) < 1e-12, `${sm} ${ee}/${ne} vs ${ec}/${nc}: ${a.yi} entered one way, ${b.yi} the other`);
      assert.ok(Math.abs(a.vi - b.vi) < 1e-12, `${sm} ${ee}/${ne} vs ${ec}/${nc}: variance ${a.vi} one way, ${b.vi} the other`);
    }
  });
}

test('nma-pro-v2 tacc: log OR / log RR and SE equal meta::metabin(incr = "TACC") (R 4.5.1, meta 8.3-0)', () => {
  for (const [ee, ne, ec, nc, sm, te, se] of R) {
    const a = one('T', ee, ne, 'C', ec, nc, sm, 'tacc');
    assert.ok(Math.abs(a.yi - te) < 1e-10, `${sm} ${ee}/${ne} vs ${ec}/${nc}: TE ${a.yi}, metabin ${te}`);
    assert.ok(Math.abs(Math.sqrt(a.vi) - se) < 1e-10, `${sm} ${ee}/${ne} vs ${ec}/${nc}: SE ${Math.sqrt(a.vi)}, metabin ${se}`);
  }
});

test('nma-pro-v2: the other zero-cell options are unchanged (Haldane 0.5; a trial without a zero cell gets no increment)', () => {
  const h = one('T', 10, 100, 'C', 0, 50, 'OR', 'haldane');
  assert.ok(Math.abs(h.yi - Math.log((10.5 / 90.5) / (0.5 / 50.5))) < 1e-14);
  assert.ok(Math.abs(h.vi - (1 / 10.5 + 1 / 90.5 + 1 / 0.5 + 1 / 50.5)) < 1e-14);
  for (const zc of ['haldane', 'tacc', 'sweeting', 'reciprocal']) {
    const x = one('T', 10, 100, 'C', 5, 50, 'OR', zc);
    assert.ok(Math.abs(x.yi - Math.log((10 / 90) / (5 / 45))) < 1e-14, zc);
  }
});
