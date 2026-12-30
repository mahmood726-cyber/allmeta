import { test } from 'node:test';
import assert from 'node:assert/strict';
import P from '../ppp.js';
import '../input-checks.js';

const y = [0.1, 0.5, -0.2, 0.3, 0.8], se = [0.2, 0.15, 0.3, 0.25, 0.2];
const studies = y.map((est, i) => ({ est, se: se[i] }));
const normal = { type: 'normal', mean: 0, sd: 1 };
const narrow = { type: 'lognormal', meanlog: -1, sdlog: 0.001 };
const near = (actual, expected, tol = 1e-6) => assert.ok(
  Number.isFinite(actual) && Math.abs(actual - expected) <= tol,
  `${actual} vs ${expected} (tolerance ${tol})`);

test('B1: numerically empty Normal null domain is refused before simulation', () => {
  assert.throws(() => P.pppvalue(studies, {
    prior: true, muPrior: normal, value: 10, alternative: 'less', statistic: 't', n: 20, seed: 1
  }), /null domain|conditional probability/i);
});

test('B1: bounded tau null outside support is refused for prior and posterior draws', () => {
  for (const prior of [false, true]) assert.throws(() => P.pppvalue(studies, {
    parameter: 'tau', value: 1, alternative: 'less', tauPrior: { type: 'uniform', upper: 0.5 },
    muPrior: normal, prior, n: 20, seed: 1
  }), /null domain|conditional probability/i);
});

test('B1: tail counting refuses non-finite observed or replicate statistics', () => {
  for (const invalid of [NaN, Infinity, -Infinity]) {
    assert.throws(() => P.tailsOf([1, invalid, 3], 2, 'upper.tail'), /finite/i);
    assert.throws(() => P.tailsOf([1, 2, 3], invalid, 'two.tailed'), /finite/i);
  }
});

test('B2: narrow log-normal posterior moments match independent base R quadrature', () => {
  // R 4.6.0 integrate() on z=(log(tau)+1)/.001, [-12,12], rel.tol=1e-12;
  // integrated normal likelihood with flat mu, and centered tau variance.
  near(P.statisticOf(studies, y, {
    parameter: 'tau', statistic: 't', value: 0.365, tauPrior: narrow
  }), 7.826824093320004);
});

test('B2: prior draws retain the specified narrow log-normal spread', () => {
  const r = P.pppvalue(studies, {
    prior: true, muPrior: normal, tauPrior: narrow, statistic: 'q', n: 4000, seed: 1
  });
  const logs = r.replicates.tau.map(Math.log), mean = logs.reduce((a, b) => a + b, 0) / logs.length;
  const sd = Math.sqrt(logs.reduce((a, b) => a + (b - mean) ** 2, 0) / (logs.length - 1));
  near(mean, -1, 0.00006);
  near(sd, 0.001, 0.00005);
});

test('B3: finite heavy-tail mu variance includes mass beyond the grid', () => {
  const st = [{ est: 0.1, se: 0.2 }];
  for (const df of [2.01, 2.1, 3]) {
    // k=1, flat mu: posterior tau equals its prior; Var(mu)=SE^2+E[tau^2].
    const expected = 0.1 / Math.sqrt(0.2 ** 2 + 0.5 ** 2 * df / (df - 2));
    near(P.statisticOf(st, [0.1], {
      statistic: 't', value: 0, tauPrior: { type: 'halft', scale: 0.5, df }
    }), expected);
  }
});

test('B4: two-tailed MCSE accounts for doubling the smaller tail count', () => {
  const r = P.pppvalue(studies, { value: 0.1, n: 1000, seed: 1 });
  assert.equal(r.p, 0.222);
  near(r.mcse, 2 * Math.sqrt((r.p / 2) * (1 - r.p / 2) / r.n), 1e-14);
});

test('B5: mu t statistic is invariant to a large common translation', () => {
  const shift = 10000000, shifted = studies.map(s => ({ ...s, est: s.est + shift }));
  const base = P.statisticOf(studies, y, { statistic: 't', value: 0 });
  near(P.statisticOf(shifted, shifted.map(s => s.est), { statistic: 't', value: shift }), base);
});

test('B5: seeded predictive p-value is invariant to a large common translation', () => {
  const shift = 10000000, shifted = studies.map(s => ({ ...s, est: s.est + shift }));
  const base = P.pppvalue(studies, { statistic: 't', value: 0, n: 20, seed: 1 });
  const moved = P.pppvalue(shifted, { statistic: 't', value: shift, n: 20, seed: 1 });
  assert.equal(moved.p, base.p);
  moved.replicates.statistic.forEach((v, i) => near(v, base.replicates.statistic[i]));
});

test('blank hypothesised value is rejected by the mounted panel', () => {
  const nodes = new Map();
  const node = id => {
    if (!nodes.has(id)) {
      let html = '', text = '';
      nodes.set(id, { id, value: '', events: {}, setAttribute() {},
        get innerHTML() { return html; }, set innerHTML(v) { html = v; text = ''; },
        get textContent() { return text; }, set textContent(v) { text = v; html = ''; },
        addEventListener(k, f) { this.events[k] = f; } });
    }
    return nodes.get(id);
  };
  P.mount({ createElement: () => node('section'), getElementById: node,
    addEventListener() {}, body: { appendChild() {} } });
  const values = { 'f-data': y.map((v, i) => `S${i},${v},${se[i]}`).join('\n'),
    'bf-prior': 'halfnormal', 'bf-scale': '0.5', 'bf-level': '.95',
    'ppp-param': 'mu', 'ppp-value': '', 'ppp-alt': 'two.sided', 'ppp-stat': 't', 'ppp-n': '20', 'ppp-seed': '1' };
  for (const [id, value] of Object.entries(values)) node(id).value = value;
  node('bf-flat').checked = true;
  node('ppp-run').events.click();
  assert.equal(node('ppp-result').innerHTML, '');
  assert.match(node('ppp-result').textContent, /value.*finite|hypothesised value/i);
  assert.equal(P.last, null);
});
