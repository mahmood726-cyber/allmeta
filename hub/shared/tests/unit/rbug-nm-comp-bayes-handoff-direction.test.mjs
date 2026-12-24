// R-bug bench, lane nm-comp: handing data to the Bayesian NMA page. Pins that the page does not show these specific
// fault classes on the tested inputs: an effect that changes sign on the way from the shared network (arm counts)
// to the page's contrast rows, or from the contrast rows to the MCMC panel's baseline/arm lines; a result that
// depends on which treatment sorts first or on which arm a study lists first.
// Register rows (netmeta_issue_register.csv): 3, 4, 29, 53, 54 (import of external Bayesian fits: the pages have no
// such import, so only the page's own hand-offs are tested here).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadPage } from './helpers/page-vm.mjs';
const require = createRequire(import.meta.url);
const MC = require('../../../../shared/ma-comparisons-v1.js');
const P = require('../../../../bayesian-nma/mcmc-panel.js');
const Bus = MC.MaComparisons || MC;
const page = () => loadPage('bayesian-nma/index.html', { shared: ['shared/upper-tail.js'], pick: (s) => s.includes('function fitNMA(') });
// the text the page writes into its box from bus contrasts (bayesian-nma/index.html, bus import button)
const pageText = (rows) => rows.map((r) => r.treatment1 + ', ' + r.treatment2 + ', ' + r.te + ', ' + r.se).join('\n');

// "Zeta" has fewer events than "alpha" in every study; names chosen so that Zeta sorts last in any collation.
function studies(order) {
  const s = [
    { id: 's1', arms: [{ treatment: 'alpha', events: 30, n: 100 }, { treatment: 'Zeta', events: 15, n: 100 }] },
    { id: 's2', arms: [{ treatment: 'alpha', events: 40, n: 120 }, { treatment: 'Zeta', events: 22, n: 118 }] },
    { id: 's3', arms: [{ treatment: 'alpha', events: 25, n: 90 }, { treatment: 'mid 10', events: 20, n: 92 }] },
    { id: 's4', arms: [{ treatment: 'mid 10', events: 28, n: 110 }, { treatment: 'Zeta', events: 18, n: 111 }] },
  ];
  if (order === 'reversed') return s.reverse().map((x) => ({ id: x.id, arms: x.arms.slice().reverse() }));
  return s;
}

test('a bus contrast is treatment1 against treatment2, and the page reads its rows the same way', () => {
  const rows = Bus.toContrasts(Bus.buildEnvelope(studies(), 'OR'));
  assert.equal(rows.length, 4);
  for (const r of rows) {
    const st = studies().find((x) => x.id === r.study), a = st.arms.find((x) => x.treatment === r.treatment1), b = st.arms.find((x) => x.treatment === r.treatment2);
    const lor = Math.log((a.events / (a.n - a.events)) / (b.events / (b.n - b.events)));
    assert.ok(Math.abs(r.te - lor) < 1e-12, `${r.study}: te ${r.te} is log OR of ${r.treatment1} against ${r.treatment2} (${lor})`);
  }
  const res = page().ctx.__almBNMA(pageText(rows), 'alpha', 'negative');
  assert.equal(res.refTrt, 'alpha');
  assert.ok(res.estimates.Zeta.est < -0.5, `Zeta against alpha is a reduction: ${res.estimates.Zeta.est}`);
  assert.ok(res.estimates['mid 10'].est < 0 && res.estimates['mid 10'].est > res.estimates.Zeta.est);
});

test('listing the studies and their arms the other way round gives the same analysis', () => {
  const p = page();
  const a = p.ctx.__almBNMA(pageText(Bus.toContrasts(Bus.buildEnvelope(studies(), 'OR'))), 'alpha', 'negative');
  const b = p.ctx.__almBNMA(pageText(Bus.toContrasts(Bus.buildEnvelope(studies('reversed'), 'OR'))), 'alpha', 'negative');
  for (const t of ['Zeta', 'mid 10']) {
    assert.ok(Math.abs(a.estimates[t].est - b.estimates[t].est) < 1e-10 && Math.abs(a.estimates[t].se - b.estimates[t].se) < 1e-10, t);
  }
  assert.ok(Math.abs(a.tau2 - b.tau2) < 1e-10);
  // and with the other reference the effect is the negative
  const c = p.ctx.__almBNMA(pageText(Bus.toContrasts(Bus.buildEnvelope(studies(), 'OR'))), 'Zeta', 'negative');
  assert.ok(Math.abs(c.estimates.alpha.est + a.estimates.Zeta.est) < 1e-10);
  assert.ok(Math.abs(c.estimates.alpha.se - a.estimates.Zeta.se) < 1e-10);
});

test('contrast rows copied to the MCMC panel keep their direction: the second treatment is the baseline', () => {
  const text = P.fromPageContrasts('Zeta, alpha, -0.85, 0.2\nmid 10, alpha, -0.2, 0.25\nZeta, mid 10, -0.6, 0.3');
  assert.deepEqual(text.split('\n'), [
    'row1, alpha, NA, NA', 'row1, Zeta, -0.85, 0.2',
    'row2, alpha, NA, NA', 'row2, mid 10, -0.2, 0.25',
    'row3, mid 10, NA, NA', 'row3, Zeta, -0.6, 0.3',
  ]);
  const parsed = P.parse(text, 'contrast');
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(parsed.treatments.slice().sort(), ['Zeta', 'alpha', 'mid 10']);
  // a fixed-effect MCMC run of these lines puts Zeta below alpha, close to the weighted least-squares answer
  const rep = P.analyse(text, 'contrast', { linearModel: 'fixed', reference: 'alpha', nChain: 2, nAdapt: 1000, nIter: 6000, seed: 5, direction: 'low' });
  const d = Object.fromEntries(rep.relative.map((c) => [c.name, c.mean]));
  const key = Object.keys(d).find((k) => /alpha/.test(k) && /Zeta/.test(k));
  assert.ok(key, 'a Zeta against alpha effect is reported: ' + Object.keys(d).join(' '));
  const expected = key.indexOf('alpha') < key.indexOf('Zeta') ? -0.8396 : 0.8396; // d.X.Y = Y against X
  assert.ok(Math.abs(d[key] - expected) < 0.03, `${key} = ${d[key]}`);
});
