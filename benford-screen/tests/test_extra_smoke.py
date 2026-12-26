"""Smoke tests for the B9 extras (shared/benford-extra.js) wired into the Benford screen page."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent.parent
INDEX = ROOT / "benford-screen" / "index.html"
NODE = shutil.which("node")


def _h():
    return INDEX.read_text(encoding="utf-8")


def test_module_loaded_after_v1_and_regions_present():
    h = _h()
    assert h.index("benford-v1.js") < h.index("benford-extra.js")
    for i in ("extra-gate", "extra-tests", "extra-calib"):
        assert 'id="%s"' % i in h
    assert 'aria-labelledby="extra-h"' in h and 'scope="col"' in h


def test_table_cannot_force_horizontal_page_scroll():
    h = _h()
    assert ".tbl-wrap{overflow-x:auto" in h.replace(" ", "")
    assert "overflow-wrap:anywhere" in h


def test_no_network_added():
    h = _h()
    assert 'src="http' not in h and "fetch(" not in h


@pytest.mark.skipif(NODE is None, reason="node not installed")
def test_screen_runs_end_to_end_on_example_like_data():
    body = ("const X=require('./shared/benford-extra.js');const v=[];for(let i=0;i<400;i++)v.push(Math.round(Math.pow(10,0.3+4*(i+.5)/400)));"
            "const r=X.screen(v,{seed:1});console.log(JSON.stringify({pass:r.gate.pass,fam:r.familySize,flag:r.flagged,cal:r.calibration.detectable}))")
    out = subprocess.run([NODE, "-e", body], capture_output=True, text=True, timeout=60, cwd=str(ROOT))
    assert out.returncode == 0, out.stderr
    j = json.loads(out.stdout.strip().splitlines()[-1])
    assert j["pass"] is True and j["fam"] == 3 and j["cal"] is True
