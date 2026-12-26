"""dose-response-cli.py against R (metafor 4.8 rma on the study slopes, method "PM" and "EE").

1. Q was taken at the estimated tau2, where it equals its degrees of freedom by construction, so I2 was
   0% and p about 0.45 however different the studies were.
2. A fixed ridge of 1e-10 and a floor of 1e-5 on the SE: the same doses in mg gave another slope and SE.
3. One study with another reference dose switched the whole analysis to pooling absolute log rates.
4. Studies and rows were left out without a word; cases above n got a variance of almost zero.
"""
import json
import subprocess
import sys
from pathlib import Path

import pytest

pytest.importorskip("pandas")
CLI = Path(__file__).parent.parent / "dose-response-cli.py"
ROWS = [("S1", 0, 113, 4000), ("S1", 5, 125, 4000), ("S1", 10, 152, 4000), ("S1", 20, 160, 4000),
        ("S2", 0, 134, 4500), ("S2", 5, 189, 4500), ("S2", 10, 351, 4500), ("S2", 20, 825, 4500),
        ("S3", 0, 161, 5000), ("S3", 5, 126, 5000), ("S3", 10, 113, 5000), ("S3", 20, 81, 5000),
        ("S4", 0, 159, 5500), ("S4", 5, 303, 5500), ("S4", 10, 514, 5500), ("S4", 20, 1787, 5500),
        ("S5", 0, 186, 6000), ("S5", 5, 232, 6000), ("S5", 10, 291, 6000), ("S5", 20, 546, 6000),
        ("S6", 0, 196, 6500), ("S6", 5, 189, 6500), ("S6", 10, 197, 6500), ("S6", 20, 190, 6500)]
# R: slopes by GLS with covariance 1/ref_cases - 1/ref_n, then rma(b, S, method = "PM") and "EE"
PM, PM_SE, TAU2, QE, EE, EE_SE = 0.0420688, 0.02388295, 0.003400988, 986.5236, 0.07211207, 0.001569787


def run(tmp_path, rows, *args):
    f = tmp_path / "d.csv"
    f.write_text("study,dose,cases,n\n" + "\n".join(",".join(map(str, r)) for r in rows), encoding="utf-8")
    return subprocess.run([sys.executable, str(CLI), "-i", str(f), "-m", "linear", *args], capture_output=True, text=True)


def test_q_and_i2_are_cochrans(tmp_path):
    d = json.loads(run(tmp_path, ROWS).stdout)
    assert d["beta"][1] == pytest.approx(PM, rel=1e-5)
    assert d["se"][1] == pytest.approx(PM_SE, rel=1e-5)
    assert d["tau2"] == pytest.approx(TAU2, rel=1e-5)
    assert d["Q"] == pytest.approx(QE, rel=1e-5)
    assert d["I2"] == pytest.approx(100 * (QE - 5) / QE, rel=1e-5)


def test_the_dose_unit_does_not_matter(tmp_path):
    mg = [(s, d * 1000, c, n) for s, d, c, n in ROWS]
    d = json.loads(run(tmp_path, mg, "--tau2", "0").stdout)
    assert d["beta"][1] * 1000 == pytest.approx(EE, rel=1e-5)
    assert d["se"][1] * 1000 == pytest.approx(EE_SE, rel=1e-5)


def test_one_other_reference_dose_does_not_change_a_linear_slope(tmp_path):
    shifted = [(s, d + (2 if s == "S2" else 0), c, n) for s, d, c, n in ROWS]
    d = json.loads(run(tmp_path, shifted).stdout)
    assert d["beta"][1] == pytest.approx(PM, rel=1e-5)
    assert d["se"][1] == pytest.approx(PM_SE, rel=1e-5)


def test_left_out_rows_and_studies_are_named(tmp_path):
    r = run(tmp_path, ROWS + [("S9", 0, "NA", 300), ("S9", 5, 30, 300)])
    assert "1 of 26 rows left out" in r.stderr and "study S9 left out" in r.stderr
    assert [x["study_id"] for x in json.loads(r.stdout)["excluded_studies"]] == ["S9"]
    r = run(tmp_path, ROWS + [("S9", 0, 20, 10), ("S9", 5, 30, 300)])
    assert r.returncode == 1 and "cases is larger than n" in r.stderr
