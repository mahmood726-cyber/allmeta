// transitivity (shared/transitivity-v1.js) against base R. Fixture: transitivity-r-validation.json, written by
// transitivity-r-validation.R: 60 modifier tables for the transitivity screen (node means, range, sd, CV) and 60
// trial-versus-target pairs for the representativeness map (standardised and relative difference). The page is a
// descriptive screen; this pins its arithmetic to R's mean(), sd() and the stated definitions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const T = require('../../../../shared/transitivity-v1.js');
const FX = JSON.parse(readFileSync(new URL('./transitivity-r-validation.json', import.meta.url), 'utf8'));
let worst = 0;
const close = (a, b, msg) => { const d = Math.abs(a - b) / Math.max(Math.abs(b), 1e-12); if (d > worst) worst = d; assert.ok(d < 1e-10, `${msg}: ${a} vs R ${b}`); };

test('transitivity: node means, range, spread and CV equal base R', () => {
  assert.equal(FX.transitivity.length, 60);
  for (const c of FX.transitivity) {
    const trials = c.node.map((n, i) => ({ node: n, mods: { m: c.value[i] === null ? undefined : c.value[i] } }));
    const r = T.assessTransitivity({ trials, modifiers: [{ id: 'm', name: 'm' }] }).modifiers[0];
    if (c.nodes.length < 2) { assert.equal(r.status, 'na', c.id); continue; }
    c.nodes.forEach((n, i) => close(r.nodeMeans[n], c.nodeMeans[i], `${c.id} mean ${n}`));
    for (const k of ['min', 'max', 'overallMean']) close(r[k], c[k], `${c.id} ${k}`);
    close(r.range, c.range, `${c.id} range`); close(r.spread, c.spread, `${c.id} sd`);
    if (c.cv === null) { assert.equal(r.cv, null, `${c.id}: CV given for a modifier that is not strictly positive`); assert.equal(r.status, 'na'); }
    else { close(r.cv, c.cv, `${c.id} CV`); assert.equal(r.status, c.cv > 0.15 ? 'flag' : 'ok', c.id); }
  }
});

test('transitivity: representativeness differences equal base R', () => {
  assert.equal(FX.representativeness.length, 60);
  for (const c of FX.representativeness) {
    const sd = v => (v === null ? undefined : v);
    const r = T.assessRepresentativeness({ modifiers: [{ id: 'm', name: 'm' }], trial: { m: { mean: c.trialMean, sd: sd(c.trialSd) } }, target: { m: { mean: c.targetMean, sd: sd(c.targetSd) } } }).modifiers[0];
    close(r.diff, c.diff, `${c.id} diff`);
    if (c.stdDiff === null) assert.equal(r.stdDiff, null, c.id); else close(r.stdDiff, c.stdDiff, `${c.id} stdDiff`);
    if (c.relDiff === null) assert.equal(r.relDiff, null, c.id); else close(r.relDiff, c.relDiff, `${c.id} relDiff`);
  }
});

test('transitivity: largest relative difference (printed for the record)', () => { console.log('transitivity max relative difference vs R:', worst); });
