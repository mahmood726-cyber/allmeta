/* Builds lapack/eigen.wasm: LAPACK's DSYEVR and DGEEV with the reference BLAS, from the pinned
 * sources in sources.json. No webR or R binary is involved, so nothing in the result is GPL.
 *
 *   node shared/numerics/lapack/build.mjs [folder with the downloaded sources]
 *
 * Needs clang and wasm-ld (built with 18.1.3) and, without a folder, network access to GitHub.
 * Afterwards run: node shared/numerics/build-rve-eigen.cjs
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), given = process.argv[2];
const sources = JSON.parse(readFileSync(join(here, 'sources.json'), 'utf8'));
const work = mkdtempSync(join(tmpdir(), 'eigen-')), inc = join(work, 'inc');
mkdirSync(inc);

async function fetchPinned({ base, files }) {
  const out = {};
  await Promise.all(Object.entries(files).map(async ([name, sha]) => {
    const local = given && join(given, name);
    const bytes = local && existsSync(local) ? readFileSync(local)
      : Buffer.from(await (await fetch(base + name)).arrayBuffer());
    const got = createHash('sha256').update(bytes).digest('hex');
    if (got !== sha) throw new Error(`${name}: SHA-256 ${got}, expected ${sha}`);
    out[name] = bytes.toString('utf8');
  }));
  return out;
}

// The sources need only a few declarations from the C library, and no C library is linked.
for (const h of ['stdlib.h', 'string.h', 'stdio.h']) writeFileSync(join(inc, h), '');
writeFileSync(join(inc, 'math.h'), `#pragma once
${['sqrt', 'fabs', 'exp', 'log', 'log10', 'sin', 'cos', 'sinh', 'cosh', 'tan', 'tanh', 'asin', 'acos', 'atan', 'floor', 'ceil']
    .map(f => `double ${f}(double);`).join(' ')}
double pow(double, double); double atan2(double, double); double fmod(double, double);
`);
writeFileSync(join(inc, 'complex.h'), `#pragma once
#define _Complex_I (__extension__ 1.0iF)
#define I _Complex_I
#define complex _Complex
float _Complex conjf(float _Complex); double _Complex conj(double _Complex);
float _Complex cpowf(float _Complex, float _Complex); double _Complex cpow(double _Complex, double _Complex);
`);

try {
  const lapack = await fetchPinned(sources.openblas);
  // The translated BLAS is one file with every type; take the 15 double-precision routines.
  const blas = (await fetchPinned(sources.numpy))['f2c_blas.c'];
  const first = lapack['dlarfg.c'];
  const prelude = first.slice(0, first.indexOf('/*  -- translated by f2c') < 0
    ? first.indexOf('/* Table of constant values */') : first.indexOf('/*  -- translated by f2c'));
  const routines = sources.numpy.functions.map(name => {
    const m = blas.match(new RegExp(`^(?:/\\* Subroutine \\*/ int|doublereal|integer) ${name}_\\([\\s\\S]*?^\\} /\\* ${name}_ \\*/`, 'm'));
    if (!m) throw new Error(`${name} not found in f2c_blas.c`);
    // Same calling convention as the LAPACK translation: subroutines return void, and
    // CHARACTER arguments of XERBLA carry their length.
    return m[0].replace(`/* Subroutine */ int ${name}_(`, `/* Subroutine */ void ${name}_(`)
      .replace(/^([ \t]*)return 0;/gm, '$1return;')
      .replace(/xerbla_\(("[A-Z0-9 ]+"), &info\)/g, 'xerbla_($1, &info, (ftnlen)6)')
      .replace('xerbla_(char *, integer *)', 'xerbla_(char *, integer *, ftnlen)');
  });
  const units = { ...lapack, 'blas.c': [prelude, '#define max f2cmax', '#define min f2cmin',
    'static integer c__1 = 1;', ...routines].join('\n') + '\n', 'extra.c': readFileSync(join(here, 'extra.c'), 'utf8') };
  const flags = ['--target=wasm32', '-O2', '-nostdinc', '-isystem', inc, '-ffunction-sections', '-fdata-sections',
    '-ffp-contract=off', '-fno-fast-math', '-w', '-Wno-error', '-Wno-implicit-function-declaration',
    '-Wno-int-conversion', '-Wno-incompatible-pointer-types'];
  const objects = Object.entries(units).sort(([a], [b]) => a < b ? -1 : 1).map(([name, text]) => {
    const c = join(work, name), o = c.replace(/\.c$/, '.o');
    writeFileSync(c, text);
    execFileSync('clang', [...flags, ...(name === 'extra.c' ? ['-fno-builtin'] : []), '-c', c, '-o', o], { stdio: 'inherit' });
    return o;
  });
  const out = join(here, 'eigen.wasm');
  // A signature mismatch would compile into a trap, so link warnings are errors.
  execFileSync('wasm-ld', ['--no-entry', '--gc-sections', '--strip-all', '--fatal-warnings', '--export=dsyevr_',
    '--export=dgeev_', '--export=__heap_base', '--export=__stack_pointer', '--allow-undefined', '-z', 'stack-size=1048576',
    ...objects, '-o', out], { stdio: 'inherit' });
  const bytes = readFileSync(out);
  console.log(`${out}: ${bytes.length} bytes, SHA256 ${createHash('sha256').update(bytes).digest('hex')}`);
  console.log(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).map(i => `${i.module}.${i.name}`).join(' '));
} finally {
  rmSync(work, { recursive: true, force: true });
}
