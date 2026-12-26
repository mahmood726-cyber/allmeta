// RoB 2 per-domain judgements against the published algorithm flowcharts
// (Cochrane RoB 2 full guidance, 22 Aug 2019, "Algorithm for suggested judgement of risk of bias ...",
// pages 6, 10, 16, 19, 23; effect of assignment to intervention). The oracle below is a separate
// transcription of each figure as arrow paths (not the page's code): every answer combination of every domain
// is compared with window.__almRoB2.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = fileURLToPath(new URL('../../../../', import.meta.url));
const A = ['Y', 'PY', 'PN', 'N', 'NI'];
const set = (...a) => new Set(a);
const YY = set('Y', 'PY'), NN = set('PN', 'N'), NI = set('NI');
const in_ = (s, v) => s.has(v);
// Each domain: list of [conditions, result]; first matching path wins. Conditions: question -> set of answers on the arrow.
const PATHS = {
  D1: [ // Figure p.6
    [{ '1.2': set('Y', 'PY'), '1.1': set('Y', 'PY', 'NI'), '1.3': set('PN', 'N', 'NI') }, 'low'],
    [{ '1.2': set('Y', 'PY'), '1.1': set('Y', 'PY', 'NI'), '1.3': YY }, 'some'],
    [{ '1.2': set('Y', 'PY'), '1.1': NN }, 'some'],
    [{ '1.2': NI, '1.3': set('PN', 'N', 'NI') }, 'some'],
    [{ '1.2': NI, '1.3': YY }, 'high'],
    [{ '1.2': NN }, 'high'],
  ],
  D3: [ // p.16
    [{ '3.1': YY }, 'low'],
    [{ '3.1': set('PN', 'N', 'NI'), '3.2': YY }, 'low'],
    [{ '3.1': set('PN', 'N', 'NI'), '3.2': set('PN', 'N', 'NI'), '3.3': NN }, 'low'],
    [{ '3.1': set('PN', 'N', 'NI'), '3.2': set('PN', 'N', 'NI'), '3.3': set('Y', 'PY', 'NI'), '3.4': NN }, 'some'],
    [{ '3.1': set('PN', 'N', 'NI'), '3.2': set('PN', 'N', 'NI'), '3.3': set('Y', 'PY', 'NI'), '3.4': set('Y', 'PY', 'NI') }, 'high'],
  ],
  D5: [ // p.23
    [{ '5.2': YY }, 'high'], [{ '5.3': YY }, 'high'],
    [{ '5.2': NN, '5.3': NN, '5.1': YY }, 'low'],
    [{ '5.2': NN, '5.3': NN, '5.1': set('PN', 'N', 'NI') }, 'some'],
    [{}, 'some'], // at least one NI, neither Y/PY
  ],
};
const rank = { low: 0, some: 1, high: 2 };
function match(path, a) { return Object.entries(path).every(([q, s]) => s.has(a[q])); }
function byPaths(d, a) { for (const [p, r] of PATHS[d]) if (match(p, a)) return r; throw new Error('no path ' + d + JSON.stringify(a)); }
function d2(a) { // p.10: Part 1 (2.1-2.5), Part 2 (2.6-2.7), domain = worse of the two
  let p1;
  if (NN.has(a['2.1']) && NN.has(a['2.2'])) p1 = 'low';
  else if (NN.has(a['2.3'])) p1 = 'low';
  else if (a['2.3'] === 'NI') p1 = 'some';
  else if (NN.has(a['2.4'])) p1 = 'some';
  else p1 = YY.has(a['2.5']) ? 'some' : 'high';
  let p2;
  if (YY.has(a['2.6'])) p2 = 'low'; else p2 = NN.has(a['2.7']) ? 'some' : 'high';
  return rank[p1] >= rank[p2] ? p1 : p2;
}
function d4(a) { // p.19
  if (YY.has(a['4.1'])) return 'high';
  if (YY.has(a['4.2'])) return 'high';
  const top = NN.has(a['4.2']); // N/PN -> upper chain; NI -> lower chain
  const best = top ? 'low' : 'some';
  if (NN.has(a['4.3'])) return best;
  if (NN.has(a['4.4'])) return best;
  return NN.has(a['4.5']) ? 'some' : 'high';
}
const DOM = { D1: ['1.1', '1.2', '1.3'], D2: ['2.1', '2.2', '2.3', '2.4', '2.5', '2.6', '2.7'], D3: ['3.1', '3.2', '3.3', '3.4'], D4: ['4.1', '4.2', '4.3', '4.4', '4.5'], D5: ['5.1', '5.2', '5.3'] };
const oracle = (d, a) => d === 'D2' ? d2(a) : d === 'D4' ? d4(a) : byPaths(d, a);
function* combos(qs) { const n = qs.length, t = A.length ** n; for (let i = 0; i < t; i++) { const a = {}; let x = i; for (const q of qs) { a[q] = A[x % 5]; x = Math.floor(x / 5); } yield a; } }

test('RoB 2 domain judgements equal the published flowcharts for every answer combination', async () => {
  const b = await chromium.launch(); const pg = await b.newPage();
  await pg.goto('file://' + root + 'rob2/index.html');
  await pg.waitForFunction(() => typeof window.__almRoB2 === 'function');
  const bad = [];
  let n = 0;
  for (const [d, qs] of Object.entries(DOM)) {
    const all = [...combos(qs)];
    const got = await pg.evaluate(([d, all]) => all.map(a => window.__almRoB2({ [d]: a })[d]), [d, all]);
    all.forEach((a, i) => { n++; const want = oracle(d, a); if (got[i] !== want && bad.length < 10) bad.push({ d, a, got: got[i], want }); });
  }
  await b.close();
  assert.equal(n, 125 + 78125 + 625 + 3125 + 125);
  assert.deepEqual(bad, []);
});
