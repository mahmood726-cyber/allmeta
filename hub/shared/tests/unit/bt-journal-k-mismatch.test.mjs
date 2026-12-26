// Synthesis journal: the pooled result and the study list are separate shared stores. When the pooled result
// was saved for a different number of studies, the article said it was pooled across the listed ones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ROOT = new URL('../../../../', import.meta.url);
function render(nStudies, k) {
  const els = {};
  const el = id => (els[id] = els[id] || { innerHTML: '', textContent: '', hidden: true, addEventListener() {} });
  const c = {
    console, document: { readyState: 'complete', getElementById: el, addEventListener() {} },
    MaStudies: { read: () => Array.from({ length: nStudies }, (_, i) => ({ label: 'S' + i, est: -0.1 * (i + 1), se: 0.1 })) },
    MaPooled: { read: () => [{ pointEstimate: 0.8, ciLo: 0.7, ciHi: 0.9, scale: 'ratio', measure: 'RR', k }] },
  };
  c.window = c;
  vm.createContext(c);
  for (const f of ['shared/ma-core.js', 'synthesis-journal/synthesis-journal.js']) {
    vm.runInContext(readFileSync(new URL(f, ROOT), 'utf8'), c, { filename: f });
  }
  return els.demoBanner;
}

test('different k: the page warns', () => {
  const b = render(6, 3);
  assert.equal(b.hidden, false);
  assert.match(b.textContent, /k = 3 studies, but the shared study list has 6/);
});

test('same k: no warning', () => {
  assert.equal(render(4, 4).hidden, true);
});
