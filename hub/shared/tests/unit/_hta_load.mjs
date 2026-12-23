// Loads HTA Pro engine sources (the files the page loads) into one vm context, as HTA/tests/lane-harness.cjs does.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
export const HTA_SRC = path.join(here, '../../../../HTA/src');
export function loadHTA(files, expose, extra = {}) {
  const context = vm.createContext({ console, performance, setTimeout, clearTimeout, Math, Float64Array, Float32Array, Int32Array, Uint32Array, Uint8Array, BigInt,
    ...extra, document: { addEventListener() {}, getElementById() { return null; }, querySelectorAll() { return []; } } });
  context.window = context; context.globalThis = context; context.self = context;
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(HTA_SRC, f), 'utf8'), context, { filename: f });
  return vm.runInContext('({' + expose.join(',') + '})', context);
}
export const CORE = ['utils/kahan.js', 'utils/pcg32.js', 'utils/lifetable.js', 'utils/omanGuidance.js', 'parser/expression.js'];
export function readFixture(name) { return JSON.parse(fs.readFileSync(path.join(here, name), 'utf8')); }
export function relDiff(a, b) { return Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300); }
