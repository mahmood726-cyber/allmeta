"""R oracle fixtures must not hard-code the author's checkout path (C:/Projects/allmeta/).

A clean clone elsewhere then fails (cannot open the output file) or, worse, writes into
another checkout. Each oracle script has to resolve its own directory from the Rscript
--file= argument (or sys.frame ofile when source()d) and write next to itself.
"""
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
HARD = re.compile(r"[Cc]:[/\\]+Projects[/\\]+allmeta")


def _tracked_r_files():
    out = subprocess.run(["git", "ls-files", "*.R", "*.r"], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    return [p for p in out.splitlines() if p]


def test_no_r_script_hardcodes_the_author_checkout_path():
    bad = []
    for rel in _tracked_r_files():
        text = (ROOT / rel).read_text(encoding="utf-8", errors="replace")
        if HARD.search(text):
            bad.append(rel)
    assert len(_tracked_r_files()) > 0
    assert bad == [], "hard-coded C:/Projects/allmeta in: " + ", ".join(bad)


def _rscript():
    return shutil.which("Rscript")


@pytest.mark.skipif(_rscript() is None, reason="Rscript not available")
def test_powerma_oracle_writes_next_to_the_script_from_a_clean_location():
    src = ROOT / "powerma" / "tests" / "fixtures"
    with tempfile.TemporaryDirectory() as tmp:
        dst = Path(tmp) / "elsewhere" / "powerma" / "tests" / "fixtures"
        dst.mkdir(parents=True)
        shutil.copy(src / "powerma-oracle.R", dst / "powerma-oracle.R")
        env = dict(os.environ)
        env.setdefault("R_LIBS", "C:/Users/mahmo/Rlibs")
        r = subprocess.run([_rscript(), str(dst / "powerma-oracle.R")], cwd=tmp, env=env, capture_output=True, text=True)
        assert r.returncode == 0, r.stderr[-800:]
        out = dst / "powerma-oracle.json"
        assert out.is_file(), "oracle did not write next to the script"
        # same numbers as the committed oracle (the fix must change the path only)
        assert out.read_text(encoding="utf-8").strip() == (src / "powerma-oracle.json").read_text(encoding="utf-8").strip()
