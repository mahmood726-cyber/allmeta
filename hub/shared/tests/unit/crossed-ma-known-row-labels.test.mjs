import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const K = require('../../../../crossed-ma/page-kit.js');
const G = require('../../../../shared/crossed-ma.js');
const html = readFileSync(new URL('../../../../crossed-ma/index.html', import.meta.url), 'utf8');
const code = html.slice(html.indexOf('var SPEC ='), html.indexOf('    function clearOutputs('));

// Synthetic review input, not study data. Exercise the page's actual input path.
function readInputs(known) {
  const values = {
    data: 'grp,yi,vi\n1,-1,0.05\n1,-0.8,0.05\n1,-0.7,0.05\n2,1,0.05\n2,1.2,0.05\n2,1.1,0.05',
    terms: 'grp', known, mods: '', method: 'REML', test: 'z', level: '0.95', profile: 'no',
  };
  return JSON.parse(JSON.stringify(vm.runInNewContext(code + '\nreadInputs()', {
    K, G, $: id => ({ value: values[id.slice(2)] }),
  })));
}

for (const delimiter of [',', ';', '\t']) {
  test(`declared numeric row labels cannot become matrix values (${JSON.stringify(delimiter)})`, () => {
    const parsed = readInputs('grp\n,1,2\n1,2\n2,5'.replaceAll(',', delimiter));
    assert.match(parsed.issues.join('\n'), /Known correlations "grp", line 3:.*row label.*2 values/);
    assert.equal(parsed.input.R, null, 'reject the incomplete matrix');
  });
}

test('a complete first labelled row does not permit a truncated later row', () => {
  const parsed = readInputs('grp\n,1,2\n1,2,2\n2,5');
  assert.match(parsed.issues.join('\n'), /Known correlations "grp", line 4:.*row label.*2 values/);
  assert.equal(parsed.input.R, null);
});

test('complete numeric labelled rows preserve their covariance entries', () => {
  const parsed = readInputs('grp\n,1,2\n1,2,5\n2,5,13');
  assert.deepEqual(parsed.issues, []);
  assert.deepEqual(parsed.input.R.grp, { labels: ['1', '2'], matrix: [[2, 5], [5, 13]] });
  assert.equal(G.fit(parsed.input).converged, true);
});

test('a header without a row-label column still permits unlabelled rows', () => {
  const parsed = readInputs('grp\n1,2\n2,5\n5,13');
  assert.deepEqual(parsed.issues, []);
  assert.deepEqual(parsed.input.R.grp, { labels: ['1', '2'], matrix: [[2, 5], [5, 13]] });
});

test('complete rows still validate numeric row-label order', () => {
  const parsed = readInputs('grp\n,1,2\n2,2,5\n1,5,13');
  assert.match(parsed.issues.join('\n'), /row 1 is named 2 but the header names column 1 1/);
});

test('an explicit empty matrix cell is still rejected', () => {
  const parsed = readInputs('grp\n,1,2\n1,2,\n2,5,13');
  assert.match(parsed.issues.join('\n'), /a value is not a number/);
  assert.equal(parsed.input.R, null);
});
