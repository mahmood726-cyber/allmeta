// HTA expectedLoss.js against base R (hta-expectedloss-r-validation.R):
// expected loss curves, optimal strategy, probability optimal, mean net benefit,
// dominance, budget-constrained opportunity cost and population loss, for
// 8 probabilistic samples at 21 willingness-to-pay values.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE, readFixture, relDiff } from './_hta_load.mjs';

const { ExpectedLossEngine } = loadHTA([...CORE, 'engine/expectedLoss.js'], ['ExpectedLossEngine']);
const fx = readFixture('hta-expectedloss-r-validation.json');
const near = (got, want, tol, msg) => assert.ok(relDiff(got, want) <= tol || Math.abs(got - want) <= tol, `${msg}: ${got} vs R ${want}`);
const build = s => { const K = s.costs[0].length, names = Array.from({ length: K }, (_, k) => 'S' + k);
  const its = s.costs.map((c, i) => ({ costs: Object.fromEntries(names.map((n, k) => [n, c[k]])), qalys: Object.fromEntries(names.map((n, k) => [n, s.qalys[i][k]])) }));
  return { names, its }; };

test('expected loss curve, optimal strategy, probability optimal, mean net benefit', () => {
  fx.sets.forEach((s, si) => { const { names, its } = build(s);
    const r = new ExpectedLossEngine().compute(its, names, fx.wtp);
    Array.from(r.curves).forEach((c, j) => { const tag = `set ${si + 1} WTP ${fx.wtp[j]}`;
      assert.equal(c.wtp, fx.wtp[j]);
      near(c.expectedLoss, s.el[j], 1e-11, `${tag} expected loss`);
      assert.equal(c.optimalStrategy, names[s.opt[j]], `${tag} optimal strategy`);
      near(c.probOptimal, s.popt[j], 1e-12, `${tag} probability optimal`);
      const m = c.meanNMB, want = s.meanNMB[j];
      if (m !== undefined && want !== undefined) {
        if (typeof m === 'number') near(m, Array.isArray(want) ? Math.max(...want) : want, 1e-11, `${tag} mean net benefit`);
        else names.forEach((n, k) => near(m[n], want[k], 1e-11, `${tag} mean net benefit ${n}`));
      }
    });
    Array.from(r.strategies).forEach((t, k) => { near(t.meanCost, s.meanCost[k], 1e-13, `set ${si + 1} ${t.name} mean cost`); near(t.meanQaly, s.meanQaly[k], 1e-13, `set ${si + 1} ${t.name} mean QALY`);
      const dominated = !!t.dominance && t.dominance !== 'non-dominated';
      assert.equal(dominated, s.dominated[k] === 1, `set ${si + 1} ${t.name} dominance (${t.dominance})`); });
  });
});

test('budget-constrained opportunity cost and population loss', () => {
  fx.sets.forEach((s, si) => { const { names, its } = build(s); const e = new ExpectedLossEngine();
    const o = e.opportunityCost(its, names, fx.wtp, s.budget);
    Array.from(o.curves).forEach((c, j) => { const tag = `set ${si + 1} WTP ${fx.wtp[j]}`;
      near(c.opportunityCost, s.oppCost[j], 1e-10, `${tag} opportunity cost`);
      assert.equal(c.optimalStrategy, s.oppOpt[j] < 0 ? null : names[s.oppOpt[j]], `${tag} affordable optimal strategy`); });
    const p = e.populationLoss(e.compute(its, names, fx.wtp), s.pop, s.horizon, s.rate);
    near(p.discountFactor, s.discountFactor, 1e-13, `set ${si + 1} discount factor`);
    Array.from(p.curves).forEach((c, j) => near(c.populationLoss, s.popLoss[j], 1e-11, `set ${si + 1} WTP ${fx.wtp[j]} population loss`));
  });
});
