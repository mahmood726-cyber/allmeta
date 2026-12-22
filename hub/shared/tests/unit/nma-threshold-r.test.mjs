// nma "Threshold analysis" panel (nma/threshold.js) against nmathresh::nma_thresh and netmeta.
// Reference: nma/validate/threshold-reference.json
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../../..");
const T0 = require(path.join(root, "nma/threshold.js"));
// Exercise the parser's supported t2-t1 mode explicitly (both threshold panels use t1-t2).
const T = Object.assign({}, T0, { parse: (text, o) => T0.parse(text, Object.assign({ direction: "t2-t1" }, o)) });
const ref = JSON.parse(fs.readFileSync(path.join(root, "nma/validate/threshold-reference.json"), "utf8"));
const val = (x) => (x === "Inf" ? Infinity : x === "-Inf" ? -Infinity : x);
const sets = Object.fromEntries(ref.sets.map((s) => [s.name, s]));
const rowsOf = (s) => s.study.map((st, i) => ({ study: st, t1: s.t1[i], t2: s.t2[i], te: s.te[i], se: s.se[i] }));
const o2 = (o, numeric) => ({ optMax: o.optMax, trtRank: o.trtRank, mcid: o.mcid, mcidType: o.mcidType, trtSub: o.trtSub ? (numeric ? o.trtSub.map(Number) : o.trtSub) : undefined });
const lab = (a) => (a === null ? "NA" : a.map(String).join(", "));
const ARTEFACT = 1e8;   // R reports "thresholds" of 1e15 where the influence is 0 up to rounding (README)
const isArt = (v) => typeof v === "number" && Math.abs(v) > ARTEFACT;
// Independent event sweep: evaluate the complete decision rule between every
// possible reference/pairwise crossing, rather than intersecting eligibility
// intervals as the engine does. The saved package output misses MCID boundaries.
function checkDecision(c, th, id, meanDk, trtCode) {
  const d = [0, ...meanDk], labels = trtCode || d.map((_, i) => i + 1);
  const sub = d.map((_, i) => i).filter(i => !c.opts.trtSub || c.opts.trtSub.map(String).includes(String(labels[i])));
  const direction = c.opts.optMax ? 1 : -1, mcid = c.opts.mcid;
  th.thresholds.forEach((t, j) => {
    const h = [0, ...th.H.map(row => row[j])], events = [0];
    const choice = shift => {
      const values = d.map((v, i) => direction * (v + shift * h[i]));
      const best = Math.max(...sub.map(i => values[i]));
      return sub.filter(i => values[i] >= mcid && best - values[i] <= mcid).map(i => labels[i]);
    };
    const add = (value, slope, target) => {
      const x = (target - value) / slope;
      if (Number.isFinite(x) && Math.abs(x) < ARTEFACT) events.push(x);
    };
    for (const p of sub) {
      add(d[p], h[p], direction * mcid);
      for (const q of sub) for (const target of [-mcid, mcid]) add(d[q] - d[p], h[q] - h[p], target);
    }
    for (const [side, dir] of [['lo', -1], ['hi', 1]]) {
      const candidates = events.filter(v => dir * v >= 0).sort((a, b) => dir * (a - b))
        .filter((v, i, a) => i === 0 || Math.abs(v - a[i - 1]) > 1e-10 * Math.max(1, Math.abs(v)));
      let boundary = dir * Infinity, next = null;
      for (let k = 0; k < candidates.length; k++) {
        const at = candidates[k], end = candidates[k + 1];
        const probe = end === undefined ? at + dir * Math.max(1, Math.abs(at)) : (at + end) / 2;
        const set = choice(probe);
        if (lab(set) !== lab(th.kstar)) { boundary = at; next = set; break; }
      }
      assert.ok(t[side] === boundary || Math.abs(t[side] - boundary) < 1e-8 * Math.max(1, Math.abs(boundary)), `${id} #${j} ${side}: ${t[side]} vs decision sweep ${boundary}`);
      assert.deepEqual(t[side + 'NewKstar'], next, `${id} #${j} ${side} decision set`);
    }
  });
}
function same(c, th, id, tol, counts, meanDk, trtCode) {
  assert.equal(lab(th.kstar), c.kstar.join(", "), id + " k*");
  assert.equal(th.thresholds.length, c.lo.length, id);
  if (c.opts.mcid > 0 && c.opts.mcidType === "decision") {
    checkDecision(c, th, id, meanDk, trtCode);
    return;
  }
  if (c.opts.mcid > 0 && c.opts.mcidType === "change") {
    checkChange(c, th, id, meanDk, trtCode);
    return;
  }
  th.thresholds.forEach((t, i) => {
    for (const [side, r, js, nmR, nmJs] of [["lo", c.lo[i], t.lo, c.loNew[i], t.loNewKstar], ["hi", c.hi[i], t.hi, c.hiNew[i], t.hiNewKstar]]) {
      const rv = val(r);
      if (isArt(rv)) { assert.ok(!isFinite(js), `${id} #${i} ${side}: R ${rv} is rounding noise, page ${js}`); assert.equal(nmJs, null); if (counts) counts.art++; continue; }
      if (rv === js) { assert.equal(lab(nmJs), nmR, `${id} #${i} ${side} new choice`); continue; }
      assert.ok(isFinite(rv) && isFinite(js) && Math.abs(rv - js) <= tol * Math.max(Math.abs(rv), 1e-9), `${id} #${i} ${side}: page ${js}, R ${rv}`);
      assert.equal(lab(nmJs), nmR, `${id} #${i} ${side} new choice`);
    }
  });
}

// Independently reconstruct margin events from fitted effects and influences.
// Probe between ALL ordering/margin events to determine the actual next rank,
// including changes that the package's pairwise replacement labels miss.
function checkChange(c, th, id, meanDk, trtCode) {
  const d = [0, ...meanDk], labels = trtCode || d.map((_, i) => i + 1);
  const sub = d.map((_, i) => i).filter(i => !c.opts.trtSub || c.opts.trtSub.map(String).includes(String(labels[i])));
  const dir = c.opts.optMax ? 1 : -1;
  const initial = sub.slice().sort((a, b) => dir * (d[b] - d[a]) || a - b);
  const incumbent = initial[c.opts.trtRank - 1];
  th.thresholds.forEach((t, j) => {
    const h = [0, ...th.H.map(row => row[j])], margins = [], events = [];
    const crossing = (a, b, target) => {
      const slope = h[b] - h[a];
      if (Math.abs(slope) <= 1e-10 * (Math.abs(h[a]) + Math.abs(h[b]))) return null;
      const shift = (target - (d[b] - d[a])) / slope;
      return Math.abs(shift) < ARTEFACT ? shift : null; // same documented zero-influence cutoff as the saved-R checks
    };
    for (const a of sub) for (const b of sub) if (a < b) {
      const zero = crossing(a, b, 0);
      if (Number.isFinite(zero)) events.push(zero);
      if (a !== incumbent && b !== incumbent) continue;
      const target = -(Math.sign(d[b] - d[a]) || -dir) * c.opts.mcid;
      const margin = crossing(a, b, target);
      if (Number.isFinite(margin)) { margins.push(margin); events.push(margin); }
    }
    for (const [side, direction] of [['lo', -1], ['hi', 1]]) {
      const candidates = margins.filter(v => direction * v > 0).sort((a, b) => direction * (a - b));
      let expected = direction * Infinity, next = null;
      for (const at of candidates) {
        const remaining = events.filter(v => direction * (v - at) > 1e-9 * Math.max(1, Math.abs(at)))
          .sort((a, b) => direction * (a - b));
        const probe = remaining.length ? (at + remaining[0]) / 2 : at + direction * Math.max(1, Math.abs(at));
        const order = sub.slice().sort((a, b) => dir * ((d[b] + probe * h[b]) - (d[a] + probe * h[a])) || a - b);
        if (order[c.opts.trtRank - 1] !== incumbent) {
          expected = at; next = [labels[order[c.opts.trtRank - 1]]]; break;
        }
      }
      assert.ok(t[side] === expected || Math.abs(t[side] - expected) < 1e-8 * Math.max(1, Math.abs(expected)), `${id} #${j} ${side}: ${t[side]} vs margin sweep ${expected}`);
      assert.deepEqual(t[side + 'NewKstar'], next, `${id} #${j} ${side} actual rank after margin`);
    }
  });
}

test("reference has the expected size", () => {
  assert.equal(ref.sets.length, 9);
  assert.equal(ref.nm.filter((n) => n.error).length, 0);
  assert.ok(ref.th.length > 250 && ref.ex.length === 22 && ref.syn.length > 250, `${ref.th.length} ${ref.ex.length} ${ref.syn.length}`);
  assert.equal(ref.ex.concat(ref.syn).filter((c) => c.error).length, 0);
});

test("the package's own example (thrombolytics, study level): every option", () => {
  const e = ref.exIn;
  for (const c of ref.ex) same(c, T.nmaThresh(Object.assign({ meanDk: e.meanDk, lhood: e.lhood, post: e.post, X: e.X, nmatype: "fixed" }, o2(c.opts, true))), "thrombo " + JSON.stringify(c.opts), 1e-11, null, e.meanDk);
  // the vignette's headline: opt.max = FALSE, treatment 3 is optimal
  const base = ref.ex.find((c) => !c.opts.optMax && c.opts.trtRank === 1 && c.opts.mcid === 0 && !c.opts.trtSub);
  assert.deepEqual(base.kstar, ["3"]);
});

test("random-effects form and infinite variances (synthetic inputs)", () => {
  const syn = Object.fromEntries(ref.synIn.map((s) => [s.id, s]));
  let nR = 0, nF = 0;
  for (const c of ref.syn) {
    const s = syn[c.id];
    same(c, T.nmaThresh(Object.assign({ meanDk: s.meanDk, lhood: s.lhood.map((r) => r.map(val)), post: s.post, X: s.X, muDesign: s.muDesign || undefined, nmatype: s.type }, o2(c.opts, true))), `synthetic ${c.id} ${JSON.stringify(c.opts)}`, 1e-10, null, s.meanDk);
    if (s.type === "random") nR++; else nF++;
  }
  assert.ok(nR > 200 && nF > 30, `${nR} ${nF}`);
});

test("network estimates agree with netmeta (common effect, and random effects at netmeta's tau2)", () => {
  for (const n of ref.nm) {
    const f = T.fit(rowsOf(sets[n.set]), {}), fr = T.fit(rowsOf(sets[n.set]), { tau2: n.tau2 });
    assert.deepEqual(f.treatments, n.trt, n.set);
    f.meanDk.forEach((d, i) => {
      assert.ok(Math.abs(d - n.d[i]) <= 1e-10 * Math.max(1e-2, Math.abs(n.d[i])), `${n.set} d ${d} ${n.d[i]}`);
      assert.ok(Math.abs(Math.sqrt(f.post[i][i]) - n.se[i]) <= 1e-10 * n.se[i], `${n.set} se`);
      assert.ok(Math.abs(fr.meanDk[i] - n.dR[i]) <= 1e-10 * Math.max(1e-2, Math.abs(n.dR[i])), `${n.set} dR`);
      assert.ok(Math.abs(Math.sqrt(fr.post[i][i]) - n.seR[i]) <= 1e-10 * n.seR[i], `${n.set} seR`);
    });
    assert.deepEqual(f.points.map((p) => [p.study, p.k, p.b]), n.pstudy.map((s, i) => [s, n.pk[i], n.pb[i]]), n.set + " data points");
    f.points.forEach((p, i) => assert.ok(Math.abs(p.y - n.py[i]) <= 1e-13 * Math.max(1, Math.abs(p.y))));
  }
});

test("network thresholds: R parity without MCID, independent decision/rank sweeps with MCID", () => {
  const counts = { art: 0 }; let n = 0;
  for (const c of ref.th) {
    if (c.set === "tied") continue;
    assert.ok(!c.error, c.set + " R error " + c.error);
    const r = T.analyse(rowsOf(sets[c.set]), Object.assign({ tau2: c.tau2 }, o2(c.opts)));
    same(c, r.thresh, `${c.set} tau2 ${c.tau2} ${JSON.stringify(c.opts)}`, 1e-8, counts, r.fit.meanDk, r.fit.treatments); n++;
  }
  assert.ok(n > 230, "cases " + n);
  assert.ok(counts.art > 100, "R artefacts " + counts.art);
});

test("two treatments estimated equal: R stops, the page answers", () => {
  const cs = ref.th.filter((c) => c.set === "tied");
  assert.ok(cs.filter((c) => c.error).length >= 5);
  assert.ok(cs.filter((c) => c.error).every((c) => /invalid subscript type 'list'/.test(c.error)));
  for (const c of cs) { const r = T.analyse(rowsOf(sets.tied), o2(c.opts)); assert.equal(r.points.length, 4); r.points.forEach((p) => assert.ok(!Number.isNaN(p.lo) && !Number.isNaN(p.hi))); }
  // After treatment 4 overtakes both tied treatments, treatment 3 is third
  // (treatment 2 wins their persistent tie by code).
  const r = T.nmaThresh({ meanDk: [1, 1, 0.2], lhood: [[0.04, 0, 0], [0, 0.04, 0], [0, 0, 0.04]], post: [[0.04, 0, 0], [0, 0.04, 0], [0, 0, 0.04]], X: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], trtRank: 3 });
  assert.deepEqual(r.kstar, [4]);
  assert.deepEqual(r.thresholds[2].hiNewKstar, [3]);
  assert.ok(Math.abs(r.thresholds[2].hi - 0.8) < 1e-12);
});

test("meaning of a threshold: just inside it the recommendation stands, just beyond it the named treatment takes over", () => {
  let checked = 0;
  for (const name of Object.keys(sets)) {
    if (name === "tied") continue;
    const rows = rowsOf(sets[name]);
    for (const optMax of [true, false]) {
      const base = T.analyse(rows, { optMax });
      const best = (rs) => { const f = T.fit(rs, {}), d = [0].concat(f.meanDk); let b = 0; d.forEach((v, i) => { if (optMax ? v > d[b] : v < d[b]) b = i; }); return f.treatments[b]; };
      assert.equal(best(rows), base.kstar[0], name);
      const nArms = {}; rows.forEach((r) => { nArms[r.study] = (nArms[r.study] || 0) + 1; });
      base.points.forEach((p) => {
        if (nArms[p.study] !== 1) return;   // two-arm studies: one row to move
        for (const [thr, nw] of [[p.lo, p.loNewKstar], [p.hi, p.hiNewKstar]]) {
          if (!isFinite(thr) || Math.abs(thr) < 1e-9) continue;
          const moved = (f) => rows.map((r) => (r.study !== p.study ? r : Object.assign({}, r, { te: r.te + (r.t1 === p.k ? 1 : -1) * thr * f })));
          assert.equal(best(moved(1 - 1e-6)), base.kstar[0], `${name} ${p.study} inside`);
          assert.ok(nw.includes(best(moved(1 + 1e-6))), `${name} ${p.study} beyond: ${best(moved(1 + 1e-6))} not in ${nw}`);
          checked++;
        }
      });
    }
  }
  assert.ok(checked > 100, "thresholds checked " + checked);
});

test("refusals", () => {
  const ok = [{ study: "s1", t1: "B", t2: "A", te: 0.5, se: 0.2 }, { study: "s2", t1: "C", t2: "A", te: 0.8, se: 0.25 }];
  assert.throws(() => T.fit(ok.concat([{ study: "s3", t1: "E", t2: "D", te: 0.1, se: 0.2 }]), {}), /not connected/);
  assert.throws(() => T.fit(ok.concat([{ study: "s1", t1: "A", t2: "B", te: -0.5, se: 0.2 }]), {}), /twice/);
  assert.throws(() => T.fit(ok.concat([{ study: "s3", t1: "B", t2: "A", te: 0.4, se: 0.3 }, { study: "s3", t1: "C", t2: "A", te: 0.9, se: 0.3 }]), {}), /needs all 3 comparisons/);
  const three = (seBC, teBC) => ok.concat([{ study: "s3", t1: "B", t2: "A", te: 0.4, se: 0.3 }, { study: "s3", t1: "C", t2: "A", te: 0.9, se: 0.3 }, { study: "s3", t1: "C", t2: "B", te: teBC, se: seBC }]);
  assert.equal(T.fit(three(0.3, 0.5), {}).N, 4);
  assert.throws(() => T.fit(three(0.5, 0.5), {}), /do not fit a multi-arm study/);
  assert.throws(() => T.fit(three(0.3, 0.7), {}), /effects of its comparisons are not consistent/);
  assert.throws(() => T.fit(ok, { tau2: -1 }), /τ²/);
  assert.throws(() => T.fit(ok, { reference: "Z" }), /reference/);
  assert.throws(() => T.fit([{ study: "s", t1: "A", t2: "A", te: 0, se: 1 }], {}), /itself/);
  assert.throws(() => T.analyse(ok, { trtRank: 4 }), /trt.rank should be between/);
  assert.throws(() => T.analyse(ok, { trtRank: 2, mcid: 0.1 }), /mcid decision rule and trt.rank/);
  assert.equal(T.fit(ok, { reference: "C" }).treatments[0], "C");
});

test("a four-arm study: arm variances recovered, estimates equal a direct generalised least squares", () => {
  const s = { A: 0.02, B: 0.03, C: 0.025, D: 0.04 }, m = { A: 0, B: 0.3, C: 0.5, D: 0.1 }, arms = ["A", "B", "C", "D"], rows = [];
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) rows.push({ study: "big", t1: arms[j], t2: arms[i], te: m[arms[j]] - m[arms[i]], se: Math.sqrt(s[arms[i]] + s[arms[j]]) });
  rows.push({ study: "x", t1: "D", t2: "B", te: -0.1, se: 0.15 });
  const f = T.fit(rows, {});
  assert.equal(f.N, 4);
  assert.ok(Math.abs(f.lhood[0][1] - 0.02) < 1e-12 && Math.abs(f.lhood[1][2] - 0.02) < 1e-12 && Math.abs(f.lhood[0][0] - 0.05) < 1e-12);
  const r = T.analyse(rows, {});
  assert.deepEqual(r.kstar, ["C"]);
  assert.equal(r.points.length, 4);
});

test("parse, R code and CSV", () => {
  let p = T.parse("s1, B, A, 0.5, 0.2\ns2; C; A; 0.8; 0.25\n# note\ns3\tC\tB\t0.1\t0.3\n");
  assert.equal(p.rows.length, 3); assert.equal(p.rejected.length, 0); assert.equal(p.rows[1].t1, "C");
  p = T.parse("treat1;treat2;TE;seTE;studlab\nB;A;0.5;0.2;Smith, 2001\n");
  assert.equal(p.rows[0].study, "Smith, 2001"); assert.equal(p.rows[0].te, 0.5);
  p = T.parse("s1, B, A, 0,5, 0,2\ns2, C, A, x, 0.25\ns3, C, C, 0.1, 0.3\ns4, C, A, 0.1, 0\ns5, C, A, 0.1\n");
  assert.equal(p.rows.length, 0); assert.equal(p.rejected.length, 5); assert.match(p.rejected[0].reason, /decimal/);
  assert.match(T.parse("studlab,treat1,treat1,TE,seTE\n").error, /twice/);
  // TE2 is not the standard error: with no seTE column the heading is refused, never read by position
  p = T.parse("studlab,treat1,treat2,TE,TE2\n1,A,B,1,2");
  assert.match(p.error, /seTE/); assert.equal(p.rows.length, 0);
  const rows = [{ study: "=s1", t1: "B", t2: "A", te: 0.5, se: 0.2 }, { study: "s2", t1: "C", t2: "A", te: 0.8, se: 0.25 }, { study: "s3", t1: "C", t2: "B", te: 0.1, se: 0.3 }];
  const r = T.analyse(rows, { optMax: false, mcid: 0.1, mcidType: "change" });
  const code = T.rCode(r);
  assert.match(code, /library\(nmathresh\)/); assert.match(code, /opt.max = FALSE, trt.code = trt, mcid = 0.1, mcid.type = "change"\)/);
  assert.match(code, /V <- matrix\(c\(0\.04\d*, 0, 0, 0, 0\.0625, 0, 0, 0, 0\.09\), N, N, byrow = TRUE\)/);
  const csv = T.csv(r).split("\n");
  assert.match(csv[0], /^study,treatment,baseline,effect,se,ci_lower/);
  assert.ok(csv[1].startsWith("'=s1,B,A,0.5,"));
  assert.ok(csv.some((l) => l.startsWith("treatment,effect_vs_A,se")));
});

test("examples come from the reference sets", () => {
  assert.deepEqual(Object.keys(T.EXAMPLES), ["Senn2013", "smokingcessation", "Dong2013"]);
  for (const [name, e] of Object.entries(T.EXAMPLES)) {
    const s = sets[name];
    assert.deepEqual(e.study, s.study); assert.deepEqual(e.t1, s.t1);
    e.te.forEach((v, i) => assert.ok(Math.abs(v - s.te[i]) <= 1e-9 * Math.max(1, Math.abs(s.te[i]))));
    const r = T.analyse(e.study.map((st, i) => ({ study: st, t1: e.t1[i], t2: e.t2[i], te: e.te[i], se: e.se[i] })), { optMax: e.optMax });
    assert.equal(r.kstar.length, 1);
  }
});

test("a heading with an extra column is read by name", () => {
  const p = T.parse("studlab,treat1,treat2,TE,seTE,year\ns1,B,A,0.5,0.2,2001\ns2,C,A,0.8,0.25,2005\n");
  assert.equal(p.error, null); assert.equal(p.rejected.length, 0); assert.equal(p.rows.length, 2);
  assert.equal(p.rows[0].se, 0.2); assert.equal(p.rows[0].te, 0.5);
});

test("with tau2 > 0 the study standard error and interval are the study's own, without tau2", () => {
  const rows = [{ study: "s1", t1: "B", t2: "A", te: 0.5, se: 0.2 }, { study: "s2", t1: "C", t2: "A", te: 0.8, se: 0.25 }, { study: "s3", t1: "C", t2: "B", te: 0.1, se: 0.3 }];
  const r = T.analyse(rows, { tau2: 0.5 });
  r.points.forEach((p, i) => {
    assert.ok(Math.abs(p.se - rows[i].se) < 1e-12, `se ${p.se} vs ${rows[i].se}`);
    assert.ok(Math.abs(p.ciHi - (p.y + 1.959963984540054 * rows[i].se)) < 1e-9);
  });
});

// round 17: direction without a heading, the page's own heading, and names that collide with Object.prototype
test("rows without a heading respect the requested t2-t1 parser direction", () => {
  const p = T.parse("s1,A,B,1,0.1\ns2,A,B,1,0.1\ns3,A,C,0.2,0.1\ns4,B,C,-0.8,0.1");
  assert.equal(p.error, null);
  assert.equal(p.rows[0].te, -1);
  assert.ok(p.notes && p.notes.length && /treatment 2 minus treatment 1/.test(p.notes[0]));
  const a = T.analyse(p.rows, { optMax: true });
  assert.deepEqual(a.kstar, ["B"]);   // B is 1 better than A in the page's direction
});
test("generic headings respect the requested t2-t1 direction; netmeta headings keep treat1 minus treat2", () => {
  const page = T.parse("study,treatment1,treatment2,estimate,SE\ns1,A,B,1,0.1\ns2,B,C,0.5,0.1\ns3,A,C,1.5,0.1");
  assert.equal(page.error, null);
  assert.equal(page.rows.length, 3);
  assert.equal(page.rows[0].te, -1);
  const nm = T.parse("studlab,treat1,treat2,TE,seTE\ns1,A,B,1,0.1\ns2,B,C,0.5,0.1\ns3,A,C,1.5,0.1");
  assert.equal(nm.error, null);
  assert.equal(nm.rows[0].te, 1);
  assert.ok(/netmeta/.test(nm.notes[0]));
});
test("a study or treatment called constructor / __proto__ does not crash or miscount", () => {
  const rows = [
    { study: "constructor", t1: "A", t2: "B", te: 0.5, se: 0.1 },
    { study: "__proto__", t1: "A", t2: "C", te: 0.3, se: 0.1 },
    { study: "s3", t1: "B", t2: "C", te: -0.2, se: 0.1 }];
  const a = T.analyse(rows, { optMax: true });
  assert.ok(a && a.thresh && a.points.length === 3);
  const r2 = rows.map((r) => ({ ...r, t1: r.t1 === "A" ? "constructor" : r.t1, t2: r.t2 === "B" ? "__proto__" : r.t2 }));
  assert.equal(T.analyse(r2, { optMax: true }).points.length, 3);
});
