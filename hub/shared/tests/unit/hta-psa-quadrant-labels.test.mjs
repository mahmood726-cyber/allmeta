// HTA Pro PSA: the quadrant shares written to the results (and to psa.json in the export) must carry the labels of
// the cost-effectiveness plane, effect on the x axis and cost on the y axis: SE = more effective and less costly
// (dominant), NW = less effective and more costly (dominated). ui/outputFormat.js and the pooled model already use
// that convention; PSAEngine.computeQuadrants had the two labels the other way round.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE } from './_hta_load.mjs';

const { PSAEngine } = loadHTA([...CORE, 'engine/markov.js', 'engine/psa.js'], ['PSAEngine']);

test('PSA quadrants: a strategy that always saves money and adds QALYs is 100% SE (dominant)', () => {
  const q = new PSAEngine({ seed: 1 }).computeQuadrants([-500, -200, -10], [0.4, 0.1, 0.02]);
  assert.deepEqual([q.NE, q.NW, q.SE, q.SW], [0, 0, 1, 0]);
});

test('PSA quadrants: a strategy that always costs more and loses QALYs is 100% NW (dominated)', () => {
  const q = new PSAEngine({ seed: 1 }).computeQuadrants([500, 200, 10], [-0.4, -0.1, -0.02]);
  assert.deepEqual([q.NE, q.NW, q.SE, q.SW], [0, 1, 0, 0]);
});

test('PSA quadrants: mixed draws, and NE and SW keep their meaning', () => {
  // (dC, dE): NE, NE, SE, NW, NW, NW, SW, SW, SW, SW
  const dC = [10, 20, -5, 7, 8, 9, -1, -2, -3, -4];
  const dE = [0.1, 0.2, 0.3, -0.1, -0.2, -0.3, -0.1, -0.2, -0.3, -0.4];
  const q = new PSAEngine({ seed: 1 }).computeQuadrants(dC, dE);
  assert.deepEqual([q.NE, q.SE, q.NW, q.SW], [0.2, 0.1, 0.3, 0.4]);
});
