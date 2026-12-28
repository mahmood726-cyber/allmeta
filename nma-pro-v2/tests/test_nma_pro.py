"""Smoke tests for nma-pro-v2 — structural integrity checks.

These tests verify:
  1. The fixture CSV can be parsed correctly (study count, columns)
  2. The parity-nma.R script exists and is syntactically valid
  3. The index.html entry-point exists and loads url-state.js
  4. The monolith HTML is present and not truncated
"""

from pathlib import Path
import re

HERE = Path(__file__).parent
APP_DIR = HERE.parent

# ---------------------------------------------------------------------------
# Fixture / file existence
# ---------------------------------------------------------------------------

def test_nma_tiny_csv_exists():
    """Fixture CSV must exist in the tests directory."""
    csv = HERE / "nma-tiny.csv"
    assert csv.is_file(), f"Missing fixture: {csv}"


def test_nma_tiny_csv_has_six_rows():
    """nma-tiny.csv has a header + 6 data rows."""
    csv = HERE / "nma-tiny.csv"
    lines = [l.strip() for l in csv.read_text(encoding="utf-8").splitlines() if l.strip()]
    # header + 6 data rows
    assert len(lines) == 7, f"Expected 7 lines (header + 6 rows), got {len(lines)}"


def test_nma_tiny_csv_columns():
    """nma-tiny.csv has the required columns: study, treat1, treat2, yi, sei."""
    csv = HERE / "nma-tiny.csv"
    header = csv.read_text(encoding="utf-8").splitlines()[0].strip()
    required = {"study", "treat1", "treat2", "yi", "sei"}
    cols = set(c.strip().lower() for c in header.split(","))
    assert required <= cols, (
        f"Missing columns: {required - cols}  (header: {header!r})"
    )


def test_parity_r_script_exists():
    """parity-nma.R must exist in the tests directory."""
    r_script = HERE / "parity-nma.R"
    assert r_script.is_file(), f"Missing R parity script: {r_script}"


def test_index_html_exists():
    """nma-pro-v2/index.html must exist (triage scanner has_index gate)."""
    idx = APP_DIR / "index.html"
    assert idx.is_file(), f"Missing index.html: {idx}"


def test_index_html_loads_url_state():
    """index.html must reference hub/shared/url-state.js."""
    idx = APP_DIR / "index.html"
    content = idx.read_text(encoding="utf-8")
    assert "url-state.js" in content, (
        "index.html does not load url-state.js — absent module not wired"
    )


def test_monolith_html_exists():
    """The monolith nma-pro-v8.0.html must be present and substantial (>100 KB)."""
    monolith = APP_DIR / "nma-pro-v8.0.html"
    assert monolith.is_file(), f"Missing monolith: {monolith}"
    size_kb = monolith.stat().st_size / 1024
    assert size_kb > 100, (
        f"Monolith appears truncated: {size_kb:.1f} KB (expected > 100 KB)"
    )


def test_monolith_has_csv_import():
    """Monolith must contain importCSV function (present-good CSV upload)."""
    monolith = APP_DIR / "nma-pro-v8.0.html"
    content = monolith.read_text(encoding="utf-8", errors="replace")
    assert "function importCSV" in content, (
        "importCSV not found — CSV upload may have been broken"
    )


def test_monolith_has_plot_downloader():
    """Monolith must contain PlotDownloader (present-good chart download)."""
    monolith = APP_DIR / "nma-pro-v8.0.html"
    content = monolith.read_text(encoding="utf-8", errors="replace")
    assert "PlotDownloader" in content, (
        "PlotDownloader not found — chart download may have been broken"
    )


def test_monolith_has_undo_redo():
    """Monolith must contain UndoRedo (present-good undo/redo stack)."""
    monolith = APP_DIR / "nma-pro-v8.0.html"
    content = monolith.read_text(encoding="utf-8", errors="replace")
    assert "const UndoRedo" in content, (
        "UndoRedo not found — undo stack may have been broken"
    )


def test_monolith_has_session_manager():
    """Monolith must contain SessionManager (present-good session save/load)."""
    monolith = APP_DIR / "nma-pro-v8.0.html"
    content = monolith.read_text(encoding="utf-8", errors="replace")
    assert "SessionManager" in content, (
        "SessionManager not found — session save/load may have been broken"
    )


def test_audit_md_exists():
    """RETROFIT_AUDIT.md must exist (required per cycle spec)."""
    audit = APP_DIR / "RETROFIT_AUDIT.md"
    assert audit.is_file(), f"Missing audit: {audit}"


def test_retrofit_audit_has_present_good_entries():
    """RETROFIT_AUDIT.md must record at least one 'present-good' verdict."""
    audit = APP_DIR / "RETROFIT_AUDIT.md"
    content = audit.read_text(encoding="utf-8", errors="replace")
    assert "present-good" in content.lower(), (
        "RETROFIT_AUDIT.md has no 'present-good' entries — "
        "do-no-harm classification may be missing"
    )


# ---------------------------------------------------------------------------
# V9-01 — multi-arm random-effects covariance (τ²/2 off-diagonal for shared
# control). advanced-stats.md: "Multi-arm trials: Off-diagonal covariance =
# τ²/2 (shared control)". The implementation lives in fitGLS inside the
# monolith; these structural assertions verify the contract is wired up.
# ---------------------------------------------------------------------------

def test_v9_01_studyids_tracked_in_buildmatrices():
    """buildMatrices must emit studyIds so fitGLS can detect contrasts that
    share a multi-arm trial. Drift here breaks the off-diagonal correction."""
    monolith = APP_DIR / "nma-pro-v8.0.html"
    content = monolith.read_text(encoding="utf-8", errors="replace")
    # The studyIds array must be derived from study names and returned.
    assert "studyIds" in content, "studyIds tracking absent from buildMatrices"
    assert re.search(
        r"studyIds\s*=\s*studies\.map", content
    ), "studyIds is not derived from the studies array"


def test_v9_01_tau2_over_2_offdiagonal_in_fitGLS():
    """fitGLS must set Σ off-diagonals to τ²/2 for rows sharing a studyId,
    and 0 otherwise. This is the V9-01 multi-arm shared-control correction."""
    monolith = APP_DIR / "nma-pro-v8.0.html"
    content = monolith.read_text(encoding="utf-8", errors="replace")
    # The diagonal must be τ².
    assert re.search(r"if\s*\(\s*i\s*===?\s*j\s*\)\s*reCov\s*=\s*tau2", content), (
        "diagonal heterogeneity contribution Σii = τ² not detected in fitGLS"
    )
    # The off-diagonal multi-arm correction must be τ²/2.
    assert re.search(
        r"studyIds\[i\]\s*===\s*studyIds\[j\][^\n]*reCov\s*=\s*tau2\s*/\s*2",
        content,
    ), "off-diagonal Σij = τ²/2 (multi-arm shared control) not detected in fitGLS"


def test_v9_01_within_study_covariance_in_buildmatrices():
    """buildMatrices must build the within-study sampling covariance for
    OR/RR/HR multi-arm trials (shared-arm variance) — V_ij ≠ 0 when rows
    share an arm. Keep the exact covariance; reject invalid independent blocks
    instead of clipping valid correlations above 0.99. Numeric coverage lives in
    nma-pro-v2-rr-covariance-cap.test.mjs (page builder vs R)."""
    monolith = APP_DIR / "nma-pro-v8.0.html"
    content = monolith.read_text(encoding="utf-8", errors="replace")
    assert "byStudy" in content, "byStudy grouping (shared-arm cov source) missing"
    assert not re.search(
        r"0\.99\s*\*\s*Math\.sqrt", content
    ), "shared-arm covariance must not be capped at 0.99 correlation"
    assert "this.assertCovariancePositiveDefinite(V,studyIds,keep,studies)" in content


# ---------------------------------------------------------------------------
# V9-01b — multi-arm τ²/2 correction in the BAYESIAN (MCMC) path.
# Adds Σ = V + Σ_RE multivariate likelihood correction to the diagonal MH
# log-lik so posterior τ² (and posterior SEs of β) are calibrated for
# shared-control multi-arm networks.
# ---------------------------------------------------------------------------

def test_v9_01b_multiarm_correction_helper_exists():
    """BayesianNMA must expose a multiArmCorrection method on its object."""
    monolith = APP_DIR / "nma-pro-v8.0.html"
    content = monolith.read_text(encoding="utf-8", errors="replace")
    assert "multiArmCorrection(" in content, "multiArmCorrection helper missing"
    # Must group rows by studyId.
    assert "byId[sid]" in content, "byId grouping for multi-arm correction missing"
    # Must build Σ with τ² on the diagonal and the SIGNED shared-arm covariance off it: τ² * Rre[a][b], Rre = 0.5 *
    # sum over shared arms of sign_a * sign_b (+τ²/2 for two contrasts against a common arm, -τ²/2 when the shared
    # arm is treatment1 in one row and treatment2 in the other); 0.5 only when no Rre is supplied. Until 2026-11-14
    # this asserted the unsigned τ²/2, which is wrong for rows of a multi-arm study with opposite orientation.
    assert content.count("a===b?tau2:tau2*(Rre?Rre[idx[a]][idx[b]]:0.5)") == 2, (
        "Σ build (diag=τ², off=signed τ²·Rre) missing in multiArmCorrection / buildBlockPrecision")


def test_v9_01b_runchain_uses_correction_in_MH_step():
    """runChain must compute logLikelihood + multiArmCorrection for both the
    current and proposed τ² in the Metropolis-Hastings step."""
    monolith = APP_DIR / "nma-pro-v8.0.html"
    content = monolith.read_text(encoding="utf-8", errors="replace")
    # Both arms of the MH step need the correction.
    assert "logLikCurr=logLikCurrBase+this.multiArmCorrection" in content, (
        "MH current log-lik does not include the multi-arm correction"
    )
    assert "logLikProp=logLikPropBase+this.multiArmCorrection" in content, (
        "MH proposed log-lik does not include the multi-arm correction"
    )


def test_v9_01b_analyze_passes_V_and_studyIds_into_runChain():
    """analyze() must thread the within-study covariance V and per-row study
    IDs through to runChain — otherwise the correction has no inputs to
    operate on."""
    monolith = APP_DIR / "nma-pro-v8.0.html"
    content = monolith.read_text(encoding="utf-8", errors="replace")
    assert "V_full=matrices&&Array.isArray(matrices.V)" in content
    assert "studyIds=matrices&&Array.isArray(matrices.studyIds)" in content
    # runChain call site must pass them in.
    assert re.search(
        r"runChain\([^)]*V_full,studyIds,Rre\)", content
    ), "runChain call site does not pass V_full + studyIds + Rre"


def test_v9_01b_buildBlockPrecision_used_in_runChain():
    """The β posterior draw must use the block-precision builder so X' Σ⁻¹ X
    accounts for within-multi-arm correlation (Lu & Ades 2004), not the
    diagonal X' W X approximation. Singletons fall through to the scalar
    weights path inside the helper so 2-arm-only networks stay bit-exact."""
    monolith = APP_DIR / "nma-pro-v8.0.html"
    content = monolith.read_text(encoding="utf-8", errors="replace")
    assert "buildBlockPrecision(" in content, "buildBlockPrecision helper missing"
    # The runChain inner loop must consume the helper.
    assert re.search(
        r"buildBlockPrecision\(X,y,v,V,studyIds,tau2,n,p,Rre\)", content
    ), "runChain does not call buildBlockPrecision(X,y,v,V,studyIds,tau2,n,p,Rre)"
    # And the singleton branch must keep the scalar weight path so 2-arm
    # networks have NO numerical drift from the old code path.
    assert re.search(
        r"if\s*\(\s*k\s*===\s*1\s*\)", content
    ), "buildBlockPrecision does not short-circuit singleton clusters"
