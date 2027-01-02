// nma-pro-v2 league table and treatment summary: which cell is "better" ignored the page's direction setting. With
// "Higher better" the P-scores followed the setting, but the league table still coloured the smaller effect green
// ("row better") and the treatment summary said "Favors" the worse treatment.
// Same class as crossnma 1.3.1 (SUCRA the same for either small.values) and rnmamod 0.5.1 (ranking left reversed).
// Data: exact log odds ratios P 0, A 1, B 2 (higher better: B > A > P), so the answer needs no software.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { loadPage } from './helpers/page-vm.mjs';

const page = loadPage('nma-pro-v2/nma-pro-v8.0.html', { shared: ['shared/upper-tail.js'], pick: s => s.includes('const Stats='),
  globals: { crypto: globalThis.crypto, TextEncoder, TextDecoder, performance: { now: () => 0 }, structuredClone } });
const run = code => vm.runInContext(code, page.ctx);
const D = { P: 0, A: 1, B: 2 };
const row = (name, t1, t2, se) => ({ name, study: name, treatment1: t1, treatment2: t2, yi: D[t1] - D[t2], se, vi: se * se });
const fit = (direction, measure) => {
  page.ctx.__s = [row('1', 'A', 'P', 0.1), row('2', 'P', 'B', 0.1), row('3', 'B', 'A', 0.1)];
  run(`AppState.direction=${JSON.stringify(direction)};AppState.effectMeasure=${JSON.stringify(measure)}`);
  return run(`(function(){const r=FrequentistNMA.analyze(__s,{reference:'P',effectMeasure:${JSON.stringify(measure)},estimator:'DL',smallStudyCorrection:'none',predictionIntervals:false});
    r.ranking=TreatmentRanking.rank(r.effects,r.treatments,AppState.direction,{seed:1});return r})()`);
};
for (const measure of ['OR', 'MD']) for (const direction of ['lower', 'higher']) {
  test(`${measure}, ${direction} better: the league table and the P-scores name the same better treatment`, () => {
    const r = fit(direction, measure), t = r.treatments, order = [...r.ranking].map(x => x.treatment).join('');
    assert.equal(order, direction === 'higher' ? 'BAP' : 'PAB');
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (i !== j) {
      const cell = r.leagueTable.table[i][j];
      assert.ok(Math.abs(cell.estimate - (D[t[i]] - D[t[j]])) < 1e-9);
      assert.equal(cell.significant, true);
      assert.equal(cell.benefit, order.indexOf(t[i]) < order.indexOf(t[j]), `${t[i]} v ${t[j]}`);
    }
    page.ctx.__r = r; run(`renderLeagueTable(__r.leagueTable,AppState.effectMeasure)`);
    const html = page.el('leagueTableContainer').innerHTML, best = html.split('<tr>').find(x => x.startsWith(`<th>${order[0]}</th>`) && x.includes('reference-cell'));
    assert.equal((best.match(/cell--benefit/g) || []).length, 2);
    assert.equal((best.match(/cell--harm/g) || []).length, 0);
  });
}
