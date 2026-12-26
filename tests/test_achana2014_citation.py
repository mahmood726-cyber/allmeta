"""Achana FA et al. 2014 must be cited as BMC Med Res Methodol 2014;14:92.

The paper is: Achana FA, Cooper NJ, Bujkiewicz S, Hubbard SJ, Kendrick D, Jones DR, Sutton AJ.
"Network meta-analysis of multiple outcome measures accounting for borrowing of information across
outcomes". BMC Med Res Methodol 2014;14:92. doi:10.1186/1471-2288-14-92 (PubMed PMID 25047164).
Until this fix, shared/multi-outcome-ma.js cited it with an invented title ("A general method for
incorporating multiple correlated outcomes in network meta-analysis") and an invented journal slot
("Res Synth Methods 5:35-49"), while shared/citation.js and shared/multi-outcome-nma.js had it right.

Frozen submission/archive records are exempt (none carried the wrong citation at the base commit).
Two test files quote the wrong form on purpose (this one and the multi-outcome-nma audit6 test).
"""
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

WRONG = re.compile(r"Res Synth Methods\.?\s*(?:2014;\s*)?5\s*[:(]\s*35"
                   r"|5:35-{1,2}49"
                   r"|general method for incorporating multiple\s+(?:\*\s*)?correlated outcomes")
MARKS = ("Achana", "1471-2288-14-92")
FROZEN = ("e156-submission/", "/Submission/", "_archive/", "/archive/", "legacy/")
QUOTES_WRONG_ON_PURPOSE = ("hub/shared/tests/unit/multi-outcome-nma-audit6.test.mjs",)

CORRECT = ("BMC Med Res Methodol 2014;14:92", "doi:10.1186/1471-2288-14-92")

# Where Achana 2014 is cited in full: each must carry the correct journal, volume, article number and DOI.
REQUIRED = {
    "shared/citation.js": ["BMC Med Res Methodol. 2014;14:92. doi:10.1186/1471-2288-14-92",
                           "journal = {BMC Medical Research Methodology}", "volume = {14}", "pages = {92}"],
    "shared/multi-outcome-ma.js": list(CORRECT) + ["Network meta-analysis of multiple outcome measures"],
    "shared/multi-outcome-nma.js": list(CORRECT),
}


def _files_citing_achana_2014():
    """Tracked files (working tree) that mention the paper, via git grep, excluding frozen records."""
    out = subprocess.run(["git", "grep", "-l", "-I", "-F", "-e", MARKS[0], "-e", MARKS[1]],
                         cwd=str(ROOT), capture_output=True, text=True, encoding="utf-8")
    assert out.returncode in (0, 1), out.stderr
    files = [f for f in out.stdout.splitlines() if f]
    this = Path(__file__).resolve().relative_to(ROOT).as_posix()
    skip = {this, *QUOTES_WRONG_ON_PURPOSE}
    return [f for f in files if f not in skip and not any(m in "/" + f for m in FROZEN)]


def test_scan_finds_the_known_citing_files():
    # the scan must reach the files we know cite the paper, or a pass below proves nothing
    found = set(_files_citing_achana_2014())
    present = {p for p in REQUIRED if (ROOT / p).exists()}
    assert present, "none of the citing files is checked out"
    assert present <= found, sorted(present - found)


def test_wrong_pattern_catches_the_known_wrong_form():
    # planted: the exact text that was in shared/multi-outcome-ma.js must match WRONG
    planted = (' *   - Achana FA et al. 2014. "A general method for incorporating multiple\n'
               ' *     correlated outcomes in network meta-analysis", Res Synth Methods 5:35-49.')
    assert len(WRONG.findall(planted)) == 2


def test_no_file_carries_the_wrong_achana_2014_citation():
    bad = []
    for rel in _files_citing_achana_2014():
        p = ROOT / rel
        if not p.exists():
            continue  # sparse checkout
        text = p.read_text(encoding="utf-8", errors="replace")
        for m in WRONG.finditer(text):
            line = text.count("\n", 0, m.start()) + 1
            bad.append(f"{rel}:{line}: {m.group(0)!r}")
    assert not bad, "wrong Achana 2014 citation (Res Synth Methods 5:35-49) still present:\n" + "\n".join(bad)


def test_correct_citation_is_present_where_achana_2014_is_cited():
    missing = []
    for rel, needles in REQUIRED.items():
        p = ROOT / rel
        if not p.exists():
            continue  # sparse checkout; CI has the full tree
        text = p.read_text(encoding="utf-8")
        missing += [f"{rel}: {n!r}" for n in needles if n not in text]
    assert not missing, "correct citation missing:\n" + "\n".join(missing)
