// [B4] nma, KNOWN_BUGS A1: netmeta pairwise() output pasted into the page must not reverse every estimate.
// Runs the page's own parser (contrastCells + parseContrasts, lifted verbatim from nma/index.html) and the
// shared engine, and compares with netmeta (tests/fixtures/b4-nma-pairwise-reference.R).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const html = read('nma/index.html');
function lift(name) {
  const start = html.indexOf('function ' + name + '(');
  assert.ok(start >= 0, 'page defines ' + name);
  let depth = 0, i = html.indexOf('{', start);
  for (; i < html.length; i++) { if (html[i] === '{') depth++; else if (html[i] === '}' && --depth === 0) break; }
  return html.slice(start, i + 1);
}
const ctx = createContext({});
ctx.window = ctx;
runInContext(read('shared/nma-multiarm-v1.js'), ctx);
runInContext(lift('contrastCells') + '\n' + lift('parseContrasts') + '\nthis.parseContrasts = parseContrasts;', ctx);
const ref = JSON.parse(read('tests/fixtures/b4-nma-pairwise-reference.json'));
const pasted = read('tests/fixtures/b4-nma-pairwise-input.csv');
const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));

test('netmeta pairwise() output is read in netmeta\'s direction (treat1 minus treat2)', () => {
  const parsed = ctx.parseContrasts(pasted);
  assert.equal(parsed.warnings.length, 0, 'pasted pairwise() output is accepted: ' + JSON.stringify(parsed.warnings));
  const a = ctx.AlmNmaMultiarm.analyse(parsed.rows, { randomCi: 'classic' });
  assert.ok(a.ok, a.error);
  const R = ref.smoking, idx = R.treatments.map((t) => a.treatments.indexOf(t));
  let worst = 0;
  for (let i = 0; i < R.treatments.length; i++) for (let j = 0; j < R.treatments.length; j++) {
    if (i === j) continue;
    const page = a.common.TE[idx[i]][idx[j]], net = R.TE_common[i][j];
    worst = Math.max(worst, rel(page, net));
    assert.ok(rel(page, net) <= 1e-9, `common effect ${R.treatments[i]} vs ${R.treatments[j]}: page ${page}, netmeta ${net}`);
    assert.ok(rel(a.random.TE[idx[i]][idx[j]], R.TE_random[i][j]) <= 1e-9, `random effect ${R.treatments[i]} vs ${R.treatments[j]}`);
    assert.ok(rel(a.common.seTE[idx[i]][idx[j]], R.seTE_common[i][j]) <= 1e-9, 'SE');
  }
  assert.ok(rel(a.Q, R.Q) <= 1e-9 && rel(a.tau2, R.tau2) <= 1e-9, 'Q and tau2');
  assert.ok(Math.abs(a.I2 - R.I2) <= 1e-9 && Math.abs(a.lowerI2 - R.lower_I2) <= 1e-9 && Math.abs(a.upperI2 - R.upper_I2) <= 1e-9, 'I2 and its CI');
});

test('the page says it converted the direction, so the reader knows', () => {
  const parsed = ctx.parseContrasts(pasted);
  assert.ok(Array.isArray(parsed.notes) && parsed.notes.some((n) => /pairwise\(\)/.test(n) && /treat1 minus treat2/.test(n)),
    'a visible note names pairwise() and its direction');
});

test('the page\'s own header and headerless input keep the page convention (treatment2 minus treatment1)', () => {
  const own = 'study,treatment1,treatment2,estimate,se\ns1,A,B,0.5,0.1\ns2,B,C,0.2,0.1\ns3,A,C,0.6,0.1';
  const bare = 's1,A,B,0.5,0.1\ns2,B,C,0.2,0.1\ns3,A,C,0.6,0.1';
  for (const text of [own, bare]) {
    const p = ctx.parseContrasts(text);
    assert.equal(p.warnings.length, 0, JSON.stringify(p.warnings));
    assert.equal(p.rows[0].est, 0.5, 'estimate kept as entered');
    assert.ok(!(p.notes || []).length, 'no conversion note');
  }
});

test('non-estimable I2 interval: engine returns null, as netmeta returns NA', () => {
  // netmeta's TE is treat1 minus treat2, the engine's estimate is t2 minus t1, so the treatments are swapped.
  const rows = ref.triangle.rows.map((r) => ({ study: r.studlab, t1: r.treat2, t2: r.treat1, est: r.TE, se: r.seTE }));
  const a = ctx.AlmNmaMultiarm.analyse(rows, { randomCi: 'classic' });
  assert.ok(a.ok);
  assert.equal(a.df, ref.triangle.df);
  assert.ok(rel(a.Q, ref.triangle.Q) <= 1e-9);
  assert.equal(ref.triangle.lower_I2_is_na, true);
  assert.equal(a.lowerI2, null); assert.equal(a.upperI2, null);
});
