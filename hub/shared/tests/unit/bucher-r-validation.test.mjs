// bucher (bucher/contrast-engine.js and the page's interval / p-value) against R. Fixture: bucher-r-validation.json,
// written by bucher-r-validation.R: 200 seeded cases (1-6 trials per link, rows in either direction, direct A-B trials
// present in a quarter of them, effects of order 1e-5, 1 and 1e6, plain and long treatment names). Reference:
// metafor::rma(method = "FE") per link on every case, netmeta(common = TRUE) on every 10th.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const E = require('../../../../bucher/contrast-engine.js');
const FX = JSON.parse(readFileSync(new URL('./bucher-r-validation.json', import.meta.url), 'utf8'));
const stats = { link: 0, mu: 0, se: 0, netmeta: 0 };
const bump = (k, v) => { if (v > stats[k]) stats[k] = v; };
const rel = (a, b, floor) => Math.abs(a - b) / Math.max(Math.abs(b), floor);

test('bucher fixture', () => {
  assert.equal(FX.cases.length, 200);
  assert.equal(FX.cases.filter(c => c.netmeta).length, 20);
});

test('bucher: link pools, indirect estimate and SE equal metafor (and netmeta where run)', () => {
  for (const c of FX.cases) {
    const rows = c.study.map((s, i) => ({ study: s, treat1: c.t1[i], treat2: c.t2[i], TE: c.TE[i], seTE: c.se[i] }));
    const r = (E.compute || E.AlmBucher?.compute)(rows, { A: c.A, B: c.B, C: c.C });
    const f = c.scale * 1e-3;
    for (const [k, ref] of [['AC', c.AC], ['BC', c.BC]]) {
      const d = Math.max(rel(r[k].mu, ref[0], f), rel(r[k].se, ref[1], 1e-300)); bump('link', d);
      assert.ok(d < 1e-10, `${c.id} ${k}: ${r[k].mu} (${r[k].se}) vs rma ${ref[0]} (${ref[1]})`);
      assert.equal(r[k].n, ref[2], `${c.id} ${k} n`);
    }
    const d1 = rel(r.indirect.mu, c.mu, f), d2 = rel(r.indirect.se, c.se_ind, 1e-300); bump('mu', d1); bump('se', d2);
    assert.ok(d1 < 1e-10 && d2 < 1e-10, `${c.id}: ${r.indirect.mu} (${r.indirect.se}) vs ${c.mu} (${c.se_ind})`);
    assert.equal(r.excludedDirectAB, c.nAB, `${c.id}: direct A-B rows set aside`);
    if (c.netmeta) {
      const d = Math.max(rel(r.indirect.mu, c.netmeta.mu, f), rel(r.indirect.se, c.netmeta.se, 1e-300)); bump('netmeta', d);
      assert.ok(d < 1e-9, `${c.id} netmeta: ${c.netmeta.mu} (${c.netmeta.se}) vs ${r.indirect.mu} (${r.indirect.se})`);
    }
  }
});

test('bucher: largest differences (printed for the record)', () => {
  console.log('bucher max relative differences vs R:', JSON.stringify(stats));
});
