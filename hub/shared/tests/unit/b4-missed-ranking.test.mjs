// Oracle generated independently by b4-missed-reference.R, R 4.6.0.
// B4_MISSED_PAGE selects a scratch copy for mutation proof; default is the real page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPage, text } from './helpers/page-vm.mjs';

const F = JSON.parse(readFileSync(new URL('./b4-missed-reference.json', import.meta.url))).ranking;
const source = F.rows.map(r => `${r.A},${r.B},${r.te},${r.se}`).join('\n');
const close = (a, b, label) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= 1e-6, `${label}: ${a} vs R ${b}`);
function page() {
  const p = loadPage(process.env.B4_MISSED_PAGE || 'bayesian-nma/index.html', {
    shared: ['shared/upper-tail.js'], pick: s => s.includes('function fitNMA(')
  });
  p.el('src').value = source; p.el('ref').value = F.reference; p.el('direction').value = 'negative';
  p.fire('btn-run');
  return p;
}
const cells = html => [...html.matchAll(/<tr>([\s\S]*?)<\/tr>/g)]
  .map(m => [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(c => text(c[1]))).filter(r => r.length);

test('ranking confidence limits: rendered 95% intervals equal the independent normal-theory limits', () => {
  const p = page(), rows = cells(p.el('eff-body').innerHTML);
  assert.equal(rows.length, F.effects.length);
  F.effects.forEach((e, i) => {
    assert.equal(rows[i][0], e.contrast);
    // The UI contract is three decimals: compare to the R oracle rounded to that precision,
    // not a loose tolerance against an unrounded value. No replacement of page fmt/CI code.
    assert.equal(rows[i][3], `[${e.lower.toFixed(3)}, ${e.upper.toFixed(3)}]`, e.contrast);
    const exported = p.ctx.__almLastBNMA().effects[i];
    close(exported.estimate, e.estimate, `${e.contrast} estimate`);
    close(exported.se, e.se, `${e.contrast} SE`);
  });
});

test('ranking SUCRA: displayed and exported treatments descend by independently computed probability', () => {
  const p = page();
  assert.deepEqual(cells(p.el('sucra').innerHTML).map(r => r[0]), F.order);
  assert.deepEqual(Array.from(p.ctx.__almLastBNMA().sucra, r => r.treatment), F.order);
});

test('ranking export: contrast labels identify the estimated treatment and chosen reference', () => {
  const actual = page().ctx.__almLastBNMA().effects;
  assert.deepEqual(Array.from(actual, e => e.contrast), F.effects.map(e => e.contrast));
});

test('ranking export: SUCRA percentages equal the R normal-probability oracle rounded to one decimal', () => {
  const actual = page().ctx.__almLastBNMA().sucra;
  for (const e of F.scores) {
    const row = actual.find(r => r.treatment === e.treatment);
    assert.ok(row, e.treatment);
    close(row.sucra_pct, e.sucra_pct, `${e.treatment} SUCRA percent`);
  }
});

test('ranking reference: the anchored treatment has exactly zero effect and zero uncertainty', () => {
  const r = page().ctx.__almBNMA(source, F.reference, 'negative').estimates[F.reference];
  close(r.est, F.reference_estimate, 'reference estimate');
  close(r.se, F.reference_se, 'reference SE');
});
