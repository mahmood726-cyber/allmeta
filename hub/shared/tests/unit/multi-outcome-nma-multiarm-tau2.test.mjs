// multi-outcome-nma: what the page's per-outcome tau2 equals when trials have three or more arms.
// Fixture multi-outcome-nma-multiarm-tau2.json, written by multi-outcome-nma-multiarm-tau2.R (netmeta 3.4-0):
// 24 seeded one-outcome networks, each with 1-8 three-arm trials. The page takes k-1 contrast rows per trial and treats the rows as independent
// when estimating tau2 (DerSimonian-Laird), so its tau2 EQUALS netmeta(method.tau = "DL") fed the same rows each
// as its own study, and DIFFERS from netmeta fed the trial as one multi-arm study (tau2_multi), as the page says.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const M = require('../../../../shared/multi-outcome-nma.js');
const FX = JSON.parse(readFileSync(new URL('./multi-outcome-nma-multiarm-tau2.json', import.meta.url), 'utf8'));
const T = ['A', 'B', 'C', 'D'];
const pageTau2 = c => {
  const by = new Map();
  c.study.forEach((s, i) => {
    if (!by.has(s)) by.set(s, { id: s, contrasts: [] });
    by.get(s).contrasts.push({ trtA: c.tA[i], trtB: c.tB[i], outcomes: [{ yi: c.y[i], sei: c.se[i] }] });
  });
  const f = M.fit([...by.values()], T, { K: 1 });
  assert.ok(f.ok, `${c.id}: ${f.error}`);
  return f.taus[0] * f.taus[0];
};

test('multi-outcome-nma: tau2 equals netmeta DL with every contrast row its own study, at 1e-9', () => {
  assert.equal(FX.cases.length, 24);
  let worst = 0;
  for (const c of FX.cases) {
    const t = pageTau2(c), d = Math.abs(t - c.tau2_indep) / Math.max(c.tau2_indep, 1e-6);
    worst = Math.max(worst, d);
    assert.ok(d < 1e-9, `${c.id}: page ${t} vs netmeta (rows independent) ${c.tau2_indep}`);
  }
  console.log('multi-outcome-nma multi-arm tau2: max relative difference to netmeta with independent rows', worst);
});

test('multi-outcome-nma: with three-arm trials tau2 is not netmeta\'s multi-arm tau2', () => {
  const rel = c => Math.abs(pageTau2(c) - c.tau2_multi) / Math.max(c.tau2_multi, 1e-6);
  // every network has at least one three-arm trial (the two-arm-only case is covered by multi-outcome-nma-r-validation)
  const multi = FX.cases.filter(c => c.nMulti > 0);
  assert.equal(multi.length, 24);
  const diffs = multi.map(rel), worse = diffs.filter(d => d > 0.05).length;
  console.log(`multi-outcome-nma multi-arm tau2 vs netmeta multi-arm: ${worse}/${multi.length} differ by more than 5%, largest relative difference ${Math.max(...diffs).toFixed(3)}`);
  assert.ok(worse >= multi.length / 2, `only ${worse} of ${multi.length} networks differ by more than 5%`);
});

test('multi-outcome-nma page states exactly which netmeta tau2 it equals', () => {
  const html = readFileSync(new URL('../../../../multi-outcome-nma/index.html', import.meta.url), 'utf8').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
  assert.match(html, /equals netmeta\(method\.tau = "DL"\) when every contrast row is entered as its own study/);
  assert.match(html, /not netmeta's multi-arm τ²/);
});
