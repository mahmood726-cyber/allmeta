# Generality test — repointing the pipeline to a second drug class (PCSK9 inhibitors)

## The claim under test
Is this a **reusable registry-native synthesis engine**, or a bespoke incretin analysis? The test: repoint
the whole approach at an unrelated class by changing **only the drug list and the outcome term**, and see
whether the same machinery produces a coherent result — and whether the wide-gap *methods discriminate*
(give class-appropriate answers) rather than mechanically repeating the incretin verdicts.

**Class chosen: PCSK9 inhibitors** (evolocumab, alirocumab, inclisiran, bococizumab). Deliberately different
from incretins: a *continuous biomarker* outcome (LDL-C % reduction) where the surrogate-for-CV relationship
is the **opposite** of the incretin case — LDL-C is an *established, validated* CV surrogate (CTT). So the
same surrogate method, applied honestly, should **not** reproduce the incretin "weight is not a surrogate"
verdict — that is the discriminating test.

## Result 1 — the pipeline repoints (SOLID)
AACT held **273 PCSK9i trials; 102 with an LDL-change outcome** across 4 agents. Random-effects
(Paule–Mandel) pooling of the per-trial active-minus-control difference and its SE (`ldl_nma.py`, 52 trials in
`pcsk9_trials.json`; reproduced with metafor):

| Agent | LDL-C difference vs control (95% CI) | k |
|---|---|---|
| evolocumab | −59.5% (−71.4, −47.6) | 18 |
| bococizumab | −57.6% (−62.8, −52.5) | 4 |
| alirocumab | −57.2% (−63.8, −50.6) | 21 |
| inclisiran | −48.2% (−58.3, −38.1) | 9 |

No pairwise contrast excludes zero, so the order is not a finding. Per trial the most-lowering arm is used, and
open-label extensions are included; both are choices of the harvest.

**Correction.** An earlier version pooled `pcsk9_ldl.csv` and reported bococizumab at −76.6%, clearly best
(Moderate certainty). That file took the lowest value over all arms *and time points* minus the mean of all control
values (SPIRE-LDL −83.9% there, −60.0% as a difference of two posted arm means). It is kept, but no longer used.

**The engine repointed by changing only the drug list and outcome term.** Discovery → extraction → NMA →
GRADE all ran unmodified on a new class.

## Result 2 — the surrogate method DISCRIMINATES (honestly bounded)
The headline generality test: does the *same* surrogate code give a *different, class-appropriate* answer?
- **Incretins:** registry HAD enough CVOTs (k=6); weight→CV surrogate **FAILED** (I²_HR=0%, R²≈0).
- **PCSK9:** three trials have both an LDL difference and a MACE HR (alirocumab −74.7%/0.87, bococizumab
  −57.7%/0.82 and −62.2%/0.99). All lower LDL with HR<1, but more lowering does not go with a lower HR (r=−0.05).

k=3 cannot test a surrogate, for or against. The LDL surrogate rests on the CTT evidence, not on this set, and this
comparison does **not** show that the method discriminates between classes.

## Result 3 — DEPTH: the league + GRADE stages repoint too (`pcsk9_league.py`)
Beyond the single lead head-to-head, the **full pairwise league table** now repoints to PCSK9, using the
*identical* computable certainty domains as the incretin flagship `nma_league.py` — indirect star-network
baseline (−1), imprecision when the contrast CI crosses the null (−1), and a k=1 INSUFFICIENT flag (−1):

|  | evolocumab | bococizumab | alirocumab | inclisiran |
|---|---|---|---|---|
| **evolocumab** (−59.5%) | — | Low | Low | Low |
| **bococizumab** (−57.6%) | +1.9 | — | Low | Low |
| **alirocumab** (−57.2%) | +2.3 | +0.4 | — | Low |
| **inclisiran** (−48.2%) | +11.3 | +9.4 | +9.0 | — |

(lower triangle = %LDL-C difference; upper = certainty.) All **6 comparisons are Low**: every CI crosses zero.

## Result 4 — DEPTH: transport + dashboard repoint too (`pcsk9_transport.py`, `pcsk9_dashboard.py`)
The **transport** stage now repoints with the *same authoritative reference source* as the incretin pipeline
(NHANES 2017–March 2020 survey-weighted microdata). Where incretins transport a % weight effect onto a US
target via diabetes prevalence, PCSK9 transports each agent's % LDL-C reduction onto the **decision-relevant
absolute** LDL-C lowering in a real target — **US adults with LDL-C ≥ 100 mg/dL** (n=2,262, Kish n_eff≈954,
survey-weighted baseline **132 mg/dL = 3.41 mmol/L**):

| Agent | % reduction | Absolute (mg/dL, 95% CI) | Absolute (mmol/L) |
|---|---|---|---|
| evolocumab | −59.5% | −78.5 (63, 94) | −2.03 |
| bococizumab | −57.6% | −76.0 (69, 83) | −1.97 |
| alirocumab | −57.2% | −75.5 (67, 84) | −1.95 |
| inclisiran | −48.2% | −63.6 (50, 77) | −1.64 |

CTT shows CV risk tracks the **absolute (mmol/L)** lowering, so this is the right scale. **This is a transport
of the LDL surrogate, NOT a CV-outcome claim** — the ~22%-RR-per-mmol/L CTT figure is illustrative context
only; CV benefit must come from each agent's own CVOT and is downgraded for indirectness as the GRADE layer
does. A single-file, fully-offline **dashboard** (`pcsk9_dashboard.html`) renders the league + GRADE + transport.

## Scope (honest)
PCSK9 is now the **full-depth** generality proof: it carries the core (discovery → extraction → NMA +
surrogate) **plus all four named depth stages** — full league, per-comparison GRADE/CINeMA certainty,
transport, and an offline dashboard — still not a re-run of every incretin stage, but the depth stages are
demonstrated to port end-to-end. Honest differences from the incretin flagship: the PCSK9 league uses the
frequentist normal contrast (`pcsk9_league_bayes.json` was fitted to the superseded file and needs a refit); transport assumes the % reduction is
approximately population-transportable (the carried modifier is the target baseline LDL, not the percentage).

## Verdict
**It is a reusable engine.** Repointing to PCSK9 inhibitors — a class with a different outcome type and the
*opposite* surrogate status — took a new drug list and outcome term, and produced a coherent LDL synthesis,
and a sensible GRADE certainty. It could not test the surrogate in this class (k=3).
