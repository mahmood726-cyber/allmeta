import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
require('../../../../shared/ma-core.js');
const Q = require('../../../../shared/quantile-ma-v1.js');
const shared = ['shared/ma-core.js', 'shared/quantile-ma-v1.js'];
const data = first => `A,${first},2,1\nB,10,1,2,1\nC,10,1,2,1`;

for (const missing of ['NA', '']) {
  test(`quantile-ma: missing estimate ${JSON.stringify(missing)} with a populated SE is omitted`, () => {
    const p = loadPage('quantile-ma/index.html', { shared });
    p.el('f-quantiles').value = '0.25,0.75';
    p.el('f-data').value = data(`${missing},1`);
    p.fire('btn-run');
    const r = p.ctx.__lastQMA;
    assert.equal(r.profile[0].est, 10);
    assert.equal(r.profile[0].k, 2);
    assert.equal(r.profile[1].k, 3);
    // R/metafor DL: variances 1/2 and 1/3; W = (10-2)^2 / (1/2+1/3).
    assert.ok(Math.abs(r.wald.statistic - 76.8) < 1e-12);
    assert.ok(Math.abs(r.wald.p / 1.89177599142135e-18 - 1) < 1e-9);
    assert.match(text(p.el('result').innerHTML), /0\.25 10\.000/);
  });
}

test('quantile-ma: the engine excludes null estimates without coercing them to zero', () => {
  const r = Q.analyze({ quantiles: [0.25, 0.75], studies: [
    { est: [null, 2], se: [1, 1] },
    { est: [10, 2], se: [1, 1] },
    { est: [10, 2], se: [1, 1] },
  ] });
  assert.equal(r.profile[0].est, 10);
  assert.equal(r.profile[0].k, 2);
});

for (const token of ['1e309', '-1e309']) {
  for (const field of ['estimate', 'SE']) {
    test(`quantile-ma: overflowing ${field} ${token} is named and clears previous results`, () => {
      const p = loadPage('quantile-ma/index.html', { shared });
      p.fire('btn-example');
      assert.ok(p.ctx.__lastQMA);
      assert.match(p.el('plot').innerHTML, /<svg/);
      p.el('f-quantiles').value = '0.25,0.75';
      p.el('f-data').value = data(field === 'estimate' ? `${token},1` : `10,${token}`);
      p.fire('btn-run');
      assert.equal(p.ctx.__lastQMA, null, 'overflow must not silently remove a study');
      const out = text(p.el('result').innerHTML);
      assert.match(out, /Line 1 \("A"\), quantile 1/);
      assert.ok(out.includes(`"${token}"`));
      assert.equal(p.el('plot').innerHTML, '');
    });
  }
}

for (const missing of ['NA', '']) {
  for (const field of ['estimate', 'SE']) {
    const tokens = field === 'estimate' ? ['1e309', '-1e309', 'oops'] : ['1e309', '-1e309', 'oops', '-1', '0'];
    for (const token of tokens) {
      test(`quantile-ma: invalid ${field} ${token} is refused beside missing ${JSON.stringify(missing)}`, () => {
        const p = loadPage('quantile-ma/index.html', { shared });
        p.fire('btn-example');
        assert.ok(p.ctx.__lastQMA);
        assert.match(p.el('plot').innerHTML, /<svg/);
        p.el('f-quantiles').value = '0.25,0.75';
        p.el('f-data').value = data(field === 'estimate' ? `${token},${missing}` : `${missing},${token}`);
        p.fire('btn-run');
        assert.equal(p.ctx.__lastQMA, null, 'a missing companion must not hide invalid input');
        const out = text(p.el('result').innerHTML);
        assert.match(out, /Line 1 \("A"\), quantile 1/);
        assert.ok(out.includes(`"${token}"`));
        assert.equal(p.el('plot').innerHTML, '');
      });
    }
  }
  test(`quantile-ma: missing SE ${JSON.stringify(missing)} still omits a valid negative estimate`, () => {
    const p = loadPage('quantile-ma/index.html', { shared });
    p.el('f-quantiles').value = '0.25,0.75';
    p.el('f-data').value = data(`-5,${missing}`);
    p.fire('btn-run');
    assert.equal(p.ctx.__lastQMA.profile[0].est, 10);
    assert.equal(p.ctx.__lastQMA.profile[0].k, 2);
    assert.equal(p.ctx.__lastQMA.profile[1].k, 3);
  });
}

test('quantile-ma: documented maximum relative difference covers every R comparison', () => {
  const ref = JSON.parse(readFileSync(new URL('./quantile-ma-r-validation.json', import.meta.url), 'utf8'));
  let max = 0;
  for (const c of ref.cases) {
    const r = Q.analyze({ quantiles: c.quantiles, studies: c.rows.map(row => ({
      est: row.filter((_, i) => i % 2 === 0), se: row.filter((_, i) => i % 2 === 1),
    })) });
    const pairs = [[r.wald.statistic, c.wald.statistic], [r.wald.p, c.wald.p]];
    c.profile.forEach((p, j) => {
      for (const key of ['est', 'se', 'tau2', 'i2']) pairs.push([r.profile[j][key], p[key]]);
    });
    for (const [actual, expected] of pairs) {
      if (expected === 0) assert.equal(actual, 0);
      else max = Math.max(max, Math.abs((actual - expected) / expected));
    }
  }
  const html = readFileSync(new URL('../../../../quantile-ma/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes(`largest observed relative difference is approximately ${max.toPrecision(3)}`),
    `page must report the measured maximum, approximately ${max.toPrecision(3)}`);
});
