import { test } from 'node:test';
import assert from 'node:assert/strict';
import P from '../ppp.js';
import '../input-checks.js';

const single = [{ est: 0.1, se: 0.2 }];

test('unresolved unbounded conditional sampling refuses a predictive p-value', () => {
  const studies = Array.from({ length: 10000 }, (_, i) => ({ est: i % 2 ? 1 : -1, se: 0.1 }));
  // Refuse before generating biased replicates if either integration or
  // conditional sampling remains unresolved.
  assert.throws(() => P.pppvalue(studies, { statistic: 'q', value: 0, n: 2, seed: 1 }),
    /(?:quadrature|conditional.*sampl).*converg/i);
});

test('unbounded conditional sampling is checked separately from the marginal posterior', () => {
  // The one-study marginal posterior is the half-normal prior, while
  // conditioning on a distant mu concentrates tau far from its prior mode.
  assert.throws(() => P.pppvalue(single, { statistic: 'q', value: 10000, n: 2, seed: 1 }),
    /conditional.*sampl.*converg/i);
});

for (const effect of [2000, 20000]) test(`unresolved unbounded quadrature refuses effects +/-${effect}`, () => {
  const studies = [0, effect, -effect].map(est => ({ est, se: 0.1 }));
  const opts = { parameter: 'tau', statistic: 't', value: 0, n: 2, seed: 1 };
  assert.throws(() => P.pppvalue(studies, opts), /quadrature.*converg/i);
  assert.throws(() => P.statisticOf(studies, studies.map(s => s.est), opts), /quadrature.*converg/i);
});

for (const scale of [1e-9, 1e10]) test(`half-normal scale ${scale} retains its prior mass and moments`, () => {
  // For one study and flat mu, integrating the normal likelihood over mu
  // gives 1, so posterior(tau) = prior(tau). These are analytical identities.
  const opts = { parameter: 'tau', tauPrior: { type: 'halfnormal', scale }, n: 2, seed: 1 };
  const result = P.pppvalue(single, { ...opts, statistic: 'mean' });
  assert.ok(Math.abs(result.observed / scale - Math.sqrt(2 / Math.PI)) < 1e-8,
    `mean/scale = ${result.observed / scale}`);
  const t = P.statisticOf(single, [0.1], { ...opts, statistic: 't', value: 0 });
  assert.ok(Math.abs(t - Math.sqrt(2 / (Math.PI - 2))) < 1e-8, `t = ${t}`);
  const cdf = P.statisticOf(single, [0.1], { ...opts, statistic: 'cdf', value: scale });
  assert.ok(Math.abs(cdf - 0.6826894921370859) < 1e-8, `CDF(scale) = ${cdf}`);
});

test('missing normal effect-prior mean is rejected without treating it as zero', () => {
  for (const mean of ['', '   ', null, undefined]) {
    assert.throws(() => P.pppvalue(single, {
      muPrior: { type: 'normal', mean, sd: 1 }, n: 2, seed: 1
    }), /effect prior.*finite mean/i);
  }
  for (const mean of [0, '0']) assert.ok(Number.isFinite(P.pppvalue(single, {
    muPrior: { type: 'normal', mean, sd: 1 }, n: 2, seed: 1
  }).p));
});

test('mounted predictive panel clears a result and rejects a blank normal prior mean', () => {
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
  const values = { 'f-data': 'A,0.1,0.2', 'bf-prior': 'halfnormal', 'bf-scale': '0.5',
    'bf-level': '0.95', 'bf-mu0': '0', 'bf-musd': '1', 'ppp-param': 'mu',
    'ppp-value': '0', 'ppp-alt': 'two.sided', 'ppp-stat': 'mean', 'ppp-n': '2', 'ppp-seed': '1' };
  for (const [id, value] of Object.entries(values)) node(id).value = value;
  node('bf-flat').checked = false;
  node('ppp-run').events.click();
  assert.match(node('ppp-result').innerHTML, /p-value/);
  assert.ok(P.last);
  node('bf-mu0').value = '';
  node('ppp-run').events.click();
  assert.equal(node('ppp-result').innerHTML, '');
  assert.match(node('ppp-result').textContent, /effect prior.*finite mean/i);
  assert.equal(P.last, null);
});
