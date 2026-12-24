// Labels must never be read as anything but labels. Two places did not hold to that (found while testing the pages
// against brms cause C018, group keys pasted from labels with a separator):
//  1. shared/nma-multiarm-v1.js keyed the comparisons of a multi-arm study as "t1|t2". In a four-arm study with arms
//     A, A|B, B|C and C the comparisons (A, B|C) and (A|B, C) are both "A|B|C", so a complete study was refused as
//     having "a duplicated comparison".
//  2. Its label sets, and the study table of the bayesian-nma MCMC panel, were plain objects, so a treatment called
//     "__proto__" vanished from its study ("1 arms") and a study called "constructor" stopped the MCMC panel with
//     "by[r.study].push is not a function".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const NMA = require(path.join(root, 'shared/nma-multiarm-v1.js'));
globalThis.AlmBnmaEngine = require(path.join(root, 'bayesian-nma/mcmc-engine.js'));
const PANEL = require(path.join(root, 'bayesian-nma/mcmc-panel.js'));
const near = (a, b, msg) => assert.ok(Math.abs(a - b) <= 1e-10 * Math.max(1, Math.abs(b)), `${msg}: ${a} vs ${b}`);

// a complete four-arm study plus two two-arm studies
function four(a, b, c, d) {
  const arms = [a, b, c, d], mu = [0, 0.3, 0.5, 0.9], v = [0.02, 0.03, 0.025, 0.035], rows = [];
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) rows.push({ study: 'm1', t1: arms[i], t2: arms[j], est: +(mu[j] - mu[i]).toFixed(6), se: Math.sqrt(v[i] + v[j]) });
  rows.push({ study: 's2', t1: a, t2: b, est: 0.25, se: 0.2 }, { study: 's3', t1: c, t2: d, est: 0.35, se: 0.2 });
  return rows;
}
function fit(names) { const f = NMA.fit(four(...names), { ref: names[0], model: 'fe' }); assert.equal(f.ok, true, f.error); const o = {}; f.nonref.forEach((t, i) => { o[t] = [f.d[i], Math.sqrt(f.cov[i][i])]; }); return o; }

test('a four-arm study whose arm names hold | is fitted like the same study under plain names', () => {
  const plain = ['A', 'P', 'Q', 'C'], base = fit(plain);
  for (const names of [['A', 'A|B', 'B|C', 'C'], ['x', 'x|y', 'y|z', 'z']]) {
    const e = fit(names);
    [1, 2, 3].forEach((i) => { near(e[names[i]][0], base[plain[i]][0], names[i]); near(e[names[i]][1], base[plain[i]][1], names[i] + ' se'); });
  }
  const chk = NMA.checkStudies(four('A', 'A|B', 'B|C', 'C'));
  assert.ok(!chk || chk.ok !== false, chk && chk.error);
});

test('treatments named like built-in properties are treatments', () => {
  const plain = ['A', 'P', 'Q', 'C'], base = fit(plain);
  for (const names of [['__proto__', 'constructor', 'toString', 'valueOf'], ['a', 'hasOwnProperty', '__proto__', 'z']]) {
    const e = fit(names);
    [1, 2, 3].forEach((i) => { near(e[names[i]][0], base[plain[i]][0], names[i]); near(e[names[i]][1], base[plain[i]][1], names[i] + ' se'); });
  }
});

test('bayesian-nma MCMC panel: studies named like built-in properties are read as studies', () => {
  const lines = ['constructor, A, 1.0, 0.2', 'constructor, B, 1.5, 0.2', '__proto__, A, 0.9, 0.25', '__proto__, C, 1.8, 0.25', 'toString, B, 1.4, 0.2', 'toString, C, 1.7, 0.2'];
  const p = PANEL.parse(lines.join('\n'), 'normal');
  assert.deepEqual(p.errors, []);
  assert.deepEqual(p.studies, ['constructor', '__proto__', 'toString']);
  const plain = PANEL.parse(lines.join('\n').replace(/constructor/g, 's1').replace(/__proto__/g, 's2').replace(/toString/g, 's3'), 'normal');
  assert.equal(p.rows.length, plain.rows.length);
  // a repeated arm and a one-arm study are still caught under such names
  assert.match(PANEL.parse(lines.concat('constructor, A, 1.1, 0.2').join('\n'), 'normal').errors[0], /already has an arm of A/);
  assert.match(PANEL.parse(lines.concat('valueOf, A, 1.1, 0.2').join('\n'), 'normal').errors[0], /Study valueOf has one arm only/);
});
