"""E1 (KNOWN_BUGS): the build stamp must name the current release, not an older one.

Every page reads shared/build-info.js and stamps its version into TruthCert receipts and JSON
exports. Main carried "v1.8.0" after v1.9.0 (31 Oct) and v1.10.0 (24 Nov) were released, because
the release-metadata commits were tagged but never merged to main. Several papers name v1.8.0 as
the ORIGINAL failing release, so a corrected page stamped v1.8.0 looks like the failing one.

CITATION.cff and build-info.js agreeing with each other is checked in test_release_consistency.py.
"""
import re
from pathlib import Path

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


def test_build_stamp_names_the_citation_cff_release():
    # The stamp must be exactly the release CITATION.cff declares. Compared with the file in the
    # same commit, not with git tags: a tag-based check would fail a correct v1.10.0 commit as soon
    # as a newer tag (v1.11.0) exists, and skips in a tagless CI clone.
    assert _stamp() == _cff(), f"build stamp {_stamp()} != CITATION.cff version {_cff()}"
