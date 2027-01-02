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

test('gosh: numeric-field count rejects excess numbers but preserves numeric-leading labels', () => {
  const { parse } = section('gosh-metareg', '    function parse(text)', '    function fmt(');
  const r = parse('0.2,0.1,1,000,2,A\n0.4,0.1,2000,B\n0.6,0.1,3000,C');
  assert.equal(r.length, 2);
  assert.equal(r.bad.length, 1);
  assert.equal(r.bad[0].line, 1);
  assert.match(r.bad[0].reason, /ambiguous|columns/i);
  const good = parse('0.2,0.1,1000,Smith, 2010');
  assert.equal(good[0].mod, 1000);
  assert.equal(good[0].label, 'Smith, 2010');
  const dated = parse('0.2,0.1,1000,2010, Smith');
  assert.equal(dated.bad.length, 0);
  assert.equal(dated[0].label, '2010, Smith');
  assert.equal(dated[0].mod, 1000);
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

test('single-arm: missing first data row is reported and textual headers are skipped', () => {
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


test('single-arm: flexible headers and sample comment remain accepted; NA/NaN stays data', () => {
  const M = require(fileURLToPath(new URL('proportion-ma/single-arm.js', root)));
  for (const header of ['Study,Events,Person-years', 'study,events,person_time', 'study, deaths, person-years']) {
    const r = M.parse(header + '\nB,2,100', 'rate');
    assert.equal(r.errors.length, 0, header); assert.equal(r.rows.length, 1);
  }
  assert.equal(M.parse('Study,n,mean,std dev\nB,20,2,1', 'mean').errors.length, 0);
  for (const token of ['NA', 'NaN', 'na', 'nan']) {
    const r = M.parse('study,' + token + ',time\nB,2,100', 'rate');
    assert.equal(r.errors.length, 1); assert.equal(r.errors[0].line, 1);
  }
});

test('lnM: flexible headers in both designs; NA/NaN stays data', () => {
  const L = require(fileURLToPath(new URL('effect-size-converter/lnm.js', root)));
  for (const [design, header, good] of [
    ['independent', 'study,mean1,sd1,n1,mean2,sd2,n2', 'B,10,2,20,8,2,20'],
    ['paired', 'study,mean1,sd1,mean2,sd2,pairs,r', 'B,10,2,8,2,20,0.5']
  ]) {
    assert.equal(L.parseRows(header + '\n' + good, design).length, 1);
    for (const token of ['NA', 'NaN']) {
      const rows = L.parseRows(header.replace('mean1', token) + '\n' + good, design);
      assert.equal(rows.length, 2); assert.match(rows[0].error, /not a number/);
    }
  }
});

for (const sep of [';', '\t']) {
  test('meta-regression: consistent 3-place comma decimals with visible note (' + JSON.stringify(sep) + ')', () => {
    const { parseStudies, readStudies } = section('meta-regression', '    function parseStudies(text)', '    function fit(studies, tau2)');
    const text = ['A;1,234;0,100;2,500', 'B;2,500;0,200;3'].join('\n').replaceAll(';', sep);
    const r = parseStudies(text);
    assert.equal(r.warnings.length, 0); assert.equal(r.studies.length, 2);
    assert.equal(r.studies[0].est, 1.234); assert.equal(r.studies[0].x, 2.5);
    assert.match(readStudies(text).warnings.join(' '), /decimal comma/i);
    for (const other of ['C;0,25;0,1;4', 'C;0.25;0.1;4']) {
      assert.match(parseStudies(text + '\n' + other.replaceAll(';', sep)).warnings.join(' '), /Line 1.*ambiguous/i);
    }
  });
  test('dose-response: consistent 3-place comma decimals with note (' + JSON.stringify(sep) + ')', () => {
    const { parse } = section('dose-response-ma', '    function inputError(', '    function syncControls(', { window: {}, $: () => ({ value: 'indep' }) });
    const text = 'A;0;10;100;0;0;ci\nA;1,234;10;100;2,500;0,100;ci'.replaceAll(';', sep);
    const r = parse(text, false);
    assert.equal(r[0].rows[1].dose, 1.234); assert.equal(r[0].rows[1].logrr, 2.5);
    assert.match(r.notes.join(' '), /decimal comma/i);
    for (const other of ['A;3;10;100;0,25;0,1;ci', 'A;3;10;100;0.25;0.1;ci']) {
      assert.throws(() => parse(text + '\n' + other.replaceAll(';', sep), false), /Row 2.*ambiguous/i);
    }
  });
}


test('dose-response: parser note reaches the visible status message', () => {
  const { parse } = section('dose-response-ma', '    function inputError(', '    function syncControls(', { window: {}, $: () => ({ value: 'indep' }) });
  const studies = parse('A;0;10;100;0;0;ci\nA;1,234;10;100;2,500;0,100;ci', false);
  const el = { innerHTML: '' };
  section('dose-response-ma', '      var warnings = (r.warnings || [])', '      $("coef-body").innerHTML', {
    r: { warnings: [], doseRange: [0, 2], excluded: [], names: [] },
    ui: { studies }, pd: [], preds: [], xref: 0, modValue: 0,
    esc: String, convergenceCheck: () => null, covarianceComparison: () => null,
    covarianceNote: () => '', $: () => el
  });
  assert.match(el.innerHTML, /role='status'.*decimal comma/i);
});
