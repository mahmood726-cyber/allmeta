// The estimate of a CINeMA row belongs to the pair and the direction it was read for. Editing the label afterwards left the
// number as it was: "A vs B" read as -0.5 still showed and exported -0.5 under "B vs A".
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { loadPage } from './helpers/page-vm.mjs';

const SHARED = ['shared/nma-multiarm-v1.js', 'nma/displays-panel.js', 'nma/example-datasets.js', 'cinema/cinema-data.js'];
const page = () => loadPage('cinema/index.html', { shared: SHARED, pick: (s) => /DEFAULT_ROWS/.test(s), globals: { MutationObserver: class { observe() {} disconnect() {} } } });
const run = (p, js) => vm.runInContext(js, p.ctx);
const J = (p, js) => JSON.parse(run(p, 'JSON.stringify(' + js + ')') ?? 'null');
// B minus A = +0.5 in three studies with SE 0.1: "A vs B" is the first treatment minus the second, as in netmeta: -0.5
// (-0.5 -/+ 1.959964 * 0.1 / sqrt(3)).
const TEXT = 'S1,A,B,0.5,0.1\\nS2,A,B,0.5,0.1\\nS3,A,B,0.5,0.1';
const HALF = 1.959963984540054 * 0.1 / Math.sqrt(3);
const read = (p, text = TEXT, delta = 0.2) => assert.equal(J(p, `assessFromData("${text}", { model: "random", delta: ${delta} })`).ok, true);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);
const rename = (p, i, label) => run(p, `ROWS[${i}].comparison = ${JSON.stringify(label)}; followLabel(ROWS[${i}])`);

test('the same pair the other way round turns the estimate, the interval and the quoted numbers round', () => {
  const p = page(); read(p);
  near(J(p, 'ROWS[0].estimate').est, -0.5);
  const levels = J(p, 'DOMAINS.map(d => ROWS[0][d])');
  assert.equal(rename(p, 0, 'B vs A'), 'reversed');
  const e = J(p, 'ROWS[0].estimate');
  near(e.est, 0.5); near(e.lower, 0.5 - HALF); near(e.upper, 0.5 + HALF);
  assert.match(run(p, 'ROWS[0].auto.imprecision.text'), /95% CI 0\.387 to 0\.613/);
  assert.deepEqual(J(p, 'DOMAINS.map(d => ROWS[0][d])'), levels);
  assert.equal(rename(p, 0, 'A vs B'), 'reversed');
  near(J(p, 'ROWS[0].estimate').est, -0.5);
});

test('reading the network again keeps the direction the reviewer chose', () => {
  const p = page(); read(p);
  rename(p, 0, 'B vs A'); read(p);
  assert.equal(run(p, 'ROWS[0].comparison'), 'B vs A');
  near(J(p, 'ROWS[0].estimate').est, 0.5);
});

test('a label that names something else clears what was read, and keeps what the reviewer wrote', () => {
  const p = page(); read(p);
  run(p, 'ROWS[0].reporting = "suspected"; ROWS[0].rationale = { reporting: "two trials unpublished" }');
  assert.equal(rename(p, 0, 'A vs C'), 'cleared');
  const r = J(p, 'ROWS[0]');
  assert.equal(r.estimate, undefined); assert.equal(r.auto, undefined); assert.equal(r.imprecision, 'unclear');
  assert.equal(r.reporting, 'suspected');
});

test('the levels are the same in both directions, with direct and indirect evidence too', () => {
  const p = page();
  read(p, 'S1,A,B,0.5,0.1\\nS2,B,C,0.1,0.1\\nS3,A,C,0.1,0.1\\nS4,A,C,0.3,0.2', 0.15);
  const out = J(p, `ROWS.map(r => { const c = r.read.c, v = AlmCinemaData.reversed(c, r.read.res), back = AlmCinemaData.reversed(v, r.read.res);
    return { a: DOMAINS.map(d => c.domains[d].level || null), b: DOMAINS.map(d => v.domains[d].level || null), same: JSON.stringify(back) === JSON.stringify(c) }; })`);
  assert.equal(out.length, 3);
  for (const o of out) { assert.deepEqual(o.a, o.b); assert.ok(o.same); }
});

test('two pairs with one text do not swap the reviewer\'s judgements', () => {
  const p = page();
  const T = 'S1,A,B vs C,0.1,0.2\\nS2,A vs B,C,0.2,0.2\\nS3,A,C,0.3,0.2\\nS4,A,A vs B,0.1,0.2';
  read(p, T);
  const at = (a, b) => run(p, `ROWS.findIndex(r => r.read && r.read.c.t1 === "${a}" && r.read.c.t2 === "${b}")`);
  const second = at('A vs B', 'C'), first = at('A', 'B vs C');
  assert.ok(second >= 0 && first >= 0 && second !== first);
  run(p, `ROWS[${second}].reporting = "suspected"; ROWS[${second}].rationale = { reporting: "why" }`);
  read(p, T);
  assert.equal(run(p, `ROWS[${at('A vs B', 'C')}].reporting`), 'suspected');
  assert.equal(run(p, `ROWS[${at('A', 'B vs C')}].reporting`), 'unclear');
});

test('a first row with two unreadable numbers is reported; a real header is still skipped', () => {
  const parse = (t) => J(page(), `AlmCinemaData.parseRows(${JSON.stringify(t)})`);
  const rest = '\nS2,A,B,0.3,0.1';
  for (const first of ['S1,A,B,O.5,O.1', 'S1,A,B,0.5x,0.1x', 'S1,A,B,NA,NA', 'S1,A,B,\u22120.5,0;1'])
    assert.match(parse(first + rest).errors[0] || '', /^Row 1: the estimate is not a number/, first);
  for (const head of ['study,treatment A,treatment B,estimate,standard error', 'study,A,B,TE,seTE', 'id,t1,t2,yi,sei'])
    assert.deepEqual(parse(head + rest).errors, [], head);
});
