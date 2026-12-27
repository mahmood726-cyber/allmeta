'use strict';
/**
 * copas-advanced.test.cjs -- copas/copas-advanced.js: the nlevels, levels, slope, left and rho.bound
 * settings of metasens::copas() (metasens 1.5-3), their refusals, and the R script of a fit.
 *
 *   node --test copas/tests/copas-advanced.test.cjs      (from the repo root)
 *
 * What R does with each refused value was recorded by running metasens 1.5-3 (lane p21v, ref.json
 * "invalid" and explore/e1.log); it is quoted next to the test that relies on it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const CC = require(path.join(__dirname, '..', '..', 'shared', 'copas-core.js'));
const ADV = require(path.join(__dirname, '..', 'copas-advanced.js'));

const P = (raw) => ADV.parseSettings(raw);
const refuses = (raw, re) => {
  const r = P(raw);
  assert.ok(r.error, `${JSON.stringify(raw)} was accepted: ${JSON.stringify(r.settings)}`);
  assert.match(r.error.message, re, JSON.stringify(raw));
  return r.error;
};
// E2 of the lane corpus: meta::Fleiss1993cont, metacont(sm = "SMD"), 17 significant digits.
const E2 = {
  TE: [-0.33987608706700995, -0.56588966449166411, -0.29990886292496721, 0.12502359141089953, -0.73444411169033397],
  seTE: [0.39552625888036347, 0.23544243787133151, 0.240461349681032, 0.31656842490800702, 0.52152544633357056],
};

test('blank settings pass no argument (R defaults apply)', () => {
  const r = P({ nlevels: '', levels: ' ', slope: '', left: 'auto', rho_bound: '' });
  assert.equal(r.error, null);
  assert.deepEqual(r.settings, {});
  assert.deepEqual(ADV.engineArgs(r.settings), {});
});

test('nlevels: a whole number 0..10000, never a truncated token', () => {
  assert.equal(P({ nlevels: '5' }).settings.nlevels, 5);
  assert.equal(P({ nlevels: '0' }).settings.nlevels, 0);        // R accepts 0 (pretty(n = 0))
  assert.equal(P({ nlevels: '10000' }).settings.nlevels, 10000);
  // R: "-1" -> error "invalid 'n' argument"; "2.5" -> accepted and truncated silently.
  for (const v of ['5oops', '-1', '2.5', '10001', 'Inf', '1e2x']) refuses({ nlevels: v }, /nlevels/);
});

test('levels: finite numbers, comma and/or space separated, order and duplicates kept', () => {
  assert.deepEqual(P({ levels: '0.1 0.2, 0.3' }).settings.levels, [0.1, 0.2, 0.3]);
  assert.deepEqual(P({ levels: '-0.064139104, -0.12027124, -0.064139104' }).settings.levels,
    [-0.064139104, -0.12027124, -0.064139104]);
  for (const v of ['0.1,,0.2', 'abc', 'Inf', '0.1;0.2', '0.1,', ',0.1', 'NaN']) refuses({ levels: v }, /levels/);
  refuses({ levels: Array.from({ length: 10001 }, (_, i) => String(i)).join(',') }, /levels/);
});

test('slope: any finite number, zero kept; NaN/Inf refused', () => {
  assert.equal(P({ slope: '-2.125' }).settings.slope, -2.125);
  assert.ok(Object.is(P({ slope: '0' }).settings.slope, 0));
  // R: slope = NA or Inf is accepted and returns only the no-selection point.
  for (const v of ['-2x', 'NaN', 'Inf', '-Inf']) refuses({ slope: v }, /slope/);
});

test('left: automatic, TRUE and FALSE are three different arguments (FALSE is a boolean)', () => {
  assert.ok(!('left' in P({ left: 'auto' }).settings));
  assert.equal(P({ left: 'true' }).settings.left, true);
  assert.ok(Object.is(P({ left: 'false' }).settings.left, false));
  assert.ok(Object.is(ADV.engineArgs(P({ left: 'false' }).settings).left, false));
  refuses({ left: 'maybe' }, /left/);
});

test('rho.bound: 0 < bound <= 1 (R accepts 1)', () => {
  assert.equal(P({ rho_bound: '1' }).settings.rho_bound, 1);
  assert.equal(P({ rho_bound: '0.5' }).settings.rho_bound, 0.5);
  // R 1.5-3: 0 and -0.5 -> "subscript out of bounds"; 1.5 -> 'argument "min" is missing, with no default'.
  for (const v of ['0', '-0.5', '1.5', '0.99junk', 'Inf']) refuses({ rho_bound: v }, /rho\.bound/);
});

test('every refusal names its setting and the accepted range, and never echoes the raw text', () => {
  const e = refuses({ rho_bound: '<img src=x>' }, /rho\.bound/);
  assert.equal(e.field, 'rho_bound');
  assert.ok(!/</.test(e.message), 'the message must not carry the typed text (it reaches innerHTML)');
  assert.match(refuses({ rho_bound: '0' }, /rho\.bound/).message, /greater than 0 and at most 1/);
  // R 1.5-3 (lane ref.log): 0 -> "object 'junk0' not found", -0.5 -> "subscript out of bounds": the message must not
  // claim one error message for both.
  assert.ok(!/"subscript out of bounds" for 0 or less/.test(refuses({ rho_bound: '0' }, /rho\.bound/).message));
});

test('engine: nlevels = 0 reaches pretty() as 0 (R) instead of becoming 10; the default stays 10', () => {
  const fit0 = CC.copas({ TE: E2.TE, seTE: E2.seTE, ngrid: 5, nlevels: 0 });
  assert.equal(fit0.refused, null);
  assert.equal(fit0.nlevels_arg, 0);
  assert.deepEqual(fit0.pretty_levels, CC.rPretty(fit0.TE_contour, 0));
  const fitd = CC.copas({ TE: E2.TE, seTE: E2.seTE, ngrid: 5 });
  assert.equal(fitd.nlevels_arg, 10);
  assert.deepEqual(fitd.pretty_levels, CC.rPretty(fitd.TE_contour, 10));
});

test('advantage: supplied levels with no contour line are refused with the surface range (R: "subscript out of bounds")', () => {
  const st = P({ levels: '100, 200' }).settings;
  const fit = CC.copas(Object.assign({ TE: E2.TE, seTE: E2.seTE, ngrid: 5 }, ADV.engineArgs(st)));
  assert.equal(fit.n_contour_lines, 0);
  const why = ADV.noContourReason(fit, st);
  assert.ok(why, 'not refused');
  assert.match(why, /no contour line/);
  const lo = Math.min(...fit.TE_contour), hi = Math.max(...fit.TE_contour);
  assert.ok(why.includes(lo.toFixed(4)) && why.includes(hi.toFixed(4)), why);
  assert.equal(ADV.noContourReason(CC.copas({ TE: E2.TE, seTE: E2.seTE, ngrid: 5 }), {}), null);
  const inRange = P({ levels: String((lo + hi) / 2) }).settings;
  assert.equal(ADV.noContourReason(CC.copas(Object.assign({ TE: E2.TE, seTE: E2.seTE, ngrid: 5 }, ADV.engineArgs(inRange))), inRange), null);
});

test('advantage: an nlevels whose pretty() levels give no contour line is refused too (R stops; default path unchanged)', () => {
  // Lane corpus item K10 (seed 26113010): R 1.5-3 copas(nlevels = 0) stops with "subscript out of bounds";
  // on the page's surface (0.1029 to 0.1932) pretty(n = 0) gives levels 0.1 and 0.2 and no contour line.
  const fit = { refused: null, n_contour_lines: 0, TE_contour: [0.1029, 0.1931] };
  assert.match(ADV.noContourReason(fit, { nlevels: 0 }) || '', /no contour line/);
  assert.equal(ADV.noContourReason(fit, {}), null, 'a default fit is never refused here (displayed output unchanged)');
  assert.equal(ADV.noContourReason(Object.assign({}, fit, { n_contour_lines: 2 }), { nlevels: 0 }), null);
});

function script(extra) {
  return ADV.rScript(Object.assign({
    TE: [0.1, -0.30000000000000004, 1e-7], seTE: [0.2, 0.3, 0.4],
    labels: ['a"b', 'back\\slash', 'new\nline\u0000x'], titles: { title: 'T "1"', complab: '', outclab: '' },
    method_tau: 'DL', ngrid: 10, level_ma: 0.95, sign_rsb: 0.1, settings: {}, shown: { te: NaN },
  }, extra));
}

test('advantage: the R script of a fit carries its inputs, settings and versions, deterministically', () => {
  const s = script({ settings: { nlevels: 5, levels: [0, -0.1, 0], slope: 0, left: false, rho_bound: 0.95 } });
  assert.equal(s, script({ settings: { nlevels: 5, levels: [0, -0.1, 0], slope: 0, left: false, rho_bound: 0.95 } }));
  for (const term of ['nlevels = 5', 'levels = c(0, -0.1, 0)', 'slope = 0', 'left = FALSE', 'rho.bound = 0.95',
    'ngrid = 10', 'level.ma = 0.95', 'sign.rsb = 0.1', 'method.tau = "DL"', 'packageVersion("metasens")',
    'packageVersion("meta")', '"1.5.3"', '"8.5.0"', 'title = "T \\"1\\""', 'sessionInfo()'])
    assert.ok(s.includes(term), term);
  assert.ok(!/hakn/.test(s), 'meta 8.5-0 warns that hakn is deprecated');
  assert.ok(!/complab/.test(s), 'an empty title field is not passed');
  assert.ok(s.includes('TE <- c(0.1, -0.30000000000000004, 1e-7)'), 'shortest round-trip doubles');
  assert.ok(s.includes('"a\\"b"') && s.includes('"back\\\\slash"') && s.includes('"new\\nline\\ufffdx"'), s);
  // the arguments passed to metasens::copas(), not the fields of its result that the script reads afterwards
  const plain = script({}).split('\n').find(l => l.startsWith('fit <- metasens::copas('));
  for (const arg of ['nlevels', 'levels =', 'slope', 'left =', 'rho.bound']) assert.ok(!plain.includes(arg), arg);
});

test('the page loads the module after the engine and offers every control', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const core = html.indexOf('src="../shared/copas-core.js"'), adv = html.indexOf('src="copas-advanced.js"');
  assert.ok(core >= 0 && adv > core, 'copas-advanced.js must load after copas-core.js');
  for (const id of ['opt-nlevels', 'opt-levels', 'opt-slope', 'opt-left', 'opt-rhobound', 'btn-rscript'])
    assert.match(html, new RegExp('id="' + id + '"'), id);
  for (const id of ['opt-nlevels', 'opt-levels', 'opt-slope', 'opt-left', 'opt-rhobound'])
    assert.match(html, new RegExp('<label[^>]*for="' + id + '"'), 'label for ' + id);
});
