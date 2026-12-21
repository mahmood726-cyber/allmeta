// Classify surviving mutants: reached by the archived test (node coverage) or not.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const dir = 'validation/series-b10-b12/results/';
const experiment = f => f.startsWith('mutation-supp-') ? 'supplement' : 'original';
const out = [];
for (const f of readdirSync(dir).filter(f => f.startsWith('mutation-') && f.endsWith('.json'))) {
  const r = JSON.parse(readFileSync(dir + f, 'utf8'));
  const run = experiment(f);
  const cov = spawnSync('node', ['--test', '--experimental-test-coverage', `hub/shared/tests/unit/${r.id}-r-validation.test.mjs`, ...(run === 'supplement' ? ['hub/shared/tests/unit/ci-limits-b10-b11.test.mjs'] : [])], { encoding: 'utf8' }).stdout;
  const base = r.file.split('/').pop();
  const row = cov.split('\n').find(l => l.includes(' ' + base + ' ') || l.includes(base));
  let unc = null;
  if (row) { const cells = row.split('|'); const u = (cells[4] || '').trim(); unc = new Set(); for (const t of u.split(/\s+/).filter(Boolean)) { const [a, b] = t.split('-').map(Number); for (let i = a; i <= (b || a); i++) unc.add(i); } }
  for (const m of r.mutants) m.reached = unc ? !unc.has(m.line) : null;
  const s = r.mutants.filter(m => m.status === 'survived');
  r.survivedReached = s.filter(m => m.reached === true).length;
  r.survivedUnreached = s.filter(m => m.reached === false).length;
  r.coverageKnown = !!row;
  writeFileSync(dir + f, JSON.stringify(r, null, 1));
  out.push([run, r.id, r.mutants.length, r.killed, r.survived, r.survivedReached, r.survivedUnreached, r.coverageKnown]);
}
console.table(out.map(([experiment, id, n, k, s, a, b, c]) => ({ experiment, id, run: n, killed: k, survived: s, 'surv. line run': a, 'surv. line not run': b, cov: c })));

// second pass: label survivors by kind (rules fixed here, see PROTOCOL.md section 3)
const kind = m => {
  const t = m.text;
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
