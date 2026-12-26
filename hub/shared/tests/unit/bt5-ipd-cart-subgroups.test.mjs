// IPD-Meta-Pro "CART Subgroups" (both buttons): real hazard ratios per trial, and no subgroups out of noise.
// R values: fixtures/bt5-ipd-trials-reference.R
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('../../../../IPD-Meta-Pro/', import.meta.url));
process.env.IPD_TEST_PAGE = process.env.IPD_TEST_PAGE || path.join(app, 'ipd-meta-pro.html');
const { page } = createRequire(import.meta.url)(path.join(app, 'tests', 'lane-harness.cjs'));
const p = page();
const call = (code, data) => { p.sandbox.__d = data; return JSON.parse(p.run(`JSON.stringify(${code})`)); };
p.document.getElementById = (old => id => ['varStudy', 'varTreatment', 'varTime', 'varEvent', 'outcomeType'].includes(id) ? null : old(id))(p.document.getElementById);

const [head, ...lines] = fs.readFileSync(new URL('../fixtures/bt5-ipd-trials.csv', import.meta.url), 'utf8').trim().split('\n').map(l => l.split(','));
const rows = lines.map(l => Object.fromEntries(l.map((v, i) => [head[i], v !== '' && Number.isFinite(Number(v)) ? Number(v) : v])));
const survival = { studyVar: 'study', treatmentVar: 'treatment', timeVar: 'time', eventVar: 'event', outcomeType: 'survival', confLevel: 0.95 };
const continuous = { ...survival, timeVar: '', eventVar: 'outcome', outcomeType: 'continuous' };
const cart = (data, cfg, covs) => call(`(APP.data = __d.data, APP.config = { ...APP.config, ...__d.cfg }, APP.variables = __d.vars.map(n => ({ name: n })), MLSubgroupDiscovery.runCART(APP.data, __d.cfg))`,
  { data, cfg, vars: ['study', 'treatment', cfg.timeVar, cfg.eventVar, ...covs].filter(Boolean) });
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-5, `${what}: page ${a}, R ${b}`);

test('survival effects are Cox estimates per trial, not a ratio of event proportions', () => {
  const r = cart(rows, survival, ['sex', 'age', 'biomarker']);
  assert.equal(r.subgroups.length, 1, 'no subgroup in these data');
  near(r.subgroups[0].effect, -0.32168219, 'all'); near(r.subgroups[0].se, 0.10786657, 'all SE');
  const b = r.interactions.find(i => i.covariate === 'biomarker');
  near(b.effectLow, -0.17318494, 'low'); near(b.effectHigh, -0.45829146, 'high');
  near(b.interactionSE, Math.hypot(0.15507019, 0.15601865), 'SE of the difference');
});

test('mean differences are adjusted for trial', () => {
  const r = cart(rows, continuous, ['baseline', 'biomarker']);
  near(r.subgroups[0].effect, -0.6980478, 'all'); near(r.subgroups[0].se, 0.42982812, 'all SE');
  const b = r.interactions.find(i => i.covariate === 'baseline');
  near(b.effectLow, 0.25681449, 'low'); near(b.effectHigh, -1.58153578, 'high');
});

test('a real difference is found, with the cut near its true place, and blanks belong to no side', () => {
  const data = rows.map((r, i) => ({ ...r, outcome: r.outcome + (r.treatment === 1 && r.biomarker > 0.6 ? 6 : 0), biomarker: i % 10 ? r.biomarker : null }));
  const r = cart(data, continuous, ['biomarker', 'sex']);
  assert.equal(r.tree.covariate, 'biomarker');
  assert.ok(Math.abs(r.tree.splitPoint - 0.6) < 0.1, `cut ${r.tree.splitPoint}`);
  assert.equal(r.tree.left.n + r.tree.right.n, data.filter(d => d.biomarker !== null).length);
});

test('treatment written in words works in both buttons', () => {
  const data = rows.map(r => ({ ...r, treatment: r.treatment ? 'Drug' : 'Placebo' }));
  near(cart(data, survival, ['sex']).subgroups[0].effect, -0.32168219, 'all');
  assert.match(String(p.run('String(runMLSubgroupDetection)')), /showMLSubgroupDiscovery\(\)/);
});

test('a cut that leaves too few patients does not hide a real subgroup, and the cut is shown as it is', () => {
  // The effect differs with a biomarker on a small scale. 36 patients also carry a flag with a still larger effect: too few for a subgroup (50).
  const data = rows.map((r, i) => {
    const small = Number((r.biomarker / 100).toFixed(5)), rare = i % 15 === 0 ? 'yes' : 'no';
    return { ...r, small, rare, outcome: r.outcome + (r.treatment === 1 ? (r.biomarker > 0.6 ? 6 : 0) + (rare === 'yes' ? 14 : 0) : 0) };
  });
  const r = cart(data, continuous, ['small', 'rare']);
  assert.equal(r.tree.type, 'split');
  assert.equal(r.tree.covariate, 'small');
  assert.ok(r.subgroups[0].description.includes(`small ≤ ${r.tree.splitPoint}`), r.subgroups[0].description);
});
