"""The stored cohen_triptans entry in results_headless.json / results_final_r10.json must be what
benchmark/run_headless.mjs produces now (same corpus, same three seeds, same config).

Re-runs only that corpus (ONLY=cohen_triptans, ~30 s) into a temp file. Compares the
stored WSS@95 mean/sd/min/max and screened_to_95pct_recall. Skips without node."""
import json
import os
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
BENCH = ROOT / "benchmark"
NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="node not installed")
KEYS = ("WSS_at_95", "WSS_at_95_sd", "WSS_at_95_min", "WSS_at_95_max", "screened_to_95pct_recall")


def _rerun(tmp_path, **env):
    out = "pytest_triptans_%s.json" % ("fixed" if env.get("BATCH") else "cont")
    e = dict(os.environ, ONLY="cohen_triptans", OUT=out, **env)
    r = subprocess.run([NODE, str(BENCH / "run_headless.mjs")], cwd=str(ROOT), env=e, capture_output=True, text=True, timeout=300)
    assert r.returncode == 0, r.stderr[-800:]
    p = BENCH / out
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    finally:
        p.unlink(missing_ok=True)


@pytest.mark.parametrize("stored,env", [("results_headless.json", {}), ("results_final_r10.json", {"BATCH": "1"})])
def test_stored_triptans_matches_a_fresh_run(stored, env, tmp_path):
    fresh = _rerun(tmp_path, **env)
    old = json.loads((BENCH / stored).read_text(encoding="utf-8"))
    assert old["config"] == fresh["config"], (old["config"], fresh["config"])
    a, b = old["perDataset"]["cohen_triptans"], fresh["perDataset"]["cohen_triptans"]
    for k in KEYS:
        assert a[k] == b[k], f"{stored}: cohen_triptans {k} stored {a[k]} but a fresh run gives {b[k]}"
