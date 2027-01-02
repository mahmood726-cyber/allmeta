# Treatment-trial network structure: clean-room validation

`shared/nma-network-structure.js` is a dependency-free, ES5-compatible UMD module.
It profiles the structure of one supplied treatment-trial network in one call.
CommonJS exports `analyse` and `fromContrastRows`; browser script loading exposes
`AlmNmaNetworkStructure`; AMD loading is also supported.

The specification source is the locally supplied text of Xinrui Shi et al.,
*The structure of treatment-trial networks in network meta-analysis*,
arXiv:2612.12982v1 (8 December 2026), sections 3.2-3.9 and Table 1, CC BY 4.0.
The text was read locally; the authors' GitHub code was neither sought, read nor
run. No network access or Cochrane data was used. Extracted formulas are partly
garbled: the prose, worked examples and explicitly requested interpretations
govern this implementation. This is not a reproduction of the authors' software.

**igraph and NetworkX already compute these metrics: this is NOT beyond R/Python;
the value is an in-browser, one-call profile of a network's structure.**

## API and returned fields

```js
var profile = AlmNmaNetworkStructure.analyse([
  { study: 'trial1', treatments: ['A', 'B', 'C'] },
  { study: 'trial2', treatments: ['A', 'D'] },
  { study: 'trial3', treatments: ['B', 'C'] }
]);
var converted = AlmNmaNetworkStructure.fromContrastRows([
  { study: 'trial1', t1: 'A', t2: 'B' },
  { study: 'trial1', t1: 'A', t2: 'C' }
]);
// Retain/display converted.warnings alongside analyse(converted.trials).warnings.
```

`analyse(trials, opts)` accepts a nonempty array. Every trial must have a unique,
nonblank string `study` and a nonempty `treatments` array of distinct, nonblank
strings. Labels are case-sensitive, preserved exactly, and not trimmed or
normalised; whitespace-only labels are rejected. Prototype-like labels such as
`__proto__` and `constructor` work. Invalid inputs throw `RangeError` with a plain
message. `opts` is reserved: omit it or pass `{}`; other values or keys are refused.
Inputs are not mutated. Treatments and studies are sorted by JS string order for
deterministic output.

- `unipartite`: `treatments` (degree/distance axis), `edges` with `t1`, `t2`,
  `multiplicity`; `degrees`, `weightedDegrees`, `meanWeightedDegree`,
  `degreeIrregularity`, `normalisedDegreeIrregularity`, `density`, `assortativity`,
  `endpointDegrees.first/second`, `triangles`, `connectedTriples`, `clustering`,
  `distances` (matrix), `averagePathLength`, `multiplicityDistribution`, `notes`.
- `bipartite`: sorted `studies` and `treatments`, aligned `trialDegrees` and
  `treatmentDegrees`, `armDegrees.trial/treatment`, `density`, `assortativity`,
  `notes`. Arm vectors enumerate sorted studies and then their sorted treatments.
- `summary`: `trials`, `treatments`, `arms`, `distinctComparisons`, `components`,
  `connected`, `hasCycle`, `shape`, `independentContrasts`, `inconsistencyDf`,
  `trialContrastDf`, `singleArmTrials`, `notes`.
- `warnings`: human-readable disconnected-network and single-arm notices.

`fromContrastRows(rows)` returns `{trials, warnings}`. It unions treatments within
each study and ignores outcome/other fields. Missing pair rows in a multi-arm
study are permitted with a warning: analysis of that union includes all pairs
implied by a single trial, including the missing row pairs. Malformed labels,
self-comparisons, duplicate pairs and reversed duplicate pairs within the same
study are refused. Identical pairs in different studies are valid replications.
Repeated outcomes for the same study/pair must be resolved upstream. This helper
cannot reconstruct single-arm trials, omitted arms, or detect that a study ID
actually conflates different trials; it does not validate outcome consistency.

## Definitions and explicit decisions

Let M be trials, N distinct treatments, S total arms, and E distinct unordered
treatment pairs observed together. Each trial induces a clique in the unipartite
graph. Its edge weight is the number of trials containing that pair. The bipartite
graph has separate trial and treatment node sets, with one unweighted edge per
arm; equal text labels across the two sets do not merge nodes.

| Returned metric | Definition / interpretation |
| --- | --- |
| Unipartite density | `2*abs(E)/(N*(N-1))`; distinct comparisons, not summed multiplicities. Null if N < 2. |
| Bipartite density | `S/(M*N)`. |
| Unweighted degree | Number of distinct neighbouring treatments. |
| Weighted degree k[j] | Sum of incident comparison multiplicities, equivalently sum of `(arms-1)` across trials containing that treatment. |
| Degree irregularity h² | Population variance: `sum((k[j]-kbar)^2)/N`. |
| Normalised degree irregularity | `h²/kbar²`, the squared coefficient of variation used for the paper's reported irregularity. Both raw and normalised values are returned; the normalised value is null when kbar = 0. |
| Unipartite assortativity | Pearson correlation of endpoint-degree vectors over distinct edges in both orientations (length `2*abs(E)`). **Decision/inference:** use unweighted degrees, following section 3.3 and the section 3.7.1 four-leaf-star example, not the weighted degrees of section 3.6. Zero endpoint variance or no edges gives null. |
| Bipartite assortativity | Pearson correlation of trial degrees against treatment degrees at each arm, counted once (length S). Null if either vector has zero variance, including equal-sized trials. |
| Clustering | Global transitivity: `3*triangles/connectedTriples`, with triples `sum(degree[j]*(degree[j]-1)/2)`. Null when no triples exist. This is not mean local clustering. |
| APL | **Decision:** `2/(N*(N-1)) * sum(distance(j,k), j<k)`, over **unordered** pairs; distances count unweighted edges. The prose calls it the mean distance and Table 1's stated medians lie between 1 and 2. An ordered-pair sum with that same prefactor doubles the answer and is explicitly rejected by tests. |
| Inconsistency df (`inconsistencyDf`) | White et al. as defined in section 3.2.1: `sum_distinct_designs(n_d-1) - (N-1)`, where a design is a treatment set and n_d is its size. Each distinct design is counted once, irrespective of trial repetitions or treatment order. Single-arm designs contribute 0. Null for disconnected graphs. |
| Trial contrast df (`trialContrastDf`) | `sum_trials(arms-1) - (N-1)`, retaining the earlier per-trial count under a separate name. Repeated designs count once per trial; this is not the paper's inconsistency df. Single-arm trials contribute 0. Null for disconnected graphs. |
| Multiplicity distribution | Sorted records `{multiplicity, count, proportion}` over distinct unipartite edges. Empty array if no edges; no division by zero. |

`summary.inconsistencyDf` now follows the paper's distinct-design definition.
The earlier per-trial value is retained as `summary.trialContrastDf`;
`summary.independentContrasts` remains `sum_trials(arms-1)` before subtracting
`N-1`. The two df definitions are explained in
`summary.notes.inconsistencyDfDefinition` and
`summary.notes.trialContrastDfDefinition`. Repetition can add heterogeneity
degrees of freedom without adding inconsistency opportunities.

The following hand-derived cases are tested against both independent oracles:

| Trial treatment sets | Distinct-design calculation | inconsistencyDf | trialContrastDf |
| --- | --- | --- | --- |
| AB, BA (same design) | `1 - 1` | 0 | 1 |
| ABC | `2 - 2` | 0 | 0 |
| ABC, ABD (two designs with overlapping treatments) | `(2+2) - 3` | 1 | 1 |
| ABCD, CE, DEF | `(3+1+2) - 5` | 1 | 1 |
| ABCD, DCBA (same design) | `3 - 3` | 0 | 3 |

A single ABC trial has a projected triangle but zero inconsistency df because
its within-trial loop is consistent by definition (section 3.2.1).

For a disconnected projection, APL and both df fields are null, the component
count is returned, and a warning is emitted. Other structural metrics still use
the whole graph, including isolated nodes. Unreachable matrix distances are null
with a `notes.distances` explanation; diagonal distances remain zero. All undefined
scalar metrics are null with a reason string under their section's `notes` key.
No NaN, Infinity or undefined values are returned.

**Single-arm policy:** a single-arm trial adds one trial node and one bipartite
edge, but no direct comparison and zero independent contrasts. A single-arm
design has `n_d = 1`, so it contributes `n_d - 1 = 0` to the distinct-design
sum, including when repeated. The notes and warning state this. A treatment found
only in such trials is retained as an isolated unipartite node. With other
treatments present this disconnects the projection. A network with only one
treatment is connected by convention, but density and APL are null because no
treatment pair exists; its raw irregularity and both df fields are zero.

Section 3.2 defines the shapes as follows (quotation, Shi et al., CC BY 4.0):

> A loop (or cycle) occurs when a treatment can be connected back to itself through a sequence of direct comparisons with other treatments. We call a network containing at least one loop a looped network.

> If a connected network contains no loop, it is called a tree.

> A star is a special case of a tree network: it contains one central treatment that is directly compared with every other treatment, while the remaining treatments are peripheral and have no other direct comparisons.

**Cycle-test decision:** classify the simple unipartite graph, not the bipartite
graph or a multigraph. A cycle exists when `abs(E) > N-components`. `looped` means
any cycle, even in a disconnected graph. `star` requires a connected acyclic
graph with N >= 2 and a vertex of degree N-1. `tree` means connected, acyclic and
not star. A disconnected acyclic forest has `shape: null` with a reason. Boundary
conventions: a singleton is `tree`, and a two-treatment single-edge graph is
`star` but has undefined assortativity (both degrees are 1). The paper's -1 star
example applies to nondegenerate stars. Any single trial with at least three arms
creates a triangle and is therefore `looped`; repeated two-arm comparisons alone
do not create a cycle.

## Hand derivation of Figure 1

Trials ABC, AD, BC yield AB, AC, AD of multiplicity 1 and BC of multiplicity 2.
Unweighted degrees are `[3,2,2,1]`; weighted degrees `[3,3,3,1]`; treatment-side
bipartite degrees `[2,2,2,1]`; trial degrees `[3,2,2]`; M = 3, N = 4, S = 7.

AB, AC, AD, BC, BD, CD have distances **1,1,1,1,2,2**. In particular C-A-D has
length 2. Their sum is 8, not 7, and APL is **8/6 = 4/3**. There is one triangle
and `choose(3,2)+choose(2,2)+choose(2,2)=5` connected triples, so clustering is
3/5. Densities are 2/3 and 7/12. Weighted kbar = 5/2, h² = 3/4, normalised
irregularity = 3/25. Unipartite assortativity is -5/7 and bipartite assortativity
is `1/sqrt(8)` (centred cross-product 3/7 and squared sums 12/7, 6/7). All three
designs are distinct, so both df fields equal `(2+1+1)-(4-1)=1`. These are hand derivations, not numbers reported in the
paper. The tests assert the exact rational values where representable and use
the stated tolerance for correlations; both oracles independently agree.

## Verification performed

From the repository root, with Node, Python/NetworkX, R/igraph and R/jsonlite
already installed (no downloads):

```powershell
Rscript validation/nma-network-structure/oracle.R
python -I validation/nma-network-structure/oracle.py
node --test hub/shared/tests/unit/nma-network-structure.test.mjs
node --check shared/nma-network-structure.js
```

The supplied R 4.6.0 executable was used; `Rscript` on PATH resolves to that
executable locally. For a different installation set `R_SCRIPT` to the desired
executable, or `PYTHON` for Python. Both scripts accept an optional fixture-file
path. They read only the `fixtures` field, never JS or stored expected results,
and print JSON. Live oracle subprocess failures fail the tests; they are not
silently skipped. R emitted locale-startup warnings on this machine but returned
valid results with exit code 0.

**Baseline before the independent review: 89 Node tests passed, 0 failed, 0 skipped.** This comprises 10 worked/boundary
tests, 40 stored fixture/oracle comparisons, 2 fresh-oracle tests, 6 invariance/
determinism/input-integrity tests, 23 input-refusal tests, 1 options test,
4 contrast-adapter tests, 2 UMD/browser-context tests and 1 mutation guard.

`reference.json` holds **20 fixtures** (the paper's Figure 1 plus **19 invented
networks**) and independently generated outputs from **igraph 2.3.2 / R 4.6.0**
and **NetworkX 3.6.1 / Python 3.13.13**. Node was v24.15.0. Coverage includes a
four-leaf star, non-star tree, complete graph, multi-arm trials, repeated pairs,
disconnected forest and cycle, isolated and connected single-arm cases, singleton,
all-isolate network, single triangle, two-treatment graph, square, constant
treatment-degree case, repeated AB, two overlapping designs (ABC/ABD), repeated
four-arm design, and a seeded network of 30 treatments. The latter uses
an explicit LCG seed and algorithm stored in the reference file, a 29-pair chain
backbone and 75 generated trials (104 total). A test regenerates it exactly.
These invented fixtures are verification inputs, not empirical findings, and are
not the paper's null model. No result is tuned to a target.

Both oracles independently construct a bipartite graph and project it onto
treatments. R uses `bipartite_projection`, `transitivity(type='global')`,
`mean_distance(weights=NA)`, `assortativity_degree(directed=FALSE)` and
`edge_density`, with hand-computed weighted degrees checked against `strength`.
Python uses the corresponding NetworkX projection, transitivity, degree
assortativity, shortest paths, density, triangles, components and cycle functions.
Bipartite assortativity uses R `cor` and independent Python centred sums with
explicit trial/treatment orientation; it does not use generic undirected
assortativity on the whole bipartite graph. For inconsistency df, R deduplicates
rows of the trial-treatment incidence matrix, while Python constructs a set of
frozen treatment sets; each independently sums design sizes minus one and
subtracts `N-1`. Both retain the per-trial count separately as `trialContrastDf`.

Each oracle supplies **2,394 numeric reference values**, including counts,
degree vectors, edge multiplicities, distribution entries and every distance
matrix entry, in addition to exact string/boolean/null checks. Absolute tolerance
is **1e-10**, without a relative term. Maximum absolute JS differences observed:
**3.197442310920451e-14 against igraph** and
**1.2101430968414206e-14 against NetworkX**. Fresh oracle results are compared to
stored results and JS on every test-suite run. Additional tests inspect endpoint
vectors, notices/null reasons, prototype-like names, Unicode labels, frozen inputs,
and trial/treatment-order and relabelling invariance.

**Fail-first demonstration:** the local scratch script
`.codex-scratch/network-structure-review.mjs` generated a mutant equivalent to
summing ordered pairs while retaining the factor 2. An unchanged assertion
expecting 4/3 failed with actual 8/3 and child exit code 1; the original module
passed the same assertion with exit code 0. The permanent mutation-guard test
also verifies that this specific wrong result fails the hand-derived test.
Scratch output records the error and numeric-comparison audit. The mutation was
never installed into the production module.

## Library conventions and all adjustments used here

These boundary behaviours were probed locally in the versions above. They are
explicit adapters, not numerical corrections fitted to expected results.

| Situation | igraph / NetworkX native behaviour | Module / oracle decision |
| --- | --- | --- |
| Zero-variance assortativity | Both degree-assortativity functions can return NaN; Pearson correlation is also undefined for a constant endpoint vector. | Return null with reason. Bipartite vectors are checked separately for zero variance. |
| No connected triples | igraph global transitivity returns NaN; NetworkX transitivity returns 0. | Return null with reason. |
| Singleton density | igraph returns NaN; NetworkX returns 0. | Return null: denominator N(N-1) is zero. |
| Singleton APL | igraph returns NaN; NetworkX returns 0. | Return null: no distinct pair exists. |
| Disconnected APL | igraph defaults to the mean over reachable pairs (1.25 on the disconnected fixture), or Infinity with `unconnected=FALSE`; NetworkX raises `NetworkXError`. | Return null with reason and warning, count components; unreachable individual distances are null. |
| Edge multiplicity and path length | igraph automatically uses a `weight` attribute for distances; its weighted projection gives Figure 1 APL 1.5 by default. NetworkX defaults to unweighted distances; explicit `weight='weight'` also gives 1.5. | Ignore multiplicity for distances (`weights=NA` in R); Figure 1 APL is 4/3. Retain multiplicity for weighted degree/irregularity only. |
| Bipartite density | Generic whole-graph density uses all M+N nodes, giving 1/3 for Figure 1. NetworkX's bipartite-specific density uses M*N. | Use S/(M*N), giving 7/12; Python uses bipartite-specific density, R computes this denominator explicitly. |
| Bipartite assortativity | Generic undirected degree assortativity mixes both node types and both orientations, giving -1/13 for Figure 1 in both libraries. | One oriented observation per arm: trial degree versus treatment degree, giving `1/sqrt(8)`. |
| Degree irregularity | Neither oracle uses sample variance: R `var` would divide by N-1. No whole-graph variance default is used. | Explicit population variance over weighted treatment degrees, then divide by squared mean; a zero mean yields null normalised irregularity. |

For ordinary nondegenerate inputs the chosen unweighted unipartite density,
assortativity, global transitivity and mean distance definitions agree with the
libraries. Default NetworkX unweighted degree assortativity and igraph
`assortativity_degree` are the intended functions; weighted-degree assortativity
would be a different statistic. Shape labels and both df fields are constructed
from graph structure, distinct designs and trial arms rather than library NMA
functions. The oracles independently implement the paper's design-based formula;
this is not a claim that either graph library supplies an NMA inconsistency
function.

## Static versus dynamic disclosure

| Item | Static or dynamic | Source / transformation / validation |
| --- | --- | --- |
| Definitions, null/shape policies, API field names | Static specification | Paper prose plus explicitly documented requested decisions; analytic and boundary tests. |
| Invented fixtures, Figure 1 and PRNG recipe | Static verification input | Labelled provenance and seed in reference.json; Figure 1 checked against local text; PRNG regenerated in test. |
| Stored R/Python profiles | Static generated evidence | Produced independently from fixture arms by the two included oracles; fresh runs checked against stored profiles. |
| Returned graph, metrics, warnings and reasons | Dynamic | Computed from caller trials each call; no lookup of fixture identities or precomputed answers. |
| Test counts, versions, error maxima in this README | Static record of this verification | Successful local test output, oracle metadata and numeric audit; rerun when implementation or dependencies change. |
| Table 1 empirical medians/IQRs | Not computed or used as targets | Underlying networks absent; no fabricated substitutes. |

## Not verified

**Table 1 (medians over 303 and 300 networks) NOT reproduced: the networks are not
available here.** Table 1 cannot be checked without those networks. No empirical
clinical results, pooled effects, statistical inference, treatment rankings or
hub detection are provided. No power-law fitting, bipartite clustering/APL,
null-model simulation or claim about real-world network distributions is made.

Actual legacy-browser execution and rendered UI/E2E integration were not run;
the browser global and AMD paths were exercised in Node VM contexts, including
without Map, Set, Promise or globalThis. The module uses ES5 syntax/built-ins by
source inspection and passes Node syntax checking; this is not an ES5-engine
certification. The initial validation did not benchmark large networks; the
independent review below adds a bounded benchmark. Dense matrices use O(N²)
memory and triangle counting can take O(N³) time. Input labels identify
treatments/studies, not validated clinical identifiers. The authors' code and
results were not compared, and the garbled equations were not independently
checked against a rendered PDF. No full-repository suite, Overmind certification,
release, commit, push or deployment was performed.

## Review findings

Independent adversarial review, 2027-01-01, against committed branch
`claude/nma-network-structure`, baseline `2b3baf7b2`. Only the local paper text,
the module under review, its tests and validation documentation were consulted;
no network access, paper-authors' code, commit, push or deployment. New oracle
code does not read the implementation, original oracles or `reference.json`.
All new networks are synthetic verification inputs, not research findings.

### Findings and disposition

| Severity / input | Expected | Observed before review changes | Fix / disposition |
| --- | --- | --- | --- |
| **Low: numerical accumulation**, 2,500 treatments in a star with 2,499 distinct two-arm trials, hub sorted first | Raw weighted-degree variance `(N-1)*(N-2)^2/N^2 = 2495.00319936`, within the suite's absolute `1e-10` tolerance | `2495.003199359742`, absolute error `2.5784174795262516e-10`; the new assertion failed on the committed implementation | Compensated summation of squared deviations only. After: `2495.0031993599996`, error `4.547473508864641e-13`. Regression also puts the hub last; both orders now give the same result. This is a small precision issue, not a material change of the statistic. |
| **Informational: adapter ambiguity**, one study with AB and CD rows | Under the documented union contract, ABCD is inferred, all six pairs are analysed, and missing-pair coverage is disclosed | One warning, a complete four-node projection, design df 0; four inferred pairs are absent from the rows | No behavior change. Regression records this assumption. Disjoint pair groups might indicate conflated study IDs but cannot prove it; callers must verify study identity and retain adapter warnings. |
| **Informational: outcome consistency outside scope**, same-study AB=1, BC=1, AC=99 | Structural-only adapter ignores outcomes | Three arms, complete triangle, no warning for contradictory effect values | No behavior change. Regression makes this limitation explicit. The adapter does not certify multi-arm effect/covariance consistency. |
| No defect: incomplete connected multi-arm rows AB, BC | Warn, infer ABC including AC | Correct; input unchanged under recursive freeze | Regression added. Duplicate/reversed pairs and self-comparisons still throw. |
| No defect: empty trials/arm lists, sparse arrays, duplicate arms, non-string labels | Reject, never silently coerce/drop arms | `RangeError`, including booleans, BigInts, Symbols, boxed strings, arrays and objects | Additional regression coverage; no module change. |
| No defect: `__proto__` / `constructor` study and treatment labels, frozen inputs | Preserve identities, separate study/treatment node types, do not mutate | Correct on new fixtures and both entry points | New comparisons and deep-freeze tests. |
| No defect: disconnected networks and single-arm-only treatments | Keep isolates, count components, null APL and both df fields with reasons; no nonfinite output | Correct on forests, cyclic components, disjoint triangles, all-isolate and mixed networks | Every new profile is recursively checked for undefined/NaN/Infinity and null reasons, including unreachable distances. |

Only the variance accumulator changed in production. No change to definitions,
return fields, validation policy, sorting, graph construction or adapter behavior.

### New independent fixtures and evidence

`review-oracle.py` builds 18 new cases: a seven-leaf star, six-node path,
seven-cycle, K5 from pair trials, two triangles joined by a bridge, a four-arm
design repeated three times plus repeated two-arm and single-arm designs, one
five-arm trial, repeated singleton, all-single-arm network, single arms within a
connected network, a treatment present only in single-arm trials, disconnected
forest, disconnected cyclic network, disjoint triangles, unequally replicated
star and K5, a seeded 60-treatment / 240-trial network, and prototype-like labels.
The seeded construction uses a path backbone and Park-Miller generator
(`state = state*48271 mod 2147483647`, seed `20270101`), selecting distinct arms
without replacement. It is deliberately different from the original fixture
generator. It is deterministic verification data, not the paper's null model.

Python uses NetworkX graph operations, integer Pearson cross-products and exact
`Fraction` population moments. `review-oracle.R` independently constructs the
trial incidence matrix, multiplies it to obtain pair multiplicities, and uses
igraph for graph metrics; design df is calculated from unique incidence rows
after transposition. Both read only trial inputs. R's singleton matrix dimension
drop was caught during oracle preflight and corrected explicitly; it was an
oracle construction error, not a production-module finding.

All requested metrics agree: both densities, raw and normalised weighted-degree
irregularity, both assortativities, clustering, unordered-pair APL, distinct-design
inconsistency df, trialContrastDf, shape and components. Python additionally
checks degrees, graph counts and every distance. The fresh Python comparison
checks **4,716 numeric values**, maximum absolute difference
**1.7763568394002505e-15**; fresh R checks **157 numeric values**, maximum
**2.3592239273284576e-15**, plus exact null/string/boolean checks.

### Hand-derived checks (new fixtures)

Each graph in this table uses one two-arm trial per edge. Consequently all
trial degrees are 2, bipartite assortativity is null, and trialContrastDf equals
design-based df. Each has one connected component.

| Graph | N / M / S | Density U / B | Raw variance / normalised | Assortativity U | Clustering | APL | Both df | Shape |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Seven-leaf star | 8 / 7 / 14 | 1/4 / 1/4 | 63/16 / 9/7 | -1 | 0 | 7/4 | 0 | star |
| Six-node path | 6 / 5 / 10 | 1/3 / 1/3 | 2/9 / 2/25 | -1/4 | 0 | 7/3 | 0 | tree |
| Two triangles joined by one bridge | 6 / 7 / 14 | 7/15 / 1/3 | 2/9 / 2/49 | -1/6 | 3/5 | 9/5 | 2 | looped |
| K5 | 5 / 10 / 20 | 1 / 2/5 | 0 / 0 | null | 1 | 1 | 6 | looped |

For the star, degrees are one 7 and seven 1s: mean 7/4, variance
`[(7-7/4)^2 + 7*(1-7/4)^2]/8 = 63/16`; divide by `(7/4)^2` to get 9/7.
There are 7 distances of 1 and 21 distances of 2, so APL is `49/28 = 7/4`.
Endpoint degrees alternate 7 and 1, giving perfect negative correlation. There
are 21 connected triples and no triangle; df is `7-(8-1)=0`.

For the path, degrees are `[1,2,2,2,2,1]`, mean 5/3 and variance 2/9;
normalising gives 2/25. The 15 pair distances sum to
`sum(d*(6-d), d=1..5)=35`, so APL is 7/3. Across the 10 oriented edge
endpoints, the degree mean is 9/5, variance 4/25 and covariance -1/25,
giving assortativity -1/4. Four triples, no triangles; df is `5-5=0`.

For the bridged triangles, four degrees are 2 and two are 3: mean 7/3,
variance 2/9, normalised 2/49. Two triangles and
`4*choose(2,2)+2*choose(3,2)=10` triples give 3/5. Within-triangle distances
sum to 6; cross-triangle distances sum to `1+4*2+4*3=21`, hence APL 27/15.
Endpoint mean is 17/7, variance 12/49 and covariance -2/49, hence r=-1/6.
Seven distinct designs minus five basic contrasts gives both df=2.

For K5, all degrees are 4: variance zero, Pearson assortativity undefined.
There are `choose(5,3)=10` triangles and `5*choose(4,2)=30` triples, so
clustering is 1. All ten pair distances equal 1. Ten distinct pair designs
minus four basic contrasts gives df=6. **One five-arm trial** projects to the
same K5, but its single distinct design gives df=`4-4=0`, as does trialContrastDf;
its bipartite density is 1. Shape remains `looped`.

For the repeated-design fixture, designs WXYZ, YZ, ZQ and Q contribute
`3+1+1+0=5`, so inconsistencyDf=`5-(5-1)=1`. Trials WXYZ three times,
YZ twice, ZQ once and Q once contribute `3*3+2*1+1+0=12`, so
trialContrastDf=`12-4=8`. This tests multi-arm replication and single-arm
inclusion together, without confusing projected edge count with design rank.

### Paper prose and compatibility review

Section 3.2 begins (verbatim from the local supplied text, CC BY 4.0):

> Consider the representation of NMAs as unipartite networks whose nodes correspond to treatments. A loop (or cycle) occurs when a treatment can be connected back to itself through a sequence of direct comparisons with other treatments. We call a network containing at least one loop a looped network.

Thus a single trial with at least three distinct treatments is **looped** in
the simple unipartite projection. This matches section 3.2, not a claim of
testable inconsistency. Section 3.2.1 explicitly accounts for multi-arm trials
“where loops are consistent by definition” and defines designs as different
treatment combinations. Zero design df for a single multi-arm trial is therefore
compatible with its nonzero projected cycle count. Repeating a pair trial never
creates a simple-graph cycle, although it increases trialContrastDf.

Section 3.7.1's four-leaf-star example and its statement that fully connected
networks have constant degrees support **unweighted** degrees for assortativity.
The new unequally repeated star still gives -1, while unequally repeated K5
still gives null despite varying weighted degrees. The claim “any star network”
needs the already documented N>=3 qualification: K2 is a star under this API,
but both endpoint degrees are 1 and Pearson correlation is undefined. Do not
force it to -1. This is a prose boundary caveat, not a code defect.

Section 3.8.1 states: “6 empirical networks have a clustering coefficient of 1.
All 6 are complete networks”. K5 and the single-five-arm fixture verify the
mathematics: complete graphs with N>=3 have clustering 1. The six empirical
identities and count cannot be checked without the original networks. K2 has no
triples and returns null. Also, the disjoint-triangles fixture has clustering 1
but is not globally complete: the paper's empirical statement is not a general
converse for disconnected networks.

Section 3.9.1 calls APL the “mean shortest-path distance over all pairs of
treatments” and explicitly gives C-A-D length 2 in its example. The mean of
unordered pairs with prefactor `2/[N(N-1)]` agrees with that prose and the
independent graph libraries. Equivalently one could average ordered pairs with
prefactor `1/[N(N-1)]`; using the factor 2 with ordered pairs would be wrong.
Garbled extracted equations were not used to invent a different definition.
These APL, degree, shape and df decisions are mutually consistent.

### Verification and bounded performance

**Before: 89/89 passed. Fail-first new review checks: 22 passed, 1 failed**
(the large-star variance). **After: 113/113 passed, zero failures/skips**, including
the two original live oracles, 18 new Python cases, the independent R comparison,
four hand-derived graph checks, precision regression and adversarial input tests.
The committed source was also loaded separately from local Git and confirmed
to fail the same numerical threshold; only the modified source passes it.

`node validation/nma-network-structure/review-benchmark.mjs` generated a separate
500-treatment / 2,000-trial fixture with the same disclosed seed algorithm:
6,234 arms and 7,706 distinct comparisons. Five sequential **full** profiles,
including distance matrices, took **72.38, 53.46, 57.99, 53.93, 58.30 ms**
(median **57.99 ms**) in the recorded run. All **251,020 numeric checks** against
fresh Python results passed at absolute `1e-10`; maximum error was
**7.591149930874508e-15**. Post-run process RSS was 138,604,544 bytes, not a
measured peak or per-call allocation. Versions: Node v24.15.0, Python 3.13.13,
NetworkX 3.6.1, R 4.6.0, igraph 2.3.2. This is one sparse/multi-arm workload,
not a universal latency guarantee or dense-graph scalability claim.

Reproduce from the repository root (no installs/downloads):

```powershell
node --test hub/shared/tests/unit/nma-network-structure.test.mjs
node validation/nma-network-structure/review-benchmark.mjs
node --check shared/nma-network-structure.js
node --check validation/nma-network-structure/review-benchmark.mjs
git diff --check
```

`review-oracle.R` accepts trial JSON on stdin or a file argument; the tests send
only IDs and trials, stripping Python expectations. Python is always invoked
with `-I`. Oracle failures fail the tests. The ignored scratch directory contains
`independent-network-review-results.json` (metric comparisons and before/after
precision) and `independent-network-review-tests.txt` (full final suite output).

| Review item | Static vs dynamic | Evidence |
| --- | --- | --- |
| Fixture topology, seed, hand fractions and boundary decisions | Static verification specification | New graph derivations above; local paper prose |
| Python/R reference profiles | Dynamically recomputed from fixture arms | Fresh processes, no production-module imports or stored answers |
| Production metrics | Dynamic | Caller trials; compensated variance sum; no fixture lookup |
| Counts, error maxima, timings and versions in this section | Static record of executed checks | Test output, independent comparisons and benchmark output; timings vary by machine |

Clean checks cover syntax, diff whitespace, UTF-8 without BOM and permitted file
scope. No high/medium-severity defect was found in the exercised contract.
Could not check the six empirical complete networks, Table 1 distributions or
other corpus-specific claims, unavailable underlying data, rendered original
formulas, the authors' code (excluded), real legacy browser/UI integration, dense
500-arm-trial worst cases, extreme memory limits, or full-repository/Overmind
release certification. No clinical IDs, dates or empirical statistical results
were introduced; the fixtures and their numbers are explicitly synthetic.
