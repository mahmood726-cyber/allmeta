"""Riley RD, Thompson JR, Abrams KR 2008 must be cited with its real volume, issue and pages.

The paper "An alternative model for bivariate random-effects meta-analysis when the within-study
correlations are unknown" is Biostatistics 2008;9(1):172-186, doi:10.1093/biostatistics/kxm023
(PubMed PMID 17626226; epub 11 Jul 2007). Until this fix, shared/citation.js, shared/multi-outcome-ma.js and
multi-outcome-ma/README.md cited it as Biostatistics 2007;8(3):441-451, a volume/issue/page range that
belongs to no version of the paper. The DOI was right, so the DOI-title grounding gate
(tests/test_ground_citations.py) could not catch it.

Frozen submission/archive records are exempt (none carried the wrong citation at 2161cd4b).
"""
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

WRONG = re.compile(r"441-{1,2}451|8\(3\):\s*441|volume = \{8\},\s*\\n\s*number = \{3\}")
MARKS = ("kxm023", "within-study correlations are unknown")
FROZEN = ("e156-submission/", "/Submission/", "_archive/", "/archive/", "legacy/")

# Where Riley 2008 is cited in full: each must carry the corrected volume/issue/pages.
REQUIRED = {
    "shared/citation.js": ["Biostatistics. 2008;9(1):172-186. doi:10.1093/biostatistics/kxm023",
                           "volume = {9}", "number = {1}", "pages = {172--186}", "year = {2008}"],
    "shared/multi-outcome-ma.js": ["Biostatistics 9(1):172-186"],
    "multi-outcome-ma/README.md": ["Biostatistics. 2008;9(1):172-186. doi:10.1093/biostatistics/kxm023"],
}


def _files_citing_riley_2008():
    """Tracked files (working tree) that mention the paper, via git grep, excluding frozen records."""
    out = subprocess.run(["git", "grep", "-l", "-I", "-F", "-e", MARKS[0], "-e", MARKS[1]],
                         cwd=str(ROOT), capture_output=True, text=True, encoding="utf-8")
    assert out.returncode in (0, 1), out.stderr
    files = [f for f in out.stdout.splitlines() if f]
    this = Path(__file__).resolve().relative_to(ROOT).as_posix()  # quotes the wrong citation on purpose
    return [f for f in files if f != this and not any(m in "/" + f for m in FROZEN)]


def test_scan_finds_the_known_citing_files():
    # the scan must reach the files we know cite the paper, or a pass below proves nothing
    found = set(_files_citing_riley_2008())
    present = {p for p in REQUIRED if (ROOT / p).exists()}
    assert present, "none of the citing files is checked out"
    assert present <= found, sorted(present - found)


def test_no_file_carries_the_wrong_riley_2008_citation():
    bad = []
    for rel in _files_citing_riley_2008():
        text = (ROOT / rel).read_text(encoding="utf-8", errors="replace")
        for m in WRONG.finditer(text):
            line = text.count("\n", 0, m.start()) + 1
            bad.append(f"{rel}:{line}: {m.group(0)!r}")
    assert not bad, "wrong Riley 2008 citation (Biostatistics 8(3):441-451) still present:\n" + "\n".join(bad)


def test_corrected_citation_is_present_where_riley_2008_is_cited():
    missing = []
    for rel, needles in REQUIRED.items():
        p = ROOT / rel
        if not p.exists():
            continue  # sparse checkout; CI has the full tree
        text = p.read_text(encoding="utf-8")
        missing += [f"{rel}: {n!r}" for n in needles if n not in text]
    assert not missing, "corrected citation missing:\n" + "\n".join(missing)
