// HTA thresholdAnalysis.js, headroomAnalysis.js and scenarioAnalysis.js against
// base R (hta-threshold-r-validation.R). The model is a closed-form two-arm
// model (discounted life-years under a constant hazard); R finds the break-even
// value of each parameter with uniroot and evaluates the same grids, tornado
// bars and scenarios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE, readFixture, relDiff } from './_hta_load.mjs';

const H = loadHTA([...CORE, 'engine/thresholdAnalysis.js', 'engine/headroomAnalysis.js', 'engine/scenarioAnalysis.js'],
  ['ThresholdAnalysisEngine', 'HeadroomAnalysisEngine', 'ScenarioAnalysisEngine']);
const fx = readFixture('hta-threshold-r-validation.json');
const PN = fx.params;
const ly = (h, r, T) => (1 - Math.exp(-(h + r) * T)) / (h + r);
const model = p => { const L1 = ly(p.h0 * p.hr, p.r, p.T), L0 = ly(p.h0, p.r, p.T);
  return { cost: (p.price + p.c_bg) * L1 + p.c_admin, qaly: p.u * L1, comparatorCost: (p.c_comp + p.c_bg) * L0, comparatorQaly: p.u * L0 }; };
const near = (got, want, tol, msg) => assert.ok(relDiff(got, want) <= tol || Math.abs(got - want) <= tol, `${msg}: ${got} vs R ${want}`);

test('one-way grids: net benefit and ICER at 11 points per parameter', () => {
  fx.cases.forEach((c, s) => PN.forEach((nm, k) => {
    const r = new H.ThresholdAnalysisEngine().oneway(model, nm, c.ranges[k], c.wtp, 10, c.base);
    c.grid[k].x.forEach((x, i) => {
      near(r.values[i], x, 1e-12, `case ${s + 1} ${nm} grid value`);
      near(r.nmb[i], c.grid[k].nmb[i], 1e-10, `case ${s + 1} ${nm} net benefit at ${x}`);
      if (c.grid[k].icer[i] !== null && Number.isFinite(r.icer[i])) near(r.icer[i], c.grid[k].icer[i], 1e-9, `case ${s + 1} ${nm} ICER at ${x}`);
    });
  }));
});

test('break-even value of each parameter matches the uniroot root', () => {
  fx.cases.forEach((c, s) => PN.forEach((nm, k) => {
    const r = new H.ThresholdAnalysisEngine().oneway(model, nm, c.ranges[k], c.wtp, 10, c.base);
    const want = c.threshold[k];
    if (want === null) { assert.equal(r.thresholdExists, false, `case ${s + 1} ${nm}: no break-even in range`); return; }
    assert.equal(r.thresholdExists, true, `case ${s + 1} ${nm}: break-even exists`);
    // the root must be located to 1e-6 of the range searched, and leave less than 1 unit of net benefit
    const width = c.ranges[k][1] - c.ranges[k][0];
    assert.ok(Math.abs(r.threshold - want) <= 1e-6 * width, `case ${s + 1} ${nm}: break-even ${r.threshold} vs R ${want}`);
    assert.ok(Math.abs((r.threshold - want) * c.slope[k]) < 1, `case ${s + 1} ${nm}: net benefit left at the reported break-even ${(r.threshold - want) * c.slope[k]}`);
  }));
});

test('tornado bars and two-way grid', () => {
  fx.cases.forEach((c, s) => {
    const e = new H.ThresholdAnalysisEngine();
    const t = e.tornado(model, PN.map((nm, k) => ({ name: nm, low: c.low[k], high: c.high[k] })), c.base, c.wtp);
    near(t.baseNMB, c.baseNMB, 1e-10, `case ${s + 1} base net benefit`);
    const bars = Array.from(t.bars);
    for (const b of bars) { const k = PN.indexOf(b.name);
      near(b.lowNMB, c.tornadoLow[k], 1e-10, `case ${s + 1} ${b.name} low`); near(b.highNMB, c.tornadoHigh[k], 1e-10, `case ${s + 1} ${b.name} high`);
      near(b.swing, Math.abs(c.tornadoHigh[k] - c.tornadoLow[k]), 1e-9, `case ${s + 1} ${b.name} swing`); }
    for (let i = 1; i < bars.length; i++) assert.ok(bars[i - 1].swing >= bars[i].swing, `case ${s + 1} bars sorted by swing`);
    const tw = e.twoway(p => model({ ...c.base, ...p }), ['price', 'hr'], [c.ranges[0], c.ranges[1]], c.wtp, 5);
    c.two.forEach((row, i) => row.forEach((v, j) => near(tw.nmbGrid[i][j], v, 1e-10, `case ${s + 1} two-way cell ${i},${j}`)));
    const pos = c.two.flat().filter(v => v >= 0).length / 36;
    const gotPos = Array.from(tw.optimalRegions).find(r => r.strategy === 'New')?.fraction ?? 0;
    near(gotPos, pos, 1e-12, `case ${s + 1} share of grid where the new treatment is optimal`);
  });
});

test('headroom: maximum price is the price break-even; price sensitivity', () => {
  fx.cases.forEach((c, s) => {
    const e = new H.HeadroomAnalysisEngine();
    const r = e.maxPrice(model, c.base, 'price', c.wtp, c.ranges[0]);
    const want = c.threshold[0];
    if (want === null) { assert.equal(r.maxPrice, null, `case ${s + 1}: no maximum price in range`); return; }
    assert.ok(Math.abs(r.maxPrice - want) <= 0.02, `case ${s + 1}: maximum price ${r.maxPrice} vs R ${want}`);
    near(r.headroom, want - c.base.price, 0.02, `case ${s + 1} headroom`);
    assert.equal(r.isCurrentlyAffordable, c.baseNMB >= 0, `case ${s + 1} currently affordable`);
    const sp = Array.from(e.sensitivityToPrice(model, c.base, 'price', c.ranges[0], c.wtp, 10));
    sp.forEach((pt, i) => { near(pt.icer, c.grid[0].icer[i], 1e-9, `case ${s + 1} ICER at price ${pt.price}`);
      assert.equal(pt.costEffective, c.grid[0].icer[i] <= c.wtp, `case ${s + 1} cost-effective at price ${pt.price}`); });
    const bc = e.budgetCeiling(model, c.base, 'price', c.wtp, c.budget, c.pop);
    near(bc.budgetMaxPrice, c.budget / c.pop, 1e-12, `case ${s + 1} budget price`);
    if (want <= c.budget) near(bc.icerMaxPrice, want, 0.02, `case ${s + 1} ICER price inside budget search`);
    near(bc.maxPrice, Math.min(bc.icerMaxPrice ?? Infinity, c.budget / c.pop), 1e-12, `case ${s + 1} binding price`);
  });
});

test('scenario analysis: results, differences from base, best and worst case, ICER range', () => {
  fx.cases.forEach((c, s) => {
    const r = new H.ScenarioAnalysisEngine({ referenceWtp: 50000 }).run(model, c.base, c.scenarios);
    near(r.base.results.icer, c.baseICER, 1e-10, `case ${s + 1} base ICER`);
    const b = model(c.base), keys = ['cost', 'qaly', 'comparatorCost', 'comparatorQaly', 'icer'];
    const nmb = {}, icers = [c.baseICER];
    for (const [name, want] of Object.entries(c.scenarioResults)) {
      keys.forEach((k, i) => near(r.scenarios[name].results[k], want[i], 1e-10, `case ${s + 1} ${name} ${k}`));
      near(r.scenarios[name].delta.cost, want[0] - b.cost, 1e-8, `case ${s + 1} ${name} cost difference`);
      near(r.scenarios[name].delta.qaly, want[1] - b.qaly, 1e-8, `case ${s + 1} ${name} QALY difference`);
      nmb[name] = want[5]; icers.push(want[4]);
    }
    const names = Object.keys(nmb);
    assert.equal(r.summary.bestCase, names.reduce((a, k) => nmb[k] > nmb[a] ? k : a), `case ${s + 1} best case`);
    assert.equal(r.summary.worstCase, names.reduce((a, k) => nmb[k] < nmb[a] ? k : a), `case ${s + 1} worst case`);
    near(r.summary.rangeICER[0], Math.min(...icers), 1e-10, `case ${s + 1} lowest ICER`);
    near(r.summary.rangeICER[1], Math.max(...icers), 1e-10, `case ${s + 1} highest ICER`);
  });
});
