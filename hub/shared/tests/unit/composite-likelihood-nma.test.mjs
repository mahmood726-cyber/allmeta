// Clean-room equation validation. Synthetic fixtures are explicitly artificial;
// real-data results come from the two supplied CSVs, never fitted constants.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const M = require('../../../../shared/composite-likelihood-nma.js');
const engineURL = new URL('../../../../shared/composite-likelihood-nma.js', import.meta.url);
const base = new URL('../../../../validation/composite-likelihood-nma/', import.meta.url);
const F = JSON.parse(readFileSync(new URL('reference.json', base), 'utf8'));
const close = (a, b, tol = 1e-6, label = '') => assert.ok(Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol, `${label}: ${a} versus ${b}, difference ${a - b}`);
const fixture = name => F.sets.find(s => s.name === name);
const cache = new Map();
function getFit(s, reml = true, correct = 'none') {
  const key = `${s.name}/${reml}/${correct}`;
  if (!cache.has(key)) cache.set(key, M.fit(s.rows, { ref: s.ref, reml, correct, sucra: 'analytic' }));
  return cache.get(key);
}
function sourceRows(file, fields) {
  const lines = readFileSync(new URL(file, base), 'utf8').trim().split(/\r?\n/);
  const head = lines.shift().split(',');
  assert.ok(fields.every(k => head.includes(k)), 'source schema');
  return lines.map(line => {
    const c = line.split(','); const v = k => c[head.indexOf(k)];
    return { study: v(fields[0]), t1: v(fields[2]), t2: v(fields[1]), y: +v(fields[3]), se: +v(fields[4]) };
  });
}

test('oracle provenance and supplied source records, IDs and numeric fields are preserved', () => {
  assert.equal(F.sets.length, 6);
  assert.match(F.meta.source, /Independent base-R/);
  for (const [name, file, fields] of [
    ['iop', 'iop-125-contrasts.csv', ['studyid', 'tt1', 'tt2', 'md', 'semd']],
    ['cpcpps', 'cpcpps-contrasts.csv', ['studlab', 'treat1', 'treat2', 'TE', 'seTE']]
  ]) {
    const bytes = readFileSync(new URL(file, base));
    assert.equal(createHash('md5').update(bytes).digest('hex'), F.meta[`${name}_md5`]);
    assert.deepEqual(sourceRows(file, fields), fixture(name).rows);
    const studies = new Set(fixture(name).rows.map(r => r.study));
    assert.equal(studies.size, fixture(name).nStudies);
  }
  assert.equal(fixture('iop').nStudies, 125);
  assert.equal(fixture('cpcpps').nStudies, 13, 'supplied NIH-CPSI subset, not all 19 trials described in paper');
});

for (const s of F.sets) for (const r of s.fits) for (const correct of ['none', 'KC', 'MD']) {
  test(`base-R ${s.name} ${r.reml ? 'REML' : 'ML'} ${correct}: means, tau2, sandwich SE and covariance within 1e-6`, () => {
    const f = getFit(s, r.reml, correct);
    assert.equal(f.converged, true);
    assert.ok(r.diagnostics.projected_gradient < 1e-7);
    assert.equal(f.nRows, s.nRows); assert.equal(f.nStudies, s.nStudies);
    close(f.tau2, r.tau2, 1e-6, 'tau2');
    r.basic.forEach((t, i) => {
      close(f.mu[t], r.mu[t], 1e-6, `mu ${t}`);
      close(f.se[t], r.se[correct][t], 1e-6, `SE ${t}`);
      r.basic.forEach((u, j) => close(f.V[f.treatments.indexOf(t)][f.treatments.indexOf(u)], r.V[correct][i][j], 1e-6, `V ${t}/${u}`));
    });
    assert.equal(f.mu[s.ref], 0); assert.equal(f.se[s.ref], 0);
  });
}

function sameContrasts(a, b) {
  close(a.tau2, b.tau2, 1e-10, 'invariant tau2');
  for (const c of a.contrasts) {
    const d = M.contrast(b, c.t1, c.t2);
    for (const k of ['estimate', 'se', 'z', 'p']) close(c[k], d[k], 1e-9, k);
    c.ci95.forEach((x, i) => close(x, d.ci95[i], 1e-9, 'CI'));
  }
  if (a.sucra && b.sucra) for (const t of a.treatments) close(a.sucra[t], b.sucra[t], 1e-12, 'SUCRA');
}
for (const correct of ['none', 'KC', 'MD']) test(`reference, row order, row direction and treatment order invariance (${correct})`, () => {
  const s = fixture('multiarm'), a = getFit(s, true, correct);
  for (const ref of a.treatments) {
    const rows = s.rows.slice().reverse().map((r, i) => i % 2 ? { ...r, t1: r.t2, t2: r.t1, y: -r.y } : { ...r });
    sameContrasts(a, M.fit(rows, { ref, correct, treatments: a.treatments.slice().reverse(), sucra: 'analytic' }));
  }
});
test('real-network reference and direction invariance', () => {
  for (const name of ['iop', 'cpcpps']) {
    const s = fixture(name), a = getFit(s);
    sameContrasts(a, M.fit(s.rows.slice().reverse().map(r => ({ ...r, t1: r.t2, t2: r.t1, y: -r.y })), { ref: a.treatments[2], sucra: 'analytic' }));
  }
});
test('ML/REML heterogeneity ordering sanity and KC/MD inflate each contrast SE', () => {
  for (const s of F.sets) {
    const ml = getFit(s, false), re = getFit(s), kc = getFit(s, true, 'KC'), md = getFit(s, true, 'MD');
    assert.ok(re.tau2 >= ml.tau2 - 1e-10);
    for (const c of re.contrasts) {
      const a = M.contrast(kc, c.t1, c.t2), b = M.contrast(md, c.t1, c.t2);
      assert.ok(a.se >= c.se - 1e-12 && b.se >= a.se - 1e-12);
    }
  }
});
test('tau2 zero boundary and saturated network are explicit', () => {
  const rows = [0.9, 1.1, 1, 1.05].map((y, i) => ({ study: String(i), t1: 'A', t2: 'B', y, se: 1 }));
  for (const reml of [false, true]) assert.equal(M.fit(rows, { reml }).tau2, 0);
  const saturated = M.fit([{ study: 's', t1: 'A', t2: 'B', y: 2, se: 1 }]);
  assert.equal(saturated.tau2, 0); assert.equal(saturated.contrasts[0].z, null);
  assert.ok(saturated.warnings.some(w => /Saturated/.test(w)));
  assert.throws(() => M.fit([{ study: 's', t1: 'A', t2: 'B', y: 2, se: 1 }], { correct: 'KC' }), /leverage one/);
});
test('specified invalid inputs fail closed with plain RangeError messages', () => {
  const rows = fixture('triangle').rows;
  const bad = row => [{ ...rows[0], ...row }, ...rows.slice(1)];
  const calls = [
    () => M.fit([]), ...[0, -1, Infinity, -Infinity, NaN, '1'].map(se => () => M.fit(bad({ se }))),
    ...[Infinity, -Infinity, NaN, '1'].map(y => () => M.fit(bad({ y }))),
    () => M.fit(bad({ t1: 'A', t2: 'A' })), () => M.fit(rows, { ref: 'unknown' }),
    () => M.fit([rows[0], { study: 'x', t1: 'C', t2: 'D', y: 0, se: 1 }]),
    () => M.fit([rows[0], rows[1], { study: 'x', t1: 'C', t2: 'D', y: 0, se: 1 }]),
    () => M.fit(rows, { treatments: ['A', 'B', 'D'] }), () => M.fit(rows, { treatments: ['A', 'B', 'B'] }),
    () => M.fit(rows, { reml: 'yes' }), () => M.fit(rows, { correct: 'bogus' }),
    () => M.fit(rows, { sucra: 'draws', draws: 0 }), () => M.fit(rows, { sucra: 'draws', seed: -1 }),
    () => M.fit(rows, { sucra: 'bogus' }), () => M.fit(rows, { maxIterations: 0 }),
    () => M.fit(bad({ study: undefined })), () => M.fit(bad({ t1: '' }))
  ];
  calls.forEach(fn => assert.throws(fn, e => e instanceof RangeError && e.message.length > 0 && !/NaN|undefined/.test(e.message)));
});
test('arbitrary contrasts use full covariance, reverse correctly and yield normal tails', () => {
  const f = getFit(fixture('triangle'));
  const a = M.contrast(f, 'B', 'C'), b = M.contrast(f, 'C', 'B');
  close(a.estimate, -b.estimate); close(a.se, b.se); close(a.p, b.p);
  const i = f.treatments.indexOf('B'), j = f.treatments.indexOf('C');
  close(a.se ** 2, f.V[i][i] + f.V[j][j] - 2 * f.V[i][j]);
  const dummy = { treatments: ['A', 'B'], mu: { A: 0, B: 1.959963984540054 }, V: [[0, 0], [0, 1]] };
  close(M.contrast(dummy, 'A', 'B').p, 0.05, 1e-13);
  dummy.mu.B = 8; close(M.contrast(dummy, 'A', 'B').p, 1.244192114854357e-15, 1e-27);
  assert.throws(() => M.contrast(f, 'A', 'unknown'), RangeError);
});
test('seeded normal ranking repeats, is invariant, agrees with exact SUCRA and handles ties', () => {
  const s = fixture('triangle'), opts = { sucra: 'draws', draws: 30000, seed: 2025 };
  const a = M.fit(s.rows, opts), b = M.fit(s.rows.slice().reverse(), { ...opts, ref: 'C' });
  assert.deepEqual(a.sucra, b.sucra);
  assert.equal(a.ranking.seed, 2025);
  const exact = getFit(s);
  for (const t of a.treatments) close(a.sucra[t], exact.sucra[t], 0.015);
  close(Object.values(exact.sucra).reduce((s, v) => s + v, 0), a.treatments.length / 2, 1e-12);
  const high = M.fit(s.rows, { sucra: 'analytic', lowerBetter: false });
  for (const t of a.treatments) close(exact.sucra[t] + high.sucra[t], 1, 1e-12);
  const tied = [1, 2, 3].map(i => ({ study: String(i), t1: 'A', t2: 'B', y: 0, se: 1 }));
  assert.equal(M.fit(tied, { sucra: 'analytic' }).sucra.A, 0.5);
  assert.equal(M.fit(tied, { sucra: true, draws: 10 }).sucra.A, 0.5);
});
test('study grouping never drops rows; row sandwich limitation and nonconvergence are reported', () => {
  const s = fixture('multiarm'), a = getFit(s);
  assert.equal(a.nRows, 9); assert.equal(a.nStudies, 7);
  assert.ok(a.warnings.some(w => /cross-products/.test(w)));
  const unique = M.fit(s.rows.map((r, i) => ({ ...r, study: String(i) })));
  sameContrasts(a, unique);
  const stopped = M.fit(s.rows, { maxIterations: 1 });
  assert.equal(stopped.converged, false); assert.equal(stopped.iterations, 1);
  assert.ok(stopped.warnings.some(w => /Iteration limit/.test(w)));
});
test('UMD browser/AMD exports, hostile property names, immutability, finite serialized outputs', () => {
  const source = readFileSync(engineURL, 'utf8'), browser = {};
  vm.runInNewContext(source, browser);
  assert.equal(typeof browser.AlmCompositeLikelihoodNMA.fit, 'function');
  let amd; const define = (deps, factory) => { amd = factory(); }; define.amd = {};
  vm.runInNewContext(source, { define }); assert.equal(typeof amd.fit, 'function');
  const rows = fixture('triangle').rows.map(r => Object.freeze({ ...r, t1: r.t1 === 'A' ? '__proto__' : r.t1, t2: r.t2 === 'A' ? '__proto__' : r.t2 }));
  const before = JSON.stringify(rows); Object.freeze(rows);
  const f = browser.AlmCompositeLikelihoodNMA.fit(rows, { ref: '__proto__' });
  assert.equal(JSON.stringify(rows), before); assert.equal(f.mu.__proto__, 0);
  assert.ok(!/NaN|Infinity|None/.test(JSON.stringify(f)));
});
test('tiny seeded simulation: KC sandwich coverage with 20 independent studies is within 3 binomial sigma', () => {
  let seed = 726;
  const uniform = () => { seed = (1664525 * seed + 1013904223) >>> 0; return (seed + 0.5) / 4294967296; };
  const normal = () => Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
  const truth = { A: 0, B: 1, C: -0.7 }, pairs = [['A', 'B'], ['A', 'C'], ['B', 'C']];
  const reps = 160; let covered = 0;
  for (let rep = 0; rep < reps; rep++) {
    const rows = Array.from({ length: 20 }, (_, i) => {
      const [t1, t2] = pairs[i % 3], se = 0.4 + (i % 4) * 0.1;
      return { study: String(i), t1, t2, se, y: truth[t2] - truth[t1] + Math.sqrt(se * se + 0.3) * normal() };
    });
    const f = M.fit(rows, { correct: 'KC' }); assert.equal(f.converged, true);
    if (f.ci95.B[0] <= truth.B && truth.B <= f.ci95.B[1]) covered++;
  }
  const sigma = Math.sqrt(0.95 * 0.05 / reps);
  assert.ok(Math.abs(covered / reps - 0.95) <= 3 * sigma, `${covered}/${reps} coverage`);
  console.log(`Seed 726 coverage: ${covered}/${reps}; nominal 0.95, three-sigma margin ${3 * sigma}`);
});

// Printed-paper targets: source values and explicit, measured differences.
const PAPER_CASES = [
  {
    "label": "bimatoprost vs ID 1",
    "dataset": "iop",
    "correct": "none",
    "group": "source placebo",
    "t1": "1",
    "t2": "11",
    "paper": [
      -5.53,
      -6.24,
      -4.82
    ],
    "difference": [
      -0.019404628394865675,
      -0.021836587142864516,
      -0.016972669646866834
    ],
    "matches": false
  },
  {
    "label": "bimatoprost vs ID 15",
    "dataset": "iop",
    "correct": "none",
    "group": "historical mislabel",
    "t1": "15",
    "t2": "11",
    "paper": [
      -5.53,
      -6.24,
      -4.82
    ],
    "difference": [
      1.7898080850036138,
      1.8345938311604302,
      1.7450223388467974
    ],
    "matches": false
  },
  {
    "label": "travoprost vs ID 1",
    "dataset": "iop",
    "correct": "none",
    "group": "source placebo",
    "t1": "1",
    "t2": "13",
    "paper": [
      -4.82,
      -5.51,
      -4.12
    ],
    "difference": [
      -0.010372461594536198,
      -0.020410310968904,
      -0.01033461222016907
    ],
    "matches": false
  },
  {
    "label": "travoprost vs ID 15",
    "dataset": "iop",
    "correct": "none",
    "group": "historical mislabel",
    "t1": "15",
    "t2": "13",
    "paper": [
      -4.82,
      -5.51,
      -4.12
    ],
    "difference": [
      1.7988402518039432,
      1.8578456725777075,
      1.7298348310301783
    ],
    "matches": false
  },
  {
    "label": "latanoprost vs ID 1",
    "dataset": "iop",
    "correct": "none",
    "group": "source placebo",
    "t1": "1",
    "t2": "12",
    "paper": [
      -4.61,
      -5.31,
      -3.92
    ],
    "difference": [
      -0.016240136988210807,
      -0.01496674221393235,
      -0.007513531762490366
    ],
    "matches": false
  },
  {
    "label": "latanoprost vs ID 15",
    "dataset": "iop",
    "correct": "none",
    "group": "historical mislabel",
    "t1": "15",
    "t2": "12",
    "paper": [
      -4.61,
      -5.31,
      -3.92
    ],
    "difference": [
      1.7929725764102686,
      1.9265338802768088,
      1.6694112725437273
    ],
    "matches": false
  },
  {
    "label": "levobunolol vs ID 1",
    "dataset": "iop",
    "correct": "none",
    "group": "source placebo",
    "t1": "1",
    "t2": "6",
    "paper": [
      -4.5,
      -5.68,
      -3.32
    ],
    "difference": [
      -0.03386845294738805,
      -0.021719610969952896,
      -0.04601729492482409
    ],
    "matches": false
  },
  {
    "label": "levobunolol vs ID 15",
    "dataset": "iop",
    "correct": "none",
    "group": "historical mislabel",
    "t1": "15",
    "t2": "6",
    "paper": [
      -4.5,
      -5.68,
      -3.32
    ],
    "difference": [
      1.7753442604510914,
      1.9284836595702592,
      1.622204861331923
    ],
    "matches": false
  },
  {
    "label": "tafluprost vs ID 1",
    "dataset": "iop",
    "correct": "none",
    "group": "source placebo",
    "t1": "1",
    "t2": "14",
    "paper": [
      -3.93,
      -5.04,
      -2.81
    ],
    "difference": [
      -0.05387478861413708,
      -0.06670061063964905,
      -0.051048966588625344
    ],
    "matches": false
  },
  {
    "label": "tafluprost vs ID 15",
    "dataset": "iop",
    "correct": "none",
    "group": "historical mislabel",
    "t1": "15",
    "t2": "14",
    "paper": [
      -3.93,
      -5.04,
      -2.81
    ],
    "difference": [
      1.755337924784342,
      1.7727795215225681,
      1.7278963280461155
    ],
    "matches": false
  },
  {
    "label": "unoprostone vs ID 1",
    "dataset": "iop",
    "correct": "none",
    "group": "source placebo",
    "t1": "1",
    "t2": "15",
    "paper": [
      -1.79,
      -2.65,
      -0.94
    ],
    "difference": [
      -0.019212713398479186,
      -0.016315889643399473,
      -0.012109537153559113
    ],
    "matches": false
  },
  {
    "label": "unoprostone vs ID 15",
    "dataset": "iop",
    "correct": "none",
    "group": "historical mislabel",
    "t1": "15",
    "t2": "15",
    "paper": [
      -1.79,
      -2.65,
      -0.94
    ],
    "difference": [
      1.79,
      2.65,
      0.94
    ],
    "matches": false
  },
  {
    "label": "brinzolamide vs betaxolol",
    "dataset": "iop",
    "correct": "none",
    "group": "",
    "t1": "4",
    "t2": "9",
    "paper": [
      -0.96,
      -1.63,
      -0.29
    ],
    "difference": [
      -0.010240044911143276,
      -0.013794970925750993,
      -0.006685118896535613
    ],
    "matches": false
  },
  {
    "label": "carteolol vs apraclonidine",
    "dataset": "iop",
    "correct": "none",
    "group": "",
    "t1": "2",
    "t2": "5",
    "paper": [
      -1.47,
      -2.69,
      -0.24
    ],
    "difference": [
      0.02839889010327923,
      -0.008168147364480127,
      0.054965927571038575
    ],
    "matches": false
  },
  {
    "label": "tafluprost vs levobetaxolol",
    "dataset": "iop",
    "correct": "none",
    "group": "",
    "t1": "8",
    "t2": "14",
    "paper": [
      -1.16,
      -2.4,
      0.08
    ],
    "difference": [
      -0.0016784900432169625,
      -0.007860234935891164,
      0.004503254849457308
    ],
    "matches": true
  },
  {
    "label": "brinzolamide vs dorzolamide",
    "dataset": "iop",
    "correct": "none",
    "group": "",
    "t1": "10",
    "t2": "9",
    "paper": [
      -0.73,
      -1.3,
      -0.16
    ],
    "difference": [
      -0.0060507113513450506,
      -0.010297995988741038,
      -0.0018034267139488691
    ],
    "matches": true
  },
  {
    "label": "levobunolol vs carteolol",
    "dataset": "iop",
    "correct": "none",
    "group": "",
    "t1": "5",
    "t2": "6",
    "paper": [
      -1.08,
      -2.19,
      0.02
    ],
    "difference": [
      -0.017518879616635008,
      -0.01706961866261647,
      -0.007968140570653742
    ],
    "matches": false
  },
  {
    "label": "CP antibiotics vs placebo",
    "dataset": "cpcpps",
    "correct": "none",
    "group": "none",
    "t1": "1",
    "t2": "3",
    "paper": [
      -7.75,
      -12.4,
      -3.1
    ],
    "difference": [
      0.3952668704714464,
      0.4782305057556844,
      0.3123032351872097
    ],
    "matches": false
  },
  {
    "label": "CP anti-inflammatory vs placebo",
    "dataset": "cpcpps",
    "correct": "none",
    "group": "none",
    "t1": "1",
    "t2": "5",
    "paper": [
      -3.11,
      -4.48,
      -1.74
    ],
    "difference": [
      -0.046477218542110954,
      -0.07178818841724688,
      -0.021166248666974585
    ],
    "matches": false
  },
  {
    "label": "CP antibiotics vs combination",
    "dataset": "cpcpps",
    "correct": "none",
    "group": "none",
    "t1": "4",
    "t2": "3",
    "paper": [
      -3.44,
      -6.08,
      -0.8
    ],
    "difference": [
      -0.001884930979512589,
      -0.00348101550019031,
      -0.0002888464588350903
    ],
    "matches": true
  },
  {
    "label": "CP combination vs placebo (standard NMA target)",
    "dataset": "cpcpps",
    "correct": "none",
    "group": "none",
    "t1": "1",
    "t2": "4",
    "paper": [
      -4.58,
      -9.82,
      0.67
    ],
    "difference": [
      0.667151801450959,
      2.2687579504276947,
      -0.9444543475257762
    ],
    "matches": false
  },
  {
    "label": "CP antibiotics vs placebo",
    "dataset": "cpcpps",
    "correct": "KC",
    "group": "KC",
    "t1": "1",
    "t2": "3",
    "paper": [
      -7.75,
      -12.4,
      -3.1
    ],
    "difference": [
      0.3952668704714464,
      -0.07351500232029373,
      0.864048743263186
    ],
    "matches": false
  },
  {
    "label": "CP anti-inflammatory vs placebo",
    "dataset": "cpcpps",
    "correct": "KC",
    "group": "KC",
    "t1": "1",
    "t2": "5",
    "paper": [
      -3.11,
      -4.48,
      -1.74
    ],
    "difference": [
      -0.046477218542110954,
      -0.2336087650854486,
      0.14065432800122712
    ],
    "matches": false
  },
  {
    "label": "CP antibiotics vs combination",
    "dataset": "cpcpps",
    "correct": "KC",
    "group": "KC",
    "t1": "4",
    "t2": "3",
    "paper": [
      -3.44,
      -6.08,
      -0.8
    ],
    "difference": [
      -0.001884930979512589,
      -0.384374700541807,
      0.3806048385827825
    ],
    "matches": false
  },
  {
    "label": "CP combination vs placebo (standard NMA target)",
    "dataset": "cpcpps",
    "correct": "KC",
    "group": "KC",
    "t1": "1",
    "t2": "4",
    "paper": [
      -4.58,
      -9.82,
      0.67
    ],
    "difference": [
      0.667151801450959,
      1.7706912120501226,
      -0.4463876091482041
    ],
    "matches": false
  },
  {
    "label": "CP antibiotics vs placebo",
    "dataset": "cpcpps",
    "correct": "MD",
    "group": "MD",
    "t1": "1",
    "t2": "3",
    "paper": [
      -7.75,
      -12.4,
      -3.1
    ],
    "difference": [
      0.3952668704714464,
      -0.6958218815095005,
      1.4863556224523946
    ],
    "matches": false
  },
  {
    "label": "CP anti-inflammatory vs placebo",
    "dataset": "cpcpps",
    "correct": "MD",
    "group": "MD",
    "t1": "1",
    "t2": "5",
    "paper": [
      -3.11,
      -4.48,
      -1.74
    ],
    "difference": [
      -0.046477218542110954,
      -0.4156213026963904,
      0.3226668656121694
    ],
    "matches": false
  },
  {
    "label": "CP antibiotics vs combination",
    "dataset": "cpcpps",
    "correct": "MD",
    "group": "MD",
    "t1": "4",
    "t2": "3",
    "paper": [
      -3.44,
      -6.08,
      -0.8
    ],
    "difference": [
      -0.001884930979512589,
      -0.8267546127045229,
      0.8229847507454984
    ],
    "matches": false
  },
  {
    "label": "CP combination vs placebo (standard NMA target)",
    "dataset": "cpcpps",
    "correct": "MD",
    "group": "MD",
    "t1": "1",
    "t2": "4",
    "paper": [
      -4.58,
      -9.82,
      0.67
    ],
    "difference": [
      0.667151801450959,
      1.1945882265175136,
      0.129715376384404
    ],
    "matches": false
  }
];
for (const c of PAPER_CASES) test('paper ' + c.label + ' [' + c.group + ']: ' + (c.matches ? 'within printed rounding tolerance' : 'known quantified difference'), () => {
  const f = getFit(fixture(c.dataset), true, c.correct);
  const result = M.contrast(f, c.t1, c.t2), got = [result.estimate, ...result.ci95];
  got.forEach((v, i) => {
    if (c.matches) close(v, c.paper[i], i === 0 ? 0.01 : 0.02, c.label);
    else close(v - c.paper[i], c.difference[i], 1e-6, c.label + ' signed difference');
  });
  if (!c.matches) assert.ok(c.difference.some((v, i) => Math.abs(v) > (i === 0 ? 0.01 : 0.02)));
});
test('paper heterogeneity: known IOP tau2 difference for both REML and ML', () => {
  close(getFit(fixture('iop')).tau2 - 0.49, 0.17446960512058374, 1e-6);
  close(getFit(fixture('iop'), false).tau2 - 0.49, 0.0715105148341405, 1e-6);
});
const IOP_RANKS = [
  {
    "id": "11",
    "name": "bimatoprost",
    "paper": 98.7,
    "difference": 1.1998858935869663
  },
  {
    "id": "13",
    "name": "travoprost",
    "paper": 66.5,
    "difference": 23.446688287820038
  },
  {
    "id": "12",
    "name": "latanoprost",
    "paper": 51.5,
    "difference": 31.33747494866931
  },
  {
    "id": "6",
    "name": "levobunolol",
    "paper": 42.5,
    "difference": 39.24008395003034
  }
];
for (const r of IOP_RANKS) test('paper IOP SUCRA ' + r.name + ': known percentage-point difference', () => {
  close(100 * getFit(fixture('iop')).sucra[r.id] - r.paper, r.difference, 1e-6);
});
const CP_RANKS = [
  {
    "id": "3",
    "name": "antibiotics",
    "correct": "none",
    "paper": 94.6,
    "difference": 3.212446985802032
  },
  {
    "id": "4",
    "name": "combination",
    "correct": "none",
    "paper": 41.3,
    "difference": 10.349763764605662
  },
  {
    "id": "2",
    "name": "alpha-blockers",
    "correct": "none",
    "paper": 42.4,
    "difference": 15.561136170035724
  },
  {
    "id": "3",
    "name": "antibiotics",
    "correct": "KC",
    "paper": 94.6,
    "difference": 2.002249514709831
  },
  {
    "id": "4",
    "name": "combination",
    "correct": "KC",
    "paper": 41.3,
    "difference": 10.002824369982193
  },
  {
    "id": "2",
    "name": "alpha-blockers",
    "correct": "KC",
    "paper": 42.4,
    "difference": 15.199071269490652
  },
  {
    "id": "3",
    "name": "antibiotics",
    "correct": "MD",
    "paper": 94.6,
    "difference": 0.4209023145630937
  },
  {
    "id": "4",
    "name": "combination",
    "correct": "MD",
    "paper": 41.3,
    "difference": 9.660370595937998
  },
  {
    "id": "2",
    "name": "alpha-blockers",
    "correct": "MD",
    "paper": 42.4,
    "difference": 14.924800194382087
  }
];
for (const r of CP_RANKS) test('paper CP SUCRA ' + r.name + ' ' + r.correct + ': known percentage-point difference', () => {
  close(100 * getFit(fixture('cpcpps'), true, r.correct).sucra[r.id] - r.paper, r.difference, 1e-6);
});
test('source metadata identifies IOP placebo as ID 1 and unoprostone as ID 15; retain historical mislabel controls', () => {
  const f = getFit(fixture('iop'));
  close(M.contrast(f, '15', '1').estimate, 1.8092127133984792, 1e-6);
  assert.ok(M.contrast(f, '15', '1').ci95[0] > 0);
  assert.ok(Math.abs(M.contrast(f, '1', '11').estimate + 5.53) < 0.03);
  assert.ok(Math.abs(M.contrast(f, '15', '11').estimate + 5.53) > 1.7);
  const kc = getFit(fixture('cpcpps'), true, 'KC'), md = getFit(fixture('cpcpps'), true, 'MD');
  assert.ok(M.contrast(kc, '1', '4').ci95[1] > 0);
  assert.ok(M.contrast(md, '1', '4').ci95[1] > 0);
});


// Second-pass scientific diagnostics. No author code or runtime dependency on
// their repository. Label facts: Figure 1/Figure1_network_plot.do, lines 5-20;
// source SHA256 and numeric-record comparison are documented in the README.
const SECOND_PASS_IDS = ['11', '13', '12', '6'];
// Independent normal-CDF approximation, absolute error below 8e-8.
function secondPassCDF(z) {
  const x = Math.abs(z), t = 1 / (1 + 0.2316419 * x);
  const upper = Math.exp(-x*x/2) / Math.sqrt(2*Math.PI) * t *
    (0.319381530 + t*(-0.356563782 + t*(1.781477937 + t*(-1.821255978 + t*1.330274429))));
  return z < 0 ? upper : 1-upper;
}
function secondPassSUCRA(f, subset, diagonal = false) {
  return Object.fromEntries(subset.map(t => {
    const i = f.treatments.indexOf(t);
    const wins = subset.filter(u => u !== t).map(u => {
      const j = f.treatments.indexOf(u);
      const variance = f.V[i][i] + f.V[j][j] - (diagonal ? 0 : 2*f.V[i][j]);
      const delta = f.mu[u] - f.mu[t];
      return variance > 0 ? secondPassCDF(delta/Math.sqrt(variance)) : delta > 0 ? 1 : delta < 0 ? 0 : 0.5;
    });
    return [t, 100*wins.reduce((a,b) => a+b, 0)/(subset.length-1)];
  }));
}
const SECOND_PASS_RANK_VARIANTS = [
  ['all15', false, [99.899885893, 89.946688288, 82.837474949, 81.740083950]],
  ['all15', true, [98.585250601, 87.637741252, 83.532026123, 81.176570575]],
  ['active14', false, [99.892184808, 89.173356607, 81.517280697, 80.335475036]],
  ['active14', true, [98.476423724, 86.686798271, 82.265258902, 79.728614465]],
  ['four', false, [99.562007716, 54.516639780, 23.174540620, 22.746811884]],
  ['fourPlusPlacebo', false, [99.671505787, 65.887479835, 42.380905465, 42.060108913]]
];
for (const [set, diagonal, expected] of SECOND_PASS_RANK_VARIANTS) {
  test(`second pass IOP ${set} ${diagonal ? 'diagonal' : 'full'} normal SUCRA: quantified nonmatch`, () => {
    const f = M.fit(fixture('iop').rows, { ref: '1', sucra: 'analytic' });
    const subset = set === 'all15' ? f.treatments : set === 'active14' ? f.treatments.filter(t => t !== '1') :
      set === 'four' ? SECOND_PASS_IDS : ['1', ...SECOND_PASS_IDS];
    const values = secondPassSUCRA(f, subset, diagonal);
    SECOND_PASS_IDS.forEach((t,i) => close(values[t], expected[i], 3e-5));
    close(Object.values(values).reduce((a,b) => a+b, 0), 50*subset.length, 1e-8);
    assert.ok(SECOND_PASS_IDS.some((t,i) => Math.abs(values[t]-IOP_RANKS[i].paper) > 0.05),
      'No tested definition reproduces all four printed percentages at rounding precision');
    if (set === 'all15' && !diagonal) for (const t of subset) close(values[t], 100*f.sucra[t], 3e-5);
  });
}
for (const draws of [20000, 50000, 200000]) {
  test(`second pass IOP ${draws} engine draws agree with analytic SUCRA, not paper percentages`, () => {
    const f = M.fit(fixture('iop').rows, { ref: '1', sucra: 'draws', draws, seed: 2025 });
    const exact = getFit(fixture('iop'));
    for (const t of SECOND_PASS_IDS) close(100*f.sucra[t], 100*exact.sucra[t], 0.12);
    // A broad, prespecified Monte Carlo tolerance cannot conceal the 23-39 pp gaps.
    for (const t of ['13', '12', '6']) {
      const paper = IOP_RANKS.find(r => r.id === t).paper;
      assert.ok(100*f.sucra[t] - paper > 20);
    }
  });
}

test('second pass saved author rank counts imply different SUCRAs; rank-position probabilities are only approximate prose matches', () => {
  // Factual numeric cells read from Figure S3/IOP_sucra_counts.csv, not software.
  // SHA256 a32c29d8419ac5fce7ee9753d1b02ec9d7fbfc47eb3b73427a739a369f83990f.
  // Arrays contain counts at ranks 1..14, each based on 50,000 saved draws.
  const counts = [
    [49364,636,0,0,0,0,0,0,0,0,0,0,0,0],
    [9,33408,14067,2367,149,0,0,0,0,0,0,0,0,0],
    [0,4011,25816,18257,1905,11,0,0,0,0,0,0,0,0],
    [598,10691,8302,21391,7468,1084,402,58,6,0,0,0,0,0]
  ];
  const expectedSUCRA = [99.902153846154,89.347846153846,81.832461538462,80.057538461538];
  const rankProbabilityDifferences = [0.028,0.316,0.132,0.282];
  counts.forEach((row,i) => {
    assert.equal(row.length,14); assert.equal(row.reduce((a,b) => a+b,0),50000);
    const expectedRank = row.reduce((sum,n,k) => sum+(k+1)*n,0)/50000;
    const sucra = 100*(14-expectedRank)/13;
    close(sucra,expectedSUCRA[i],1e-9);
    assert.ok(Math.abs(sucra-IOP_RANKS[i].paper)>1);
    const positionProbability = 100*row[i]/50000;
    close(positionProbability-IOP_RANKS[i].paper,rankProbabilityDifferences[i],1e-10);
    assert.equal(Math.abs(positionProbability-IOP_RANKS[i].paper)<=0.05,i===0,
      'Only bimatoprost rounds to the printed rank-position percentage');
  });
});

test('second pass I2=43% is a variance-convention check, not an estimator of tau2', () => {
  const rows = fixture('iop').rows;
  const meanVariance = rows.reduce((s,r) => s+r.se*r.se,0)/rows.length;
  close(meanVariance,0.6252588296747461,1e-12);
  const impliedTypical = 0.49*(1-0.43)/0.43;
  close(impliedTypical,0.6495348837209303,1e-12);
  close(0.49/(0.49+impliedTypical),0.43,1e-12);
  close(0.49/(0.49+meanVariance),0.4393598929343635,1e-12);
  close(meanVariance*0.43/0.57,0.47168648554410675,1e-12);
  assert.ok(Math.abs(getFit(fixture('iop')).tau2-0.49)>0.17);
});

// Independent dense elimination for alternative objective checks. These are
// full-data mathematical hypotheses, not production estimator options.
function secondPassSolve(h, b) {
  const a = h.map((row,i) => [...row,b[i]]), n = b.length;
  let logdet = 0;
  for (let j=0;j<n;j++) {
    let pivot=j;
    for (let i=j+1;i<n;i++) if (Math.abs(a[i][j])>Math.abs(a[pivot][j])) pivot=i;
    [a[j],a[pivot]]=[a[pivot],a[j]];
    assert.ok(Math.abs(a[j][j])>1e-12);
    logdet+=Math.log(Math.abs(a[j][j]));
    for (let i=j+1;i<n;i++) {
      const factor=a[i][j]/a[j][j];
      for (let k=j;k<=n;k++) a[i][k]-=factor*a[j][k];
    }
  }
  const mu=Array(n).fill(0);
  for (let i=n-1;i>=0;i--) {
    let value=a[i][n];
    for (let j=i+1;j<n;j++) value-=a[i][j]*mu[j];
    mu[i]=value/a[i][i];
  }
  return {mu,logdet};
}
test('second pass full-data scalar and independence-information objectives do not estimate tau2 about 0.49', () => {
  const rows=fixture('iop').rows, names=Array.from({length:14},(_,i)=>String(i+2));
  const x=rows.map(r=>names.map(t=>(r.t2===t?1:0)-(r.t1===t?1:0)));
  function profile(t,kind) {
    const H=names.map(()=>names.map(()=>0)), b=names.map(()=>0);
    let sumV=0, sumW=0;
    rows.forEach((r,i)=>{
      const v=r.se*r.se+t,w=1/v; sumV+=v; sumW+=w;
      for (let j=0;j<14;j++) {
        b[j]+=w*x[i][j]*r.y;
        for (let k=0;k<14;k++) H[j][k]+=w*x[i][j]*x[i][k];
      }
    });
    const fit=secondPassSolve(H,b);
    let value=0;
    rows.forEach((r,i)=>{
      const v=r.se*r.se+t,e=r.y-x[i].reduce((sum,z,j)=>sum+z*fit.mu[j],0);
      value+=0.5*(Math.log(v)+e*e/v);
    });
    if(kind==='H')value+=0.5*fit.logdet;
    if(kind==='scalar')value+=0.5*Math.log(sumW);
    if(kind==='reciprocal')value-=0.5*Math.log(sumV);
    if(kind==='diagonal')value+=0.5*H.reduce((sum,row,i)=>sum+Math.log(row[i]),0);
    return {value,mu:fit.mu};
  }
  for(const [kind,expectedTau,expectedBimatoprost] of [
    ['ML',0.561510507,-5.539256778],['H',0.664469618,-5.549404629],
    ['scalar',0.568279648,-5.539999186],['reciprocal',0.566329137,-5.539786495],
    ['diagonal',0.665442913,-5.549490234]
  ]) {
    // Scratch scanning established an interior minimum in [0,2] for these data.
    let lo=0,hi=2;
    const g=(Math.sqrt(5)-1)/2;
    for(let n=0;n<85;n++) {
      const left=hi-g*(hi-lo),right=lo+g*(hi-lo);
      if(profile(left,kind).value<profile(right,kind).value)hi=right;else lo=left;
    }
    const tau=(lo+hi)/2, fit=profile(tau,kind);
    close(tau,expectedTau,1e-6,kind);
    close(fit.mu[names.indexOf('11')],expectedBimatoprost,1e-6,kind);
    assert.ok(Math.abs(tau-0.49)>0.05,kind+' does not close heterogeneity gap');
  }
});
