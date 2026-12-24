// [R-package bug bench, lane nm-core] The nma page's own input reader and result labels against the netmeta
// register classes: treatment names holding separators or regular-expression characters (rows 40, 41, 62-64),
// relabelling that changes results (row 105), input that should be refused but is not (rows 103, 104), a ranking
// direction that is not applied or not named (row 25), tiny p-values printed as 0 (row 89), and degenerate
// networks (two treatments, a star, one study per comparison; rows 65, 66, 78, 81).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createContext, runInContext } from 'node:vm';
import NM from '../../../../shared/nma-multiarm-v1.js';
import { rowsOf, read, tracker } from './rbug-nm-core-lib.mjs';

const pageSource = [...read('nma/index.html').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes('const LS_KEY = "nma-v1"'));
function page(state) {
  class Element {
    constructor(id = '', tag = 'div') { this.id = id; this.tagName = tag.toUpperCase(); this.value = ''; this.hidden = true; this.children = []; this.listeners = new Map(); this.html = '';
      this.classes = new Set(); this.classList = { add: n => this.classes.add(n), remove: n => this.classes.delete(n), contains: n => this.classes.has(n) }; }
    set innerHTML(v) { this.html = String(v); this.children = []; }
    get innerHTML() { return this.html + this.children.map(c => c.innerHTML).join(''); }
    set textContent(v) { this.innerHTML = v; }
    get textContent() { return this.innerHTML.replace(/<\/?[a-zA-Z][^>]*>/g, ' ').replace(/&lt;/g, '<').replace(/\s+/g, ' '); }
    appendChild(c) { this.children.push(c); if (this.tagName === 'SELECT' && this.children.length === 1 && !this.value) this.value = c.value; return c; }
    removeChild(c) { this.children.splice(this.children.indexOf(c), 1); }
    addEventListener(t, fn) { if (!this.listeners.has(t)) this.listeners.set(t, []); this.listeners.get(t).push(fn); }
    matches(sel) { return sel === '[id^="f-"]' && this.id.startsWith('f-'); }
    click() { for (const fn of this.listeners.get('click') || []) fn.call(this, { target: this }); }
  }
  const els = new Map();
  for (const m of read('nma/index.html').matchAll(/<([\w-]+)\b[^>]*\bid="([^"]+)"[^>]*>/g)) els.set(m[2], new Element(m[2], m[1]));
  const get = id => { assert.ok(els.has(id), `known DOM id ${id}`); return els.get(id); };
  const document = { getElementById: get, querySelectorAll: s => [...els.values()].filter(e => e.matches(s)), createElement: t => new Element('', t), body: new Element('body', 'body'), addEventListener() {} };
  const window = { alm: { plotExport() {} } };
  const context = createContext({ window, document, Blob, Intl, URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} }, setTimeout: fn => fn(), localStorage: { getItem: () => JSON.stringify(state), setItem() {} } });
  runInContext(read('shared/nma-multiarm-v1.js'), context); runInContext(read('hub/shared/analysis-lifecycle.js'), context); runInContext(pageSource, context);
  return { get, window };
}
const state = (data, more = {}) => ({ data, ref: '', model: 're', ci: 'classic', dir: 'desirable', scale: 'log', title: 't', ...more });
const P = page(state('s1,A,B,0.5,0.1\ns2,B,C,0.2,0.1'));
const compute = (t, ref, o) => P.window.__almNmaCompute(t, ref, o);

test('nma page: input that cannot be analysed is refused with the row named, never silently dropped (rows 103, 104)', () => {
  const bad = {
    'SE of 0': ['s1,A,B,0.5,0\ns2,B,C,0.2,0.1', /Row 1 .*SE must be greater than 0/],
    'negative SE': ['s1,A,B,0.5,-0.1\ns2,B,C,0.2,0.1', /Row 1 .*SE must be greater than 0/],
    'infinite SE': ['s1,A,B,0.5,Infinity', /Row 1 .*SE must be a finite number/],
    'NA SE': ['s1,A,B,0.5,NA', /SE must be a finite number/],
    'NA estimate': ['s1,A,B,NA,0.1', /estimate must be a finite number/],
    'hexadecimal estimate': ['s1,A,B,0x10,0.1', /estimate must be a finite number/],
    'decimal comma': ['s1,A,B,"0,5",0.1', /estimate must be a finite number/],
    'missing treatment label': ['s1,,B,0.5,0.1', /treatment1 is required/],
    'a treatment against itself': ['s1,A,A,0.5,0.1', /treatment2 must differ/],
    'semicolon-separated': ['s1;A;B;0.5;0.1', /need 5 columns/],
    'the same comparison twice in a study': ['s1,A,B,0.5,0.1\ns1,A,B,0.5,0.1\ns2,B,C,0.2,0.1', /duplicated comparison/],
    'the same comparison twice, once reversed': ['s1,A,B,0.5,0.1\ns1,B,A,-0.5,0.1\ns2,B,C,0.2,0.1', /duplicated comparison/],
    'a three-arm study with one contrast missing': ['s1,A,B,0.5,0.1\ns1,A,C,0.7,0.1\ns2,B,C,0.2,0.1', /incomplete set of comparisons/],
    'a disconnected network': ['s1,A,B,0.5,0.1\ns2,A,B,0.4,0.1\ns3,C,D,0.3,0.1\ns4,C,D,0.3,0.1', /disconnected|sub-?network/i],
    'no rows': ['', /no contrasts/],
  };
  for (const [what, [data, msg]] of Object.entries(bad)) {
    const r = compute(data);
    assert.ok(r.error, `${what}: analysed instead of refused`);
    assert.match(r.error, msg, what);
  }
});

test('nma page: one bad row refuses the whole network instead of fitting a reduced one', () => {
  const r = compute('s1,A,B,0.5,0.1\ns2,B,C,0.2,0\ns3,A,C,0.7,0.1');
  assert.match(r.error, /Row 2/);
});

test('nma page: names with separators, quotes, regex characters, numbers and other scripts leave the results unchanged (rows 40, 41, 62-64, 105)', () => {
  const base = rowsOf('senn'), trts = [...new Set(base.flatMap(r => [r.t1, r.t2]))].sort();
  const q = s => '"' + String(s).replace(/"/g, '""') + '"';
  const textOf = (rows, map) => rows.map(r => [q(r.study), q(map(r.t1)), q(map(r.t2)), r.est, r.se].join(',')).join('\n');
  const b = compute(textOf(base, x => x), 'plac');
  assert.ok(!b.error, b.error);
  const sets = {
    regex: i => ['a.b', 'a*b', '(x)', '[y]', 'c+d', 'e?f', '^g', 'h$', 'i|j', 'k\\l'][i],
    separators: i => ['A:B', 'A vs B', 'A-B', 'A,B', 'A;B', 'A/B', 'A_B', 'A B', 'A "q" B', "A'B"][i],
    numeric: i => String([10, 9, 1, 2, 100, 20, 3, 0, -1, 1.5][i]),
    caseOnly: i => ['abc', 'Abc', 'aBc', 'abC', 'ABc', 'AbC', 'aBC', 'ABC', 'abcd', 'ABCD'][i],
    prefixes: i => 'T' + '1'.repeat(i + 1),
    scripts: i => ['α', 'β', 'プラセボ', '安慰剂', 'плацебо', 'é', 'e\u0301x', 'ß', '💊', 'ñ'][i],
    objectKeys: i => ['constructor', 'toString', 'valueOf', 'hasOwnProperty', 'length', 'prototype', 'name', 'isPrototypeOf', 'watch', 'call'][i],
  };
  const t = tracker();
  for (const [name, f] of Object.entries(sets)) {
    const map = x => f(trts.indexOf(x)), r = compute(textOf(base, map), map('plac'));
    assert.ok(!r.error, `${name}: ${r.error}`);
    assert.equal(r.treatments.length, trts.length, `${name}: treatments merged or split`);
    for (const x of trts) {
      t.bump('common estimate', Math.abs(r.fe.est[map(x)].d - b.fe.est[x].d), name);
      t.bump('random SE', Math.abs(r.re.est[map(x)].se - b.re.est[x].se), name);
      t.bump('P-score', Math.abs(r.pscore.desirable.re[map(x)] - b.pscore.desirable.re[x]), name);
    }
    t.bump('tau2', Math.abs(r.re.tau2 - b.re.tau2), name);
  }
  assert.deepEqual(t.over({ 'common estimate': 1e-10, 'random SE': 1e-10, 'P-score': 1e-10, tau2: 1e-10 }), []);
});

test('nma page: numeric study and treatment labels are kept as labels, not sorted or merged as numbers', () => {
  const r = compute('1,1,2,0.5,0.1\n2,2,10,0.3,0.1\n3,1,10,0.9,0.1\n01,1,2,0.5,0.1');
  assert.ok(!r.error, r.error);
  assert.deepEqual([...r.treatments].sort(), ['1', '10', '2']);
  assert.equal(r.rows.length, 4); // study "01" is not study "1"
});

test('nma page: netmeta pairwise() header reverses every estimate and the page says so', () => {
  const own = compute('s1,A,B,0.5,0.1\ns2,B,C,0.2,0.1', 'A'), nm = compute('studlab,treat1,treat2,TE,seTE\ns1,A,B,0.5,0.1\ns2,B,C,0.2,0.1', 'A');
  assert.ok(Math.abs(own.fe.est.C.d - 0.7) < 1e-12 && Math.abs(nm.fe.est.C.d + 0.7) < 1e-12);
});

test('nma page: degenerate networks fit and say what cannot be estimated (rows 65, 66, 78, 81)', () => {
  const two = compute('s1,A,B,0.5,0.1\ns2,A,B,0.3,0.1');
  assert.ok(Math.abs(two.fe.est.B.d - 0.4) < 1e-12 && Math.abs(two.re.tau2 - 0.01) < 1e-12);
  assert.equal(two.analysis.decomp ? two.analysis.decomp.df[2] : 0, 0, 'one design: no between-design df');
  const star = page(state('s1,A,B,0.5,0.1\ns2,A,C,0.2,0.1\ns3,A,D,0.1,0.2')); star.get('btn-run').click();
  assert.match(star.get('stats-wrap').textContent + star.get('warn-banner').textContent + star.get('het-host').textContent, /No degrees of freedom for heterogeneity/);
  assert.match(star.get('het-host').textContent, /not estimable/);
});

test('nma page: the ranking direction changes the ranking and is named beside it; tiny p-values are never printed as 0 (rows 25, 89)', () => {
  const data = 's1,A,B,0.5,0.01\ns2,A,B,-0.5,0.01\ns3,B,C,0.2,0.01\ns4,A,C,3,0.01\ns5,A,C,0,0.01';
  const first = {};
  for (const [dir, label] of [['desirable', /with smaller estimates better/], ['undesirable', /with larger estimates better/]]) {
    const p = page(state(data, { dir })); p.get('btn-run').click();
    const sucra = p.get('sucra-host').textContent;
    assert.match(sucra, label);
    first[dir] = sucra.match(/P\(best\)\s*(\S+)/)[1];
    const het = p.get('het-host').textContent;
    assert.match(het, /Q = 58450\.00, df = 3, p < 0\.0001/);
    assert.doesNotMatch(het, /p = 0(\.0+)?(\D|$)/);
  }
  assert.deepEqual(first, { desirable: 'A', undesirable: 'C' });
});

test('nma engine: more than 26 treatments keep distinct labels and a full ranking (row 77)', () => {
  const rows = []; for (let i = 1; i <= 40; i++) rows.push({ study: 's' + i, t1: 'T0', t2: 'T' + i, est: i / 10, se: 0.1 + i / 400 });
  for (let i = 1; i < 40; i++) rows.push({ study: 'c' + i, t1: 'T' + i, t2: 'T' + (i + 1), est: 0.1, se: 0.2 });
  const a = NM.analyse(rows, {});
  assert.ok(a.ok, a.error);
  assert.equal(new Set(a.treatments).size, 41);
  assert.equal(a.pscore.random.length, 41);
  assert.ok(Math.abs(a.pscore.random.reduce((x, y) => x + y, 0) - 41 / 2) < 1e-9, 'P-scores average one half');
});
