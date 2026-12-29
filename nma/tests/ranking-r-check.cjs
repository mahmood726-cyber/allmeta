// node nma/tests/ranking-r-check.cjs [path/to/Rscript] [--write]
// Without subprocess permission: --emit file.R; Rscript file.R > result.txt; --read result.txt --write.
// Base R independently fits GLS, derives DL tau2 and samples both ranking columns.
// Uses only the draft's simulated networks plus two hand-made two-treatment networks.
const fs = require('node:fs'), path = require('node:path'), { spawnSync } = require('node:child_process');
const assert = require('node:assert/strict');
globalThis.AlmNmaMultiarm = require('../../shared/nma-multiarm-v1.js');
globalThis.AlmNmaPrediction = require('../prediction-panel.js');
const RK = require('../ranking-panel.js');
const nets = require('./fixtures/ranking-networks.json');
const extra = [
  { name: 'two treatments, heterogeneous', rows: [0.5, -0.4, 0.9, 0.1].map((est, i) => ({ study: 's' + i, t1: 'A', t2: 'B', est, se: 0.2 + 0.05 * i })) },
  { name: 'two treatments, zero DL tau2', rows: [0.01, -0.01, 0.02, 0].map((est, i) => ({ study: 's' + i, t1: 'A', t2: 'B', est, se: 0.2 })) }
];
const cases = nets.flatMap(d => [true, false].map(smaller => ({ ...d, smaller })));
cases.push(...[true, false].map(smaller => ({ ...nets[1], smaller, ref: 'C' })));
cases.push(...extra.map(d => ({ ...d, smaller: true })));
const scripts = cases.map((d, id) => {
  const r = RK.analyse(d.rows, d);
  return 'local({\n' + RK.rScript(r) + `
W <- solve(S); Vb <- solve(crossprod(X, W %*% X))
H <- W - W %*% X %*% Vb %*% t(X) %*% W
tau2 <- max(0, (drop(crossprod(y, H %*% y)) - df) / sum(diag(H %*% R)))
f <- gls(tau2)
set.seed(2); x <- cbind(0, sweep(matrix(rnorm(n * K), n) %*% chol(f$P), 2, f$b, '+'))
rk <- t(apply(${d.smaller ? 'x' : '-x'}, 1, rank))
res$plainBest <- colMeans(rk == 1); res$plainSucra <- (K + 1 - colMeans(rk)) / K
cat('CASE ${id} ', format(tau2, digits=17), '\\n', sep='')
write.table(res[, -1], stdout(), row.names=FALSE, col.names=FALSE, sep=',', quote=FALSE)
cat('ENDCASE\\n')
})\n`;
});
const args = process.argv.slice(2);
const source = 'options(digits=17)\ncat(R.version.string, "\\n")\n' + scripts.join('\n');
if (args[0] === '--emit') { fs.writeFileSync(args[1], source); process.exit(0); }
const rscript = args.find(a => a !== '--write') || process.env.RSCRIPT || 'Rscript';
const run = args[0] === '--read' ? { status: 0, stdout: fs.readFileSync(args[1], 'utf8') } : spawnSync(rscript, ['--vanilla', '-'], {
  input: source,
  encoding: 'utf8', maxBuffer: 10 * 1024 * 1024,
  env: { ...process.env, LC_ALL: 'C' }
});
if (run.error) throw run.error;
if (run.status !== 0) throw new Error(run.stderr || run.stdout);
const matches = [...run.stdout.matchAll(/CASE (\d+) ([^\r\n]+)\r?\n([\s\S]*?)ENDCASE/g)];
assert.equal(matches.length, cases.length, run.stdout);
let maxDifference = 0;
const result = { R: run.stdout.split(/\r?\n/)[0].trim(), cases: matches.map(m => {
  const d = cases[+m[1]], r = RK.analyse(d.rows, d), tau2 = +m[2];
  assert.ok(Math.abs(r.tau2 - tau2) < 1e-9, `${d.name}: DL tau2`);
  const values = m[3].trim().split(/\r?\n/).map(line => line.split(',').map(Number));
  assert.equal(values.length, r.treatments.length);
  const treatments = r.treatments.map((t, i) => {
    const out = { treatment: t.treatment };
    ['best', 'sucra', 'plainBest', 'plainSucra'].forEach((k, j) => {
      out[k] = values[i][j];
      const diff = Math.abs(t[k] - out[k]);
      assert.ok(diff < 0.02, `${d.name}: ${t.treatment} ${k}: JS ${t[k]}, R ${out[k]}`);
      maxDifference = Math.max(maxDifference, diff);
    });
    return out;
  });
  return { name: d.name, smaller: d.smaller, ...(d.ref ? { ref: d.ref } : {}), ...(d.name.startsWith('two treatments') ? { rows: d.rows } : {}), tau2, treatments };
}) };
if (process.argv.includes('--write')) fs.writeFileSync(path.join(__dirname, 'fixtures/ranking-reference.json'), JSON.stringify(result, null, 2) + '\n');
console.log(`${result.R}: ${result.cases.length} cases; maximum probability/SUCRA difference ${maxDifference}; all DL tau2 differences < 1e-9.`);
