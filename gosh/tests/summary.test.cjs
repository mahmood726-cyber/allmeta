// gosh/summary.js: full subset summary (as metafor print.gosh.rma) and res/incl downloads.
// Independent oracle: brute-force formulas written here, not imported from the page.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.join(__dirname, '..');

function node(id) {
  const n = { id, style: {}, textContent: '', innerHTML: '', hidden: false, disabled: false, dataset: {}, children: [], listeners: {},
    append(...c) { this.children.push(...c); }, replaceChildren(...c) { this.children = c; },
    addEventListener(e, f) { (this.listeners[e] = this.listeners[e] || []).push(f); }, click() {}, remove() {} };
  n.tHead = { replaceChildren(...c) { n.head = c; } };
  n.tBodies = [{ children: [], append(c) { this.children.push(c); }, replaceChildren() { this.children = []; } }];
  return n;
}
function load(capture, extra) {
  const nodes = {}, get = id => (nodes[id] = nodes[id] || node(id));
  const window = { alm: { urlState: Object.assign(Object.create(null), { read: () => null, write: () => true, isSuspended: () => false, withoutWrites: fn => { fn(); return Promise.resolve(); } }) },
    __almGoshValidationSnapshot: () => ({}), __almGoshValidationRestore: () => {},
    __almGoshValidationRun: () => capture };
  const context = { window, document: { getElementById: get, createElement: t => node(t), body: node('body') }, setTimeout, ...(extra || {}) };
  get('alm-summary');
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'summary.js'), 'utf8'), context, { filename: 'summary.js' });
  return { S: window.AlmGoshSummary, nodes, get, window };
}
// Brute-force subset fit (independent of the page): FE / DL.
function fit(sub, model) {
  const w = sub.map(s => 1 / s.se ** 2), sw = w.reduce((a, b) => a + b, 0);
  const mfe = sub.reduce((a, s, i) => a + w[i] * s.te, 0) / sw;
  const Q = sub.reduce((a, s, i) => a + w[i] * (s.te - mfe) ** 2, 0), df = sub.length - 1;
  if (df === 0) return { mu: mfe, Q: 0, I2: 0, tau2: 0, k: 1 };
  const I2 = Q > df ? 100 * (Q - df) / Q : 0;
  if (model === 'FE') return { mu: mfe, Q, I2, k: sub.length };
  const c = sw - w.reduce((a, b) => a + b * b, 0) / sw, tau2 = Math.max(0, (Q - df) / c);
  const wr = sub.map(s => 1 / (s.se ** 2 + tau2)), swr = wr.reduce((a, b) => a + b, 0);
  return { mu: sub.reduce((a, s, i) => a + wr[i] * s.te, 0) / swr, Q, I2, tau2, k: sub.length };
}
function captured(studies, model) {
  const k = studies.length, points = [];
  for (let m = 1; m < 2 ** k; m++) {
    const members = []; for (let i = 0; i < k; i++) if (m & (1 << i)) members.push(i + 1);
    points.push(Object.assign({ members }, fit(members.map(i => studies[i - 1]), model)));
  }
  return { summary: { k, model, sampled: false, studies: studies.map((s, i) => ({ label: 'S' + (i + 1), te: s.te, se: s.se })) }, points };
}
const HOMO = [{ te: 0.20, se: 0.20 }, { te: 0.21, se: 0.25 }, { te: 0.19, se: 0.30 }, { te: 0.205, se: 0.22 }];
const HET = [{ te: -0.4, se: 0.1 }, { te: 0.3, se: 0.15 }, { te: 0.9, se: 0.12 }, { te: 0.1, se: 0.3 }, { te: 0.5, se: 0.2 }];
function q7(a, p) { const s = [...a].sort((x, y) => x - y), h = (s.length - 1) * p, l = Math.floor(h); return l + 1 >= s.length ? s[s.length - 1] : s[l] + (h - l) * (s[l + 1] - s[l]); }
const close = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b)) <= 1e-12;

test('page wires the summary panel and script after the existing panels', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /<section id="alm-summary"><\/section>/);
  assert.match(html, /<script src="summary\.js"><\/script>/);
});
test('replay template skip covers the new region (its own exact checks live in the lane comparison)', () => {
  const a = fs.readFileSync(path.join(ROOT, 'validate/adapter.js'), 'utf8');
  assert.match(a, /const TEXT_SKIP='#alm-plus,#alm-exact,#alm-validate,#alm-summary,/);
  assert.match(a, /closest\('#alm-validate,#plot,#alm-plus,#alm-exact,#alm-summary'\)/);
});
for (const [name, studies] of [['homogeneous', HOMO], ['heterogeneous', HET]]) for (const model of ['FE', 'DL']) {
  test(`${name} ${model}: six statistics of every res column match brute force`, () => {
    const { S } = load(captured(studies, model)), s = S.derive(captured(studies, model));
    assert.equal(s.n, 2 ** studies.length - 1);
    const keys = [...s.table.map(r => r.key)];
    assert.deepEqual(keys, model === 'DL' ? ['k', 'QE', 'I2', 'H2', 'tau2', 'tau', 'estimate'] : ['k', 'QE', 'I2', 'H2', 'estimate']);
    const subs = captured(studies, model).points;
    const col = {
      k: subs.map(p => p.k), QE: subs.map(p => p.Q), I2: subs.map(p => p.I2), estimate: subs.map(p => p.mu),
      H2: subs.map(p => p.k === 1 ? 1 : p.Q / (p.k - 1)),
      tau2: subs.map(p => p.tau2 || 0), tau: subs.map(p => Math.sqrt(p.tau2 || 0)) };
    for (const r of s.table) {
      const v = col[r.key];
      const want = { mean: v.reduce((a, b) => a + b, 0) / v.length, min: Math.min(...v), q1: q7(v, .25), median: q7(v, .5), q3: q7(v, .75), max: Math.max(...v) };
      for (const q of S.STATS) assert.ok(close(r.stats[q], want[q]), `${r.key} ${q}: ${r.stats[q]} vs ${want[q]}`);
    }
  });
}
test('H2 is QE/(k-1) for FE and DL alike, not truncated at 1 (metafor gosh res, verified on 31,865 DL subsets with Q < df)', () => {
  const dl = load(null).S.derive(captured(HOMO, 'DL')), fe = load(null).S.derive(captured(HOMO, 'FE'));
  assert.ok(dl.table.find(r => r.key === 'H2').stats.min < 1);
  assert.equal(dl.table.find(r => r.key === 'H2').stats.min, fe.table.find(r => r.key === 'H2').stats.min);
});
test('rows follow metafor order: stable sort by k of the expand.grid order; singletons have H2 1, I2 0', () => {
  const { S } = load(null), s = S.derive(captured(HET, 'DL'));
  const ks = s.rows.map(r => r.k); assert.deepEqual(ks, [...ks].sort((a, b) => a - b));
  assert.deepEqual(s.rows.slice(0, 5).map(r => r.members), [[1], [2], [3], [4], [5]]);
  assert.deepEqual(s.rows.slice(5, 8).map(r => r.members), [[1, 2], [1, 3], [2, 3]]);
  for (const r of s.rows.slice(0, 5)) { assert.equal(r.H2, 1); assert.equal(r.I2, 0); assert.equal(r.QE, 0); assert.equal(r.tau2, 0); }
});
test('CSV downloads: exact headers, one line per subset, TRUE/FALSE memberships, round-trip numbers', () => {
  const { S } = load(null), s = S.derive(captured(HET, 'FE'));
  const res = S.csvRes(s).trimEnd().split('\n'), incl = S.csvIncl(s).trimEnd().split('\n');
  assert.equal(res[0], 'row,k,QE,I2,H2,tau2,tau,estimate'); assert.equal(incl[0], 'row,1,2,3,4,5');
  assert.equal(res.length, 32); assert.equal(incl.length, 32);
  assert.equal(incl[6], '6,TRUE,TRUE,FALSE,FALSE,FALSE');
  const r6 = res[6].split(','); assert.equal(Number(r6[1]), 2); assert.equal(Number(r6[7]), s.rows[5].estimate);
});
test('invalid captures are refused, never summarised', () => {
  const { S } = load(null);
  assert.throws(() => S.derive({ summary: null, points: [] }));
  const bad = captured(HET, 'FE'); bad.points.pop(); assert.throws(() => S.derive(bad), /coverage/);
  const dup = captured(HET, 'FE'); dup.points[6].members = [1, 1]; assert.throws(() => S.derive(dup), /membership/);
  const nan = captured(HET, 'FE'); nan.points[3].mu = NaN; assert.throws(() => S.derive(nan), /Non-finite/);
});
test('refresh renders a 4-decimal table and enables downloads; an input change clears it (no stale export)', () => {
  const h = load(captured(HET, 'DL'));
  h.get('src').value = 'x'; h.get('model').value = 'DL'; h.get('n-sample').value = '5000';
  assert.ok(h.S.refresh());
  assert.equal(h.get('sum-table').hidden, false); assert.equal(h.get('sum-dl-res').disabled, false);
  const rows = h.get('sum-table').tBodies[0].children; assert.equal(rows.length, 7);
  const cell = rows[1].children[1]; assert.equal(cell.textContent, Number(cell.dataset.value).toFixed(4));
  assert.match(h.get('sum-fits').textContent, /^Model fits attempted: 31 /);
  h.get('src').listeners.input[0]();
  assert.equal(h.S.state, null); assert.equal(h.get('sum-dl-res').disabled, true); assert.equal(h.get('sum-table').hidden, true);
});
test('a programmatic input change (CSV import, bus, undo: no input event) refuses the stale download', () => {
  const h = load(captured(HET, 'DL'));
  h.get('src').value = 'a'; h.get('model').value = 'DL'; h.get('n-sample').value = '5000';
  assert.ok(h.S.refresh());
  h.get('src').value = 'b'; // assigned by code, no event
  let downloads = 0; h.get('body').appendChild = () => { downloads++; };
  h.get('sum-dl-res').listeners.click[0]();
  assert.equal(downloads, 0); assert.equal(h.S.state, null); assert.match(h.get('sum-status').textContent, /Inputs changed/);
});
test('capture restores the analysis lifecycle notices it would otherwise overwrite', () => {
  const h = load(captured(HET, 'FE'));
  h.get('src').value = 'a'; h.get('model').value = 'FE'; h.get('n-sample').value = '5000';
  h.get('analysis-status').hidden = true; h.get('analysis-stale').hidden = false;
  h.window.__almGoshValidationRun = () => { h.get('analysis-status').hidden = false; h.get('analysis-stale').hidden = true; return captured(HET, 'FE'); };
  assert.ok(h.S.refresh());
  assert.equal(h.get('analysis-status').hidden, true); assert.equal(h.get('analysis-stale').hidden, false);
});

// ---- Batch-1 review P2 fixes (lane p13v, 28 Nov 2026) ----
function sampledCapture(k, n, model) {
  const studies = Array.from({ length: k }, (_, i) => ({ te: Math.sin(i + 1) / 2, se: 0.1 + (i % 5) / 20 }));
  const points = [];
  for (let d = 0; d < n; d++) {
    const members = []; for (let i = 1; i <= k; i++) if ((i * 7 + d * 13) % 3 === 0 || i === 1 + (d % k)) members.push(i);
    if (members.length < 2) members.push(members[0] === 1 ? 2 : 1);
    members.sort((a, b) => a - b);
    points.push(Object.assign({ members }, fit(members.map(i => studies[i - 1]), model)));
  }
  return { summary: { k, model, sampled: true, studies: studies.map((s, i) => ({ label: 'S' + (i + 1), te: s.te, se: s.se })) }, points };
}
const TIE = [{ te: 0.03125, se: 1 }, { te: 0.5, se: 1 }, { te: 0.25, se: 1 }];
test('P2 rounding: exact decimal ties print as R formatC(format="f", digits=4) does (this R build: exact value cut at 19 decimals, then half-to-even)', () => {
  const h = load(captured(TIE, 'FE'));
  h.get('src').value = 'x'; h.get('model').value = 'FE'; h.get('n-sample').value = '5000';
  assert.ok(h.S.refresh());
  const est = h.get('sum-table').tBodies[0].children.find(r => r.dataset.row === 'estimate');
  const min = est.children.find(c => c.dataset.stat === 'min');
  assert.equal(Number(min.dataset.value), 0.03125);
  assert.equal(min.textContent, '0.0312'); // R 4.6.0 / metafor 5.2.1 print(gosh(...)) shows 0.0312; toFixed gives 0.0313
  const F = h.S.formatFixed;
  // R 4.6.0 formatC(c(0.03125,-0.03125,0.00015,0.00025,1.00005,-0,0.5,2.5e-5), format="f", digits=4), p13v-work/r/ties.out:
  // 0.0312 -0.0312 0.0001 0.0002 1.0001 -0.0000 0.5000 0.0000. Note 0.00025 (binary value just above the tie) prints 0.0002:
  // this R build rounds the double product x*10^4 half-to-even, not the exact binary value.
  assert.deepEqual([0.03125, -0.03125, 0.00015, 0.00025, 1.00005, -0, 0.5, 2.5e-5].map(v => F(v, 4)),
    ['0.0312', '-0.0312', '0.0001', '0.0002', '1.0001', '-0.0000', '0.5000', '0.0000']);
  // R 4.6.0 formatC battery (p13v-work/r/fmt.json, 12,018 values x digits): 72.65355 -> 72.6535, 5.81715 -> 5.8171,
  // 23.476050000000001 -> 23.4761, 0.00005 -> 0.0000, -0.00005 -> -0.0000 (a double-product rule fails the first three).
  assert.deepEqual([72.65355, 5.81715, 23.476050000000001, 0.00005, -0.00005].map(v => F(v, 4)), ['72.6535', '5.8171', '23.4761', '0.0000', '-0.0000']);
});
test('P2 text: the sampled-mode note says which panel (if any) enumerates every subset, and what it reports', () => {
  for (const [k, re, notRe] of [[20, /16 to 30 studies/, /no panel/], [40, /more than 30 studies, no panel/, /summarises every subset/]]) {
    const h = load(sampledCapture(k, 12, 'DL'));
    h.get('src').value = 'x'; h.get('model').value = 'DL'; h.get('n-sample').value = '12';
    assert.ok(h.S.refresh());
    const t = h.get('sum-status').textContent;
    assert.match(t, re, t); assert.doesNotMatch(t, notRe, t);
    assert.doesNotMatch(t, /the exact-enumeration panel summarises every subset/);
  }
});
test('P2 stale: a programmatic src.value change with no event and no run marks the table stale without a click', () => {
  let tick = null;
  const h = load(captured(HET, 'DL'), { setInterval: f => { tick = f; return 1; } });
  h.get('src').value = 'a'; h.get('model').value = 'DL'; h.get('n-sample').value = '5000';
  assert.ok(h.S.refresh());
  assert.equal(typeof tick, 'function', 'a periodic input check is installed');
  tick(); assert.equal(h.get('sum-table').hidden, false, 'unchanged inputs keep the table');
  h.get('src').value = 'b'; // CSV import / bus / undo: no event
  tick();
  assert.equal(h.get('sum-table').hidden, true); assert.equal(h.get('sum-dl-res').disabled, true);
  assert.match(h.get('sum-status').textContent, /Inputs changed/);
  assert.equal(h.S.state, null, 'the state getter never hands out a stale summary');
});
test('P2 size: each download button states the exact CSV size before anything is generated', () => {
  const h = load(captured(HET, 'FE'));
  h.get('src').value = 'x'; h.get('model').value = 'FE'; h.get('n-sample').value = '5000';
  assert.ok(h.S.refresh());
  const s = h.S.state;
  for (const [id, text] of [['sum-dl-res', h.S.csvRes(s)], ['sum-dl-incl', h.S.csvIncl(s)]]) {
    assert.equal(Number(h.get(id).dataset.bytes), Buffer.byteLength(text, 'utf8'), id);
    assert.match(h.get(id).textContent, /\(CSV, [\d.,]+ (bytes|kB|MB)\)$/, id);
  }
  const big = load(sampledCapture(100, 3, 'FE')); big.get('src').value = 'x'; big.get('model').value = 'FE'; big.get('n-sample').value = '3';
  assert.ok(big.S.refresh());
  assert.equal(Number(big.get('sum-dl-incl').dataset.bytes), Buffer.byteLength(big.S.csvIncl(big.S.state), 'utf8'));
  assert.equal(big.S.csvBytes(big.S.state, 'incl'), Buffer.byteLength(big.S.csvIncl(big.S.state), 'utf8'));
});
test('batch 2 hook: capture() and inputsKey() give the derived subsets with the parsed yi/sei, without rendering', () => {
  const h = load(captured(HET, 'DL'));
  h.get('src').value = 'x'; h.get('model').value = 'DL'; h.get('n-sample').value = '5000';
  const s = h.S.capture();
  assert.equal(s.n, 31); assert.equal(s.key, h.S.inputsKey());
  assert.deepEqual(JSON.parse(JSON.stringify(s.studies)), HET.map(t => ({ yi: t.te, sei: t.se }))); // cross-realm
  assert.equal(h.S.state, null, 'capture does not render or set the summary state');
});
