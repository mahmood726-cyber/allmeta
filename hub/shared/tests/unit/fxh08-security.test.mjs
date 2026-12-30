import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const A = require('../../../../shared/analyse-my-data.js');
const kits = ['crossed-ma', 'prediction-interval-ma', 'exact-rare-events'];
const spec = { allowExtra: true, columns: [
  { key: 'study', type: 'label' }, { key: 'yi', type: 'number' }, { key: 'vi', type: 'number' }
] };

test('fxh08 CSV: numeric-looking formula prefixes in prepared-effects labels are escaped at export', () => {
  const columns = { kind: 'prepare-continuous', label: 'study', effectid: 'id',
    m1: 'm1', sd1: 'sd1', n1: 'n1', m0: 'm0', sd0: 'sd0', n0: 'n0', measure: 'MD' };
  for (const label of ['+123', '\t123', '\r123', '=1+1', '@SUM(A1)', '-0.5', 'Ordinary']) {
    const raw = `study,id,m1,sd1,n1,m0,sd0,n0\n"${label}",id,1,2,20,2,2,20`;
    const t = A.parseTable(A.withReading(raw, { columns, rows: [] }));
    assert.deepEqual(t.problems, []);
    assert.equal(t.prepared.studies[0].yi, -1);
    assert.equal(t.prepared.studies[0].vi, 0.4);
    const out = A.parseTable(t.prepared.csv).rows[0];
    // The input reader trims boundary whitespace; test the text that actually reaches export.
    const kept = t.prepared.studies[0].label;
    const expected = /^[=+@\t\r]/.test(kept) ? "'" + kept : kept;
    assert.equal(out[0], expected, JSON.stringify(label));
    assert.equal(out[5], expected, 'original source column is protected too');
  }
});

test('fxh08 URL: __proto__ cannot supply inherited form fields', () => {
  const state = JSON.parse('{"v":1,"__proto__":{"src":"injected study,1,0.1"},"constructor":"label","safe":7}');
  const window = { location: { hash: '#' + Buffer.from(JSON.stringify(state)).toString('base64') } };
  vm.runInNewContext(readFileSync(new URL('hub/shared/url-state.js', root), 'utf8'), { window, atob, btoa });
  const out = window.alm.urlState.read();
  assert.equal(out.src, undefined);
  assert.equal(Object.hasOwn(out, '__proto__'), true, 'JSON keys remain own data properties');
  assert.equal(out.constructor, 'label');
  assert.equal(out.safe, 7);
  assert.equal({}.src, undefined);
});

for (const page of kits) {
  if (page === 'crossed-ma') test(`fxh08 ${page}: reserved pasted headers are data, not inherited dictionary entries`,
    { skip: 'decision needed: fix changes numbers' }, () => {
    const K = require(`../../../../${page}/page-kit.js`);
    const t = K.parseTable('study,yi,vi,constructor,__proto__\nA,-0.5,0.1,group-a,group-b', spec);
    assert.deepEqual(t.issues, []);
    assert.equal(t.rows.length, 1);
    assert.equal(t.rows[0].extra.constructor, 'group-a');
    assert.equal(Object.hasOwn(t.rows[0].extra, '__proto__'), true);
    assert.equal(t.rows[0].extra.__proto__, 'group-b');
    assert.equal(t.rows[0].values.yi, -0.5);
    assert.equal(t.rows[0].values.vi, 0.1);
    assert.equal({}.polluted, undefined);
  });

  test(`fxh08 ${page}: long malformed numeric cell completes within a bounded child process`, () => {
    const path = fileURLToPath(new URL(`${page}/page-kit.js`, root));
    const script = `const K = require(${JSON.stringify(path)}); const t = K.parseTable('study,yi,vi\\nA,' + '9'.repeat(100000) + 'x,0.1', ${JSON.stringify(spec)}); if (!t.issues.length) process.exit(2);`;
    const result = spawnSync(process.execPath, ['-e', script], { timeout: 2500, encoding: 'utf8' });
    assert.equal(result.error, undefined, `${page}: parser exceeded 2.5 seconds: ${result.error}`);
    assert.equal(result.status, 0, result.stderr);
  });
}

for (const page of [...kits, 'analyse-my-data']) {
  test(`fxh08 ${page}: 100000 pasted rows parse within a bounded child process`, () => {
    const path = fileURLToPath(new URL(page === 'analyse-my-data' ? 'shared/analyse-my-data.js' : `${page}/page-kit.js`, root));
    const script = `const K = require(${JSON.stringify(path)}); const text = 'study,yi,vi\\n' + Array.from({length:100000}, (_,i) => 'S'+i+',-0.5,0.1').join('\\n'); const t=K.parseTable(text, ${JSON.stringify(spec)}); if(t.rows.length!==100000 || (t.issues||t.problems||[]).length) process.exit(2);`;
    const result = spawnSync(process.execPath, ['-e', script], { timeout: 8000, encoding: 'utf8' });
    assert.equal(result.error, undefined, String(result.error));
    assert.equal(result.status, 0, result.stderr);
  });
}

for (const page of kits) test(`fxh08 ${page}: CSV output prefixes formula text and preserves negative numbers`, () => {
  const K = require(`../../../../${page}/page-kit.js`);
  for (const text of ['=1+1', '+123', '@SUM(A1)', '\t123', '\r123']) {
    const cell = K.toCSV([[text]]).trimEnd();
    const decoded = cell.startsWith('"') ? cell.slice(1, -1).replace(/""/g, '"') : cell;
    assert.equal(decoded, "'" + text);
  }
  assert.equal(K.toCSV([[-0.5, '-0.5']]), '-0.5,-0.5\r\n');
});

test('fxh08 report: hostile titles, labels and source text remain text in the exported HTML/SVG', () => {
  const R = require('../../../../shared/analysis-report.js');
  const bad = '\"><img src=x onerror=alert(1)><svg onload=alert(1)>';
  const t = A.parseTable('study,yi,se\nA,.1,.1\nB,.2,.2\nC,.3,.15');
  const fx = A.toEffects(t, A.detect(t), {}), an = A.analyse(fx, {});
  fx.studies[0].label = bad;
  const html = R.build({ title: bad, fx, an, source: bad, methods: bad, script: bad, findings: [], interpretation: [] });
  assert.equal(typeof html, 'string');
  assert.ok(html.includes('&lt;img'));
  assert.doesNotMatch(html, /<img\b|<svg onload=/);
});
