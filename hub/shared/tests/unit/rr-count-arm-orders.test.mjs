import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadNmaPro } from './helpers/nma-pro-vm.mjs';
import { armCsv, pairRows } from '../fixtures/rr-boundary/second-check.mjs';
import { orderCases, sixOrders } from '../fixtures/rr-boundary/arm-orders.mjs';
const require = createRequire(import.meta.url);
const A = require('../../../../shared/analyse-my-data.js');
const P = require('../../../../shared/analysis-plan.js');
require('../../../../shared/analysis-plan-network.js');
const get = loadNmaPro(), F = get('FrequentistNMA');
const opts = { reference: 'A', effectMeasure: 'RR', estimator: 'REML', smallStudyCorrection: 'none', zeroCellCorrection: 'haldane' };
function front(arms) {
  const table = A.parseTable(armCsv(arms)), det = A.detect(table), plan = P.propose(P.design(table, det));
  for (const [key, value] of Object.entries({ measure: 'RR', reference: 'A', model: 'random', estimator: 'REML' })) P.setOption(plan, 'main', key, value);
  return { out: P.run(plan, table, det), plan };
}
for (const c of orderCases) for (const arms of sixOrders(c.arms)) {
  const label = `${c.name} ${arms.map(a => a.treatment).join(',')}`;
  test(`analyse-my-data exact-count exclusion: ${label}`, () => {
    const { out, plan } = front([...arms, ...c.base]), control = front(c.base).out;
    assert.equal(out.results.find(r => r.id === 'main').error, undefined);
    assert.equal(out.k, 3);
    assert.deepEqual(out.results.find(r => r.id === 'main').est, control.results.find(r => r.id === 'main').est);
    assert.deepEqual(out.ctx.net(), control.ctx.net(), 'every retained-network number is unchanged');
    assert.ok(out.ctx.R.notes.some(n => n.includes(c.name) && c.reason.test(n) && /left out/.test(n)));
    assert.ok(out.ctx.rows().every(r => r.study !== c.name));
    const code = P.rScript(plan, out), expected = P.rScript(front(c.base).plan, control);
    assert.equal(code.slice(code.indexOf('library(')), expected.slice(expected.indexOf('library(')));
  });
  test(`NMA Pro exact-count exclusion: ${label}`, () => {
    const input = pairRows([...arms, ...c.base]), snapshot = JSON.stringify(input);
    const fit = F.analyze(input, opts), control = F.analyze(pairRows(c.base), opts);
    assert.equal(fit.processed.length, 3);
    for (const key of ['effects', 'heterogeneity', 'tau2', 'leagueTable', 'matrices']) assert.deepEqual(fit[key], control[key], key);
    assert.equal(fit.excludedStudies.length, 1);
    assert.equal(fit.excludedStudies[0].study, c.name);
    assert.match(fit.excludedStudies[0].reason, c.reason);
    assert.equal(JSON.stringify(input), snapshot);
  });
  test(`Golden R export excludes the whole study: ${label}`, () => {
    const state = get('AppState'), benchmark = get('ExternalBenchmark'), download = benchmark.download;
    Object.assign(state, opts, { studies: pairRows([...arms, ...c.base]) });
    let code;
    try {
      benchmark.download = (_name, text) => { code = text; };
      get('exportGoldenParityScript')();
    } finally { benchmark.download = download; }
    assert.ok(code.includes(`Study ${c.name} left out:`), 'the actual Golden export must disclose the exclusion');
    assert.match(code, c.reason);
    const control = benchmark.makeRScript(pairRows(c.base), opts);
    assert.equal(code.slice(code.indexOf('library(netmeta)')), control.slice(control.indexOf('library(netmeta)')));
  });
}
