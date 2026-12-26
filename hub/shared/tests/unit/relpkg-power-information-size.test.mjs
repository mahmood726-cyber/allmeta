// Related-package register (metapower rows 116, 119, 120 and neighbours) against the pages that give a
// required sample size or information size rather than a power: the top table of the power page
// (powerma/index.html sampleSize), the trial sequential analysis page (tsa/index.html computeRIS) and the
// sample-size engine of the group-sequential page (shared/gsd-sample-size.js). Probes: protective and harmful
// effects give the same size, the unit of a mean difference does not matter, very large and very small effects,
// the significance level and power are checked. Expected values are hand formulas with tabulated normal quantiles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..', '..', '..', '..');
const require = createRequire(import.meta.url);
const Z975 = 1.959963984540054, Z80 = 0.8416212335729143, Z90 = 1.2815515655446004, Z995 = 2.5758293035489004;

// take one named function out of a page's inline script (balanced braces)
function fn(src, name) {
  const at = src.indexOf('function ' + name + '('); assert.ok(at >= 0, name + ' not found');
  let i = src.indexOf('{', src.indexOf(')', at)), depth = 0;
  for (; i < src.length; i++) { if (src[i] === '{') depth++; else if (src[i] === '}' && --depth === 0) break; }
  return src.slice(at, i + 1);
}
const pm = readFileSync(join(root, 'powerma', 'index.html'), 'utf8');
const P = vm.runInNewContext(`${fn(pm, 'qnorm')}\n${fn(pm, 'sampleSize')}\n${fn(pm, 'inputError')}\n({ sampleSize, inputError, qnorm })`);
const base = { alpha: 0.05, power: 0.8, ratio: 1 };

test('power page, continuous: n per arm = 2 (z_a + z_b)^2 / (MD / SD)^2; the unit of the outcome does not matter', () => {
  const r = P.sampleSize('continuous', { ...base, md: 0.4, sdC: 1 }), want = 2 * (Z975 + Z80) ** 2 / 0.16;
  assert.ok(Math.abs(r.nPerArmRaw - want) < 1e-9); assert.equal(r.nPerArm, 99); assert.equal(r.totalN, 197);       // 98.11 -> 99; 196.2 -> 197
  for (const c of [1e-4, 1e3, 1e9]) { const s = P.sampleSize('continuous', { ...base, md: 0.4 * c, sdC: c }); assert.ok(Math.abs(s.nPerArmRaw / want - 1) < 1e-12, 'scale ' + c); assert.equal(s.totalN, 197); }
  // a harmful (negative) difference needs the same size as a beneficial one
  assert.equal(P.sampleSize('continuous', { ...base, md: -0.4, sdC: 1 }).totalN, 197);
  // a tiny effect gives a huge, finite size; a huge effect gives 1 per arm, not 0
  const tiny = P.sampleSize('continuous', { ...base, md: 1e-4, sdC: 1 }); assert.ok(Math.abs(tiny.nPerArmRaw / (2 * (Z975 + Z80) ** 2 / 1e-8) - 1) < 1e-12);
  assert.equal(P.sampleSize('continuous', { ...base, md: 100, sdC: 1 }).nPerArm, 1);
  // size rises with the power asked for and as alpha falls
  let prev = 0; for (const pw of [0.5, 0.8, 0.9, 0.95, 0.99]) { const s = P.sampleSize('continuous', { ...base, power: pw, md: 0.4, sdC: 1 }); assert.ok(s.nPerArmRaw > prev); prev = s.nPerArmRaw; }
  assert.ok(Math.abs(P.sampleSize('continuous', { alpha: 0.01, power: 0.9, ratio: 1, md: 0.4, sdC: 1 }).nPerArmRaw - 2 * (Z995 + Z90) ** 2 / 0.16) < 1e-9);
});

test('power page, binary pooled variance: control risk 10%, relative risk reduction 25%: total 4,011; a risk increase is sized too', () => {
  // total = 4 (z_a + z_b)^2 pbar (1 - pbar) / (p0 - p1)^2, pbar = 0.0875
  const want = 4 * (Z975 + Z80) ** 2 * 0.0875 * 0.9125 / 0.025 ** 2;
  const r = P.sampleSize('binary', { ...base, p0: 0.10, rrr: 0.25, binaryMethod: 'pooled' });
  assert.ok(Math.abs(r.totalNRaw - want) < 1e-6); assert.equal(r.totalN, 4011);
  // harmful: rrr = -0.25 -> p1 = 0.125, pbar = 0.1125
  const h = P.sampleSize('binary', { ...base, p0: 0.10, rrr: -0.25, binaryMethod: 'pooled' });
  assert.ok(Math.abs(h.totalNRaw - 4 * (Z975 + Z80) ** 2 * 0.1125 * 0.8875 / 0.025 ** 2) < 1e-6);
  // arcsine: n per arm = 2 (z_a + z_b)^2 / (2 asin sqrt p1 - 2 asin sqrt p0)^2
  const a = P.sampleSize('binary', { ...base, p0: 0.10, rrr: 0.25 }), hh = 2 * Math.asin(Math.sqrt(0.075)) - 2 * Math.asin(Math.sqrt(0.10));
  assert.ok(Math.abs(a.nPerArmRaw - 2 * (Z975 + Z80) ** 2 / (hh * hh)) < 1e-6);
});

test('power page: a level of 5, a power of 80, a percentage as control risk and a zero effect are refused in words (register row 120)', () => {
  const x = { ...base, p0: 0.15, rrr: 0.2, md: 0.4, sdC: 1 };
  assert.match(P.inputError('binary', { ...x, alpha: 5 }, 0.25, 0.25), /α must be between 0 and 1/);
  assert.match(P.inputError('binary', { ...x, power: 80 }, 0.25, 0.25), /Power must be/);
  assert.match(P.inputError('binary', { ...x, p0: 15 }, 0.25, 0.25), /control event rate/);
  assert.match(P.inputError('continuous', { ...x, md: 0 }, 0.25, 0.25), /other than 0/);
  assert.match(P.inputError('continuous', { ...x, sdC: 0 }, 0.25, 0.25), /SD must be greater than 0/);
  assert.match(P.inputError('binary', x, 25, 0.25), /I² must be at most 100/);
  assert.equal(P.inputError('binary', x, 0, 0), ''); assert.equal(P.inputError('continuous', { ...x, md: -0.4 }, 0.25, 0.25), '');
});

test('trial sequential analysis page: RIS = (z_a + z_b)^2 / delta^2 times D; scales with the unit exactly; bad level, power or D give no RIS', () => {
  const src = readFileSync(join(root, 'tsa', 'index.html'), 'utf8');
  const S = require(join(root, 'shared', 'sequential-ma.js'));
  const T = vm.runInNewContext(`${fn(src, 'normQuantile')}\n${fn(src, 'readDiversity')}\n${fn(src, 'computeRIS')}\n({ computeRIS })`, { window: { AlmSequentialMA: S }, isFinite, Number, Math, parseFloat, String });
  const st = { risMode: 'auto', alpha: '0.05', power: '0.80', delta: '0.2', diversity: '' };
  const want = (Z975 + Z80) ** 2 / 0.04;
  assert.ok(Math.abs(T.computeRIS(st) - want) < 1e-9);
  // information is 1 / variance: effects in a unit 1000 times smaller -> information 1e-6 times, so the fraction of RIS reached is unchanged
  assert.ok(Math.abs(T.computeRIS({ ...st, delta: '200' }) / (want * 1e-6) - 1) < 1e-12);
  assert.ok(Math.abs(T.computeRIS({ ...st, delta: '0.00002' }) / (want * 1e8) - 1) < 1e-12);
  assert.ok(Math.abs(T.computeRIS({ ...st, diversity: '1.43' }) - want * 1.43) < 1e-9);
  assert.ok(Math.abs(T.computeRIS({ ...st, alpha: '0.01', power: '0.9' }) - (Z995 + Z90) ** 2 / 0.04) < 1e-9);
  for (const bad of [{ alpha: '5' }, { alpha: '0' }, { power: '80' }, { power: '1' }, { delta: '0' }, { delta: '-0.2' }, { delta: '' }, { diversity: '0.3' }, { diversity: 'abc' }])
    assert.equal(T.computeRIS({ ...st, ...bad }), null, JSON.stringify(bad));
});

test('group-sequential page, fixed-design sizes: means, proportions and events by hand; direction and unit do not matter', () => {
  const G = require(join(root, 'shared', 'gsd-sample-size.js'));
  const o = { alpha: 0.025, beta: 0.1, ratio: 1 }, z2 = (Z975 + Z90) ** 2;
  assert.ok(Math.abs(G.nNormal({ ...o, delta1: 0.5, sd: 1 }) - z2 * 2 * 2 / 0.25) < 1e-6);                 // 168.1
  for (const c of [1e-4, 1e3]) assert.ok(Math.abs(G.nNormal({ ...o, delta1: 0.5 * c, sd: c }) / (z2 * 16) - 1) < 1e-9);
  assert.ok(Math.abs(G.nNormal({ ...o, delta1: -0.5, sd: 1 }) - z2 * 16) < 1e-6);
  // events (Schoenfeld): 4 (z_a + z_b)^2 / log(HR)^2, the same for HR 0.7 (protective) and 1 / 0.7
  const ev = 4 * z2 / Math.log(0.7) ** 2;
  assert.ok(Math.abs(G.nEvents({ ...o, hr: 0.7 }) - ev) < 1e-6); assert.ok(Math.abs(G.nEvents({ ...o, hr: 1 / 0.7 }) - ev) < 1e-6);
  // proportions 0.3 vs 0.2: ((z_a sqrt(4 * 0.25 * 0.75) + z_b sqrt(2 (0.21 + 0.16))) / 0.1)^2; same when the groups are swapped
  const nb = ((Z975 * Math.sqrt(4 * 0.25 * 0.75) + Z90 * Math.sqrt(2 * 0.37)) / 0.1) ** 2;
  assert.ok(Math.abs(G.nBinomial({ ...o, p1: 0.3, p2: 0.2 }) - nb) < 1e-6); assert.ok(Math.abs(G.nBinomial({ ...o, p1: 0.2, p2: 0.3 }) - nb) < 1e-6);
  for (const bad of [{ alpha: 2.5 }, { alpha: 0 }, { beta: 10 }, { beta: 0 }, { ratio: 0 }]) assert.throws(() => G.nNormal({ ...o, delta1: 0.5, sd: 1, ...bad }), JSON.stringify(bad));
  assert.throws(() => G.nNormal({ ...o, delta1: 0, sd: 1 })); assert.throws(() => G.nEvents({ ...o, hr: 1 })); assert.throws(() => G.nBinomial({ ...o, p1: 30, p2: 20 }));
});
