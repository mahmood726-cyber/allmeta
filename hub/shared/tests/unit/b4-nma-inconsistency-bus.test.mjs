// [B4] nma-inconsistency "Load from bus" must not drop data silently. A continuous (MD/SMD) pair whose arms lack
// sample sizes cannot be converted; the import used toContrasts(), which skips such pairs without a word, so the
// page analysed a smaller network as if it were the bus network. It must refuse and name the study and pair, as the
// nma page does (P04-R8). Its binary conversion is pinned against metafor::escalc in the page's replay corpus
// (validate/corpus, 'eight R-checked bus transformations'); the control below keeps that convention.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { harness } from './p16-ui-harness.mjs';

const get = (h, id) => h.document.getElementById(id);
async function load(env) {
  const h = harness();
  get(h, 'f-model').value = 'FE';
  assert.equal(h.c.MaComparisons.write(env), true);
  get(h, 'btn-bus-load').click();
  await h.advance(100);
  return h;
}
const md = studies => ({ _schema: 'ma-comparisons-v1', effectMeasure: 'MD', studies });
const complete = [
  { id: 'ab', arms: [{ treatment: 'A', mean: 5, sd: 2, n: 50 }, { treatment: 'B', mean: 4, sd: 2, n: 50 }] },
  { id: 'bc', arms: [{ treatment: 'B', mean: 4, sd: 2, n: 40 }, { treatment: 'C', mean: 3.5, sd: 2, n: 40 }] },
  { id: 'ac', arms: [{ treatment: 'A', mean: 5, sd: 2, n: 60 }, { treatment: 'C', mean: 3, sd: 2, n: 60 }] },
];

test('a continuous pair without sample sizes is refused by name, not silently dropped', async () => {
  const h = await load(md([...complete, { id: 'NoN', arms: [{ treatment: 'A', mean: 6, sd: 2 }, { treatment: 'C', mean: 3, sd: 2, n: 30 }] }]));
  const r = h.c._almLastInco();
  assert.equal(r.status, 'refused', 'a reduced network must not be analysed as the bus network');
  assert.match(r.reason, /^Load from bus refused: .*NoN.*A vs C.*sample size/);
  assert.doesNotMatch(get(h, 'src').value, /"ab"/, 'the input box is left unchanged');
});

test('control: a complete continuous bus imports every study (MD = mean difference, SE from sd and n)', async () => {
  const h = await load(md(complete)), r = h.c._almLastInco();
  assert.notEqual(r.status, 'refused', r.reason);
  const lines = get(h, 'src').value.trim().split('\n');
  assert.equal(lines.length, 3);
  const ab = lines.find(l => l.includes('"ab"')).split(',').map(x => x.replace(/"/g, ''));
  assert.equal(Number(ab[2]), 1);
  assert.ok(Math.abs(Number(ab[3]) - Math.sqrt(4 / 50 + 4 / 50)) <= 1e-15);
});

test('control: binary import keeps the escalc convention pinned by the replay corpus (RR zero cell: n + 1)', async () => {
  const env = { _schema: 'ma-comparisons-v1', effectMeasure: 'RR', studies: [
    { id: 's1', arms: [{ treatment: 'A', events: 0, n: 40 }, { treatment: 'B', events: 9, n: 45 }] },
    { id: 's2', arms: [{ treatment: 'B', events: 3, n: 50 }, { treatment: 'C', events: 8, n: 55 }] },
    { id: 's3', arms: [{ treatment: 'A', events: 5, n: 48 }, { treatment: 'C', events: 10, n: 52 }] },
  ] };
  const h = await load(env);
  const s1 = get(h, 'src').value.split('\n').find(l => l.includes('"s1"')).split(',').map(x => x.replace(/"/g, ''));
  assert.ok(Math.abs(Number(s1[2]) - Math.log((0.5 / 41) / (9.5 / 46))) <= 1e-15);
});
