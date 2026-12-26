// Bundle B2: dosresmeta capabilities the dose-response app refused, and spreadsheet input it refused.
//  1. A single study: dosresmeta fits it (one-stage fixed effect, whatever was requested).
//  2. Independent covariance without case or total counts: dosresmeta needs counts only for GL and Hamling.
//  3. Rows pasted from a spreadsheet (tab-separated), or semicolon-separated with decimal commas.
// R values: dose-response-b2-r-gaps-reference.R (dosresmeta 2.2.0).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const fixture = JSON.parse(readFileSync(new URL('dose-response-b2-r-gaps-reference.json', import.meta.url), 'utf8'));
const html = read('dose-response-ma/index.html');
const pageScript = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)]
  .find(([, attrs, code]) => !/\bsrc\s*=/.test(attrs) && code.includes('function analyse()'))[2];
const engine = createContext({});
runInContext(read('shared/dose-response.js'), engine);
const DR = engine.AlmDoseResponse;
const plain = value => JSON.parse(JSON.stringify(value));
const arr = v => [].concat(v);
const mat = v => Array.isArray(v[0]) ? v : [arr(v)];
const close = (app, ref, tol, what) => assert.ok(Math.abs(app - ref) <= tol * Math.max(Math.abs(ref), 1e-12), `${what}: app ${app} vs R ${ref}`);
const groups = rows => {
  const m = new Map();
  for (const r of rows) { if (!m.has(r.id)) m.set(r.id, { id: String(r.id), rows: [] }); m.get(r.id).rows.push(r); }
  return [...m.values()];
};
const modelOf = m => m === 'rcs3' ? { model: 'rcs', knots: 3 } : { model: m };
function expectR(r, f, tol = 1e-6) {
  assert.ok(r.ok, r.error);
  arr(f.coef).forEach((c, i) => close(r.coef[i], c, tol, 'coef ' + i));
  mat(f.vcov).forEach((row, i) => arr(row).forEach((v, j) => close(r.vcov[i][j], v, tol, `vcov ${i},${j}`)));
  close(r.logLik, f.logLik, tol, 'logLik');
  close(r.wald.chi2, f.wald, 1e-5, 'Wald');
  close(r.gof.D, f.gof.D, tol, 'deviance');
  close(r.gof.R2, f.gof.R2, tol, 'R2');
  const p = r.predict(arr(f.pred.dose), f.pred.ref);
  arr(f.pred.logRR).forEach((v, i) => assert.ok(Math.abs(p[i].logRR - v) <= 1e-5 * Math.max(arr(f.pred.se)[i], 1e-12) + 1e-12, 'prediction ' + i));
}

for (const f of fixture.single) {
  test(`single study fitted as dosresmeta does: ${f.study} ${f.model} ${f.covariance}`, () => {
    assert.deepEqual([f.fitted.proc, f.fitted.method], ['1stage', 'fixed']);
    const r = DR.fitDR(groups(fixture.studies[f.study]), { ...modelOf(f.model), covariance: f.covariance, proc: '2stage', method: 'reml' });
    assert.ok(r.ok, r.error);
    assert.equal(r.k, 1);
    assert.deepEqual([r.proc, r.method], ['1stage', 'fixed'], 'dosresmeta switches a single study to one-stage fixed effect');
    assert.match(r.warnings.join(' '), /single study.*one-stage fixed-effect/i);
    if (f.knots) arr(f.knots).forEach((k, i) => close(r.knots[i], k, 1e-12, 'knot ' + i));
    expectR(r, f);
  });
}

for (const f of fixture.indep_without_counts) {
  test(`independent covariance needs no counts, as in dosresmeta: ${f.model} ${f.requested.proc} ${f.requested.method}`, () => {
    const rows = fixture.alcohol_cvd.map(({ cases, n, ...row }) => row); // no cases or n at all
    const r = DR.fitDR(groups(rows), { model: f.model, covariance: 'indep', proc: f.requested.proc, method: f.requested.method });
    assert.equal(r.excluded.length, 0);
    // Two-stage REML stops where BFGS meets reltol = sqrt(eps), as in the corpus tolerances.
    expectR(r, f, f.requested.method === 'reml' ? 1e-4 : 1e-6);
  });
}

// ---- page: the shipped handler, parser and engine, with DOM surfaces stubbed (as p02-live-validation-input) ----
function harness() {
  const elements = new Map(), capture = new Map();
  for (const [, id] of html.matchAll(/\bid="([^"]+)"/g)) {
    const listeners = new Map();
    elements.set(id, {
      id, value: '', checked: false, hidden: true, innerHTML: '', textContent: '', options: [],
      matches() { return id.startsWith('f-'); },
      addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
      dispatchEvent(event) {
        const e = { type: event.type, target: this };
        for (const fn of capture.get(e.type) || []) fn(e);
        for (const fn of listeners.get(e.type) || []) fn(e);
        return true;
      }
    });
  }
  const get = id => { assert.ok(elements.has(id), 'unexpected DOM id: ' + id); return elements.get(id); };
  for (const [id, value] of Object.entries({ 'f-shape': 'linear', 'f-cov': 'gl', 'f-proc': '2stage', 'f-method': 'FE' })) get(id).value = value;
  get('f-method').options = ['REML', 'ML', 'MM', 'FE', 'PM', 'DL'].map(value => ({ value }));
  const document = {
    readyState: 'complete', getElementById: get,
    querySelectorAll() { return [...elements.values()].filter(el => el.id.startsWith('f-')); },
    addEventListener(type, fn) { if (!capture.has(type)) capture.set(type, []); capture.get(type).push(fn); }
  };
  const context = createContext({ document, Event: class { constructor(type) { this.type = type; } } });
  context.window = context;
  context.alm = { plotExport() {} };
  for (const path of ['shared/ma-core.js', 'shared/dose-response.js', 'hub/shared/analysis-lifecycle.js']) runInContext(read(path), context, { filename: path });
  runInContext(pageScript, context, { filename: 'dose-response-ma/index.html' });
  return {
    get,
    fit(text, controls = {}) {
      for (const [id, value] of Object.entries(controls)) get(id).value = value;
      get('f-data').value = text;
      get('btn-run').dispatchEvent({ type: 'click' });
      const r = context._almLastDoseResponse();
      assert.ok(r, 'refused: ' + get('msgs').innerHTML);
      return plain(r);
    }
  };
}
const csvOf = (rows, sep = ',', dec = '.') => rows.map(r => [r.id, r.dose, r.cases ?? '', r.n ?? '', r.logrr, r.se ?? '', r.type]
  .map(v => sep === ';' ? String(v).replace('.', dec) : String(v)).join(sep)).join('\n');

test('page fits a single study with the dosresmeta result and says how it was fitted', () => {
  const f = fixture.single.find(x => x.study === 'cvd_study1_cc' && x.model === 'linear' && x.covariance === 'gl');
  const h = harness(), r = h.fit(csvOf(fixture.studies.cvd_study1_cc), { 'f-method': 'REML' });
  assert.equal(r.k, 1);
  assert.equal(r.approach, '1stage');
  assert.equal(r.method, 'FE');
  close(r.slope, f.coef, 1e-6, 'slope');
  close(r.se, Math.sqrt(mat(f.vcov)[0][0]), 1e-6, 'SE');
  assert.match(h.get('headline').innerHTML, /k = 1 study,.*one-stage, fixed effect/);
  assert.match(h.get('msgs').innerHTML, /single study/i);
});

test('page fits independent covariance with blank cases and n; GL and Hamling still require them', () => {
  const f = fixture.indep_without_counts.find(x => x.model === 'linear' && x.requested.method === 'fixed');
  const blank = fixture.alcohol_cvd.map(({ cases, n, ...row }) => row);
  const h = harness(), r = h.fit(csvOf(blank), { 'f-cov': 'indep', 'f-method': 'FE' });
  close(r.slope, f.coef, 1e-6, 'slope');
  close(r.se, Math.sqrt(mat(f.vcov)[0][0]), 1e-6, 'SE');
  for (const cov of ['gl', 'h']) {
    h.get('f-cov').value = cov; h.get('f-data').value = csvOf(blank);
    h.get('btn-run').dispatchEvent({ type: 'click' });
    assert.match(h.get('msgs').innerHTML, /Row 1 \(study 1\), cases: a number is required/);
  }
});

test('page accepts tab-separated (spreadsheet) and semicolon/decimal-comma rows with identical results', () => {
  const rows = fixture.alcohol_cvd, h = harness();
  const comma = JSON.stringify(h.fit(csvOf(rows), { 'f-cov': 'gl', 'f-method': 'REML' }));
  const header = 'study\tdose\tcases\tn\tlogRR\tSE\ttype\n';
  assert.equal(JSON.stringify(h.fit(header + csvOf(rows, '\t'))), comma, 'tab-separated');
  assert.equal(JSON.stringify(h.fit(csvOf(rows, ';', ','))), comma, 'semicolon with decimal commas');
  assert.equal(JSON.stringify(h.fit(csvOf(rows, ';', '.'))), comma, 'semicolon with decimal points');
});

test('Codex #764: ";" inside a quoted study label does not switch the delimiter (main fits it)', () => {
  const rows = fixture.alcohol_cvd;
  const plainCsv = csvOf(rows);
  const quoted = plainCsv.split('\n').map(l => l.replace(/^([^,]+),/, (m, id) => `"S${id};b;c;d;e;f",`)).join('\n');
  const h = harness(), a = h.fit(plainCsv, { 'f-method': 'REML' }), b = h.fit(quoted, { 'f-method': 'REML' });
  assert.equal(b.k, a.k); close(b.slope, a.slope, 1e-12, 'slope'); close(b.se, a.se, 1e-12, 'SE');
});

test('Codex #764: fitDR never reads a missing case or total count as 0 under GL or Hamling covariance', () => {
  const st = id => ({ id, rows: [{ dose: 0, cases: 10, n: 100, logrr: 0, se: null, type: 'cc' },
    { dose: 1, cases: 15, n: 100, logrr: 0.3, se: 0.2, type: 'cc' }, { dose: 2, cases: 20, n: 100, logrr: 0.5, se: 0.2, type: 'cc' }] });
  for (const cov of ['gl', 'h']) for (const missing of [null, '']) {
    const s = [st('A'), st('B'), st('C')]; s[0].rows[1].cases = missing; s[1].rows[2].n = missing;
    const r = plain(DR.fitDR(s, { covariance: cov, method: 'fixed' }));
    assert.deepEqual(r.excluded.map(e => e.id), ['A', 'B'], `${cov} ${JSON.stringify(missing)}: ${JSON.stringify(r.excluded)}`);
  }
});
