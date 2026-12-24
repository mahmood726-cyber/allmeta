// limit-ma against the fault classes found in publication-bias R packages (lane B). Pins what the page avoids.
// R faults mirrored (metasens 1.5-3 limitmeta, from the package review):
//   P3  limitmeta uses studies that meta marks excluded: each enters the radial regression as a (0, 0) point and
//       the adjusted estimate and its SE change (EXCL2 below is R's own number with study 2 excluded);
//   P1  unit invariance (weightr and copas are unit-dependent; limitmeta's estimate is not, but its REML refit is:
//       see rbug-pb-limit-reml-refit-unit-note on its fix branch);
//   P7  heterogeneity test degrees of freedom; P2 row order; P6 mirror; P9 extreme inputs; P14 state.
// The real page runs here: its inline engine and the scripts it loads, on a recording DOM stub.
// Reference: rbug-pb-b-limit-ma.R -> rbug-pb-b-limit-ma.json (webR, R 4.5.1, metasens 1.5-3, meta 8.3-0,
// metafor 4.8-0). The five data sets are fresh (seeded generator, in the JSON). R values are taken at c = 0.01
// (every effect and SE divided by 100, scaled back), because at c = 1 limitmeta stops for one set on its REML refit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const ref = JSON.parse(read('hub/shared/tests/unit/rbug-pb-b-limit-ma.json'));

// The real limit-ma page: its inline engine script and the scripts it loads, in page order, on a recording DOM stub.
function limitPage() {
  const sink = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : typeof k === 'symbol' ? undefined : sink), apply: () => sink, construct: () => sink });
  const els = new Map();
  const make = (id) => {
    const listeners = {}, store = { id, value: '', innerHTML: '', textContent: '', checked: true, disabled: false, hidden: false, style: {}, dataset: {},
      addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
      fire(type) { return Promise.all((listeners[type] || []).map((fn) => fn({ type, target: store }))); },
      click() { store.fire('click'); }, querySelectorAll: () => [], querySelector: () => null };
    return new Proxy(store, { get: (t, k) => (k in t ? t[k] : typeof k === 'symbol' ? undefined : sink), set: (t, k, v) => { t[k] = v; return true; } });
  };
  const el = (id) => { if (!els.has(id)) els.set(id, make(id)); return els.get(id); };
  const ctx = vm.createContext({ console, Math, Number, Array, Object, JSON, Error, Promise, structuredClone, URL, Blob: function () {},
    setTimeout: (fn) => { fn(); return 0; }, clearTimeout() {} });
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  ctx.document = { getElementById: el, querySelector: () => null, querySelectorAll: () => [], createElement: (tag) => make('new:' + tag),
    createElementNS: (ns, tag) => make('new:' + tag), createTextNode: () => make('text'), body: make('body'), readyState: 'complete', addEventListener() {} };
  ctx.alm = new Proxy(function () {}, { get: (t, k) => (k === 'analysisLifecycle' ? (fn) => fn : sink) });
  for (const f of ['shared/ma-core.js', 'shared/trimfill.js']) vm.runInContext(read(f), ctx, { filename: f });
  const html = read('limit-ma/index.html');
  const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('function limitMA'));
  vm.runInContext(inline, ctx, { filename: 'limit-ma/index.html' });
  for (const f of ['limit-ma/plus-opt.js', 'limit-ma/plus.js', 'limit-ma/plus-selmodel.js', 'limit-ma/plus-ui.js', 'limit-ma/limit-adjust.js', 'limit-ma/loo-limit.js'])
    vm.runInContext(read(f), ctx, { filename: f });
  const run = (text) => { el('src').value = text; el('btn-run').fire('click'); return ctx._almLastLimit(); };
  return { ctx, el, run };
}

const page = limitPage(), g = page.ctx;
const text = (d, c = 1) => d.te.map((t, i) => t * c + ', ' + d.se[i] * c).join('\n');
const rows = (d, c = 1) => d.te.map((t, i) => ({ te: t * c, se: d.se[i] * c, label: 'S' + (i + 1) }));
const main = (t) => { const r = page.run(t); return r ? JSON.parse(JSON.stringify(r)) : null; };
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
const SCALES = [1e-4, 1e-2, 10, 1e3, 1e6];
const POWER = { fe_est: 1, fe_se: 1, re_est: 1, re_se: 1, tau2_dl: 2, limit_est: 1, limit_se: 1, limit_ci_lo: 1, limit_ci_hi: 1, slope: 1, alpha_r: 0, beta_r: 1, Q: 0, Q_small: 0, Q_resid: 0, G_squared: 0 };
const plus = (d, c = 1, alt = 'greater') => { const lim = page.run(text(d, c)); return JSON.parse(JSON.stringify(g.AlmLimitPlus.compute({ te: d.te.map((x) => x * c), se: d.se.map((x) => x * c) }, lim, 0.1, 'x', alt))); };

test('main table equals metasens::limitmeta (beta0, DL) on the fresh sets', () => {
  for (const [name, d] of Object.entries(ref.sets)) {
    const r = main(text(d)), R = ref.limit[name];
    const pairs = { limit_est: R.TE_adjust, limit_se: R.seTE_adjust, Q_small: R.Q_small, Q_resid: R.Q_resid, G_squared: R.G_squared, alpha_r: R.alpha_r, beta_r: R.beta_r, tau2_dl: R.tau2, Q: R.Q };
    for (const [key, value] of Object.entries(pairs)) assert.ok(Math.abs(r[key] - value) <= 1e-8 * Math.max(1, Math.abs(value)), `${name} ${key}: page ${r[key]} vs R ${value}`);
  }
});

test('P1 unit invariance: main table, every adjustment and tau^2 estimator, leave-one-out estimates', () => {
  let worst = 0;
  for (const [name, d] of Object.entries(ref.sets)) {
    const base = main(text(d)), adj0 = {}, loo0 = JSON.parse(JSON.stringify(g.AlmLimitLoo.compute(rows(d))));
    for (const m of g.AlmLimitAdjust.METHODS) adj0[m] = JSON.parse(JSON.stringify(g.AlmLimitAdjust.fit(rows(d), { method: m })));
    for (const c of SCALES) {
      const r = main(text(d, c));
      assert.ok(r, `${name} c=${c}: main table calculated`);
      for (const [key, pw] of Object.entries(POWER)) { const e = rel(r[key] / c ** pw, base[key]); worst = Math.max(worst, e); assert.ok(e < 1e-9, `${name} c=${c} ${key}: ${r[key] / c ** pw} vs ${base[key]}`); }
      for (const m of g.AlmLimitAdjust.METHODS) {
        const a = g.AlmLimitAdjust.fit(rows(d, c), { method: m });
        assert.ok(Math.abs(a.tau2 / (c * c) - adj0[m].tau2) <= 1e-9 * Math.max(adj0[m].tau2, 1e-3), `${name} c=${c} ${m} tau2: ${a.tau2 / (c * c)} vs ${adj0[m].tau2}`);
        for (const q of g.AlmLimitAdjust.ADJUST) {
          for (const f of ['est', 'se', 'lower', 'upper']) { const e = rel(a.adjust[q][f] / c, adj0[m].adjust[q][f]); worst = Math.max(worst, e); assert.ok(e < 1e-7, `${name} c=${c} ${m} ${q}.${f}: ${a.adjust[q][f] / c} vs ${adj0[m].adjust[q][f]}`); }
          assert.ok(rel(a.adjust[q].p, adj0[m].adjust[q].p) < 1e-6, `${name} c=${c} ${m} ${q}.p`);
        }
      }
      // Leave-one-out: every deletion that is calculated at both scales gives the same estimate. (Which deletions
      // are refused does depend on the unit: that is the REML-refit fault, pinned on its own fix branch.)
      const loo = g.AlmLimitLoo.compute(rows(d, c));
      loo.rows.forEach((x, i) => { const b = loo0.rows[i]; if (x.status === 'ok' && b.status === 'ok') for (const f of ['limit_est', 'limit_se', 're_est']) assert.ok(rel(x[f] / c, b[f]) < 1e-9, `${name} c=${c} LOO ${i + 1} ${f}`); });
    }
  }
  assert.ok(worst < 1e-7);
});

test('P1: trim and fill, PET, PEESE, Egger and the Q tests of the comparisons panel do not change with the unit', () => {
  const POW = { mu: 1, se: 1, ciLo: 1, ciHi: 1, tau2: 2, t: 0, p: 0, df: 0, statistic: 0, k0: 0 };
  for (const [name, d] of Object.entries(ref.sets)) {
    const b = plus(d);
    for (const c of [1e-4, 1e-2, 10, 1e3]) {
      const r = plus(d, c);
      for (const key of ['RE', 'trimfill', 'PET', 'PEESE', 'Egger']) {
        assert.equal(r[key].status, b[key].status, `${name} c=${c} ${key} status`);
        if (b[key].status !== 'ok') continue;
        for (const [q, pw] of Object.entries(POW)) if (typeof b[key].values[q] === 'number') assert.ok(rel(r[key].values[q] / c ** pw, b[key].values[q]) < 1e-8 || Math.abs(r[key].values[q] / c ** pw - b[key].values[q]) < 1e-12, `${name} c=${c} ${key}.${q}: ${r[key].values[q] / c ** pw} vs ${b[key].values[q]}`);
      }
      assert.equal(r.trimfill.values.side, b.trimfill.values.side);
      if (b.conditional.status === 'ok') assert.equal(r.conditional.branch, b.conditional.branch, `${name} c=${c} PET-PEESE branch`);
      for (const key of ['Qsmall', 'Qresid']) if (b[key].status === 'ok' && r[key].status === 'ok') for (const q of ['statistic', 'p', 'df']) assert.ok(rel(r[key].values[q], b[key].values[q]) < 1e-8, `${name} c=${c} ${key}.${q}`);
    }
  }
});

test('P2 row order: a shuffled input gives the same main table, adjustments and comparisons', () => {
  for (const [name, d] of Object.entries(ref.sets)) {
    const k = d.te.length, idx = d.te.map((_, i) => (i * 7 + 3) % k), ok = new Set(idx).size === k ? idx : d.te.map((_, i) => k - 1 - i);
    const s = { te: ok.map((i) => d.te[i]), se: ok.map((i) => d.se[i]) };
    const a = main(text(d)), b = main(text(s));
    for (const key of Object.keys(POWER)) assert.ok(rel(b[key], a[key]) < 1e-11 || Math.abs(b[key] - a[key]) < 1e-12, `${name} ${key}: ${b[key]} vs ${a[key]}`);
    const A = g.AlmLimitAdjust.fit(rows(d), { method: 'REML' }), B = g.AlmLimitAdjust.fit(rows(s), { method: 'REML' });
    for (const q of g.AlmLimitAdjust.ADJUST) for (const f of ['est', 'se']) assert.ok(rel(B.adjust[q][f], A.adjust[q][f]) < 1e-9, `${name} ${q}.${f}`);
    const pa = plus(d), pb = plus(s);
    for (const key of ['RE', 'trimfill', 'PET', 'PEESE']) for (const q of ['mu', 'se']) assert.ok(rel(pb[key].values[q], pa[key].values[q]) < 1e-9, `${name} ${key}.${q}`);
    assert.equal(pb.trimfill.values.k0, pa.trimfill.values.k0); assert.equal(pb.trimfill.values.side, pa.trimfill.values.side);
  }
});

test('P6 mirror: negating every effect negates the estimates and keeps SEs, Q tests, G^2 and k0', () => {
  for (const [name, d] of Object.entries(ref.sets)) {
    const m = { te: d.te.map((x) => -x), se: d.se }, a = main(text(d)), b = main(text(m));
    for (const key of ['fe_est', 're_est', 'limit_est', 'alpha_r', 'beta_r']) assert.ok(rel(-b[key], a[key]) < 1e-12, `${name} ${key}`);
    for (const key of ['tau2_dl', 'limit_se', 'Q', 'Q_small', 'Q_resid', 'G_squared']) assert.ok(rel(b[key], a[key]) < 1e-12, `${name} ${key}`);
    assert.ok(rel(-b.limit_ci_hi, a.limit_ci_lo) < 1e-12 && rel(-b.limit_ci_lo, a.limit_ci_hi) < 1e-12, `${name} CI swapped`);
    const pa = plus(d, 1, 'greater'), pb = plus(m, 1, 'less');
    assert.equal(pb.trimfill.values.k0, pa.trimfill.values.k0, `${name} k0`);
    assert.notEqual(pb.trimfill.values.side, pa.trimfill.values.side, `${name} side flips`);
    for (const key of ['trimfill', 'PET', 'PEESE']) { assert.ok(rel(-pb[key].values.mu, pa[key].values.mu) < 1e-9, `${name} ${key}.mu`); assert.ok(rel(pb[key].values.se, pa[key].values.se) < 1e-9, `${name} ${key}.se`); }
    if (pa.selection.status === 'ok' && pb.selection.status === 'ok') { assert.ok(rel(-pb.selection.values.mu, pa.selection.values.mu) < 1e-9, `${name} 3PSM mu`); assert.ok(rel(pb.selection.values.delta, pa.selection.values.delta) < 1e-9, `${name} 3PSM weight`); }
    assert.equal(pb.selection.status, pa.selection.status);
  }
});

test('P3 missing rows: any blank, NA, text or zero-SE row refuses the whole input; nothing is analysed with a placeholder', () => {
  const d = ref.sets.A, good = text(d).split('\n');
  for (const bad of [', 0.3', 'NA, 0.3', '0.2, NA', '0.2,', 'abc, def', '0.2, 0', '0.2, -0.1', 'NaN, 0.1', '0.2, Infinity', '0,2; 0,1']) {
    const lines = good.slice(); lines[1] = bad;
    assert.equal(main(lines.join('\n')), null, 'refused: ' + bad);
    assert.match(page.el('limit-error').textContent, /^Line 2: /, 'names the line: ' + bad);
    assert.equal(page.el('body').innerHTML, '', 'no table: ' + bad);
    assert.throws(() => g.AlmLimitEngine.parse(lines.join('\n')), /Line 2/);
  }
  // Blank lines are skipped, not kept as rows.
  assert.equal(main(good.join('\n\n')).k, d.te.length);
});

test('P3 excluded rows: the page with study 2 deleted equals R with study 2 deleted, not R with study 2 marked excluded', () => {
  for (const [name, d] of Object.entries(ref.sets)) {
    const kept = { te: d.te.filter((_, i) => i !== 1), se: d.se.filter((_, i) => i !== 1) }, r = main(text(kept)), del = ref.del2[name], excl = ref.excl2[name];
    assert.ok(Math.abs(r.limit_est - del.est) <= 1e-8 && Math.abs(r.limit_se - del.se) <= 1e-8, `${name}: page ${r.limit_est} (${r.limit_se}) vs R deleted ${del.est} (${del.se})`);
    // The leave-one-out row is the same fit (when it is not refused by the REML refit).
    const loo = g.AlmLimitLoo.compute(rows(d)).rows[1];
    if (loo.status === 'ok') { assert.ok(Math.abs(loo.limit_est - del.est) <= 1e-8 && Math.abs(loo.limit_se - del.se) <= 1e-8, `${name} leave-one-out row 2`); assert.equal(loo.limit_est, r.limit_est); }
    // metasens with exclude = 2 gives a different SE (the excluded study stays in the radial regression).
    assert.ok(Math.abs(excl.se - del.se) > 1e-4 * del.se, `${name}: R's excluded-study result differs from the deleted-study result (${excl.se} vs ${del.se})`);
    assert.ok(Math.abs(r.limit_se - excl.se) > 1e-4 * del.se, `${name}: the page does not reproduce it`);
  }
});

test('P7 test bookkeeping: Q.small has 1 df, Q.resid k - 2 df, p-values as pchisq; Q.small + Q.resid = Q', () => {
  for (const [name, d] of Object.entries(ref.sets)) {
    const lim = main(text(d)), R = ref.limit[name], k = d.te.length;
    assert.ok(Math.abs(lim.Q_small + lim.Q_resid - lim.Q) < 1e-9 * Math.max(1, lim.Q));
    // The page's own p-value routine on the page's statistics, against R's pchisq on R's.
    assert.ok(Math.abs(g.AlmLimitPlus.chisqSF(lim.Q_small, 1) - R.p_small) < 1e-9, `${name} p(Q.small): ${g.AlmLimitPlus.chisqSF(lim.Q_small, 1)} vs R ${R.p_small}`);
    assert.ok(Math.abs(g.AlmLimitPlus.chisqSF(lim.Q_resid, k - 2) - R.p_resid) < 1e-9, `${name} p(Q.resid): vs R ${R.p_resid}`);
    const p = plus(d);
    if (p.Qsmall.status === 'ok') { assert.equal(p.Qsmall.values.df, 1); assert.equal(p.Qresid.values.df, k - 2); assert.ok(Math.abs(p.Qsmall.values.p - R.p_small) < 1e-9); assert.ok(Math.abs(p.Qresid.values.p - R.p_resid) < 1e-9); }
  }
});

test('P9 extreme inputs: refused by name or calculated, never a table of NaN', () => {
  const refused = { 'k = 2': ['0.5,0.1\n0.2,0.3', /At least three/], 'equal SEs': ['0.5,0.2\n0.2,0.2\n0.9,0.2\n0.1,0.2', /variation in study SEs/],
    'SEs equal up to rounding': ['0.5,0.2\n0.2,0.2000000001\n0.9,0.2\n0.1,0.2', /rank[- ]deficient/], 'SE 1e-300': ['0.5,1e-300\n0.2,0.3\n0.9,0.2', /rank deficient|undefined|invalid/],
    'effects 1e308': ['1e308,1\n-1e308,2\n1e308,3', /rank deficient|undefined|invalid/] };
  for (const [name, [t, why]] of Object.entries(refused)) { assert.equal(main(t), null, name); assert.match(page.el('limit-error').textContent, why, name); assert.equal(page.el('body').innerHTML, '', name); }
  const fine = { 'k = 3': '0.5,0.1\n0.2,0.3\n0.9,0.2', 'tau2 = 0': '0.30,0.1\n0.31,0.2\n0.29,0.3\n0.30,0.15', 'one SE of 1e-6': '0.5,1e-6\n0.2,0.3\n0.9,0.2\n0.1,0.25', 'every effect 0': '0,0.1\n0,0.3\n0,0.2' };
  for (const [name, t] of Object.entries(fine)) {
    const r = main(t); assert.ok(r, name);
    for (const key of ['fe_est', 're_est', 'limit_est', 'limit_se', 'limit_ci_lo', 'limit_ci_hi', 'tau2_dl']) assert.ok(Number.isFinite(r[key]), name + ' ' + key);
    assert.ok(r.limit_se > 0, name); assert.doesNotMatch(page.el('body').innerHTML, /NaN|Infinity|undefined/, name);
  }
  // G^2 is undefined when every effect is 0: exported as null and said so.
  assert.equal(main(fine['every effect 0']).G_squared, null);
  assert.match(page.el('limit-diagnostics').textContent, /G_squared: undefined/);
});

test('P10/P14: the interval is the stated 95% normal interval, a rerun gives identical output and a refusal leaves nothing behind', () => {
  const a1 = main(text(ref.sets.A)), html1 = page.el('body').innerHTML;
  assert.ok(Math.abs((a1.limit_ci_hi - a1.limit_ci_lo) / (2 * a1.limit_se) - 1.959963984540054) < 1e-12);
  main(text(ref.sets.C)); const a2 = main(text(ref.sets.A));
  assert.equal(JSON.stringify(a2), JSON.stringify(a1)); assert.equal(page.el('body').innerHTML, html1);
  assert.equal(main('0.5,0.1\n0.2,0.3'), null);
  assert.equal(g._almLastLimit(), null, 'no stale result after a refusal'); assert.equal(page.el('body').innerHTML, ''); assert.equal(page.el('re-pi').textContent, '');
});

test('"All adjustments" panel: betalim and mulim under a converged REML tau^2 equal metasens', () => {
  for (const [name, d] of Object.entries(ref.sets)) {
    const a = g.AlmLimitAdjust.fit(rows(d), { method: 'REML' }).adjust;
    for (const q of ['betalim', 'mulim']) {
      assert.ok(Math.abs(a[q].est - ref.adj[name][q].est) <= 2e-6 * Math.max(1, Math.abs(ref.adj[name][q].est)), `${name} ${q}: page ${a[q].est} vs R ${ref.adj[name][q].est}`);
      assert.ok(Math.abs(a[q].se - ref.adj[name][q].se) <= 2e-6, `${name} ${q} SE: page ${a[q].se} vs R ${ref.adj[name][q].se}`);
    }
  }
});
