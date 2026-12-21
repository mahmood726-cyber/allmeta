import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const P = require('../../../../shared/pima.js');
// Read the shipped synthetic example so the regression cannot drift from the page.
const html = readFileSync(new URL('../../../../prediction-interval-ma/index.html', import.meta.url), 'utf8');
const csv = JSON.parse(html.match(/"log-odds-12": ("[^\r\n]+"),/)[1]);
const data = csv.split('\n').slice(1).map(row => row.split(',').slice(1).map(Number));
const y = data.map(r => r[0]), se = data.map(r => r[1]);
const close = (a, b, label) => assert.ok(Math.abs(a - b) < 1e-6, `${label}: ${a} vs ${b}`);

test('tight HK on small units agrees with independent base-R REML optimization', () => {
  const scale = 1e-6, r = P.pima(y.map(v => v * scale), se.map(v => v * scale), { method: 'HK', tight: true });
  close(r.tau2h / scale ** 2, .053044235, 'tau2');
  close(r.lpi / scale, -.994374754, 'prediction lower');
  close(r.upi / scale, .100006563, 'prediction upper');
});

test('all tight REML methods are invariant to measurement units and offsets', () => {
  for (const method of ['HK', 'SJ', 'KR', 'APX']) {
    const base = P.pima(y, se, { method, tight: true });
    for (const scale of [1e-8, 1e-6, 1e6]) {
      const offset = 5 * scale, ys = y.map(v => v * scale + offset), ses = se.map(v => v * scale);
      const r = P.pima(ys, ses, { method, tight: true });
      for (const key of ['muhat', 'lpi', 'upi', 'lci', 'uci']) close((r[key] - offset) / scale, base[key], `${method} ${key}`);
      for (const key of ['tau2h', 'vmuhat']) close(r[key] / scale ** 2, base[key], `${method} ${key}`);
      for (const key of ['nup', 'nuc', 'i2h']) close(r[key], base[key], `${method} ${key}`);
      assert.deepEqual(r.y, ys); assert.deepEqual(r.se, ses);
    }
  }
});
