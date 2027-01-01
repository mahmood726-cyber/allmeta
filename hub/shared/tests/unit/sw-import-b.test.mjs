import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = new URL('../../../../', import.meta.url);
const require = createRequire(import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');
function section(page, start, end, globals = {}) {
  const html = read(page + '/index.html'), ctx = vm.createContext(globals);
  assert.ok(html.indexOf(start) >= 0 && html.indexOf(end) > html.indexOf(start));
  vm.runInContext(html.slice(html.indexOf(start), html.indexOf(end)), ctx);
  return ctx;
}

test('gosh: a thousands comma cannot shift the moderator into the label', () => {
  const { parse } = section('gosh-metareg', '    function parse(text)', '    function fmt(');
  const r = parse('0.2,0.1,1,000,A\n0.4,0.1,2000,B\n0.6,0.1,3000,C');
  assert.equal(r.length, 2);
  assert.equal(r.bad.length, 1);
  assert.equal(r.bad[0].line, 1);
  assert.match(r.bad[0].reason, /ambiguous|columns/i);
  const good = parse('0.2,0.1,1000,Smith, 2010');
  assert.equal(good[0].mod, 1000);
  assert.equal(good[0].label, 'Smith, 2010');
});

test('meta-regression: refuse thousands-shaped comma tokens in each numeric column', () => {
  const { parseStudies } = section('meta-regression', '    function parseStudies(text)', '    function fit(studies, tau2)');
  for (const i of [1, 2, 3]) {
    const cells = ['A', '0,25', '0,1', '2']; cells[i] = '1,000';
    const r = parseStudies(cells.join(';'));
    assert.equal(r.studies.length, 0);
    assert.match(r.warnings.join(' '), /Line 1.*ambiguous/i);
  }
  const r = parseStudies('A;0,25;0,1;2');
  assert.equal(r.studies[0].est, 25 / 100);
  assert.equal(r.studies[0].se, 1 / 10);
});

test('dose-response: refuse a thousands-shaped dose with its row', () => {
  const { parse } = section('dose-response-ma', '    function inputError(', '    function syncControls(', { window: {}, $: () => ({ value: 'indep' }) });
  const prefix = 'A;0;10;100;0;0;ci\n';
  assert.throws(() => parse(prefix + 'A;1,000;10;100;0,25;0,1;ci', false), /Row 2.*ambiguous/i);
  const r = parse(prefix + 'A;1000;10;100;0,25;0,1;ci', false);
  assert.equal(r[0].rows[1].dose, 1000);
  assert.equal(r[0].rows[1].logrr, 25 / 100);
});

test('KM anchors: explicit percent is divided by 100 exactly once', () => {
  const F = require(fileURLToPath(new URL('shared/km-fusion-v1.js', root)));
  assert.equal(F.parsePoints('0,100%\n12,0.5')[1].s, 0.5 / 100);
  for (const text of ['0,1\n12,0.5%', '0,100\n12,0.5%', '0,100%\n12,0.5%']) {
    const r = F.parsePoints(text);
    assert.equal(r[0].s, 1);
    assert.equal(r[1].s, 0.5 / 100);
  }
});

test('KM at-risk counts refuse percent with the offending line', () => {
  const { parseRisk } = section('km-reconstructor', '    function parseNumLines(', '    function readAnchors(');
  assert.throws(() => parseRisk('0,10%\n12,5'), /At-risk table line 1.*percent/i);
  const r = parseRisk('0,10\n12,5');
  assert.equal(r[0].n, 10); assert.equal(r[1].n, 5);
});

test('single-arm: missing first data row is reported, only named headers are skipped', () => {
  const M = require(fileURLToPath(new URL('proportion-ma/single-arm.js', root)));
  for (const [type, bad, good, header] of [
    ['rate', 'A,NA,NA', 'B,2,100', 'study,events,time'],
    ['mean', 'A,NA,NA,NA', 'B,20,2,1', 'label,n,mean,sd']
  ]) {
    const r = M.parse(bad + '\n' + good, type);
    assert.equal(r.errors.length, 1); assert.equal(r.errors[0].line, 1);
    assert.match(r.errors[0].message, /not a plain number/);
    assert.equal(r.rows[0].label, 'B');
    assert.equal(M.parse(header + '\n' + good, type).errors.length, 0);
  }
});

test('lnM: missing first data row has an error record in both designs', () => {
  const L = require(fileURLToPath(new URL('effect-size-converter/lnm.js', root)));
  for (const [design, good, header] of [
    ['independent', 'B,10,2,20,8,2,20', 'study,m1,sd1,n1,m2,sd2,n2'],
    ['paired', 'B,10,2,8,2,20,0.5', 'study,m1,sd1,m2,sd2,pairs,r']
  ]) {
    const r = L.parseRows('A,NA,NA,NA,NA,NA,NA\n' + good, design);
    assert.equal(r.length, 2); assert.equal(r[0].line, 1);
    assert.equal(r[0].label, 'A'); assert.match(r[0].error, /not a number/);
    assert.equal(L.parseRows(header + '\n' + good, design).length, 1);
  }
});
