"""The netmeta template must run on the user's own treatment names.

Until this test, the template hard-coded reference.group = "A", so any network whose
treatments are not literally called "A" (e.g. Placebo / DrugX / DrugY) stopped in R with
"Admissible values for argument 'reference.group' ... (unmatched value: 'A')" and gave no
analysis. The template is run here in desktop R exactly as the page runs it (data frame
columns A, B, te, se, study built from the rows, then the template code).
"""
import os
import re
import shutil
import subprocess
from pathlib import Path

import pytest

INDEX = Path(__file__).parent.parent / "index.html"


def _rscript():
    for c in (os.environ.get("RSCRIPT"), shutil.which("Rscript"),
              r"C:\Program Files\R\R-4.6.0\bin\Rscript.exe"):
        if c and Path(c).exists():
            return c
    return None


def _template_code(key):
    html = INDEX.read_text(encoding="utf-8")
    m = re.search(r"\n\s*" + key + r": \{.*?code: \(\) => `(.*?)`,", html, re.S)
    assert m, "template %s not found" % key
    return m.group(1).replace("\\\\n", "\\n")


def _run(code, rows):
    rs = _rscript()
    if rs is None:
        pytest.skip("Rscript not available")
    chk = subprocess.run([rs, "-e", "cat(requireNamespace('netmeta', quietly=TRUE))"],
                         capture_output=True, text=True, timeout=120)
    if "TRUE" not in chk.stdout:
        pytest.skip("netmeta not installed")
    q = lambda xs: "c(" + ",".join('"%s"' % x for x in xs) + ")"
    df = (".allmeta.data <- data.frame(A = %s, B = %s, te = c(%s), se = c(%s), study = %s)\n"
          % (q([r[0] for r in rows]), q([r[1] for r in rows]),
             ",".join(str(r[2]) for r in rows), ",".join(str(r[3]) for r in rows),
             q([r[4] for r in rows])))
    return subprocess.run([rs, "-e", df + code], capture_output=True, text=True, timeout=300)


ROWS = [("Placebo", "DrugX", -0.30, 0.10, "S1"), ("Placebo", "DrugY", -0.20, 0.12, "S2"),
        ("DrugX", "DrugY", 0.10, 0.11, "S3"), ("Placebo", "DrugZ", -0.50, 0.15, "S4"),
        ("DrugX", "DrugZ", -0.25, 0.18, "S5"), ("DrugY", "DrugZ", -0.35, 0.14, "S6"),
        ("Placebo", "DrugX", -0.32, 0.08, "S7")]


def test_netmeta_template_runs_with_named_treatments():
    r = _run(_template_code("netmeta"), ROWS)
    out = r.stdout + r.stderr
    assert r.returncode == 0 and "reference.group" not in out, out[-1500:]
    assert "P-scores" in out and "DrugZ" in out, out[-1500:]


def test_netmeta_template_sample_still_uses_a():
    rows = [("A", "B", -0.30, 0.10, "S1"), ("A", "C", -0.20, 0.12, "S2"), ("B", "C", 0.10, 0.11, "S3"),
            ("A", "D", -0.50, 0.15, "S4"), ("B", "D", -0.25, 0.18, "S5"), ("C", "D", -0.35, 0.14, "S6"),
            ("A", "B", -0.32, 0.08, "S7")]
    r = _run(_template_code("netmeta") + '\ncat("REF=", res$reference.group, "\\n", sep="")', rows)
    assert r.returncode == 0, (r.stdout + r.stderr)[-1500:]
    assert "REF=A" in r.stdout
