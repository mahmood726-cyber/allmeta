// HTA page, NMA threshold analysis of Phillippo et al. at study level
// (HTA/src/engine/frontierMeta.js ThresholdAnalysis.phillippoThreshold, core in HTA/src/engine/nmaThreshold.js)
// against nmathresh::nma_thresh, with the network estimates against netmeta.
// Reference: hta-nma-threshold-r.json, written by HTA/validation/nma-threshold-reference.R.
// Set THR_REPORT=1 to print the table of largest differences.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const F = require(path.join(root, 'HTA/src/engine/frontierMeta.js'));
const ref = JSON.parse(fs.readFileSync(path.join(here, 'hta-nma-threshold-r.json'), 'utf8'));
const TA = new F.ThresholdAnalysis();
const sets = Object.fromEntries(ref.sets.map((s) => [s.name, s]));
const rowsOf = (s) => s.study.map((st, i) => ({ study: st, t1: s.t1[i], t2: s.t2[i], te: s.te[i], se: s.se[i] }));
const val = (x) => (x === 'Inf' ? Infinity : x === '-Inf' ? -Infinity : x);
const lab = (a) => (a === null ? 'NA' : a.map(String).join(', '));
const ARTEFACT = 1e8;   // nma_thresh reports thresholds near 1e15 where the influence is 0 up to rounding
const report = {};
const note = (key, d) => { const r = report[key] || (report[key] = { n: 0, max: 0 }); r.n++; if (d > r.max) r.max = d; };

test('reference has the expected size', () => {
  assert.equal(ref.sets.length, 8);
  assert.equal(ref.th.length, 118);
  assert.equal(ref.th.filter((c) => c.error).length, 0);
});

test('network estimates agree with netmeta (common effect, and at netmeta\'s tau2)', () => {
  for (const s of ref.sets) {
    for (const [tau2, d, se] of [[0, s.d, s.sed], [s.tau2, s.dR, s.sedR]]) {
      const r = TA.phillippoThreshold(rowsOf(s), { tau2 });
      assert.deepEqual(r.treatments.map((t) => t.treatment), s.trt, s.name);
      assert.equal(r.reference, s.trt[0]);
      r.treatments.slice(1).forEach((t, i) => {
        const dd = Math.abs(t.effect - d[i]) / Math.max(Math.abs(d[i]), se[i]), ds = Math.abs(t.se - se[i]) / se[i];
        note('netmeta: treatment effects', dd); note('netmeta: standard errors', ds);
        assert.ok(dd < 1e-10 && ds < 1e-10, `${s.name} ${t.treatment}: ${t.effect} ${d[i]} / ${t.se} ${se[i]}`);
      });
    }
  }
});

test('thresholds and choices: R parity without MCID, corrected decision core with MCID', () => {
  let n = 0, art = 0, values = 0;
  for (const c of ref.th) {
    const s = sets[c.set];
    const r = TA.phillippoThreshold(rowsOf(s), { higherIsBetter: c.higher, tau2: c.tau2, rank: c.rank, mcid: c.mcid });
    const id = `${c.set} tau2 ${c.tau2} higher ${c.higher} rank ${c.rank} mcid ${c.mcid}`;
    assert.equal(lab(r.currentBest), c.kstar.join(', '), id + ': recommended treatment');
    assert.equal(r.thresholds.length, c.lo.length, id);
    // Saved R MCID decisions miss crossings and reference eligibility. The core's
    // independent event-sweep checks live in nma-threshold-r.test.mjs; verify the wrapper.
    const decision = c.mcid > 0 ? TH.analyse(rowsOf(s), { optMax: c.higher, tau2: c.tau2, trtRank: c.rank, mcid: c.mcid }) : null;
    r.thresholds.forEach((t, i) => {
      assert.deepEqual([t.study, t.treatment, t.baseline], [c.study[i], c.k[i], c.b[i]], id + ' data point ' + i);
      assert.ok(Math.abs(t.estimate - c.y[i]) <= 1e-12 * Math.max(1, Math.abs(c.y[i])), id + ' estimate');
      // R's sd is the square root of the study's variance plus tau2 (the likelihood used for the thresholds); the page shows the
      // study's own standard error, so what R printed is compared after taking tau2 out again
      const own = Math.sqrt(Math.max(0, c.sd[i] * c.sd[i] - c.tau2));
      assert.ok(Math.abs(t.se - own) <= 1e-9 * Math.max(own, 1e-12), id + ' se');
      for (const [side, rv0, js, nmR, nmJs] of [['lower', c.lo[i], t.thresholdLower, c.loNew[i], t.newBestLower], ['upper', c.hi[i], t.thresholdUpper, c.hiNew[i], t.newBestUpper]]) {
        const rv = val(rv0);
        if (decision) {
          const key = side === 'lower' ? 'lo' : 'hi';
          assert.equal(js, decision.points[i][key], id);
          assert.deepEqual(nmJs, decision.points[i][key + 'NewKstar'], id);
          continue;
        }
        if (typeof rv === 'number' && Math.abs(rv) > ARTEFACT) {
          // R fault: a "threshold" of about 1e15 with a named new treatment, where the study cannot move the contrast at all
          assert.ok(!Number.isFinite(js), `${id} #${i} ${side}: R ${rv} is rounding noise, page ${js}`);
          assert.equal(nmJs, null);
          art++; continue;
        }
        if (rv !== js) {
          assert.ok(Number.isFinite(rv) && Number.isFinite(js), `${id} #${i} ${side}: page ${js}, R ${rv}`);
          const d = Math.abs(rv - js) / Math.max(Math.abs(rv), 1e-9);
          note('nma_thresh: thresholds', d);
          assert.ok(d < 1e-8, `${id} #${i} ${side}: page ${js}, R ${rv}`);
        } else if (Number.isFinite(rv)) note('nma_thresh: thresholds', 0);
        assert.equal(lab(nmJs), nmR, `${id} #${i} ${side} new choice`);
        values++;
      }
      // invariant interval = estimate + thresholds
      assert.ok(t.invariantInterval[0] === t.estimate + t.thresholdLower && t.invariantInterval[1] === t.estimate + t.thresholdUpper);
    });
    n++;
  }
  assert.equal(n, 118);
  assert.equal(values, ref.th.filter(c => c.mcid === 0).flatMap(c => [...c.lo, ...c.hi]).filter(v => Math.abs(val(v)) <= ARTEFACT).length, 'R threshold values compared');
  assert.ok(art > 50, 'R rounding-noise thresholds: ' + art);
  report['nma_thresh: values where R reports rounding noise (about 1e15) and the page "no limit"'] = { n: art, max: NaN };
});

test('meaning of a threshold: just inside it the recommendation stands, just beyond it the named treatment takes over', () => {
  let checked = 0;
  const s = sets.Senn2013, rows = rowsOf(s);
  const base = TA.phillippoThreshold(rows, { higherIsBetter: false });
  assert.deepEqual(base.currentBest, ['rosi']);
  const twoArm = {}; rows.forEach((r) => { twoArm[r.study] = (twoArm[r.study] || 0) + 1; });
  base.thresholds.forEach((t) => {
    if (twoArm[t.study] !== 1) return;
    for (const [thr, nw] of [[t.thresholdLower, t.newBestLower], [t.thresholdUpper, t.newBestUpper]]) {
      if (!Number.isFinite(thr)) continue;
      const moved = (f) => rows.map((r) => (r.study !== t.study ? r : Object.assign({}, r, { te: r.t1 === t.treatment ? r.te + f * thr : r.te - f * thr })));
      assert.deepEqual(TA.phillippoThreshold(moved(0.999), { higherIsBetter: false }).currentBest, ['rosi'], `${t.study} inside`);
      assert.deepEqual(TA.phillippoThreshold(moved(1.001), { higherIsBetter: false }).currentBest, nw, `${t.study} beyond`);
      checked++;
    }
  });
  assert.ok(checked >= 20, 'thresholds checked ' + checked);
});

test('the result says which study results are sensitive, and gives the R code', () => {
  const r = TA.phillippoThreshold(rowsOf(sets.Senn2013), { higherIsBetter: false });
  assert.equal(r.method, 'nma-threshold-phillippo');
  assert.equal(r.nSensitive, r.thresholds.filter((t) => t.sensitive).length);
  r.thresholds.forEach((t) => {
    assert.equal(t.sensitive, t.invariantInterval[0] > t.ci95[0] || t.invariantInterval[1] < t.ci95[1], t.study);
    assert.equal(t.sensitive, t.robustnessRatio < r.zCrit, t.study);
  });
  assert.match(r.rCode, /library\(nmathresh\)/);
  assert.match(r.rCode, /nma_thresh\(mean\.dk = d, lhood = V, post = post, nmatype = "fixed", X = X, opt\.max = FALSE/);
  assert.match(r.csv, /^study,treatment,baseline,effect,se,/);
});

test('input that cannot be analysed is refused with a reason', () => {
  const bad = (rows, re) => assert.throws(() => TA.phillippoThreshold(rows), (e) => re.test(e.userMessage || ''), String(re));
  bad([{ study: 's1', t1: 'A', t2: 'B', te: 0.1, se: 0.1 }, { study: 's2', t1: 'C', t2: 'D', te: 0.1, se: 0.1 }], /not connected/);
  bad([{ study: 's1', t1: 'A', t2: 'B', te: 0.1, se: 0.1 }, { study: 's1', t1: 'A', t2: 'C', te: 0.2, se: 0.1 }], /needs all 3 comparisons/);
  bad([{ study: 's1', t1: 'A', t2: 'B', te: 0.1, se: 0 }], /standard error above 0/);
  assert.throws(() => TA.phillippoThreshold(rowsOf(sets.two), { rank: 5 }), /trt\.rank/);
});

test('the old calculation is still there, under its own name, and is not the threshold analysis', () => {
  const d = TA.nmaThreshold({ effects: { A: { estimate: 0.5, se: 0.1 }, B: { estimate: 0.3, se: 0.1 } } });
  assert.equal(d.method, 'nma-threshold');
  assert.ok(Math.abs(d.thresholds[0].threshold - 0.2) < 1e-12);
  assert.deepEqual(TA.methods, ['nma-threshold-phillippo', 'nma-threshold', 'invariant-regions']);
});

test('the core is the same file as the nma page\'s threshold.js (when that page has it)', () => {
  const other = path.join(root, 'nma/threshold.js');
  if (!fs.existsSync(other)) return;   // the nma page's panel has not landed on this branch yet
  assert.equal(fs.readFileSync(path.join(root, 'HTA/src/engine/nmaThreshold.js'), 'utf8'), fs.readFileSync(other, 'utf8'));
});

test('report', () => {
  if (process.env.THR_REPORT) for (const k of Object.keys(report).sort()) console.log(`${k} | ${report[k].n} | ${report[k].max.toExponential(1)}`);
});

// Round 18: the HTA page reads an estimate as treatment 1 minus treatment 2 (its rule on main); only the nma page's box reads
// treatment 2 minus treatment 1. The shared parser takes the direction, so the HTA page recommends what it recommended on main.
const TH = require(path.join(root, 'HTA/src/engine/nmaThreshold.js'));
const best = (rows) => TH.analyse(rows, { trtRank: 1 }).kstar[0];
const BARE = 's1,A,Placebo,0.5,0.12\ns2,B,Placebo,0.35,0.15';
const HEAD = 'study,treat1,treat2,effect,se\ns1,A,Placebo,0.5,0.12\ns2,B,Placebo,0.35,0.15';
test('HTA direction: rows without a heading are treatment 1 minus treatment 2 (A is best, as on main)', () => {
  const p = TH.parse(BARE, { direction: 't1-t2' });
  assert.equal(p.error, null);
  assert.equal(p.rows[0].te, 0.5);
  assert.equal(best(p.rows), 'A');
});
test('HTA direction: the page heading study,treat1,treat2,effect,se is treatment 1 minus treatment 2 too', () => {
  const p = TH.parse(HEAD, { direction: 't1-t2' });
  assert.equal(p.error, null);
  assert.equal(p.rows[0].te, 0.5);
  assert.equal(best(p.rows), 'A');
});
test('nma page direction t2-t1 reads treatment 2 minus treatment 1', () => {
  const p = TH.parse(BARE, { direction: 't2-t1' });
  assert.equal(p.rows[0].te, -0.5);
});
test('a missing or unknown direction throws instead of silently meaning t2-t1', () => {
  assert.throws(() => TH.parse(BARE), /direction/);
  assert.throws(() => TH.parse(BARE, {}), /direction/);
  assert.throws(() => TH.parse(BARE, { direction: 'T1-T2' }), /direction/);
  assert.throws(() => TH.parse(BARE, { direction: 'up' }), /direction/);
});
