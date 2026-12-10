// [B4] nma, KNOWN_BUGS B9: the "Load from extraction" import must hand the analysis exactly the contrasts on the
// extraction bus. (a) No rounding of small effects or of standard errors; (b) no study dropped, merged or refused
// because its ID contains CSV syntax. Runs the page's own import path (busContrastsText, contrastCells,
// parseContrasts, lifted verbatim from nma/index.html) with the real bus (shared/ma-comparisons-v1.js) and the
// shared engine, and compares with netmeta (tests/fixtures/b4-nma-extraction-reference.R).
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
const ref = JSON.parse(read('tests/fixtures/b4-nma-extraction-reference.json'));

// One fresh page context per scenario: Extract writes the arms to the bus with the real writer, then the page
// imports them with its own code.
function importScenario(sc) {
  const store = new Map();
  const ctx = createContext({ localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) } });
  ctx.window = ctx;
  runInContext(read('shared/ma-comparisons-v1.js'), ctx);
  runInContext(read('shared/nma-multiarm-v1.js'), ctx);
  runInContext(['contrastCells', 'parseContrasts', 'busContrastsText'].map(lift).join('\n') +
    '\nthis.parseContrasts = parseContrasts; this.busContrastsText = busContrastsText;', ctx);
  assert.equal(ctx.MaComparisons.write({ _schema: 'ma-comparisons-v1', effectMeasure: sc.effectMeasure, studies: sc.studies }), true,
    'the bus accepts the arm-level data');
  const bus = ctx.busContrastsText();
  assert.ok(bus && !bus.error, 'import is not refused: ' + JSON.stringify(bus && bus.error));
  const parsed = ctx.parseContrasts(bus.text);
  const direct = ctx.MaComparisons.toContrasts(ctx.MaComparisons.read());
  return { ctx, bus, parsed, direct };
}
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
// Tolerance on the netmeta comparison. For the precision scenario (SEs of order 1e-4 with a three-arm study) netmeta
// 3.6.1 is itself not scale-equivariant beyond about 1e-8 relative: fitting the same data multiplied by 1000 moves its
// TE.common by 7e-9 relative (and onto the engine's value). The full-precision control below measures 1.1e-8 for
// that scenario, so it is compared at 1e-7; the six-decimal rounding this guards against is 3.8e-4. The exact-equality
// test on the imported rows is the strict check for (a). The label scenarios agree to 1e-13 and use 1e-9.
const TOL = { precision: 1e-7, separators: 1e-9, silent: 1e-9 };
function compareWithNetmeta(ctx, rows, R, tol) {
  const a = ctx.AlmNmaMultiarm.analyse(rows, { randomCi: 'classic' });
  assert.ok(a.ok, 'analysis runs: ' + a.error);
  const idx = R.treatments.map((t) => a.treatments.indexOf(t));
  for (let i = 0; i < R.treatments.length; i++) for (let j = 0; j < R.treatments.length; j++) {
    if (i === j) continue;
    const name = `${R.treatments[i]} vs ${R.treatments[j]}`;
    for (const [model, key, page] of [['common', 'TE_common', a.common.TE], ['common', 'seTE_common', a.common.seTE],
      ['random', 'TE_random', a.random.TE], ['random', 'seTE_random', a.random.seTE]]) {
      const got = page[idx[i]][idx[j]], want = R[key][i][j];
      assert.ok(rel(got, want) <= tol, `${key} ${name} (${model}): page ${got}, netmeta ${want}, relative difference ${rel(got, want)}`);
    }
  }
  if (R.tau2 > 0) assert.ok(rel(a.tau2, R.tau2) <= tol, `tau2: page ${a.tau2}, netmeta ${R.tau2}`);
  else assert.ok(Math.abs(a.tau2) <= 1e-15, `tau2: page ${a.tau2}, netmeta 0`);
  assert.ok(rel(a.Q, R.Q) <= tol, `Q: page ${a.Q}, netmeta ${R.Q}`);
  return a;
}

test('control: the engine on the bus contrasts at full precision matches netmeta (no import involved)', () => {
  for (const name of ['precision', 'separators', 'silent']) {
    const { ctx, direct } = importScenario(ref[name]);
    const rows = direct.map((c) => ({ study: c.study, t1: c.treatment2, t2: c.treatment1, est: c.te, se: c.se }));
    compareWithNetmeta(ctx, rows, ref[name], TOL[name]);
  }
});

test('(a) imported effects and SEs equal the bus contrasts exactly (no rounding to six decimals)', () => {
  const { parsed, direct } = importScenario(ref.precision);
  assert.equal(parsed.warnings.length, 0, 'no warnings: ' + JSON.stringify(parsed.warnings));
  assert.equal(parsed.rows.length, direct.length, 'every contrast imported');
  direct.forEach((c, i) => {
    const r = parsed.rows[i];
    assert.equal(r.est, c.te, `${c.study} ${c.treatment1}/${c.treatment2}: imported estimate ${r.est}, bus ${c.te}`);
    assert.equal(r.se, c.se, `${c.study} ${c.treatment1}/${c.treatment2}: imported SE ${r.se}, bus ${c.se}`);
  });
});

test('(a) small effects: imported analysis matches netmeta', () => {
  const { ctx, parsed } = importScenario(ref.precision);
  compareWithNetmeta(ctx, parsed.rows, ref.precision, TOL.precision);
});

for (const name of ['separators', 'silent']) {
  test(`(b) study IDs with CSV syntax (${name}): every study kept, none merged, analysis matches netmeta`, () => {
    const R = ref[name];
    const { ctx, parsed } = importScenario(R);
    assert.equal(parsed.warnings.length, 0, 'imported text is accepted: ' + JSON.stringify(parsed.warnings));
    const ids = [...new Set(parsed.rows.map((r) => r.study))];
    assert.equal(JSON.stringify(ids), JSON.stringify(R.study_ids), 'imported study IDs equal the IDs on the bus');
    assert.equal(parsed.rows.length, R.m, 'imported contrasts');
    const a = compareWithNetmeta(ctx, parsed.rows, R, TOL[name]);
    assert.equal(a.k, R.k, 'number of studies in the analysis');
  });
}

test('control: comment lines typed by a user are still ignored', () => {
  const { ctx } = importScenario(ref.separators);
  const p = ctx.parseContrasts('# a comment\ns1, A, B, 0.5, 0.1\n#s2, A, C, 0.6, 0.1\ns3, B, C, 0.2, 0.1');
  assert.equal(p.warnings.length, 0);
  assert.equal(p.rows.length, 2);
});

// Codex second opinion on ff8482f8: a line break inside a quoted study ID was split before the quotes were read.
for (const [name, id] of [['LF', 'Smith\n2020'], ['CRLF', 'Smith\r\n2020'], ['a blank line', 'Smith\n\n#2020'], ['quotes and commas', 'Smith, "A"\n"B", 2020']]) {
  test(`(b) a study ID with ${name} inside keeps its contrast and its ID`, () => {
    const { ctx } = importScenario(ref.separators);
    const label = (s) => '"' + s.replace(/"/g, '""') + '"';
    const p = ctx.parseContrasts(`${label(id)}, "B", "A", -1, 1\nPlain, A, C, 0.5, 0.2`);
    assert.equal(JSON.stringify(p.warnings), '[]');
    assert.equal(JSON.stringify(p.rows.map((r) => [r.study, r.t1, r.t2, r.est, r.se])),
      JSON.stringify([[id, 'B', 'A', -1, 1], ['Plain', 'A', 'C', 0.5, 0.2]]));
  });
}
test('control: an unclosed quote still refuses, naming its own row, and hides no later row', () => {
  const { ctx } = importScenario(ref.separators);
  const p = ctx.parseContrasts('"Smith, A, B, 1, 1\ns2, A, C, 0.6, 0.1\ns3, A, C, oops, 0.1');
  assert.equal(p.rows.length, 0);
  assert.equal(p.warnings.length, 2);
  assert.match(p.warnings[0], /Row 1: invalid CSV quoting/);
  assert.match(p.warnings[1], /Row 3 /);
});
