// robumeta 2.1 / clubSandwich 0.7.1 issue register: pins for the pages that do not show the faults.
// Register row 1 (robumeta: absolute eigenvalue cut-off makes CR2 results depend on the unit) and row 128
// (clubSandwich: the same for rma.mv objects). These tests rescale effect sizes by s and variances by s^2
// and require the robust results to rescale exactly: estimate and SE by s, df and p unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);

test('HTA Mathur-VanderWeele robust model (user weights, small-sample df): unit-free from x1e-8 to x1e8', () => {
  const P = require(path.join(root, 'shared/pubbias-sensitivity.js'));
  const ref = require(path.join(root, 'hub/shared/tests/unit/hta-mathur-vanderweele-r.json'));
  let fits = 0;
  for (const s of ref.sets) {
    if (s.name === 'small-units' || s.name === 'large-units') continue;
    const call = (sc) => P.meta({ yi: s.yi.map((y) => y * sc), vi: s.vi.map((v) => v * sc * sc), cluster: s.cluster || undefined,
      modelType: 'robust', small: true, selectionRatio: 4, tau2Naive: s.tau2 * sc * sc }).stats;
    let b; try { b = call(1); } catch (e) { continue; }
    for (const sc of [1e-8, 1e-6, 1e-4, 1e-2, 1e2, 1e4, 1e8]) {
      const r = call(sc); fits++;
      assert.ok(rel(r.estimate / sc, b.estimate) < 1e-9, `${s.name} x${sc} estimate`);
      assert.ok(rel(r.se / sc, b.se) < 1e-9, `${s.name} x${sc} SE`);
      assert.ok(rel(r.df, b.df) < 1e-9, `${s.name} x${sc} df`);
    }
  }
  assert.ok(fits >= 70, `only ${fits} fits compared`);
});

test('HTA robust model: bad variances, effects and selection ratios are refused, not analysed', () => {
  const P = require(path.join(root, 'shared/pubbias-sensitivity.js'));
  const s = require(path.join(root, 'hub/shared/tests/unit/hta-mathur-vanderweele-r.json')).sets[0];
  const base = { yi: s.yi, vi: s.vi, modelType: 'robust', small: true, selectionRatio: 4, tau2Naive: s.tau2 };
  const bad = {
    'negative variance': { vi: s.vi.map((v, i) => (i === 2 ? -0.03 : v)) },
    'zero variance': { vi: s.vi.map((v, i) => (i === 2 ? 0 : v)) },
    'infinite variance': { vi: s.vi.map((v, i) => (i === 2 ? Infinity : v)) },
    'missing effect': { yi: s.yi.map((v, i) => (i === 2 ? NaN : v)) },
    'negative selection ratio': { selectionRatio: -3 },
    'infinite selection ratio': { selectionRatio: Infinity },
    'cluster list shorter than the data': { cluster: [1, 2, 3] },
  };
  for (const [name, patch] of Object.entries(bad)) assert.throws(() => P.meta({ ...base, ...patch }), undefined, name);
});

test('multilevel-ma CHE panel (CR2, Satterthwaite df): unit-free from x1e-8 to x1e6', () => {
  const E = require(path.join(root, 'multilevel-ma/che-engine.js'));
  const ref = require(path.join(root, 'multilevel-ma/validate/che-reference.json'));
  let fits = 0;
  for (const n of Object.keys(ref.sets).filter((x) => !/thousandths/.test(x))) {
    const s = ref.sets[n];
    const rows = (sc) => s.study.map((c, i) => ({ cluster: c, y: s.yi[i] * sc, v: s.vi[i] * sc * sc }));
    let b; try { b = E.fit(rows(1), { rho: 0.6, model: 'CHE', method: 'REML' }); } catch (e) { continue; }
    for (const sc of [1e-8, 1e-6, 1e-4, 1e-3, 1e-2, 1e2, 1e4, 1e6]) {
      const f = E.fit(rows(sc), { rho: 0.6, model: 'CHE', method: 'REML' }); fits++;
      assert.ok(rel(f.mu / sc, b.mu) < 1e-9, `${n} x${sc} estimate`);
      assert.ok(rel(f.cr2.se / sc, b.cr2.se) < 1e-9, `${n} x${sc} CR2 SE`);
      assert.ok(rel(f.cr2.df, b.cr2.df) < 1e-9, `${n} x${sc} df`);
      assert.ok(Math.abs(f.cr2.p - b.cr2.p) < 1e-9, `${n} x${sc} p`);
    }
  }
  assert.ok(fits >= 8, `only ${fits} fits compared`);
});

test('multilevel-ma three-level panel (robust CR2 fields): unit-free from x1e-6 to x1e6', () => {
  const g = {};
  new Function('globalThis', 'self', 'window', readFileSync(path.join(root, 'multilevel-ma/plus-engine.js'), 'utf8')).call(g, g, g, g);
  const PE = g.AlmMultilevelPlusEngine;
  assert.ok(PE && typeof PE.fit === 'function');
  const ref = require(path.join(root, 'multilevel-ma/validate/che-reference.json'));
  let fits = 0;
  for (const n of Object.keys(ref.sets).filter((x) => !/thousandths/.test(x))) {
    const s = ref.sets[n];
    const rows = (sc) => s.study.map((c, i) => ({ cluster: c, y: s.yi[i] * sc, v: s.vi[i] * sc * sc }));
    let b; try { b = PE.fit(rows(1)); } catch (e) { continue; }
    if (!b.robust || b.robust.status === 'unavailable') continue;
    for (const sc of [1e-6, 1e-4, 1e-2, 1e2, 1e4, 1e6]) {
      const f = PE.fit(rows(sc)); fits++;
      for (const q of Object.keys(b.robust).filter((k) => typeof b.robust[k] === 'number')) {
        const div = /se|lower|upper|estimate|mu|ci/i.test(q) ? sc : 1;
        assert.ok(rel(f.robust[q] / div, b.robust[q]) < 1e-9, `${n} x${sc} robust.${q}: ${f.robust[q] / div} vs ${b.robust[q]}`);
      }
    }
  }
  assert.ok(fits >= 6, `only ${fits} fits compared`);
});
