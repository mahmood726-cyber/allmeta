import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import NMR from '../../shared/nma-meta-regression.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('scope documentation includes the shared engine and all original PR files', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const scope = readme.split('## PR #1015 scope')[1] || '';
  for (const path of ['shared/nma-meta-regression.js', 'nma-meta-reg/index.html',
    'nma-meta-reg/rcheck.js', 'nma-meta-reg/README.md', 'nma-meta-reg/tests/review-blockers.test.mjs',
    'hub/shared/tests/nma-meta-reg-e2e.spec.mjs']) assert.ok(scope.includes(path), `Missing scope file: ${path}`);
});

// Same minimal DOM harness as parity-features.test.cjs; execute the real page and engine.
function page(src, options = {}) {
  const nodes = Object.create(null);
  const node = id => nodes[id] ||= {
    value: '', innerHTML: '', textContent: '',
    addEventListener(type, fn) { this[type] = fn; },
    insertAdjacentHTML(_, text) { this.innerHTML += text; },
  };
  node('src').value = src;
  for (const [id, value] of Object.entries({ ref: 'A', method: 'FE', predict: '50', ...options })) {
    node('f-' + id).value = value;
  }
  const ctx = { AlmNmaMetaReg: NMR, document: { getElementById: node, querySelector: node } };
  ctx.window = ctx;
  vm.runInNewContext(html.match(/<script>\s*(\(function \(\) \{[\s\S]*?)<\/script>/)[1], ctx);
  const fit = JSON.parse(JSON.stringify(ctx.__almLastNmaMetaReg()));
  assert.ok(fit?.ok, node('summary').innerHTML);
  return { fit, node };
}

// Synthetic regression fixtures, not research data. Four complete three-arm studies:
// only the non-baseline B-C contrasts have covariate 99 (the review's 12-row fixture).
const droppedRange = Array.from({ length: 4 }, (_, x) => {
  const b = 0.3 + 0.1 * x, c = 0.6 - 0.1 * x;
  return [`S${x}, A, B, ${b}, 0.2, ${x}`, `S${x}, A, C, ${c}, 0.2, ${x}`,
    `S${x}, B, C, ${c - b}, 0.2, 99`].join('\n');
}).join('\n');

test('export and extrapolation warning use only the eight retained covariates', () => {
  for (const model of ['consistency', 'umie']) for (const assumption of ['independent', 'common']) {
    const { fit, node } = page(droppedRange, { model, assumption });
    assert.equal(fit.n, 8);
    assert.equal(fit.droppedRows.length, 4);
    assert.deepEqual(fit.xRange, { min: 50, max: 50 });
    assert.deepEqual(fit.covariateObserved, { min: 0, max: 3 });
    assert.match(node('summary').innerHTML, /50.*outside the observed covariate range \(0 to 3\): extrapolations/);
  }
});

// All pairs, three separate two-arm studies per pair: the review's nine-treatment fixture.
function allPairs(n) {
  const labels = Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i)), rows = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (const x of [1, 2, 3]) {
    rows.push(`S${i}_${j}_${x}, ${labels[i]}, ${labels[j]}, ${0.1 * (j - i) + 0.01 * (i + j) * x}, 0.2, ${x}`);
  }
  return rows.join('\n');
}

function styles(svg, tag) {
  return [...svg.matchAll(new RegExp(`<${tag}\\b[^>]*>`, 'g'))]
    .filter(([text]) => tag !== 'line' || text.includes('class="legend-swatch"'))
    .map(([text]) => [text.match(/\bstroke="([^"]+)"/)[1], text.match(/\bstroke-dasharray="([^"]+)"/)?.[1] || ''].join('|'));
}

test('36 and 66 UMIE curves have distinct colour/dash pairs, matching their legend swatches', () => {
  for (const n of [9, 12]) {
    const comparisons = n * (n - 1) / 2;
    const { fit, node } = page(allPairs(n), { model: 'umie', assumption: 'independent', predict: '1, 2, 3' });
    assert.equal(fit.n, 3 * comparisons);
    assert.equal(Object.keys(fit.predictions[0].perComparison).length, comparisons);
    const curves = styles(node('plot-host').innerHTML, 'polyline');
    assert.equal(curves.length, comparisons);
    assert.deepEqual(styles(node('plot-host').innerHTML, 'line'), curves);
    assert.equal(new Set(curves).size, comparisons);
  }
});
