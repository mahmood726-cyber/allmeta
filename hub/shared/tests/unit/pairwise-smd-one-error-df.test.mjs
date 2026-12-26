// Pairwise Pro (Pairwiseai bundle): a continuous study with group sizes 2 and 1 has 1 error degree of freedom.
// Hedges' factor 1 - 3 / (4 df - 1) is exactly 0 there, so before the fix calculateSMD returned g = 0 with variance
// 1.5 whatever the means were, and the run pooled the study as "no effect" without a word.
// Reference: J(df) = 1 - 3 / (4 df - 1) (Hedges 1981); J(1) = 0, J(2) = 4/7. shared/effect-size-accuracy.js already
// refuses the SMD below 2 error df.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SRC = readFileSync(new URL('../../../../Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html', import.meta.url), 'utf8');
function fnSrc(name) {
  const m = new RegExp('function\\s+' + name + '\\s*\\(').exec(SRC); assert.ok(m, 'function ' + name + ' not found');
  let p = m.index + m[0].length - 1, d = 0;
  for (;; p++) { if (SRC[p] === '(') d++; else if (SRC[p] === ')') { d--; if (!d) break; } }
  let j = SRC.indexOf('{', p); d = 0;
  for (;; j++) { if (SRC[j] === '{') d++; else if (SRC[j] === '}') { d--; if (!d) break; } }
  return SRC.slice(m.index, j + 1);
}
function ctx(names, settings) {
  const c = { Math, isFinite, isNaN, Number, String, Array, JSON, AppState: { settings }, CONFIG: { CONTINUITY_CORRECTION: 0.5 } };
  vm.createContext(c);
  for (const n of names) vm.runInContext(fnSrc(n), c);
  return code => vm.runInContext(code, c);
}
const near = (a, b, tol = 1e-12) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('SMD with group sizes 2 and 1 (1 error df) is not returned as g = 0', () => {
  const run = ctx(['calculateSMD'], {});
  const r = run('calculateSMD(10, 2, 2, 4, 2, 1)');
  assert.ok(r.yi === null && r.vi === null, 'a difference of 6 with SD 2 must not become ' + JSON.stringify(r));
});

test('the run names the study and stops; it is not pooled or dropped silently', () => {
  const run = ctx(['smdDfRefusals'], {});
  const msgs = run('smdDfRefusals([{name:"Tiny",index:1,n_t:2,n_c:1},{name:"Ok",index:2,n_t:20,n_c:20}],"continuous","SMD")');
  assert.equal(msgs.length, 1);
  assert.match(msgs[0], /^Tiny: /); assert.match(msgs[0], /at least 4 participants/); assert.match(msgs[0], /n = 2 and 1/);
  // only the SMD is affected: the mean difference needs no such factor, and other data types are untouched
  assert.equal(run('smdDfRefusals([{name:"Tiny",n_t:2,n_c:1}],"continuous","MD")').length, 0);
  assert.equal(run('smdDfRefusals([{name:"Tiny",n_t:2,n_c:1}],"binary","OR")').length, 0);
  assert.equal(run('smdDfRefusals([{name:"A",n_t:2,n_c:2},{name:"B",n_t:12,n_c:15}],"continuous","SMD")').length, 0);
  // runAnalysis asks for the refusals before it converts anything
  const body = fnSrc('runAnalysis');
  assert.ok(body.indexOf('smdDfRefusals(') > 0 && body.indexOf('smdDfRefusals(') < body.indexOf('convertToEffectSizes('));
});

test('unchanged from 2 error df upwards: g = J(df) d with J = 1 - 3 / (4 df - 1)', () => {
  const run = ctx(['calculateSMD'], {});
  // n 2 and 2, means 10 and 4, SDs 2: d = 3, df = 2, J = 4/7
  const a = run('calculateSMD(10, 2, 2, 4, 2, 2)');
  near(a.yi, 3 * 4 / 7); near(a.vi, 1 + a.yi * a.yi / 8);
  // n 12 and 15, means 5.1 and 4.2, SDs 1.4 and 1.9
  const sp = Math.sqrt((11 * 1.4 * 1.4 + 14 * 1.9 * 1.9) / 25), g = (1 - 3 / 99) * (0.9 / sp);
  const b = run('calculateSMD(5.1, 1.4, 12, 4.2, 1.9, 15)');
  near(b.yi, g, 1e-9); near(b.vi, 27 / 180 + g * g / 54, 1e-9);
});
