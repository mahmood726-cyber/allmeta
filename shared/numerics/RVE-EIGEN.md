# R-compatible eigen kernel

`shared/rve-eigen.js` is generated in two steps:

1. `node shared/numerics/lapack/build.mjs` downloads the C translations of LAPACK (OpenBLAS
   0.3.30) and of the reference BLAS (NumPy 1.26.4), checks their SHA-256 sums against
   `lapack/sources.json`, and compiles `lapack/eigen.wasm` with clang and wasm-ld (18.1.3).
   `lapack/extra.c` holds the few small routines that have no translation there, written from
   the Fortran of LAPACK 3.12.0. The same compiler gives the same bytes.
2. `node shared/numerics/build-rve-eigen.cjs` checks the SHA-256 pin of `eigen.wasm` and its
   imports, writes the licence header and smoke-loads the result. It needs no network.

Nothing is needed from the network, R or the filesystem at runtime. Licences:
[LICENSES-rve-eigen.md](LICENSES-rve-eigen.md). None of them is a GPL licence.

Until 26 December 2026 the file embedded webR's builds of `libRblas` and `libRlapack`, which
webR distributes under GPL-3; that could not be combined with the GPL-2.0-only `shared/rve.js`.
The two builds were compared on 6,000 random fits (CORR and HIER, one to 25 effects in a
cluster): all 469,868 numbers agree to 5e-15 relative to the larger of 1 and the value, and the
124 refused fits give the same message. A second review compared 4,200 more fits and found one
exception: 6.5e-7 in a badly conditioned HIER fit, for which the page already shows a warning.

## Reference platform

The parity target is R 4.6.0 on **Windows x64**, robumeta 2.1 and clubSandwich
0.7.0, with **LC_COLLATE=C**. Windows x64 R accumulates `sum()` and `mean()` in
an 80-bit x87 long double (64-bit significand); `shared/rve.js` emulates that.
On R builds where long double is binary64 (for example macOS arm64) these
reductions round differently, and under a non-C collation R orders character
cluster labels differently (an English locale sorts case-insensitively), so R
itself can differ from this engine at the 1e-9 level there.

### Cluster IDs

robumeta groups and orders studies by `as.factor(studynum)`.

- **Numeric IDs** are ordered by value, and two IDs are one study exactly when
  R's `as.character()` prints them alike. `rAsCharacterDouble` in
  `shared/rve.js` reproduces R 4.6.0's `as.character(<double>)` (`formatReal`
  with 15 digits, including its long-double scaling and Windows `snprintf`
  ties), so `1e15 + 4` and `1e15 + 5` are one level (`"1e+15"`) while
  `1e15 + 6` and `1e15 + 8` are two. This is checked value by value against R
  (`rve-meta/tests/fixtures/p15/as-character.R`) and was scanned over 670,000
  R-labelled values with no disagreement.
- **Logical IDs.** A column whose labels are all exactly `T`, `F`, `TRUE` or
  `FALSE` is logical in `read.csv`; the page maps it to the levels `"FALSE"` <
  `"TRUE"`, as `as.factor(<logical>)` has
  (`rve-meta/tests/fixtures/p15/read-csv-logical.R`).
- **Text IDs** sort bytewise, as under `LC_COLLATE=C`.

The page types the column as `read.csv` would, with these deliberate or known
differences: `NA`, `Inf` and `NaN` cluster labels are refused rather than kept;
the page trims whitespace outside quotes, so an unquoted ` T` or ` A` is the
label `T` or `A` (R keeps the space and, for ` T`, reads the column as
character); hexadecimal labels longer than about 14 hex digits are not
correctly rounded; and R's Windows `strtod` rounds some subnormal labels (for
example `1e-310`) differently. None of these is a plausible study identifier.

## Loading

The helper is activated in `shared/rve.js` together with the R-compatible
ordering, sum and mean reductions. The page loads it before the engine and
permits WebAssembly compilation in its CSP with `'wasm-unsafe-eval'`.

- In a browser the modules are compiled and instantiated **asynchronously**
  (`WebAssembly.compile` / `WebAssembly.instantiate`) as soon as the script
  runs. `AlmRVEEigen.ready` settles when that finishes and
  `AlmRVEEigen.status()` reports `loading`, `ready` or `failed`. The page
  waits for it before fitting. A CR2 eigen call made while it is loading
  throws `RVE: CR2 eigen backend is still loading…`; it never returns a number.
- In Node the modules are compiled synchronously on first use. The choice is
  made by testing `process.versions.node`, so a host that has both Node and a
  DOM (an Electron renderer, jsdom or vitest) also compiles synchronously.
- The page waits only when `AlmRVEEigen.status()` is `loading`. If
  `rve-eigen.js` has not run when a fit starts (for example, it was given an
  `async`/`defer` attribute or failed to load), the fit fails with
  `RVE: LAPACK eigen dependency unavailable`; it does not return a number.
- If WebAssembly is absent or compilation is refused (for example by a CSP),
  every CR2 eigen call throws
  `RVE: CR2 requires WebAssembly (blocked or unavailable)`, with the original
  error as `cause`. The failure is cached; it is not retried per fit.

`hub/shared/tests/rve-meta-wasm-render.spec.mjs` fits R-referenced fixtures with
multi-row clusters through the rendered page and checks the console for CSP and
compile errors.

## Implementation

### Which numbers are not computed by LAPACK

Every CR2 adjustment block of size 2 or more is decomposed by R's LAPACK through
the backend, or the fit throws. The exceptions are:

- **1-by-1 blocks** (single-effect clusters, common in real data) return
  `values = [h]`, `vectors = [[1]]` directly, before the backend check, so they
  run even while the backend is loading. This is exactly what R's
  `eigen(matrix(h), symmetric = TRUE)` returns, and the engine's `V diag(d) V'`
  reconstruction does not depend on the sign of a 1-by-1 vector.
- **`method: "CR1"`** has no eigen step. It is outside the CR2 parity claim.
- **The reported condition number** κ₂(XᵀWX) (`shared/rve-extras.js`) uses the
  engine's Jacobi solver `_symEig`, not LAPACK. It is a diagnostic only; no
  parity claim is made for it.

`invSqrtSym` has no fallback: without the backend it throws
`RVE: LAPACK eigen dependency unavailable`.

### Kernel

The readable implementation is `rve-eigen-runtime.js`. It implements R's
`isSymmetric.matrix` row/column prechecks and `all.equal.numeric` scaling, calls
DSYEVR or DGEEV with optimal queried workspace, orders the eigenpairs as R does,
and reproduces R's conversion to complex eigenvalues. The inverse-square-root
cutoff and reconstruction remain in the engine.

R source references (R 4.6.0, robumeta 2.1):

- `base::eigen` (`src/library/base/R/eigen.R`): symmetry dispatch, `La_rs`,
  `La_rg`.
- `base::isSymmetric.matrix`: `100 * .Machine$double.eps` and the four edge-row
  prechecks with eight times that tolerance.
- `robumeta::robu` (`R/robu.R`): eigen decomposition, cutoff at `1e-10` (kept for CORR only), and
  `V diag(d) V'` reconstruction.

The native entry points and workspace convention can also be inspected in
[R's Lapack.c](https://github.com/wch/r-source/blob/trunk/src/modules/lapack/Lapack.c).
The nonnegative reductions inside the symmetry predicate emulate the pinned
Windows R long-double sum (64 significand bits, rounding each addition). They
are local to eigen dispatch and do not change the fit's cluster means, row
ordering, or weight sums.

### Loader

The module has its own memory and imports three functions: `log`, `cos` and
`xerbla`. LAPACK calls `xerbla` when it refuses an argument; the loader
turns that into an error, so a fit stops instead of returning a number. The shadow stack
pointer is restored after every call, including calls that end in an exception.

The regression suite checks all eigenvalues of a 150-by-150 tridiagonal matrix against their
analytic values, and exercises this path in the browser-global VM as well.
Kernel identity by itself is insufficient: full fits also require the matching
upstream ordering and reductions.

Run the portable kernel tests with:

```
node --test --test-isolation=none rve-meta/tests/p15-eigen-kernel.node.cjs
```

The full 16,270-configuration comparison, its captures, the residual
reference disagreements and the supplementary rho locale limitation are in the
[rve-reproducible archive](https://github.com/mahmood726-cyber/rve-reproducible).

The CR2 `m<=p` guard follows the adjustment matrices, preserving R's complex
comparison error precedence. CR1 retains its early cluster-count guard.
The inverse-square-root cutoff remains 1e-10 for the CORR model, whose matrix is
dimensionless. For the HIER model, whose matrix has squared variance units, the
cutoff is 1e-12 of the block's largest eigenvalue (robumeta 2.1 uses the absolute
1e-10 there too, which makes its HIER standard errors depend on the unit of the
effect size; see `hub/shared/tests/unit/rbug-robu-rve-hier-units.test.mjs`). The full comparison's numeric
tolerance remains 1e-9; undefined results are classified only in the audit
comparator, not in this kernel.
