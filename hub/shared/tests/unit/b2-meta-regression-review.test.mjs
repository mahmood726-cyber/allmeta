// [B2] meta-regression, review of PR #782: R parity of the single-moderator page on six datasets, and
// defects found in review. Each test states the requirement.
// R reference: hub/shared/tests/r/b2-meta-regression-review.R ->
//   hub/shared/tests/fixtures/b2-meta-regression-review-reference.json
//   (metafor rma(yi, vi, mods = ~x, method = "PM", test = "adhoc", control = list(tol = 1e-12))).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const { lineLabel } = createRequire(import.meta.url)('../../../../shared/ma-studies-v1.js'); // the page's own
const read = p => readFileSync(new URL(p, root), 'utf8');
const html = read('meta-regression/index.html');
const blocks = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const main = blocks.find(s => s.includes('function parseStudies('));
const init = blocks.find(s => s.includes('window.__almResults = function'));
const REF = JSON.parse(read('hub/shared/tests/fixtures/b2-meta-regression-review-reference.json'));
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-300, Math.abs(b));

class El {
  constructor(id) { this.id = id; this.value = ''; this.checked = false; this.markup = ''; this.style = {}; this.listeners = {};
    this.classList = { add() {}, remove() {}, contains() { return false; } }; }
  set innerHTML(m) { this.markup = String(m); } get innerHTML() { return this.markup; }
  addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
  dispatchEvent(e) { (this.listeners[e.type] || []).forEach(f => f(e)); return true; }
  setAttribute() {} removeAttribute() {} appendChild() {} querySelector() { return null; } querySelectorAll() { return []; }
  click() { (this.listeners.click || []).forEach(f => f()); }
}
function harness({ bus = [] } = {}) {
  const els = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => [id, new El(id)]));
  const document = { readyState: 'complete', addEventListener() {}, createElement: () => new El(), body: new El(),
    getElementById: id => els.get(id) ?? null, querySelector: () => null, querySelectorAll: () => [] };
  const noop = () => {}; const store = new Map();
  const ctx = vm.createContext({ document, console, Math, Number, JSON, Date, Event: class { constructor(t) { this.type = t; } },
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) },
    Toast: { show: noop }, confirm: () => true, setTimeout, clearTimeout,
    MaStudies: { read: () => bus, write: () => true, lineLabel },
    alm: { analysisLifecycle: fn => fn, plotExport: noop, axisControls: noop, csvUpload: noop, resultsExport: noop,
      urlState: Object.assign(noop, { read: () => ({}), write: noop }), resetUndo: Object.assign(noop, { snapshot: noop }), tooltips: noop } });
  ctx.window = ctx; ctx.globalThis = ctx;
  for (const f of ['shared/ma-core.js', 'shared/permutest.js', 'shared/location-scale.js'])
    vm.runInContext(read(f), ctx, { filename: f });
  vm.runInContext(main, ctx, { filename: 'meta-regression/index.html#main', timeout: 20000 });
  vm.runInContext(init, ctx, { filename: 'meta-regression/index.html#init' });
  return {
    els, ctx,
    run(text) { els.get('f-data').value = text; els.get('btn-run').click(); return JSON.parse(JSON.stringify(ctx.__almResults())); },
    get studies() { return JSON.parse(JSON.stringify(ctx._almLastStudies())); },
    get warnings() { return els.get('warn-banner').markup; },
    get svg() { return els.get('svg-host').markup; },
  };
}
const quoted = s => '"' + String(s).replace(/"/g, '""') + '"';
const textOf = d => d.yi.map((y, i) => [quoted(d.lab[i]), y, Math.sqrt(d.vi[i]), d.x[i]].join(', ')).join('\n');

// ---------------- R parity (guard) ----------------
test('R parity: coefficients, SEs, CIs, t, p, tau2, R2, QE, prediction interval match metafor PM/adhoc on six datasets (1e-6 relative)', () => {
  const bad = [];
  for (const d of REF.fits) {
    const r = harness().run(textOf(d));
    assert.equal(r.k, d.yi.length, d.name);
    const pairs = { intercept: d.beta[0], slope: d.beta[1], intercept_se: d.se[0], slope_se: d.se[1],
      intercept_ci_lb: d['ci.lb'][0], intercept_ci_ub: d['ci.ub'][0], slope_ci_lb: d['ci.lb'][1], slope_ci_ub: d['ci.ub'][1],
      slope_t: d.tval[1], slope_p: d.pval[1], tau2_pm: d.tau2, R2_tau2: d.R2 / 100, QE: d.QE, pred: d.pred, pi_lb: d['pi.lb'], pi_ub: d['pi.ub'] };
    for (const [k, v] of Object.entries(pairs)) {
      const e = v === 0 ? Math.abs(r[k]) : rel(r[k], v);
      if (!(e < 1e-6)) bad.push(`${d.name} ${k}: page ${r[k]} R ${v}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('QE p-value matches metafor (1e-6 relative) also in the far tail, not 1 - CDF rounded to a multiple of 2^-53', () => {
  const bad = [];
  for (const d of REF.fits) {
    const r = harness().run(textOf(d));
    if (!(rel(r.QE_p, d.QEp) < 1e-6)) bad.push(`${d.name}: page ${r.QE_p} R ${d.QEp}`);
  }
  assert.deepEqual(bad, []);
});

// ---------------- loaders write rows the parser reads ----------------
const LABELLED = [
  { label: 'Smith, 2001', est: 0.1, se: 0.1, moderator: 1 },
  { label: 'Jones', est: 0.3, se: 0.12, moderator: 2 },
  { label: 'Lee, cohort 2', est: 0.2, se: 0.11, moderator: 3 },
  { label: 'Ng "B", 1999', est: 0.5, se: 0.15, moderator: 4 },
];
test('CSV upload: study labels with a comma and a number are kept, not refused as a decimal comma', () => {
  const h = harness();
  h.ctx.__almLoad(LABELLED.map(s => ({ study: s.label, yi: s.est, vi: s.se * s.se, year: s.moderator })));
  assert.equal(h.studies.length, 4, h.warnings);
  assert.deepEqual(h.studies.map(s => s.label), LABELLED.map(s => s.label));
  assert.deepEqual(h.studies.map(s => s.x), [1, 2, 3, 4]);
});

test('Shared-bus load: study labels with a comma and a number are kept, not refused as a decimal comma', () => {
  const h = harness({ bus: LABELLED });
  h.els.get('btn-bus-load').click();
  assert.equal(h.studies.length, 4, h.warnings);
  assert.deepEqual(h.studies.map(s => s.label), LABELLED.map(s => s.label));
  assert.deepEqual(h.studies.map(s => [s.est, s.se, s.x]), LABELLED.map(s => [s.est, s.se, s.moderator]));
});

// ---------------- parser: separator choice ----------------
test('A ";" inside a quoted label does not switch a comma-separated line to ";" fields', () => {
  const h = harness();
  h.run('"Smith; Jones 2001", 0.1, 0.1, 1\nB, 0.2, 0.1, 2\nC, 0.3, 0.12, 3\nD, 0.25, 0.11, 4');
  assert.equal(h.studies.length, 4, h.warnings);
  assert.equal(h.studies[0].label, 'Smith; Jones 2001');
  assert.deepEqual([h.studies[0].est, h.studies[0].se, h.studies[0].x], [0.1, 0.1, 1]);
});

// ---------------- bubble plot sizes ----------------
test('Bubble sizes follow metafor::regplot: scaled from sqrt of the random-effects model weights 1/(vi + tau2)', () => {
  const bad = [];
  for (const d of REF.fits) {
    const h = harness(); h.run(textOf(d));
    const r = [...h.svg.matchAll(/<circle [^>]*\br="([^"]+)"/g)].map(m => Number(m[1]));
    assert.equal(r.length, d.yi.length, d.name);
    // A common radius per unit cex: every r_i / cex_i must be equal.
    const unit = r.map((ri, i) => ri / d.regplot_cex[i]);
    for (const u of unit) if (!(rel(u, unit[0]) < 1e-6)) { bad.push(`${d.name}: r/cex ${unit.map(x => x.toFixed(4)).join(' ')}`); break; }
  }
  assert.deepEqual(bad, []);
});

// ---------------- axis tick labels ----------------
test('Axis tick labels are distinct for small-valued moderators and effects (not all "0.0")', () => {
  const ticks = (svg, anchor) => [...svg.matchAll(new RegExp('<text [^>]*text-anchor="' + anchor + '" font-size="10" fill="#5c6470">([^<]+)</text>', 'g'))].map(m => m[1]);
  const xs = harness(); xs.run('A, 0.1, 0.1, 0.001\nB, 0.2, 0.1, 0.002\nC, 0.3, 0.12, 0.003\nD, 0.25, 0.11, 0.004');
  const ys = harness(); ys.run('A, 0.001, 0.0001, 1\nB, 0.002, 0.0001, 2\nC, 0.003, 0.00012, 3\nD, 0.0025, 0.00011, 4');
  for (const [name, h, anchor] of [['x ticks, moderator 0.001..0.004', xs, 'middle'], ['y ticks, effects 0.001..0.003', ys, 'end']]) {
    const t = ticks(h.svg, anchor);
    assert.ok(t.length >= 4, `${name}: ${t.length} ticks`);
    assert.equal(new Set(t).size, t.length, `${name}: duplicate tick labels ${t.join(' | ')}`);
  }
});

// ---------------- Codex round on #782 ----------------
const GOOD = 'B, 0.2, 0.1, 2\nC, 0.35, 0.12, 3\nD, 0.5, 0.1, 4';
test('Codex #782: quoted numbers in the label position are refused, as main refuses them', () => {
  const h = harness(); h.run('S1, "0.3", "0.1", "5", "2020"\n' + GOOD);
  assert.deepEqual(h.studies, []); assert.match(h.warnings, /Analysis blocked/);   // nothing is analysed until the row is put right
  assert.match(h.warnings, /Line 1: 5 columns with a number before the estimate/);
});
test('Codex #782: a ";" inside an unquoted label of a comma line is kept (main reading)', () => {
  const h = harness(); h.run('Smith; Jones, 0.1, 0.1, 1\n' + GOOD);
  assert.deepEqual(h.studies[0], { label: 'Smith; Jones', est: 0.1, se: 0.1, x: 1, v: 0.1 * 0.1 });
});
test('Codex #782: a decimal-comma extra column on a ";" line is refused, not merged into the label', () => {
  const h = harness(); h.run('A; 0,7; 0,1; 0,2; 1\nB; 0,2; 0,1; 2\nC; 0,35; 0,12; 3\nD; 0,5; 0,1; 4');
  assert.deepEqual(h.studies, []); assert.match(h.warnings, /Analysis blocked/);   // nothing is analysed until the row is put right
  assert.match(h.warnings, /Line 1: 5 columns with a number before the estimate/);
});
test('Codex #782: extras LRT at the tau2 = 0 boundary is RSS-exact (2.6e-7; metafor anova() prints 0), not a refusal', async () => {
  const ctx = vm.createContext({}); ctx.window = ctx; vm.runInContext(read('meta-regression/plus-engine.js'), ctx);
  // metafor 4.4: anova(rma(yi, vi, mods = ~a*b, method = "ML"), rma(yi, vi, mods = ~a+b, method = "ML")): LRT 0, p 1.
  const r = JSON.parse(JSON.stringify(ctx.AlmMetaPlus.compute({ yi: [1.0005477, 1.9989, 3, 4.0011, 4.99945], vi: Array(5).fill(1e-6),
    mods: [[1, 2], [2, 6], [3, 3], [4, 2], [5, 2]], names: ['a', 'b'], interaction: true })));
  assert.equal(r.status, 'ok', r.reason);
  // Both fits sit at tau2 = 0, so LRT = (RSS reduced - RSS full) / vi = (1.16443508334374e-6 - 1.16443481884609e-6) / 1e-6.
  assert.ok(Math.abs(r.comparison.LRT - 2.644976e-7) < 1e-10, 'LRT ' + r.comparison.LRT); assert.ok(r.comparison.pval > 0.999);
});

// ---------------- Codex / agy round 11 on #782 ----------------
test('Codex #782 r11: text after a closing quote is refused, never appended ("0.1"2 is not 0.12)', () => {
  for (const bad of ['A, "0.1"2, 0.1, 1', 'A, 0.1, "0.1"2, 1', 'A, 0.1, 0.1, "1"2', '"A"x, 0.1, 0.1, 1']) {
    const h = harness(); h.run(bad + '\n' + GOOD);
    assert.deepEqual(h.studies, [], bad); assert.match(h.warnings, /Analysis blocked/, bad);   // nothing is analysed until the row is put right
    assert.match(h.warnings, /Line 1: text after a closing double quote/, bad);
  }
  const ok = harness(); ok.run('"A, B" , "0.1" , 0.1, 1\n' + GOOD);
  assert.deepEqual(ok.studies[0], { label: 'A, B', est: 0.1, se: 0.1, x: 1, v: 0.1 * 0.1 });
});
test('agy #782 r11: tab-separated rows keep an "Author, Year" label, as main read them', () => {
  const h = harness(); h.run('Smith, 2001\t0.1\t0.1\t1\nJones, 2002\t0.2\t0.1\t2\nLee, 2003\t0.3\t0.12\t3\nPatel, 2004\t0.25\t0.11\t4');
  assert.deepEqual(h.studies.map(s => [s.label, s.est, s.se, s.x]),
    [['Smith, 2001', 0.1, 0.1, 1], ['Jones, 2002', 0.2, 0.1, 2], ['Lee, 2003', 0.3, 0.12, 3], ['Patel, 2004', 0.25, 0.11, 4]]);
  const csv = harness(); csv.run('"Smith, 2001", 0.1, 0.1, 1\n' + GOOD);   // comma lines are unchanged
  assert.deepEqual(csv.studies[0], { label: 'Smith, 2001', est: 0.1, se: 0.1, x: 1, v: 0.1 * 0.1 });
});
test('agy #782 r11: bubble sizes do not depend on the outcome units (metafor regplot uses percent weights)', () => {
  const radii = text => { const h = harness(); h.run(text); return [...h.svg.matchAll(/<circle [^>]*\br="([^"]+)"/g)].map(m => Number(m[1])); };
  const big = radii('A, 1e8, 1e8, 1\nB, 2e8, 2e8, 2\nC, 5e8, 5e8, 3\nD, 1e9, 1e9, 4');
  const unit = radii('A, 1, 1, 1\nB, 2, 2, 2\nC, 5, 5, 3\nD, 10, 10, 4');
  const tiny = radii('A, 1e-9, 1e-9, 1\nB, 2e-9, 2e-9, 2\nC, 5e-9, 5e-9, 3\nD, 1e-8, 1e-8, 4');
  assert.ok(Math.max(...unit) / Math.min(...unit) > 5, 'unit-scale radii ' + unit);
  big.forEach((r, i) => assert.ok(Math.abs(r - unit[i]) < 1e-9 * unit[i], `1e8 scale radius ${r} vs ${unit[i]}`));
  tiny.forEach((r, i) => assert.ok(Math.abs(r - unit[i]) < 1e-9 * unit[i], `1e-9 scale radius ${r} vs ${unit[i]}`));
  // equal weights at a tiny scale stay cex 1 (rounding noise does not stretch them across 0.5-3)
  const eq = radii('A, 1e-9, 1e-9, 1\nB, 2e-9, 1e-9, 2\nC, 3e-9, 1e-9, 3\nD, 4e-9, 1e-9, 4');
  eq.forEach(r => assert.equal(r, 4.5));
});

test('Codex #782 r12: extras ML tau2 is the optimum when a steep trend dwarfs the residuals (equal vi: max(0, RSS/k - vi))', async () => {
  const ctx = vm.createContext({ console }); ctx.window = ctx; ctx.globalThis = ctx;
  vm.runInContext(read('meta-regression/plus-engine.js'), ctx);
  const yi = [4, 1000004, 2000004, 2999998, 3999995, 4999998], mods = [[0, 8], [1, 3], [2, 5], [3, 6], [4, 2], [5, 2]];
  const r = JSON.parse(JSON.stringify(ctx.AlmMetaPlus.compute({ yi, vi: Array(6).fill(0.5), mods, names: ['a', 'b'], interaction: false })));
  assert.equal(r.status, 'ok', r.reason);
  assert.ok(rel(r.full.tau2, 3.136334197) < 1e-6, 'full ' + r.full.tau2);
  assert.ok(rel(r.reduced.tau2, 3.3) < 1e-6, 'reduced ' + r.reduced.tau2);
  assert.ok(Math.abs(r.comparison.LRT - 0.264149888) < 1e-6, 'LRT ' + r.comparison.LRT);
});
test('agy #782 r12: a tab-separated label may hold both ";" and ", 2001", as main reads it', () => {
  const h = harness();
  h.run('Cohort A; Smith, 2001\t0.1\t0.1\t1\nB; Jones, 2002\t0.2\t0.1\t2\nC\t0.4\t0.1\t3');
  assert.deepEqual(h.studies.map(s => [s.label, s.est, s.x]), [['Cohort A; Smith, 2001', 0.1, 1], ['B; Jones, 2002', 0.2, 2], ['C', 0.4, 3]]);
});
test('Codex #782 r12: a missing value before the estimate is refused, never shifted', () => {
  for (const row of ['"A", NA, 0.1, 0.2, 1', '"A", , 0.1, 0.2, 1', 'A, n/a, 0.1, 0.2, 1']) {
    const h = harness(); h.run(row + '\nB, 0.2, 0.1, 2\nC, 0.3, 0.1, 3\nD, 0.5, 0.1, 4');
    assert.deepEqual(h.studies, [], row); assert.match(h.warnings, /Analysis blocked/, row);   // nothing is analysed until the row is put right
    assert.match(h.warnings, /Line 1: 5 columns with a missing value/, row);
  }
});
test('Codex #782 r12: axis labels stay distinct and non-zero at 1e-15', () => {
  const h = harness(); h.run('A, 1e-15, 1e-15, 1\nB, 2e-15, 1e-15, 2\nC, 3e-15, 1e-15, 3');
  const y = [...h.svg.matchAll(/text-anchor="end" font-size="10"[^>]*>([^<]*)</g)].map(m => m[1]);
  assert.ok(y.length >= 3 && y.length <= 12 && new Set(y).size === y.length, y.join(' '));
  assert.ok(y.filter(t => Number(t) === 0).length <= 1, y.join(' '));
});

// ---------------- Codex final round on #782 ----------------
// The full model's search stops at tau2 = 0 with logLik -8.389763623, 2.78 below the reduced model's -5.604888098,
// which a nested model cannot be. The page showed LRT 0, p 1 as a successful fit (main does the same; so does
// metafor 5.2.1 with its default start: rma(yi, vi, mods = ~a*b, method = "ML") gives tau2 0, logLik -8.389763623).
// The ML optimum is tau2 0.06906, logLik -2.301137254 (metafor, control = list(tau2.init = 0.05) and 0.2), LRT 6.6075.
// A gap this size is not optimizer tolerance: the result is refused.
test('Codex #782 final: a full-model fit far below the reduced-model likelihood is refused, not shown as LRT 0', () => {
  const ctx = vm.createContext({}); ctx.window = ctx; vm.runInContext(read('meta-regression/plus-engine.js'), ctx);
  const r = JSON.parse(JSON.stringify(ctx.AlmMetaPlus.compute({ yi: [1.5, 0, 0, 1.2, 0, 0], vi: [0.0754, 0.0003, 0.265, 0.209, 0.0078, 0.687],
    mods: [[4, 5], [2, 4], [5, 1], [1, 2], [0, 4], [1, 4]], names: ['a', 'b'], interaction: true })));
  assert.equal(r.status, 'refused', JSON.stringify(r.comparison));
  assert.match(r.reason, /did not converge/);
});
