"""E1 (KNOWN_BUGS): the build stamp must name the current release, not an older one.

Every page reads shared/build-info.js and stamps its version into TruthCert receipts and JSON
exports. Main carried "v1.8.0" after v1.9.0 (31 Oct) and v1.10.0 (24 Nov) were released, because
the release-metadata commits were tagged but never merged to main. Several papers name v1.8.0 as
the ORIGINAL failing release, so a corrected page stamped v1.8.0 looks like the failing one.

CITATION.cff and build-info.js agreeing with each other is checked in test_release_consistency.py.
"""
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent


def _ver(text, pattern):
    m = re.search(pattern, text, flags=re.MULTILINE)
    assert m, pattern
    return m.group(1)


def _key(v):
    return tuple(int(x) for x in v.lstrip("v").split("."))


def _stamp():
    return _ver((ROOT / "shared" / "build-info.js").read_text(encoding="utf-8"), r'version:\s*"([^"]+)"')


def _cff():
    return _ver((ROOT / "CITATION.cff").read_text(encoding="utf-8"), r'^version:\s*"?([^"\s]+)"?\s*$')


def test_build_stamp_is_not_older_than_the_newest_release():
    # v1.10.0 was released on 24 Nov 2026 (GitHub release + tag); main may not lag behind it.
    assert _key(_stamp()) >= (1, 10, 0), _stamp()
    assert _key(_cff()) >= (1, 10, 0), _cff()


def test_build_stamp_is_not_older_than_any_local_release_tag():
    git = shutil.which("git")
    if git is None:
        pytest.skip("git not available")
    r = subprocess.run([git, "tag", "-l", "v*"], capture_output=True, text=True, cwd=str(ROOT))
    tags = [t for t in r.stdout.split() if re.fullmatch(r"v\d+\.\d+\.\d+", t)]
    if r.returncode != 0 or not tags:
        pytest.skip("no release tags in this checkout (shallow CI clone)")
    newest = max(tags, key=_key)
    assert _key(_stamp()) >= _key(newest), f"stamp {_stamp()} is older than tag {newest}"
