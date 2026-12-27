import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const K = require('../../../../missing-outcome-ma/page-kit.js');
const M = require('../../../../shared/missing-outcome.js');
const root = new URL('../../../../', import.meta.url);
const html = readFileSync(new URL('missing-outcome-ma/index.html', root), 'utf8');
const readme = readFileSync(new URL('missing-outcome-ma/README.md', root), 'utf8');
const ref = JSON.parse(readFileSync(new URL('missing-outcome-ma/validate/metamiss-reference.json', root), 'utf8'));
const spec = { columns: ['label', 'ee', 'ne', 'me', 'ec', 'nc', 'mc'].map(key => ({ key, type: key === 'label' ? 'label' : 'number' })) };

test('hash-prefixed CSV labels retain both opposing trials and the null pooled result', () => {
  for (const delimiter of [',', ';', '\t']) for (const header of ['', spec.columns.map(c => c.key).join(delimiter) + '\n']) {
    const parse = label => K.parseTable(header + [[label, 10, 20, 5, 2, 20, 5], ['B', 2, 20, 5, 10, 20, 5]].map(r => r.join(delimiter)).join('\n'), spec);
    const plain = parse('#1'), quoted = parse('"#1"');
    assert.deepEqual(plain.issues, []);
    assert.deepEqual(plain.rows, quoted.rows);
    const result = M.analyse(plain.rows.map(r => r.values), { sm: 'RR', method: 'IMOR', imorE: 2, imorC: 2 });
    assert.equal(result.k, 2);
    assert.equal(Math.exp(result.common.te), 1);
    assert.equal(result.common.p, 1);
  }
});

test('a hash-prefixed malformed row is reported with its source line', () => {
  const parsed = K.parseTable('B,2,20,5,10,20,5\n\n# note', spec);
  assert.deepEqual(parsed.issues, ['line 3: 1 fields, expected 7']);
});

test('R export explicitly limits reproduction to metasens and warns before running a standard-correction comparison', () => {
  const body = html.slice(html.indexOf('    function rScript()'), html.indexOf('    var run ='));
  for (const incr of ['standard', 'metasens']) {
    const opts = { sm: 'OR', method: 'pc', incr, tau2Method: 'DL', level: 0.95, hk: false, smallValues: 'desirable' };
    const main = M.analyse(ref.sets.edge, opts);
    assert.equal(main.k, incr === 'standard' ? 4 : 3);
    const script = vm.runInNewContext(`${body}\nrScript()`, { K, last: { opts, studies: ref.sets.edge, main } });
    assert.match(script.split('\n')[0], /metasens comparison/i);
    assert.doesNotMatch(script, /as run on the Ahmadmeta page/);
    if (incr === 'standard') {
      const warning = script.indexOf('warning("');
      assert.ok(warning >= 0 && warning < script.indexOf('library(meta)'), 'warn before fitting the comparison model');
      assert.match(script.slice(warning, script.indexOf('library(meta)')), /does not reproduce the page's standard zero-cell correction/);
    } else assert.doesNotMatch(script, /warning\(/);
  }
  assert.match(html, /id="r-export-help"[^>]*>[^<]*metasens comparison[^<]*does not reproduce the page's standard zero-cell correction/i);
  assert.match(html, /id="btn-r"[^>]*aria-describedby="r-export-help"/);
  assert.doesNotMatch(readme, /fits the same model/);
  assert.match(readme, /does not reproduce the page's standard zero-cell correction/);
});

test('validation claim includes the saved infinite-IMOR precision exception', () => {
  const c = ref.cases.find(c => c.set === 'edge' && c.opts.sm === 'OR' && c.opts.method === '1');
  const i = ref.sets.edge.findIndex(s => s.label === 'E3');
  const delta = Math.abs(M.analyse(ref.sets.edge, c.opts).rows[i].te - c.TE[i]);
  assert.ok(delta > 1e-12 && delta < 1e-6, `saved-reference discrepancy: ${delta}`);
  const claim = html.slice(html.indexOf('<strong>Checked against R:</strong>'), html.indexOf('<strong>Not covered:</strong>'));
  assert.match(claim, /1e-12[^<]*1e-6[^<]*infinite IMOR/);
  assert.match(claim, /missing = event, best case and worst case/);
  assert.doesNotMatch(html, /difference about 1e-8/);
});
