// Prints the EVPI that the HTA page's own engines give for the draws in the JSON file named on the command line:
//   - EVPICalculator in HTA/src/engine/psa.js (incremental form: NMB of B against A)
//   - ExpectedLossEngine in HTA/src/engine/expectedLoss.js (two strategies, E[max NMB] - max E[NMB])
// Input  {"wtp": number, "cost_a": [...], "qaly_a": [...], "cost_b": [...], "qaly_b": [...]}
// Output {"evpi_psa": number, "evpi_expected_loss": number, "n": number} on stdout. Used by validate_hta_extended.R (Test 5).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src');
const input = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const ctx = vm.createContext({ console, performance, setTimeout, clearTimeout, Math, Float64Array, document: { addEventListener() {}, getElementById() { return null; }, querySelectorAll() { return []; } } });
ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
const load = (f) => vm.runInContext(fs.readFileSync(path.join(src, f), 'utf8'), ctx, { filename: f });
['utils/kahan.js', 'utils/pcg32.js', 'utils/lifetable.js', 'utils/omanGuidance.js', 'parser/expression.js', 'engine/psa.js', 'engine/expectedLoss.js'].forEach(load);
const { EVPICalculator, ExpectedLossEngine } = vm.runInContext('({EVPICalculator, ExpectedLossEngine})', ctx);
const n = input.cost_a.length;
if (![input.qaly_a, input.cost_b, input.qaly_b].every((v) => v.length === n) || n === 0) throw new Error('draw vectors must have the same positive length');
const psaResults = { scatter: { incremental_costs: input.cost_b.map((c, i) => c - input.cost_a[i]), incremental_qalys: input.qaly_b.map((q, i) => q - input.qaly_a[i]) } };
const a = new EVPICalculator().calculate(psaResults, input.wtp, 1, 1).evpiPerPatient;
const iters = input.cost_a.map((c, i) => ({ costs: { A: c, B: input.cost_b[i] }, qalys: { A: input.qaly_a[i], B: input.qaly_b[i] } }));
const b = new ExpectedLossEngine().compute(iters, ['A', 'B'], [input.wtp]).curves[0].expectedLoss;
if (!Number.isFinite(a) || !Number.isFinite(b)) throw new Error('EVPI is not a finite number');
process.stdout.write(JSON.stringify({ evpi_psa: a, evpi_expected_loss: b, n }));
