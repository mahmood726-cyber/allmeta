// forest-plot/rainforest.js against R: metaviz 0.4.0 viz_rainforest() and viz_thickforest(), read from the plot
// objects (forest-plot/validate/rainforest-reference.R, .json), and metafor summaries iterated to convergence.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const R = require(join(root, 'forest-plot', 'rainforest.js'));
const ref = JSON.parse(readFileSync(join(root, 'forest-plot', 'validate', 'rainforest-reference.json'), 'utf8'));
const rl = (a, b) => (a === b ? 0 : Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300));
// The reference leaves out what repeats (see its note): put it back.
{ const byId = new Map(ref.cases.map((c) => [c.id, c])), SHARED = ['x', 'se', 'ID', 'xmin', 'xmax', 'relw', 'ylabels', 'ybreaks', 'xbreaks', 'xlabels', 'xlim', 'ylim', 'diamond.x', 'diamond.y', 'ci.text', 'ci.header', 'tight', 'tick'];
  for (const c of ref.cases) if (c.rows) { const t = byId.get(c.rows); for (const k of SHARED) if (t[k] !== undefined) c[k] = t[k]; }
  for (const c of ref.cases) { if (c.error) continue; const s = ref.sets[c.set];
    if (c.x === undefined) { c.x = s.es; c.se = s.se; }
    if (c.ylabels === undefined) c.ylabels = (c.type === 'summary_only' ? [] : s.labels).concat(c.type === 'study_only' ? [] : ['Summary']);
    if (c['drops.as']) { const t = byId.get(c['drops.as']); c.drops = c.drops ? c.drops.map((d, i) => Object.assign({}, t.drops[i], d)) : t.drops; } } }
const get = (id) => { const c = ref.cases.find((x) => x.id === id); assert.ok(c, 'no case ' + id); return c; };
const studies = (c) => { const s = ref.sets[c.set]; return s.es.map((e, i) => ({ label: s.labels[i], est: e, se: s.se[i] })); };
const run = (c, extra) => R.prepare(studies(c), Object.assign({ variant: c.variant, type: c.type, method: c.method, level: c.level, detail: c.detail, group: c.grouped ? ref.sets[c.set].group : null, palette: c.col, trans: c.trans }, extra || {}));
const ok = ref.cases.filter((c) => !c.error);
const range = (c) => Math.max(...c.xmax) - Math.min(...c.xmin);
// rows whose numbers go into R exactly as they go into the page: common effect ("FE") calls
const fe = ok.filter((c) => c.method === 'FE'), re = ok.filter((c) => c.method !== 'FE');
const literal = fe.filter((c) => c.type === 'standard' || c.type === 'study_only');
const N = ref.cases.length;
// Converged summaries. For the BCG data in units a million times smaller or larger ("tiny", "huge") metafor does not
// reach convergence even with tight settings (its tolerances are absolute), so the truth is the converged fit of the
// unscaled data, rescaled: all estimators used here are scale-equivariant.
const truth = (c) => { const f = c.set === 'tiny' ? 1e-6 : c.set === 'huge' ? 1e6 : 1; if (f === 1) return c.tight;
  const b = get(c.id.replace(/^(tiny|huge)\//, 'bcg/')).tight, sc = (v, m) => (v ? v.map((x) => x * m) : v); return { es: sc(b.es, f), se: sc(b.se, f), tau2: sc(b.tau2, f * f), x: sc(b.x, f), xse: sc(b.xse, f) }; };
const ordinary = (c) => !['tiny', 'huge', 'ratio'].includes(c.set);

test('reference: metaviz 0.4.0 on 16 data sets; the palettes of the page are the RColorBrewer palettes R printed', () => {
  assert.match(ref.versions.metaviz, /^0\.4\.0/); assert.equal(Object.keys(ref.sets).length, 16); assert.equal(N, 1608);
  assert.deepEqual(R.PALETTES, ref.palettes);
  assert.equal(ref.cases.filter((c) => c.error).length, 48); assert.equal(ok.filter((c) => c['build.error'] || c['ci.error']).length, 0);
});

test('rows, intervals, relative weights, ticks, bars, diamonds and axis limits equal R to 1e-14 in every common-effect call', () => {
  let w = 0, wy = 0, n = 0;
  for (const c of fe) { n++; const r = run(c), sc = range(c); assert.equal(r.rows.length, c.x.length, c.id);
    r.rows.forEach((row, i) => { assert.equal(row.id, c.ID[i], c.id);
      w = Math.max(w, Math.abs(row.x - c.x[i]) / sc, rl(row.se, c.se[i]), Math.abs(row.lo - c.xmin[i]) / sc, Math.abs(row.hi - c.xmax[i]) / sc, rl(row.relWeight, c.relw[i]), rl(r.tick, c.tick));
      if (c.variant === 'thick') wy = Math.max(wy, Math.abs(row.yMin - c.ymin[i]), Math.abs(row.yMax - c.ymax[i])); });
    w = Math.max(w, Math.abs(r.xLimitR[0] - c.xlim[0]) / sc, Math.abs(r.xLimitR[1] - c.xlim[1]) / sc); assert.deepEqual(r.yLimit, c.ylim, c.id);
    if (c.variant === 'thick') assert.equal(r.barFill, c['bar.fill'], c.id);
    assert.equal(!!r.summaries, !!c['diamond.x'], c.id);
    if (r.summaries) { const k = r.summaries.length; r.summaries.forEach((s, j) => [0, 1, 2, 3].forEach((q) => { w = Math.max(w, Math.abs(s.diamond[q][0] - c['diamond.x'][q * k + j]) / sc); assert.ok(Math.abs(s.diamond[q][1] - c['diamond.y'][q * k + j]) < 1e-12, c.id); })); }
  }
  assert.ok(n > 400, String(n)); assert.ok(w < 1e-13, 'worst ' + w); assert.ok(wy < 1e-13, 'bars ' + wy);
});

test('row labels, row positions, axis breaks, axis labels and the interval column are R\'s text in every common-effect call', () => {
  let n = 0;
  for (const c of fe) { n++; const r = run(c), sc = range(c);
    assert.deepEqual(r.yBreaks.map((b) => b.y), c.ybreaks, c.id); assert.deepEqual(r.yBreaks.map((b) => b.label), c.ylabels, c.id);
    assert.equal(r.xBreaks.length, c.xbreaks.length, c.id); r.xBreaks.forEach((b, i) => assert.ok(Math.abs(b - c.xbreaks[i]) < 1e-9 * sc, c.id)); assert.deepEqual(r.xLabels, c.xlabels, c.id);
    assert.deepEqual(r.ciText, c['ci.text'], c.id); assert.deepEqual(r.ciY, c.ID.concat(r.summaries ? r.summaries.map((s) => s.id) : []), c.id); }
  assert.ok(n > 400);
  // ratios: labels and text are exponentiated
  const e = get('exrehab/rain/standard/DL/g/exp'), r = run(e); assert.deepEqual(r.xLabels, e.xlabels); assert.deepEqual(r.ciText, e['ci.text']); assert.match(e['ci.header'], /95% CI/);
});

test('random-effects calls: summaries, cumulative and leave-one-out rows equal converged metafor to 1e-9; with ordinary units R\'s plotted values (default stopping rule) are within 2e-3 of the plot range', () => {
  let wt = 0, wr = 0, n = 0, nOrd = 0, text = 0, nText = 0;
  for (const c of re) { n++; const r = run(c), sc = Math.max(...r.rows.map((x) => x.hi)) - Math.min(...r.rows.map((x) => x.lo)), t = truth(c); assert.ok(t && !t.error, c.id);
    if (t.x) r.rows.forEach((row, i) => { wt = Math.max(wt, Math.abs(row.x - t.x[i]) / sc, rl(row.se, t.xse[i])); });
    if (r.summaries) r.summaries.forEach((s, j) => { wt = Math.max(wt, Math.abs(s.es - t.es[j]) / sc, rl(s.se, t.se[j])); });
    if (r.tau2) r.tau2.forEach((v, j) => { wt = Math.max(wt, Math.abs(v - t.tau2[j]) / (sc * sc)); });
    r.rows.forEach((row, i) => { assert.equal(row.id, c.ID[i], c.id); });
    assert.deepEqual(r.yBreaks.map((b) => b.label), c.ylabels, c.id); assert.deepEqual(r.yLimit, c.ylim, c.id);
    if (!ordinary(c)) continue;
    nOrd++; r.rows.forEach((row, i) => { wr = Math.max(wr, Math.abs(row.x - c.x[i]) / sc, Math.abs(row.se - c.se[i]) / sc, Math.abs(row.relWeight - c.relw[i])); });
    if (r.summaries) { const k = r.summaries.length; r.summaries.forEach((s, j) => [0, 1, 2, 3].forEach((q) => { wr = Math.max(wr, Math.abs(s.diamond[q][0] - c['diamond.x'][q * k + j]) / sc); })); }
    if (c['ci.text']) { nText++; if (JSON.stringify(r.ciText) === JSON.stringify(c['ci.text'])) text++; } }
  assert.ok(n > 800, String(n)); assert.ok(wt < 1e-9, 'converged ' + wt); assert.ok(wr < 2e-3, 'plotted ' + wr); assert.ok(wr > 1e-4, 'R\'s default stopping rule is visible: ' + wr);
  assert.ok(nText > 200 && text / nText > 0.95, 'interval text equal in ' + text + ' of ' + nText);
});

test('random-effects calls where metafor\'s default stopping rule fails: small units (PM far too wide), large units (REML, ML and EB stop), extreme precision ratio (EB)', () => {
  // BCG log risk ratios times 1e-6, Paule-Mandel: R's diamond is thousands of times wider than the converged interval
  const c = get('tiny/rain/standard/PM/u'), r = run(c), halfR = (c['diamond.x'][2] - c['diamond.x'][0]) / 2, half = (r.summaries[0].hi - r.summaries[0].lo) / 2;
  assert.ok(halfR / half > 1e4 && halfR / half < 2e4, String(halfR / half)); assert.ok(rl(half, 1e-6 * (get('bcg/rain/standard/PM/u').tight.se[0] * r.z)) < 1e-9);
  const cum = get('tiny/rain/cumulative/PM/u'); assert.ok(cum.xlim[1] - cum.xlim[0] > 1000 * (Math.max(...run(cum).rows.map((x) => x.hi)) - Math.min(...run(cum).rows.map((x) => x.lo))));
  // times 1e6, REML (and ML, EB in the cumulative display): R stops, the page draws the plot of the unscaled data, rescaled
  const stopped = ref.cases.filter((x) => x.error && /Fisher scoring algorithm did not converge/.test(x.error)); assert.equal(stopped.length, 18); assert.ok(stopped.every((x) => x.set === 'huge' && ['REML', 'ML', 'EB'].includes(x.method)));
  for (const x of stopped) { const p = run(x), b = run(get(x.id.replace('huge/', 'bcg/'))); p.rows.forEach((row, i) => { assert.ok(rl(row.x, b.rows[i].x * 1e6) < 1e-9, x.id); assert.ok(rl(row.relWeight, b.rows[i].relWeight) < 1e-9, x.id); assert.equal(row.id, b.rows[i].id); }); }
  // standard errors from 0.001 to 10, empirical Bayes: R's summary standard error is a fifth of the converged one
  const e = get('ratio/rain/standard/EB/u'), seR = (e['diamond.x'][2] - e['diamond.x'][0]) / 2 / run(e).z; assert.ok(seR / e.tight.se[0] < 0.25, String(seR / e.tight.se[0])); assert.ok(rl(run(e).summaries[0].se, e.tight.se[0]) < 1e-9);
  assert.ok(e.warnings.some((w) => /extremely large/.test(w)));
});

test('raindrops: dropsR() reproduces R\'s polygons (extent, number of points and segments, sums, shading colours) in every call with literal rows', () => {
  let n = 0, drops = 0, w = 0, peak = 0;
  for (const c of literal) { if (c.variant !== 'rain') continue; n++; const r = run(c), d = R.dropsR(r), sc = range(c);
    if (c.drops) c.drops.forEach((o, i) => { drops++; const p = d[i]; assert.equal(p.rows.length, o.n, c.id); assert.equal(p.nseg, o.nseg, c.id);
      w = Math.max(w, Math.abs(p.lo - o.lo) / sc, Math.abs(p.hi - o.hi) / sc, rl(p.hDrawn, o.h),
        rl(p.rows.reduce((a, x) => a + Math.abs(x.height), 0), o['sum.abs']), rl(p.segMin.reduce((a, x) => a + x, 0), o['sum.min']));
      assert.equal(p.segFill[0], o['fill.first'], c.id); assert.equal(p.segFill[p.segMin.indexOf(Math.max(...p.segMin))], o['fill.peak'], c.id); if (p.hDrawn < p.h) peak++; });
    else { const t = c['drops.total']; assert.equal(d.reduce((a, p) => a + p.rows.length, 0), t.n, c.id); assert.equal(d.reduce((a, p) => a + p.nseg, 0), t.nseg, c.id);
      w = Math.max(w, rl(d.reduce((a, p) => a + p.rows.reduce((b, x) => b + Math.abs(x.height), 0), 0), t['sum.abs']), rl(d.reduce((a, p) => a + p.segMin.reduce((b, x) => b + x, 0), 0), t['sum.min'])); } }
  assert.ok(n > 200, String(n)); assert.ok(drops > 1500, String(drops)); assert.ok(w < 1e-12, 'worst ' + w);
  assert.ok(peak > 0, 'in some drops R\'s polygon no longer holds its highest grid point');
});

test('raindrops: every polygon point and every segment colour of three calls is R\'s', () => {
  let pts = 0, segs = 0;
  for (const id of ['mozart5/rain/standard/FE/g/detail/0.1', 'mozart5/rain/standard/FE/g/detail/0.5', 'two/rain/standard/FE/u']) { const c = get(id), d = R.dropsR(run(c)), sc = range(c);
    c.drops.forEach((o, i) => { const rows = [...d[i].rows].sort((a, b) => a.seg - b.seg || a.support - b.support || a.height - b.height); assert.equal(rows.length, o.support.length, id);
      rows.forEach((x, q) => { pts++; assert.equal(x.seg, o.seg[q], id); assert.ok(Math.abs(x.support - o.support[q]) < 1e-14 * sc, id); assert.ok(Math.abs(x.height - o.height[q]) < 1e-15, id); });
      o['seg.fill'].forEach((f, q) => { segs++; assert.equal(d[i].segFill[q], f, id); assert.ok(Math.abs(d[i].segMin[q] - o['seg.min'][q]) < 1e-15, id); }); }); }
  assert.ok(pts > 5000, String(pts)); assert.ok(segs > 200, String(segs));
});

test('the drop the page draws runs from confidence limit to confidence limit; R\'s polygon stops up to one grid step short', () => {
  let worst = 0, worstDefault = 0, n = 0;
  for (const c of literal) { if (c.variant !== 'rain' || !c.drops) continue; const r = run(c);
    r.rows.forEach((row, i) => { n++; const o = c.drops[i], d = row.drop; assert.equal(d.lo, row.lo); assert.equal(d.hi, row.hi); assert.ok(o.lo >= d.lo - 1e-12 * Math.abs(d.lo) && o.hi <= d.hi + 1e-12 * Math.abs(d.hi), c.id);
      const short = Math.max(o.lo - d.lo, d.hi - o.hi) / ((d.hi - d.lo) / 2); worst = Math.max(worst, short); if (c.detail === 1) worstDefault = Math.max(worstDefault, short);
      assert.ok(Math.abs(d.h - Math.max(0.05, 0.45 * row.relWeight / r.maxWeight)) < 1e-15); assert.ok(Math.abs(d.height(row.x) - d.h) < 1e-15); assert.ok(d.height(row.lo) < 1e-12 && d.height(row.hi) < 1e-12);
      assert.equal(d.fill.length, Math.round(40 * c.detail)); }); }
  assert.ok(n > 1500); assert.ok(worstDefault > 0.005 && worstDefault < 0.012, 'default detail: ' + worstDefault); assert.ok(worst > 0.015 && worst < 0.045, 'any detail: ' + worst);
});

test('calls R stops: the page gives the plot or says why', () => {
  const stopped = ref.cases.filter((c) => c.error), loo = stopped.filter((c) => c.type === 'sensitivity' && !/Fisher/.test(c.error));
  for (const c of loo) assert.throws(() => run(c), (e) => e.refusal && /Leaving one study out needs at least two studies/.test(e.message), c.id);
  for (const c of stopped) if (!loo.includes(c)) { assert.match(c.error, /Fisher scoring/, c.id); assert.ok(run(c).rows.length > 0); }
  assert.ok(loo.some((c) => /k = 0/.test(c.error))); assert.equal(loo.length, 30); assert.equal(stopped.length, 48);
  // an rma object with a moderator, the documented way to get subgroups, stops in R 4.3 and later; x_breaks is dropped by both wrappers
  assert.match(ref.rma_with_moderator.rain, /coercion to 'logical\(1\)'/); assert.equal(ref.rma_with_moderator.plain, 'none');
  assert.deepEqual(ref.x_breaks.viz_forest, ref.x_breaks.asked); assert.notDeepEqual(ref.x_breaks.wrapper, ref.x_breaks.asked);
});

test('axis and the no-effect line: R\'s axis by default, extended on request; refusals; CSV and R code', () => {
  const c = get('far/rain/standard/FE/u'), r = run(c); assert.equal(r.nullInside, false); assert.ok(Math.abs(r.xLimit[0] - c.xlim[0]) < 1e-13); assert.match(r.notes.join(' '), /outside the axis, as in metaviz/);
  const e = run(c, { includeNull: true }); assert.ok(e.xLimit[0] < 0 && e.xLimit[1] > Math.max(...c.xmax)); assert.match(e.notes.join(' '), /extended to the dashed no-effect line/);
  const m = get('mozart5/rain/standard/FE/u'); assert.equal(run(m).nullInside, true); assert.equal(run(m).notes.length, 0);
  const st = studies(m);
  for (const [o, msg] of [[{ level: 1 }, /above 0 and below 1/], [{ level: 0 }, /above 0 and below 1/], [{ detail: 0.05 }, /between 0\.1 and 10/], [{ method: 'XX' }, /Unknown pooling/], [{ type: 'x' }, /Unknown display/], [{ variant: 'x' }, /Unknown kind/], [{ palette: 'Pink' }, /Unknown colour/], [{ group: ['a'] }, /differs from the number of studies/]])
    assert.throws(() => R.prepare(st, o), (x) => x.refusal && msg.test(x.message));
  assert.throws(() => R.prepare([], {}), /At least one study/); assert.throws(() => R.prepare([{ label: 'a', est: 1, se: 0 }], {}), /standard error above 0/); assert.throws(() => R.prepare([{ label: 'a', est: NaN, se: 1 }], {}), /finite estimate/);
  assert.equal(R.parseGroups('', 3), null); assert.equal(R.parseGroups(' \n\n', 3), null); assert.deepEqual(R.parseGroups('a\nb \n a\n', 3), ['a', 'b', 'a']);
  assert.throws(() => R.parseGroups('a\n\nb', 3), /empty line/); assert.throws(() => R.parseGroups('a\nb', 3), /2 labels for 3 studies/);
  const g = get('mozart5/thick/standard/DL/g'), rg = run(g), csv = R.csv(rg).trim().split('\n');
  assert.equal(csv[0], 'row,kind,subgroup,label,estimate,standard_error,ci_low,ci_high,relative_weight,plot_row,bar_from,bar_to'); assert.equal(csv.length, 1 + 5 + 2 + 1);
  assert.ok(csv.slice(1, 8).every((l) => l.split(',').length === 12)); assert.equal(Number(csv[1].split(',')[4]), ref.sets.mozart5.es[0]); assert.match(csv[6], /^6,summary,a,Subgroup: a,/);
  const code = R.rCode(st, rg, ref.sets.mozart5.group); assert.match(code, /viz_thickforest\(dat, group = subgroup, type = "standard", method = "DL", study_labels = labels, confidence_level = 0.95, col = "Blues", annotate_CI = TRUE\)/);
  assert.match(code, /subgroup <- c\("a", "b", "a", "b", "a"\)/); assert.match(R.rCode(st, run(get('mozart5/rain/standard/FE/g/detail/0.5')), null), /viz_rainforest\(.*detail_level = 0.5/);
});

test('helpers that decide what R prints: round half to even, format(), ggplot2 axis breaks, Lab colour gradient', () => {
  assert.equal(R._rround(0.125, 2), 0.12); assert.equal(R._rround(-0.004, 2), -0); assert.equal(R._rround(2.675, 2), 2.67);
  assert.deepEqual(R._rFormat([1.5, -0.22, 0], 2), [' 1.50', '-0.22', ' 0.00']); assert.deepEqual(R._rFormat([-1, 0, 1, 2], 0, true), ['-1', '0', '1', '2']); assert.deepEqual(R._rFormat([0, 0.5, 1], 0, true), ['0.0', '0.5', '1.0']);
  assert.deepEqual(R._extended(-1.2556725685173862, 2.5346725685173865, 5), [-1, 0, 1, 2, 3]);   // 3 lies outside the axis and is not drawn
  const p = ref.palettes.Blues; assert.equal(R.gradient(p[2], p[8], 0), p[2]); assert.equal(R.gradient(p[2], p[8], 1), p[8]);
  for (const name of Object.keys(ref.palettes)) for (const h of ref.palettes[name]) assert.equal(R.gradient(h, h, 0.3), h);
});

test('the R code ends with fits that match the display: subgroups, cumulative and leave-one-out (round 16)', () => {
  const st = [{ label: 'a', est: 0.1, se: 0.1 }, { label: 'b', est: 0.3, se: 0.2 }, { label: 'c', est: 0.5, se: 0.15 }, { label: 'd', est: 0.2, se: 0.1 }];
  const g = ['x', 'y', 'x', 'y'], mk = (type, grp) => { const r = R.prepare(st, { variant: 'rain', type, method: 'DL', level: 0.9, group: grp }); return R.rCode(st, r, grp); };
  assert.doesNotMatch(mk('cumulative', null), /same numbers without the plot: metafor::rma\.uni/);
  assert.match(mk('cumulative', null), /cumul\(rma\.uni\(yi = es, sei = se, method = "DL", level = 90, data = dat\)\)/);
  assert.match(mk('sensitivity', null), /leave1out\(rma\.uni\(yi = es, sei = se, method = "DL", level = 90, data = dat\)\)/);
  assert.match(mk('standard', null), /^rma\.uni\(yi = es, sei = se, method = "DL", level = 90, data = dat\)$/m);
  assert.match(mk('standard', g), /for \(g in unique\(subgroup\)\) \{[\s\S]*rma\.uni\([^)]*data = dat\[subgroup == g, \]\)/);
  assert.match(mk('cumulative', g), /cumul\(rma\.uni\([^)]*data = dat\[subgroup == g, \]\)\)/);
  assert.match(mk('sensitivity', g), /leave1out\(rma\.uni\([^)]*data = dat\[subgroup == g, \]\)\)/);
  assert.match(mk('study_only', null), /no fit/);
});
