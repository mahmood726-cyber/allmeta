// Classify surviving mutants: reached by the archived test (node coverage) or not.
import { readFileSync, writeFileSync, readdirSync, accessSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
const dir = 'validation/series-b10-b12/results/';
const experiment = f => f.startsWith('mutation-supp-') ? 'supplement' : 'original';
// Only a complete TAP coverage table can establish reachability. Diagnostics
// mentioning a filename and malformed/ambiguous rows leave coverage unknown.
const uncovered = (stdout, base) => {
  const report = stdout.match(/^# start of coverage report\r?\n([\s\S]*?)^# end of coverage report\s*$/m);
  if (!report) return null;
  const rows = report[1].split('\n').map(line => line.replace(/^#\s*/, '').split('|').map(s => s.trim()))
    .filter(cells => cells[0] === base || cells[0].endsWith('/' + base) || cells[0].endsWith('\\' + base)); // Node 20 prints flat path rows, Node 22+ a tree
  if (rows.length !== 1) return null;
  const cells = rows[0];
  if (cells.length !== 5 || !cells.slice(1, 4).every(s => /^\d+(?:\.\d+)?$/.test(s) && Number(s) <= 100)) return null;
  const ranges = [];
  for (const token of cells[4].split(/\s+/).filter(Boolean)) {
    if (!/^[1-9]\d*(?:-[1-9]\d*)?$/.test(token)) return null;
    const [a, b = a] = token.split('-').map(Number);
    if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || b < a) return null;
    ranges.push([a, b]);
  }
  return ranges;
};
const out = [];
for (const f of readdirSync(dir).filter(f => f.startsWith('mutation-') && f.endsWith('.json'))) {
  const r = JSON.parse(readFileSync(dir + f, 'utf8'));
  const run = experiment(f);
  const tests = [`hub/shared/tests/unit/${r.id}-r-validation.test.mjs`, ...(run === 'supplement' ? ['hub/shared/tests/unit/ci-limits-b10-b11.test.mjs'] : [])];
  try { for (const test of tests) accessSync(test); }
  catch (error) { throw new Error(`Selected test unavailable for ${f}; archive not updated. ${error.message}`); }
  // Archived coordinates are meaningful only for the complete sampled source.
  // Legacy archives have no fingerprint: do not infer identity from line snippets.
  const sourceHash = () => createHash('sha256').update(readFileSync(r.file, 'utf8').replace(/\r\n?/g, '\n')).digest('hex');
  const sourceMatches = typeof r.sourceSha256 === 'string' && r.sourceSha256 === sourceHash();
  const cov = spawnSync('node', ['--test', '--experimental-test-coverage', '--test-reporter=tap', ...tests], { encoding: 'utf8', timeout: 120000 });
  if (cov.error || cov.status !== 0 || cov.signal) {
    throw new Error(`Coverage execution failed for ${f}; archive not updated.\n${cov.error?.message || ''}\n${cov.stdout || ''}${cov.stderr || ''}`);
  }
  const base = r.file.split('/').pop();
  r.sourceMatches = sourceMatches && r.sourceSha256 === sourceHash();
  const unc = r.sourceMatches ? uncovered(cov.stdout, base) : null;
  for (const m of r.mutants) m.reached = unc ? !unc.some(([a, b]) => m.line >= a && m.line <= b) : null;
  const s = r.mutants.filter(m => m.status === 'survived');
  r.survivedReached = s.filter(m => m.reached === true).length;
  r.survivedUnreached = s.filter(m => m.reached === false).length;
  r.coverageKnown = unc !== null;
  writeFileSync(dir + f, JSON.stringify(r, null, 1));
  out.push([run, r.id, r.mutants.length, r.killed, r.survived, r.survivedReached, r.survivedUnreached, r.coverageKnown]);
}
console.table(out.map(([experiment, id, n, k, s, a, b, c]) => ({ experiment, id, run: n, killed: k, survived: s, 'surv. line run': a, 'surv. line not run': b, cov: c })));

// second pass: label survivors by kind (rules fixed here, see PROTOCOL.md section 3)
const kind = m => {
  const t = m.text;
  // Legacy archives can contain operators selected inside message literals.
  // A reached source line does not turn those text edits into computations.
  const operator = m.change.match(/^([+*/-]) -> /)?.[1];
  if (operator) {
    const literals = /"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'/g;
    const needle = ` ${operator} `;
    if ([...t.matchAll(literals)].some(([s]) => s.includes(needle)) &&
        !t.replace(literals, s => '\0'.repeat(s.length)).includes(needle)) return 'text of a message (string literal)';
  }
  if (/^(<|<=|>|>=) -> /.test(m.change)) return 'boundary (relational shift; equivalent on continuous data)';
  if (m.change.startsWith('const')) return 'constant (tolerance, cap, index or display)';
  if (/RangeError|Error\(|warnings?\.push|'[^']*'\s*\+|\+\s*'|"[^"]*"\s*\+|\+\s*"|flags/.test(t) && /^[+] -> /.test(m.change)) return 'text of a message (string concatenation)';
  if (/plotW|plotH|padL|padT|Math\.cos|Math\.sin|\.y\s*=|const [xy] = |cx \+|\bR \*/.test(t)) return 'drawing position';
  if (m.reached === false || m.reached === null) return 'line not run by the archived check (or coverage unavailable)';
  return 'arithmetic in a computation run by the check (needs reading)';
};
const tab = {};
for (const f of readdirSync(dir).filter(f => f.startsWith('mutation-') && f.endsWith('.json'))) {
  const r = JSON.parse(readFileSync(dir + f, 'utf8'));
  const run = tab[experiment(f)] ??= {};
  for (const m of r.mutants) if (m.status === 'survived') { m.kind = kind(m); const k = m.kind; (run[r.id] ??= {})[k] = (run[r.id][k] || 0) + 1; }
  writeFileSync(dir + f, JSON.stringify(r, null, 1));
}
console.log(JSON.stringify(tab, null, 1));
