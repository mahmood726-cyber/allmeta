import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// B11 page-fault lane: the living-meta page must say what it does.
//  (1) Search / Extraction routes were one-line placeholders -> labelled "not implemented here".
//  (2) The analysis route ran only on the built-in BCG demo -> it takes pasted/CSV dated studies, refusing bad input.
//  (3) Footer said metafor 4.4-0; the repo's R check fixtures pin metafor 4.8.0 (R 4.5.1; living-meta-r-validation.json,
//      living-meta-real-corpus-r-validation.json) and metafor 5.2.1 (R 4.6.0; audit5, built-in validation page).
const html = readFileSync(new URL('../../../../living-meta/living-meta-complete.html', import.meta.url), 'utf8');
function lma() {
  const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1])
    .filter(s => /LMA\.(pchisq|calculateQ|eggerTest|metaAnalysisLarge|parseStudyCsv|setupRoutes)\s*=/.test(s));
  const sink = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : sink), apply: () => sink, construct: () => sink });
  const c = { console: { log() {}, warn() {}, error() {}, info() {} }, Math, Date, setTimeout: () => 0, clearTimeout() {}, addEventListener() {},
    document: sink, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, navigator: {}, location: { href: '' } };
  c.window = c;
  vm.createContext(c);
  vm.runInContext(readFileSync(new URL('../../../../shared/ma-core.js', import.meta.url), 'utf8'), c);
  for (const s of scripts) { try { vm.runInContext(s, c); } catch (e) { /* UI start-up */ } }
  if (!c.LMA || typeof c.LMA.calculateQ !== 'function') throw Error('LMA engine not built');
  return c.LMA;
}

const good = 'study,date,yi,vi\nA,2019-01-10,-0.30,0.04\nB,2019-06-01,-0.10,0.05\nC,2020-02-15,-0.45,0.03\nD,2020-09-30,-0.20,0.06\nE,2021-03-01,-0.35,0.02\n';

test('footer states the pinned R reference versions, not metafor 4.4-0', () => {
  const footer = html.match(/<footer[\s\S]*?<\/footer>/)[0];
  assert.ok(!/4\.4-0/.test(footer), 'footer still says 4.4-0');
  assert.ok(/4\.8\.0/.test(footer) && /5\.2\.1/.test(footer), 'footer should name metafor 4.8.0 and 5.2.1');
});

test('Search and Extraction routes are labelled not implemented, and nothing links to them', () => {
  assert.ok(!/Search ClinicalTrials\.gov for studies/.test(html), 'search placeholder still pretends');
  assert.ok(!/Extract data from included studies/.test(html), 'extraction placeholder still pretends');
  const routes = html.match(/\.register\('\/project\/:id\/search'[^\n]*\n[^\n]*extraction[^\n]*/)[0];
  assert.ok(/not implemented here/i.test(routes), 'routes must say "not implemented here"');
  assert.ok(!/hash='#\/project\/\$\{p\.id\}\/search'/.test(html), 'project card still opens the search placeholder');
});

test('parseStudyCsv accepts dated rows and refuses bad input', () => {
  const L = lma();
  assert.equal(typeof L.parseStudyCsv, 'function');
  const ok = L.parseStudyCsv(good);
  assert.equal(ok.ok, true);
  assert.equal(ok.studies.length, 5);
  assert.equal(ok.studies[0].date, '2019-01-10');
  const bad = (t, re) => { const r = L.parseStudyCsv(t); assert.equal(r.ok, false, t); assert.match(r.errors.join(' '), re); };
  bad('study,yi,vi\nA,0.1,0.04\nB,0.2,0.05\n', /at least 3/i);
  bad('study,yi\nA,0.1\nB,0.2\nC,0.3\n', /vi/);
  bad('study,yi,vi\nA,0.1,0\nB,0.2,0.05\nC,0.3,0.02\n', /variance/i);
  bad('study,yi,vi\nA,abc,0.04\nB,0.2,0.05\nC,0.3,0.02\n', /yi/);
  bad('study,date,yi,vi\nA,2019-13-45,0.1,0.04\nB,2019-01-01,0.2,0.05\nC,2019-02-01,0.3,0.02\n', /date/i);
  bad('study,yi,vi\nA,0.1,0.04\nB,0.2\nC,0.3,0.02\n', /column/i);
  bad('', /empty|at least 3/i);
});

test('supplied-study analysis matches LMA.metaAnalysis and builds dated snapshots', () => {
  const L = lma();
  const p = L.parseStudyCsv(good);
  const res = L.analyseSuppliedStudies(p.studies);
  const yi = p.studies.map(s => s.yi), vi = p.studies.map(s => s.vi);
  const direct = L.metaAnalysis(yi, vi, { method: 'REML' });
  assert.equal(res.reml.estimate, direct.estimate);
  // snapshots: cumulative by date, only where >= 2 studies exist
  assert.deepEqual(Array.from(res.snapshots, s => s.k), [2, 3, 4, 5]);
  assert.equal(res.snapshots.at(-1).estimate, direct.estimate);
  const two = L.metaAnalysis(yi.slice(0, 2), vi.slice(0, 2), { method: 'REML' });
  assert.equal(res.snapshots[0].estimate, two.estimate);
});

test('analysis page offers a paste/CSV box and says the BCG run is a demo', () => {
  assert.match(html, /id="study-csv"/);
  assert.match(html, /Demo \(BCG/);
});
