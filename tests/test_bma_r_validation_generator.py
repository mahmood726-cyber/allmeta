"""The independent BMA reference must fail closed on missing R dependencies."""
import shutil
import subprocess
from pathlib import Path

import pytest


ROOT = Path(__file__).resolve().parents[1]
RSCRIPT = shutil.which("Rscript")


@pytest.mark.skipif(RSCRIPT is None, reason="Rscript not installed")
@pytest.mark.parametrize("missing", ["metadat", "metafor"])
def test_reference_generator_reports_missing_dependency(missing):
    # Mask dependency discovery without modifying the local R installation.
    # Stop if numerical work begins: missing packages must be rejected first.
    script = f'''
        env <- new.env()
        env$requireNamespace <- function(package, ...) package != "{missing}"
        env$integrate <- function(...) stop("numerical work started")
        sys.source("bma-tau-priors/validate/bma-r-validation.R", envir = env)
    '''
    result = subprocess.run(
        [RSCRIPT, "--vanilla", "-e", "; ".join(script.splitlines()[1:-1])], cwd=ROOT,
        capture_output=True, text=True, timeout=30,
    )
    assert result.returncode != 0
    assert f"Missing required R packages: {missing}" in result.stderr, result.stderr
    assert not result.stdout.strip(), "must not emit an incomplete reference"
