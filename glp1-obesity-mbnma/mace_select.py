"""One rule for "this hazard ratio is MACE": the title names cardiovascular death, myocardial infarction and
stroke together, and is neither an expanded composite nor a list of single components. A heart-failure or a
kidney composite is not MACE, whatever its place in the trial."""
import re


def is_mace3(title):
    t = str(title)
    return bool(re.search(r'cardiovascular[^,;/]*death', t, re.I) and re.search('infarction', t, re.I)
                and re.search('stroke', t, re.I) and not re.search('expanded|individual', t, re.I))
