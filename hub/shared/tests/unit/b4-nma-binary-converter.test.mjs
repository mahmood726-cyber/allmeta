// [B4] nma: binary arm data -> contrasts (shared/ma-comparisons-v1.js toContrastsDetailed with
// { convention: 'pairwise' }, which the nma page's extraction import uses) must follow netmeta's pairwise()
// defaults: incr = 0.5 added to every arm of a study with a zero cell (method.incr = "only0"), allstudies = FALSE
// (OR: a study with no events or only events in every arm is left out; RR: no events in every arm), and for RR the
// increment is added to the events and ONCE to n (meta::metabin RR.Cochrane = FALSE).
// R evidence: hub/shared/tests/r/nma-edge-parity-reference.json (netmeta 3.7.0 / meta 8.5.0, pairwise rows for
// rr_single_zero, rr_multiarm_zero, or_double_zero, rr_double_zero), replayed in nma-edge-parity.test.mjs; RR with
// only events: nma-meta-reg/tests/parity-features.test.cjs F4 (pairwise(sm = "RR") values). The default conversion
// (no convention) is unchanged: other apps pin it against metafor::escalc (e.g. the nma-inconsistency bus corpus).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import M from '../../../../shared/ma-comparisons-v1.js';
import NM from '../../../../shared/nma-multiarm-v1.js';

const close = (a, b, msg) => assert.ok(Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(b)), `${msg}: ${a} vs ${b}`);
const env = (measure, studies) => M.buildEnvelope(studies.map(([id, arms]) => ({ id, arms: arms.map(([treatment, events, n]) => ({ treatment, events, n })) })), measure);
const P = { convention: 'pairwise' };
const oracle = JSON.parse(readFileSync(new URL('../r/nma-edge-parity-reference.json', import.meta.url), 'utf8'));

test('RR with a zero cell: n + incr in the denominators (pairwise default), not n + 2 incr', () => {
  const out = M.toContrastsDetailed(env('RR', [['S1', [['A', 0, 40], ['B', 9, 45]]]]), P);
  assert.equal(out.rows.length, 1);
  close(out.rows[0].te, Math.log((0.5 / 40.5) / (9.5 / 45.5)), 'te');
  close(out.rows[0].se, Math.sqrt(1 / 0.5 - 1 / 40.5 + 1 / 9.5 - 1 / 45.5), 'se');
  const R = oracle.cases.find(c => c.id === 'rr_single_zero').rows.find(r => r.study === 'S1');
  close(out.rows[0].te, R.est, 'netmeta pairwise TE'); // fixture est = TE of A vs B (orientation in provenance)
  close(out.rows[0].se, R.se, 'netmeta pairwise seTE');
});

test('control: the default conversion is unchanged (escalc / RevMan, n + 2 incr, double zeros kept)', () => {
  const out = M.toContrasts(env('RR', [['S1', [['A', 0, 40], ['B', 9, 45]]]]));
  close(out[0].te, Math.log((0.5 / 41) / (9.5 / 46)), 'te');
  close(out[0].se, Math.sqrt(1 / 0.5 - 1 / 41 + 1 / 9.5 - 1 / 46), 'se');
});

test('RR multi-arm study with one zero arm: every pair gets the study increment, n + incr', () => {
  const out = M.toContrasts(env('RR', [['Z3', [['A', 0, 30], ['B', 4, 40], ['C', 9, 50]]]]), P);
  assert.equal(out.length, 3);
  const bc = out.find(r => r.treatment1 === 'B' && r.treatment2 === 'C');
  close(bc.te, Math.log((4.5 / 40.5) / (9.5 / 50.5)), 'B vs C te');
  close(bc.se, Math.sqrt(1 / 4.5 - 1 / 40.5 + 1 / 9.5 - 1 / 50.5), 'B vs C se');
});

for (const measure of ['OR', 'RR']) {
  test(`${measure} double-zero study is left out and named, as pairwise(allstudies = FALSE)`, () => {
    const e = env(measure, [['S1', [['A', 0, 40], ['B', 0, 45]]], ['S2', [['A', 8, 55], ['B', 3, 50]]]]);
    assert.deepEqual(M.toContrasts(e).map(r => r.study), ['S1', 'S2'], 'control: the default conversion keeps it');
    const out = M.toContrastsDetailed(e, P);
    assert.deepEqual(out.rows.map(r => r.study), ['S2']);
    assert.deepEqual(out.omissions, [], 'not an input error: the import must not be refused');
    assert.equal(out.excluded.length, 1);
    assert.equal(out.excluded[0].study, 'S1');
    assert.match(out.excluded[0].reason, /no events/i);
  });
  test(`${measure} double-zero study is kept with allstudies: true (opt-in)`, () => {
    const out = M.toContrastsDetailed(env(measure, [['S1', [['A', 0, 40], ['B', 0, 45]]]]), { convention: 'pairwise', allstudies: true });
    assert.equal(out.rows.length, 1);
    assert.deepEqual(out.excluded, []);
    const want = measure === 'OR'
      ? [Math.log((0.5 * 45.5) / (0.5 * 40.5)), Math.sqrt(1 / 0.5 + 1 / 40.5 + 1 / 0.5 + 1 / 45.5)]
      : [Math.log((0.5 / 40.5) / (0.5 / 45.5)), Math.sqrt(1 / 0.5 - 1 / 40.5 + 1 / 0.5 - 1 / 45.5)];
    close(out.rows[0].te, want[0], 'te');
    close(out.rows[0].se, want[1], 'se');
  });
}

test('OR study with every participant an event in both arms is left out (metabin allstudies = FALSE)', () => {
  const out = M.toContrastsDetailed(env('OR', [['All', [['A', 40, 40], ['B', 45, 45]]], ['S2', [['A', 8, 55], ['B', 3, 50]]]]), P);
  assert.deepEqual(out.rows.map(r => r.study), ['S2']);
  assert.deepEqual(out.excluded.map(x => x.study), ['All']);
});

test('RR study with all events in both arms is kept: TE 0, events not incremented in the variance (metabin)', () => {
  // R: pairwise(sm = "RR") keeps it with TE = 0 and seTE = sqrt(1/6 - 1/6.5 + 1/6 - 1/6.5) = 0.160128153805087
  // (evidence already in the repo: nma-meta-reg/tests/parity-features.test.cjs, F4, same arms).
  const arms = [['39', [['F', 6, 6], ['S', 6, 6], ['P', 6, 6]]], ['t2', [['F', 6, 6], ['P', 6, 6]]], ['t3', [['S', 3, 20], ['P', 1, 21]]]];
  const out = M.toContrastsDetailed(env('RR', arms), P);
  assert.deepEqual(out.excluded, []);
  const g = (s, a, b) => out.rows.find(r => r.study === s && r.treatment1 === a && r.treatment2 === b);
  close(g('39', 'F', 'P').te, 0, '39 F vs P te');
  close(g('39', 'F', 'P').se, 0.160128153805087, '39 F vs P se (R)');
  close(g('t2', 'F', 'P').se, 0.160128153805087, 't2 F vs P se (R)');
  close(g('t3', 'S', 'P').te, 1.14740245283754, 't3 S vs P te (R)');
  close(g('t3', 'S', 'P').se, 1.111626864426317, 't3 S vs P se (R)');
  // OR: the same two all-event studies are left out (metabin allstudies = FALSE).
  assert.deepEqual(M.toContrastsDetailed(env('OR', arms), P).excluded.map(x => x.study), ['39', 't2']);
});

test('multi-arm study with no events in any arm is left out whole', () => {
  const out = M.toContrastsDetailed(env('OR', [['Z', [['A', 0, 30], ['B', 0, 40], ['C', 0, 50]]], ['S2', [['A', 8, 55], ['B', 3, 50]]]]), P);
  assert.deepEqual(out.rows.map(r => r.study), ['S2']);
  assert.deepEqual(out.excluded.map(x => x.study), ['Z']);
});

test('control: a multi-arm study with events in some arm keeps all its contrasts (study-level increment)', () => {
  const out = M.toContrastsDetailed(env('OR', [['Z', [['A', 0, 30], ['B', 0, 40], ['C', 5, 50]]]]), P);
  assert.equal(out.rows.length, 3);
  assert.deepEqual(out.excluded, []);
  const ab = out.rows.find(r => r.treatment1 === 'A' && r.treatment2 === 'B');
  close(ab.te, Math.log((0.5 * 40.5) / (0.5 * 30.5)), 'A vs B te');
});

test('control: studies without zero cells convert identically under both conventions', () => {
  const e = env('RR', [['S1', [['A', 4, 40], ['B', 9, 45]]]]);
  const out = M.toContrasts(e, P);
  close(out[0].te, Math.log((4 / 40) / (9 / 45)), 'te');
  assert.deepEqual(M.toContrasts(e), out);
});

// nma page: importing a bus with a double-zero study must not be refused, must analyse the other studies and must
// tell the user which study was left out (visible in the imported data box as a comment line).
const html = readFileSync(new URL('../../../../nma/index.html', import.meta.url), 'utf8');
const pageScript = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes('function busContrastsText()'));
function page(envelope) {
  function element(tag = 'div') {
    const listeners = {}, classes = new Set();
    return { tagName: tag.toUpperCase(), value: '', innerHTML: '', textContent: '', hidden: false,
      classList: { add: s => classes.add(s), remove: s => classes.delete(s) }, appendChild() {},
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); }, click() { for (const fn of listeners.click || []) fn(); } };
  }
  const nodes = new Map([...html.matchAll(/<(\w+)\b[^>]*\bid="([^"]+)"[^>]*>/g)]
    .map(m => { const el = element(m[1]); el.hidden = /\bhidden\b/.test(m[0]); return [m[2], el]; }));
  const el = id => nodes.get(id);
  for (const [id, value] of Object.entries({ 'f-model': 'fe', 'f-ci': 'classic', 'f-dir': 'desirable', 'f-scale': 'log', 'f-example': 'generic' })) el(id).value = value;
  const storage = new Map([[M.KEY, JSON.stringify(envelope)]]);
  const alerts = [], analyses = [];
  const context = vm.createContext({
    document: { getElementById: el, createElement: element },
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
    alert: s => alerts.push(s), confirm: () => true,
    window: {
      MaComparisons: { ...M, read: () => JSON.parse(storage.get(M.KEY) || 'null') },
      AlmNmaMultiarm: { ...NM, analyse(rows, opts) { analyses.push(rows); return NM.analyse(rows, opts); } },
      alm: { analysisLifecycle: fn => fn, plotExport() {} },
    },
  });
  vm.runInContext(pageScript, context, { filename: 'nma/index.html' });
  return { el, alerts, analyses, load: () => el('btn-bus').click() };
}

test('nma page: a double-zero study on the bus is left out with a visible note; the rest is analysed', () => {
  const e = env('OR', [['S1', [['A', 0, 40], ['B', 0, 45]]], ['S2', [['A', 8, 55], ['B', 3, 50]]], ['S3', [['A', 5, 48], ['C', 10, 52]]]]);
  for (const viaButton of [false, true]) {
    const p = page(e);
    if (viaButton) p.load();
    assert.ok(p.el('bus-import-error').hidden, 'import is not refused');
    assert.match(p.el('f-data').value, /^#.*S1.*no events/im, 'the data box names the left-out study');
    const used = p.analyses.at(-1);
    assert.deepEqual([...new Set(used.map(r => r.study))].sort(), ['S2', 'S3']);
  }
});

// Review round (agy): when EVERY study on the bus is left out (all double-zero), the converter returns no rows and the
// page fell through to the demo network, analysing example data as if it were the user's. netmeta::pairwise on such
// data leaves nothing to analyse; netmeta() stops (webR R 4.5.1, netmeta 3.4: "Missing data for estimates ... in all
// studies. No network meta-analysis possible."). The page now says so instead of loading the demo.
test('nma page: a bus whose every study is left out is reported and nothing is analysed (no demo fallback)', () => {
  const e = env('OR', [['S1', [['A', 0, 40], ['B', 0, 45]]], ['S2', [['A', 0, 30], ['C', 0, 35]]]]);
  for (const viaButton of [false, true]) {
    const p = page(e);
    const before = p.analyses.length;
    if (viaButton) p.load();
    assert.equal(p.el('bus-import-error').hidden, false, 'a notice is shown' + (viaButton ? ' (button)' : ' (start-up)'));
    assert.match(p.el('bus-import-error').textContent, /S1.*S2|left out/is);
    assert.doesNotMatch(p.el('f-data').value, /placebo/i, 'the demo network is not loaded');
    assert.doesNotMatch(p.el('f-title').value, /Example/i, 'the demo title is not set');
    if (!viaButton) assert.equal(p.analyses.length, 0, 'nothing is analysed at start-up');
    else assert.equal(p.analyses.length, before, 'the button does not analyse anything');
    assert.deepEqual(p.alerts, [], 'no blocking alert');
  }
});

// agy review of #850 @420300ad: a bus the converter cannot read at all (a measure it does not derive, RD or HR, or
// studies with fewer than two arms) gives no rows and names no left-out study. Main treats that as "nothing on the
// bus": the demo network loads at start-up and the button says there are no arm-level contrasts. The "every study
// was left out" notice is only for studies the converter did leave out and can name.
for (const measure of ['RD', 'HR']) {
  test(`nma page: a ${measure} bus (not derivable here) falls back as on main: demo at start-up, the usual alert on the button`, () => {
    const e = env(measure, [['S1', [['A', 5, 50], ['B', 10, 50]]], ['S2', [['A', 8, 55], ['C', 3, 50]]]]);
    const start = page(e);
    assert.ok(start.el('bus-import-error').hidden, 'no refusal notice at start-up');
    assert.match(start.el('f-data').value, /placebo/i, 'the demo network is loaded');
    assert.match(start.el('f-title').value, /Example/i);
    assert.ok(start.analyses.length > 0, 'the demo is analysed');
    start.load();
    assert.equal(start.alerts.length, 1, 'the button reports that the bus has no arm-level contrasts');
    assert.match(start.alerts[0], /No arm-level contrasts/);
    assert.ok(start.el('bus-import-error').hidden, 'and shows no empty "left out" notice');
  });
}
