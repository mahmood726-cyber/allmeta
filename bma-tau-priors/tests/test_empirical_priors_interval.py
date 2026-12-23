"""Check the reference interval routine using independent two-study quadrature."""
import json
from pathlib import Path
import shutil
import subprocess

import pytest


def test_r_reference_compares_boundary_and_interior_tau_intervals(tmp_path):
    rscript = shutil.which("Rscript")
    if not rscript:
        pytest.skip("Rscript not installed")
    source = Path(__file__).resolve().parents[1] / "validate" / "empirical-priors-reference.R"
    # Exercise the actual interval routine with independent base-R integration of
    # the equal-variance, two-study likelihood. No packages or fixture regeneration.
    script = f'''
lines <- readLines({json.dumps(source.as_posix())})
first <- grep("^  shortest <- function", lines)
last <- grep("^  sc <-", lines) - 1L
eval(parse(text = lines[first:last]))
w <- function(u) {{ V <- 0.01 + exp(2*u)
  exp(-0.56^2/(4*V)) / sqrt(V) * dt((u + 1.72)/1.295, 5)/1.295 }}
below <- exp(-0.56^2/0.04)/0.1 * pt((-40 + 1.72)/1.295, 5)
mass <- function(u) {{ cuts <- sort(unique(c(-40, c(-20, -10, -5, 0, 5, 10)[c(-20, -10, -5, 0, 5, 10) < u], u)))
  below + sum(vapply(seq_len(length(cuts)-1), function(i)
    integrate(w, cuts[i], cuts[i+1], rel.tol=1e-11, abs.tol=0)$value, 0)) }}
Z <- mass(60)
q <- function(p) exp(uniroot(function(u) mass(u)/Z-p, c(-40, 60), tol=1e-12)$root)
den <- function(t) w(log(t))/t/Z
candidate.mass <- (mass(log(1.4009884153))-mass(log(0.0420455146)))/Z
stopifnot(abs(candidate.mass-0.95) < 1e-9)
interval <- shortest(q, den, lower0=0)
cat(sprintf("INTERVAL %.12f %.12f\\n", interval[1], interval[2]))
'''
    script_path = tmp_path / "interval.R"
    script_path.write_text(script, encoding="utf-8")
    result = subprocess.run([rscript, "--vanilla", str(script_path)],
                            capture_output=True, text=True, timeout=180)
    assert result.returncode == 0, result.stdout + result.stderr
    line = next(line for line in result.stdout.splitlines() if line.startswith("INTERVAL "))
    lo, hi = map(float, line.split()[1:])
    assert (lo, hi) == pytest.approx((0.0420455146, 1.4009884153), abs=1e-6)
