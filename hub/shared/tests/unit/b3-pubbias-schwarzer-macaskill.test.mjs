// pubbias-tests: Schwarzer and Macaskill small-study tests for 2x2 data, against meta::metabias() on every 2x2
// dataset in metadat (fixture: fixtures/pubbias-schwarzer-macaskill-reference.json, ../_pubbias_extra_gen.mjs).
// The app's study set comes from the page's own parser and study-set rule (__almPubBiasEngine.analysisSet).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadPage } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const X = require('../../../../pubbias-tests/binary-extra.js');
const fixture = JSON.parse(read('hub/shared/tests/fixtures/pubbias-schwarzer-macaskill-reference.json'));
const page = loadPage('pubbias-tests/index.html', { pick: (s) => /__almPubBiasEngine/.test(s) });
const engine = page.ctx.window.__almPubBiasEngine;
const textOf = (d) => d.e1.map((e, i) => `${e}, ${d.n1[i]}, ${d.e2[i]}, ${d.n2[i]}`).join('\n');
const setOf = (d) => engine.analysisSet(true, textOf(d)).rows;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: app ${a} vs R ${b}`);
const TESTS = { Schwarzer: X.schwarzer, Macaskill: X.macaskill };

test('fixture: meta and metafor versions recorded; at least 10 fitted datasets per test', () => {
  assert.ok(fixture.provenance.meta && fixture.provenance.metafor);
  for (const b of Object.keys(TESTS)) assert.ok(fixture.datasets.filter((d) => d.tests[b] && d.tests[b].statistic !== undefined).length >= 10, b);
});

for (const [b, fn] of Object.entries(TESTS)) {
  test(`${b}: statistic, p-value, estimate and SE = meta::metabias for every metadat 2x2 dataset`, () => {
    let n = 0;
    for (const d of fixture.datasets) {
      const ref = d.tests[b], rows = setOf(d);
      if (ref.kmin !== undefined) { assert.throws(() => fn(rows), /at least 10 studies/, `${d.id}: R k.min`); continue; }
      if (ref.error) { assert.throws(() => fn(rows), undefined, `${d.id}: R ${ref.error}`); continue; }
      assert.equal(rows.length, ref.k, `${d.id} k`);
      const r = fn(rows);
      near(r.statistic, ref.statistic, 1e-9, `${d.id} ${b} statistic`);
      assert.ok(Math.abs(r.p - ref.p) <= 1e-9, `${d.id} ${b} p: app ${r.p} vs R ${ref.p}`);
      if (b === 'Schwarzer') { near(r.ks, ref.estimate, 1e-9, d.id + ' ks'); near(r.seKs, ref.se, 1e-9, d.id + ' se.ks'); }
      else { near(r.bias, ref.estimate, 1e-9, d.id + ' bias'); near(r.seBias, ref.se, 1e-9, d.id + ' se.bias'); assert.equal(r.df, ref.df); }
      n++;
    }
    assert.ok(n >= 10, 'compared ' + n);
  });
}

test('the page offers the panel beside the frozen main table and loads the module', () => {
  const html = read('pubbias-tests/index.html');
  assert.match(html, /<section id="pbx"[\s\S]*?id="pbx-run"[\s\S]*?id="pbx-body"/);
  assert.match(html, /<script src="binary-extra.js"><\/script>/);
});

test('page panel: 2x2 input gives both tests from the page parser; effect/SE input is refused with a reason', () => {
  const d = fixture.datasets.find((x) => x.tests.Schwarzer.statistic !== undefined && x.tests.Macaskill.statistic !== undefined);
  const p = loadPage('pubbias-tests/index.html', { shared: ['pubbias-tests/binary-extra.js'], pick: (s) => /__almPubBiasEngine/.test(s) });
  p.el('format').value = 'binary'; p.el('src').value = textOf(d);
  p.ctx.window.AlmPubbiasExtra.run();
  const last = p.ctx.window.AlmPubbiasExtra.last();
  near(last[0].statistic, d.tests.Schwarzer.statistic, 1e-9, 'panel Schwarzer');
  near(last[1].statistic, d.tests.Macaskill.statistic, 1e-9, 'panel Macaskill');
  p.el('format').value = 'te-se'; p.ctx.window.AlmPubbiasExtra.run();
  assert.match(p.el('pbx-status').textContent, /need 2×2 counts/);
  assert.equal(p.ctx.window.AlmPubbiasExtra.last(), null);
});
