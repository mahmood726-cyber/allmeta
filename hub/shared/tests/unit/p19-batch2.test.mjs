// P19 parity batch 2: standard-model Q (netmeta Q.standard), additivity test (Q.diff), network counts (k, m, n, d, c, s),
// effects of user-chosen combinations (netcomplex) and comparisons of two combinations (netcomparison).
// Expected values come only from p19-batch2-reference.json, written by p19-batch2-reference.R from typed inputs
// (never from this page). Tolerance: 1e-9 relative to max(1, |R|), the P19 archive protocol. The page's own code is executed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// P19_PAGE (optional) points the suite at a planted copy, used only to show that the advantage tests fail without the feature.
const html = readFileSync(process.env.P19_PAGE || new URL('../../../../component-nma/index.html', import.meta.url), 'utf8');
const start = html.indexOf('    // Cycle 7.1');
const end = html.indexOf('    function run()');
const REF = JSON.parse(readFileSync(new URL('./p19-batch2-reference.json', import.meta.url), 'utf8'));

function engine() {
  assert.ok(start >= 0 && end > start, 'page engine extraction markers');
  const context = vm.createContext({ document: { getElementById: () => null } });
  vm.runInContext(html.slice(start, end), context);
  return context;
}
function near(got, want, what) {
  if (want === null || want === undefined) return assert.equal(got, null, `${what}: R is NA, page ${got}`);
  assert.ok(typeof got === 'number' && Number.isFinite(got) &&
    Math.abs(got - want) / Math.max(1, Math.abs(want)) <= 1e-9, `${what}: page=${got} R=${want}`);
}
const opts = c => ({ model: c.model, level: c.level, tauPreset: c.tau_preset ?? null, inactive: 'control',
  complex: c.complex, compare: c.compare });

test('reference fixture covers every setting and input, including a disconnected network', () => {
  assert.equal(REF.cases.length, 25);
  assert.deepEqual([...new Set(REF.cases.map(c => c.setting))], ['S1', 'S2', 'S3', 'S4', 'S5']);
  assert.ok(REF.cases.some(c => c.reference.network && c.reference.network.s === 2));
});

for (const c of REF.cases) {
  test(`${c.input} ${c.setting} (${c.model}, level ${c.level}, tau.preset ${c.tau_preset ?? 'none'}) matches discomb/netcomplex/netcomparison`, () => {
    const ctx = engine();
    const ref = c.reference;
    assert.equal(ref.status, 'ok');
    const r = JSON.parse(JSON.stringify(ctx.cnmaResults(ctx.parse(c.text), opts(c))));
    for (const q of ['Q_standard', 'pval_Q_standard', 'Q_diff', 'pval_Q_diff']) near(r[q], ref[q], q);
    for (const q of ['df_Q_standard', 'df_Q_diff']) assert.equal(r[q], ref[q] ?? null, q);
    assert.deepEqual(r.network, ref.network, 'network counts k, m, n, d, c, s');
    assert.equal(r.complexRows.length, ref.complex.length, 'complex rows');
    r.complexRows.forEach((row, i) => {
      for (const [q, k] of [['est', 'e'], ['se', 'se'], ['lo', 'lo'], ['hi', 'hi'], ['z', 'z'], ['p', 'p']]) {
        near(row[k], ref.complex[i][q], `complex ${ref.complex[i].query} ${q}`);
      }
    });
    assert.equal(r.compareRows.length, ref.comparisons.length, 'comparison rows');
    r.compareRows.forEach((row, i) => {
      for (const [q, k] of [['est', 'e'], ['se', 'se'], ['lo', 'lo'], ['hi', 'hi'], ['z', 'z'], ['p', 'p']]) {
        near(row[k], ref.comparisons[i][q], `comparison ${ref.comparisons[i].treat1} vs ${ref.comparisons[i].treat2} ${q}`);
      }
    });
    assert.equal(ref.invalid_refused, true);
    assert.throws(() => ctx.cnmaResults(ctx.parse(c.text), { ...opts(c), complex: ['zz_unknown'], compare: [] }),
      /Unknown component/, 'unknown component refused as in R');
  });
}

test('row labels: typed order, lower case, inactive removed; empty side shows the inactive label', () => {
  const ctx = engine();
  const c = REF.cases.find(x => x.input === 'example' && x.setting === 'S1');
  const r = ctx.cnmaResults(ctx.parse(c.text), opts(c));
  assert.deepEqual(Array.from(r.complexRows, x => x.name), ['drug+exercise+education', 'exercise+drug']);
  assert.deepEqual(Array.from(r.compareRows, x => x.name),
    ['drug+exercise+education vs drug', 'education vs exercise', 'control vs drug+education']);
});

test('refusals: invalid requests (page stricter than R where declared)', () => {
  const ctx = engine();
  const rows = ctx.parse(REF.cases.find(x => x.input === 'tiny').text);
  const base = { model: 'random', level: 0.95, tauPreset: null, inactive: 'control', complex: [], compare: [] };
  const refuse = (extra, re, what) => assert.throws(() => ctx.cnmaResults(rows, { ...base, ...extra }), re, what);
  refuse({ complex: ['a+zz'] }, /Unknown component/, 'unknown component in a combination');
  refuse({ complex: ['a+'] }, /Empty component/, 'empty component');
  refuse({ complex: ['a+A'] }, /Repeated component/, 'repeated component (R counts it once)');
  refuse({ complex: ['control'] }, /no active component/, 'only the inactive label');
  refuse({ compare: [['a+b', 'b+a']] }, /identical/, 'identical sets');
  refuse({ compare: [['a', 'zz']] }, /Unknown component/, 'unknown component in a comparison');
  const ex = ctx.parse(REF.cases.find(x => x.input === 'example').text);
  assert.throws(() => ctx.cnmaResults(ex, { ...base, complex: ['dru'] }), /Unknown component/, 'no partial matching (R matches a prefix)');
  assert.throws(() => ctx.parseComparisonText('a | b | c'), /exactly two/, 'three sides');
  assert.throws(() => ctx.parseComparisonText('a'), /exactly two/, 'one side');
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseComparisonText('a | b\n\n c+a |control '))), [['a', 'b'], ['c+a', 'control']]);
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.parseCombinationText(' a+b \n\nc'))), ['a+b', 'c']);
});

test('text: additivity and network summaries', () => {
  const ctx = engine();
  const dis = REF.cases.find(x => x.input === 'disconnected' && x.setting === 'S1');
  const r = ctx.cnmaResults(ctx.parse(dis.text), opts(dis));
  assert.match(ctx.additivityText(r), /not available.*2 subnetworks/);
  assert.equal(ctx.networkText(r), 'Network: k = 6 studies, m = 6 pairwise comparisons, n = 7 treatments, d = 5 designs, c = 4 components, s = 2 subnetworks.');
});

// Export state after a full run() through the page's own wiring (stub DOM, no browser).
function pageRun(text, controls) {
  const s = html.indexOf('    // Cycle 7.1'), e = html.indexOf('    document.getElementById("src").addEventListener');
  assert.ok(s >= 0 && e > s, 'page wiring extraction markers');
  const stub = () => ({ value: '', innerHTML: '', textContent: '', checked: false, hidden: false, children: [],
    setAttribute() {}, replaceChildren() { this.children = []; }, appendChild(c) { this.children.push(c); } });
  const els = new Map();
  const document = { getElementById: id => { if (!els.has(id)) els.set(id, stub()); return els.get(id); },
    createElement: stub };
  const window = {};
  const ctx = vm.createContext({ document, window });
  vm.runInContext(html.slice(s, e), ctx);
  for (const [id, v] of Object.entries(controls)) Object.assign(document.getElementById(id), v);
  window.__almCnmaLoad(text);
  document.getElementById('inactive').value = 'control';
  return JSON.parse(JSON.stringify(window._almLastCnma()));
}

test('export: batch 1 keys first and unchanged in order; new keys appended; empty requests give empty arrays', () => {
  const c = REF.cases.find(x => x.input === 'example' && x.setting === 'S1');
  const r = pageRun(c.text, {});
  const keys = Object.keys(r);
  assert.deepEqual(keys.slice(0, 18), ['inactive', 'comps', 'tau2', 'Q', 'df', 'components', 'combinations', 'model', 'level',
    'tau_preset', 'tau', 'pval_Q', 'I2', 'I2_lower', 'I2_upper', 'component_tests', 'combination_tests', 'Q_standard']);
  assert.deepEqual(keys.slice(17), ['Q_standard', 'df_Q_standard', 'pval_Q_standard', 'Q_diff', 'df_Q_diff', 'pval_Q_diff',
    'network', 'complex', 'comparisons']);
  assert.deepEqual(r.complex, []); assert.deepEqual(r.comparisons, []);
  near(r.Q_diff, c.reference.Q_diff, 'export Q_diff');
});

test('export: requests through the page controls', () => {
  const c = REF.cases.find(x => x.input === 'example' && x.setting === 'S3');
  const r = pageRun(c.text, { level: { value: '0.9' }, 'complex-src': { value: c.complex.join('\n') },
    'compare-src': { value: c.compare.map(p => p.join(' | ')).join('\n') } });
  assert.equal(r.complex.length, 2); assert.equal(r.comparisons.length, 3);
  near(r.complex[0].lo, c.reference.complex[0].lo, 'export complex lo');
  near(r.comparisons[2].p, c.reference.comparisons[2].p, 'export comparison p');
  assert.deepEqual([r.comparisons[2].treat1, r.comparisons[2].treat2], ['control', 'drug+education']);
});

// Review finding (agy, verified by execution): rescaling the standard-NMA weights by their maximum pushed pivots below
// invert()'s absolute 1e-14 floor, so a connected network with a wide SE spread reported the standard Q as unavailable.
// Expected values are closed form (not R): b-control has two rows with equal weight 1e-8 and effects 2 and 3, so the
// standard-model residual Q is 2 * 1e-8 * 0.5^2 = 5e-9 on df 1; a tree (no repeated comparison) has Q.standard = 0, df 0.
test('standard Q with a wide SE spread is computed, not reported as unavailable', () => {
  const ctx = engine();
  const wide = ctx.cnmaResults(ctx.parse('a | control | 1 | 0.0001\nb | control | 2 | 10000\nb | control | 3 | 10000\na+b | control | 4 | 10000'),
    { inactive: 'control' });
  assert.equal(wide.standardFailed, false);
  near(wide.Q_standard, 5e-9, 'Q_standard closed form'); assert.equal(wide.df_Q_standard, 1);
  near(wide.Q_diff, wide.Q - 5e-9, 'Q_diff = Q.additive - Q.standard'); assert.equal(wide.df_Q_diff, 1);
  const tree = ctx.cnmaResults(ctx.parse('a | control | 1 | 0.0001\nb | control | 2 | 10000\na+b | control | 4 | 10000'),
    { inactive: 'control' });
  assert.equal(tree.standardFailed, false);
  assert.equal(tree.Q_standard, 0); assert.equal(tree.df_Q_standard, 0); assert.equal(tree.pval_Q_standard, null);
  near(tree.Q_diff, tree.Q, 'tree: Q_diff = Q.additive'); assert.equal(tree.df_Q_diff, 1);
});

// ADVANTAGE OVER R (section 7). Evidence: prereg/r_advantage.R run with netmeta 3.7.0 (ref/r_advantage.out).
// A1: netmeta computes pval.Q.diff and pval.Q.additive as 1 - pchisq(Q, df), which is exactly 0 for strong evidence
// (R printed pval.Q.diff = 0 and pval.Q.additive = 0 here); the page reports the upper tail itself, equal to R's
// pchisq(Q, df, lower.tail = FALSE) = 2.381600164396332e-21 and 2.8625185805494346e-20.
test('advantage A1: additivity-test and additive-Q p-values do not underflow to 0 (R returns 0)', () => {
  const ctx = engine();
  const r = ctx.cnmaResults(ctx.parse(['a | control | 0 | 0.1', 'b | control | 0 | 0.1', 'a+b | control | 1.5 | 0.1',
    'a+b | control | 1.5 | 0.1'].join('\n')),
    { inactive: 'control' });
  assert.ok(r.pval_Q_diff > 0 && Math.abs(r.pval_Q_diff - 2.381600164396332e-21) / 2.381600164396332e-21 < 1e-9,
    `pval_Q_diff ${r.pval_Q_diff}`);
  assert.ok(r.pval_Q > 0 && Math.abs(r.pval_Q - 2.8625185805494346e-20) / 2.8625185805494346e-20 < 1e-9, `pval_Q ${r.pval_Q}`);
  assert.equal(ctx.fmtP(r.pval_Q_diff), '< 0.0001');
});
// A2: R silently accepts degenerate requests: netcomplex("control") and netcomparison("a+b", "b+a") return 0 with SE 0 and
// z, p NaN; netcomplex("a+a") silently equals "a"; netcomplex("dru") is silently matched to "drug". The page names the problem.
test('advantage A2: degenerate requests get a specific message instead of a silent 0/NaN or a silent match', () => {
  const ctx = engine();
  const tiny = ctx.parse(REF.cases.find(x => x.input === 'tiny').text);
  const ex = ctx.parse(REF.cases.find(x => x.input === 'example').text);
  const base = { inactive: 'control', complex: [], compare: [] };
  assert.throws(() => ctx.cnmaResults(tiny, { ...base, complex: ['control'] }), /has no active component/);
  assert.throws(() => ctx.cnmaResults(tiny, { ...base, compare: [['a+b', 'b+a']] }), /both sides have identical components/);
  assert.throws(() => ctx.cnmaResults(tiny, { ...base, complex: ['a+a'] }), /Repeated component/);
  assert.throws(() => ctx.cnmaResults(ex, { ...base, complex: ['dru'] }), /Unknown component "dru".*Components: drug, education, exercise/);
});
