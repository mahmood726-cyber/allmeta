import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import { examples, limits } from './new-methods-page-fixtures.mjs';
const require = createRequire(import.meta.url);
const page = require('../../../../new-methods/tabs.js');
const root = new URL('../../../../', import.meta.url);
const text = p => readFileSync(new URL(p, root), 'utf8');
for (const tab of page.TABS) require('../../../../shared/' + tab.id + '.js');
const get = id => page.TABS.find(t => t.id === id);
const run = (id, source = get(id).example, opts) => page.compute(id, source, opts);
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} differs from ${b}`);

test('registry has exactly the five requested libraries and complete extension fields', () => {
  assert.deepEqual(page.TABS.map(t => t.id), Object.keys(examples));
  for (const t of page.TABS) {
    for (const key of ['id', 'title', 'libraryScript', 'columns', 'example', 'run', 'limits']) assert.ok(t[key], key);
    assert.equal(t.limits, limits[t.id]);
    assert.ok(existsSync(new URL('new-methods/' + t.libraryScript, root)));
    assert.equal(typeof t.run, 'function');
  }
  const worker = text('new-methods/worker.js'), ui = text('new-methods/app.js');
  for (const id of Object.keys(examples)) { assert.ok(!worker.includes("'" + id + "'")); assert.ok(!ui.includes("'" + id + "'")); }
});

for (const id of Object.keys(examples)) test(id + ': computed example matches the page RESULTS.md numbers', () => {
  const r = run(id), values = Object.fromEntries(r.rows.map(x => [x.key, x.value]));
  for (const [key, value] of Object.entries(examples[id])) near(values[key], value);
  assert.equal(r.limits, limits[id]);
  assert.ok(r.input.length > 0); assert.ok(r.method); assert.ok(r.raw);
  assert.deepEqual(run(id), r, 'the same inputs and seed reproduce every output');
});

test('cost Ratio example also equals a direct hand-weighted calculation', () => {
  const r = run('ce-meta').raw;
  near(r.cost.est, -33100 / 425, 1e-10); near(r.effectiveness.est, 11.1 / 425, 1e-12);
  assert.deepEqual(r.quadrants, { NE: 1, NW: 1, SE: 4, SW: 0 });
  assert.throws(() => run('ce-meta', 'dC,dE,N\n1,2,3\n2,3,4'), /3 studies/);
  assert.throws(() => run('ce-meta', get('ce-meta').example.replace('0.05,50', '0.05,0')), /N must/);
});

test('Poisson: single-zero person-time, double-zero disclosure, and all-zero-arm refusal', () => {
  const base = get('poisson-tte').example;
  const r = run('poisson-tte', base + '\n0,3,,,100,100\n0,0,,,,');
  assert.equal(r.raw.k, 3); assert.equal(r.rows.find(x => x.key === 'excluded').value, 1);
  assert.throws(() => run('poisson-tte', base + '\n0,3,,,,'), /p1/);
  assert.throws(() => run('poisson-tte', 'd1,d0,p1,p0\n0,4,100,100\n0,6,90,95'), /no events/);
  assert.throws(() => run('poisson-tte', 'd1,d0,b\n1,2,0\n2,3,0', { weighted: true }), /se/);
  assert.throws(() => run('poisson-tte', 'd1,d0,b\n1,2,\n2,3,0'), /finite b/);
});

test('NMA: refuse disconnected data, repeated arms, noninteger counts and low B', () => {
  const base = get('nma-design-influence').example;
  assert.throws(() => run('nma-design-influence', base + '\nXY,X,5,100\nXY,Y,9,100'), /connected/);
  assert.throws(() => run('nma-design-influence', base + '\nAP0,A,5,100'), /same treatment/);
  assert.throws(() => run('nma-design-influence', base.replace(/,\d+,2000/, ',1.5,2000')), /integer/);
  assert.throws(() => run('nma-design-influence', base, { B: 1999 }), /B≥2000/);
});

test('NMA: skipped bridges are explicit and undefined ratios become null', () => {
  const csv = 'study,trt,d,n\na,A,140,2000\na,P,200,2000\nb,B,160,2000\nb,P,200,2000\nc,A,140,2000\nc,B,160,2000\nd,B,160,2000\nd,C,400,2000';
  const r = run('nma-design-influence', csv);
  assert.ok(r.rows.some(x => x.key.endsWith('_skipped') && x.label.includes('B vs C')));
  assert.ok(r.rows.some(x => x.key.endsWith('_phi') && x.value === null));
});

test('NMA: borderline O-values are labelled, usable B is exposed, no cut-off rounding hides the boundary', () => {
  // Adapter-only fixture: exercises the reporting contract without pretending
  // these supplied values came from a real bootstrap run.
  const t = get('nma-design-influence');
  const libs = { AlmNmaDesignInfluence: {
    _buildNetwork: () => ({ dropped: [] }),
    nmaDesignInfluence: () => ({ ref: 'P', tau: 0, i2: 0, mu: [], designs: [
      { design: 'A vs P', psi: 1, mdffits: 1, phi: NaN, xi: NaN, W: 1, pWald: .3, B: 1998, O: { psi: .05, W: .046, phi: NaN, xi: NaN } }
    ] })
  } };
  const r = page.compute(t.id, t.example, { B: 2000 }, libs);
  assert.ok(r.rows.find(x => x.key.endsWith('_O_psi')).label.includes('borderline'));
  assert.ok(r.rows.find(x => x.key.endsWith('_O_W')).label.includes('borderline'));
  assert.equal(r.rows.find(x => x.key.endsWith('_O_phi')).value, null);
  assert.match(r.notes.join(' '), /1998 of 2000/);
  for (const x of [.04, .046, .05, .06]) assert.equal(page.isBorderline(x), true);
  for (const x of [.039, .061, NaN, null]) assert.equal(page.isBorderline(x), false);
});

test('fiducial: require k≥3 and positive variances; seeded median is near deterministic integration', () => {
  assert.throws(() => run('fiducial-re', 'y,v\n1,.1\n2,.2'), /3\+/);
  assert.throws(() => run('fiducial-re', 'y,v\n1,.1\n2,.2\n3,0'), /positive/);
  const t = get('fiducial-re'), data = page.parse(t.example, t);
  const exact = globalThis.AlmFiducialRE.fiducialExact(data.map(x => x.y), data.map(x => x.v));
  const r = run(t.id).raw;
  near(r.estimate, exact.estimate, .05); near(r.lo, exact.lo, .05); near(r.hi, exact.hi, .05);
  assert.equal(r.estimate, r.median);
});

test('surrogate: hand AUC, both classes required, class codes and orientation', () => {
  near(run('surrogate-roc').raw.roc.auc, 6 / 9, 1e-12);
  assert.throws(() => run('surrogate-roc', 'y,d\n1,1\n2,1\n3,1\n4,1'), /at least 2/);
  assert.throws(() => run('surrogate-roc', 'y,d\n1,0\n2,0\n3,1\n4,2'), /d must/);
  const flipped = 'y,d\n-1,0\n-2,1\n-3,0\n-4,1\n-5,0\n-6,1';
  near(run('surrogate-roc', flipped).raw.roc.auc, 1 / 3, 1e-12);
});

test('strict parser rejects blank numeric cells, ragged rows, duplicate/unknown headers and malformed CSV', () => {
  const t = get('fiducial-re');
  for (const bad of ['y,v\n1,', 'y,v\n,1', 'y,v\n1,2,3', 'y,y\n1,2', 'y,z\n1,2', 'y,v\n0x10,1', 'y,v\nNaN,1', 'y,v\n1e999,1', 'y,v\n"1,2', 'y,v\n"1"junk,2', 'y,v\n1,2\n\n3,4']) assert.throws(() => page.parse(bad, t), Error, bad);
  for (const sep of [',', ';', '\t']) assert.deepEqual(page.parse('y' + sep + 'v\r\n-.5' + sep + '1e-2\r\n', t), [{ y: -.5, v: .01 }]);
  assert.deepEqual(page.parse('d1\td0\tb\tse\tp1\tp0\n10\t20\t0\t.2\t\t', get('poisson-tte')), [{ d1: 10, d0: 20, b: 0, se: .2 }]);
});

test('quoted study labels survive parsing without markup execution or grouping drift', () => {
  const r = page.parse('study,trt,d,n\n"Made-up, ""one""",<B>,5,100', get('nma-design-influence'));
  assert.deepEqual(r, [{ study: 'Made-up, "one"', trt: '<B>', d: 5, n: 100 }]);
  assert.doesNotMatch(text('new-methods/app.js'), /\.innerHTML\s*=/);
});

test('settings reject empty, fractional and excessive draws without silently choosing defaults', () => {
  for (const B of ['', '2.5', -1, 10000001, 'Infinity']) assert.throws(() => run('ce-meta', undefined, { B }), /must|required/);
  assert.throws(() => run('fiducial-re', undefined, { seed: -1 }), /seed/);
});

test('one new hub entry resolves locally and uses an existing runtime group label', () => {
  const ctx = { window: {} }; vm.runInNewContext(text('hub/projects.js'), ctx); vm.runInNewContext(text('hub/groups.js'), ctx);
  const matches = ctx.window.HTML_APPS_PROJECTS.filter(p => p.folder === 'allmeta/new-methods');
  assert.equal(matches.length, 1); assert.equal(matches[0].draft, true);
  assert.ok(ctx.window.HUB_GROUPS.some(g => g.label === matches[0].category));
  assert.ok(existsSync(new URL(matches[0].path, root)));
});

test('local assets, shared wiring, no restricted wording, BOM, placeholders or invented deployment identity', () => {
  const html = text('new-methods/index.html');
  for (const asset of ['results-export.js', 'build-info.js', 'autosave.js', 'methods-text.js', 'methods-panel.js', 'a11y-landmarks.js']) assert.ok(html.includes(asset));
  for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) if (!m[1].startsWith('#')) {
    // Evidence notes are .md files, which the live site leaves out: they are linked on GitHub. Nothing is loaded from there.
    if (m[1] === 'https://github.com/mahmood726-cyber/allmeta/blob/main/validation/new-methods-page/RESULTS.md') { assert.ok(existsSync(new URL('validation/new-methods-page/RESULTS.md', root))); continue; }
    assert.doesNotMatch(m[1], /^https?:/); assert.ok(existsSync(new URL('new-methods/' + m[1], root)), m[1]);
  }
  for (const p of ['index.html', 'app.js', 'tabs.js', 'worker.js', 'style.css']) {
    const s = text('new-methods/' + p);
    assert.notEqual(s.charCodeAt(0), 0xfeff); assert.doesNotMatch(s, /better than R|\bvalidated\b|no R equivalent|\{\{[\w.]+\}\}/i);
  }
  assert.match(html, /compared with stored values and basic checks only/);
});

test('future registry entries can declare continuous settings without renderer changes', () => {
  const tab = { settings: [{ id: 'w', label: 'Weight', type: 'number', value: .5, min: 0, max: 1, integer: false }] };
  assert.deepEqual(page.options(tab, { w: '.25' }), { w: .25 });
  assert.deepEqual(page.options(tab), { w: .5 });
  for (const w of ['', 'NaN', '-.01', '1.01']) assert.throws(() => page.options(tab, { w }));
});

test('NMA: a zero cell is reported with the correction used; readable influence labels', () => {
  const plain = run('nma-design-influence'), zero = run('nma-design-influence', get('nma-design-influence').example.replace(/^AP0,A,\d+/m, 'AP0,A,0'));
  assert.doesNotMatch(plain.notes.join(' '), /0\.5 was added/);
  assert.match(zero.notes.join(' '), /0\.5 was added .* in: AP0\./);
  assert.ok(plain.rows.some(r => r.label === 'B vs C: Wald p-value'));
});
test('evidence link works on the live site, which leaves .md files out', () => {
  assert.doesNotMatch(text('new-methods/index.html'), /href="\.\.\/[^"]*\.md"/);
});
