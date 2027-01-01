# Vendored: registry-ipd engine

`engine.js` and `examples.js` are vendored (offline, no CDN) from
the **registry-ipd** project — *Registry-Native Pseudo-IPD Reconstructor*
(reconstructs pseudo individual-patient survival data from ClinicalTrials.gov /
AACT structured summary tables, **without digitizing a Kaplan–Meier figure**).

- **License:** MIT (compatible with Ahmadmeta's MIT licence; permissive, not copyleft).
- **What it does:** `RIPD.reconstruct(trial, opts)` returns a tiered verdict —
  Tier A (rich: KM-estimate points + number-at-risk → Guyot inverse-KM /
  censoring-informed anchor-exact / QP, best-of by 1-Wasserstein to the
  anchors), Tier B (median + HR → parametric + seeded bootstrap envelope),
  Tier C (HR only → **fail closed**, never fabricated). Output is always
  *pseudo-*IPD, never true IPD.
- **Why vendored, not rebuilt:** the engine is already validated (see
  registry-ipd's VALIDATION.md / FUSION.md) and self-contained offline JS;
  reuse beats re-implementation. The Ahmadmeta app `registry-survival/` is a thin,
  honest UI over this engine.

**Local change (26 December 2026):** `guyotCore()` in `engine.js` was written
again from the equations of Guyot et al. 2012, because the terms of the R code
published with that paper are not stated. It gives the same patients as before,
except when two at-risk times fall before the same curve point. There the old
function could lose events and take seconds; the later at-risk number is now used.

**Local change (29 December 2026):** `kmFromIPD()`, `evalKM()`, `coxLogHR()` and
`cifAalenJohansen()` in `engine.js` now compare times exactly. Before, two times
less than 1e-12 apart were listed as separate times but each was counted at both.
Results change only for data that contain such times.

Do not edit anything else in place. When copying a newer version from the
upstream project, keep these changes unless upstream has them.
