import re

RATING = re.compile(r'(very high risk|high risk|some concerns|low risk)', re.I)


def level(s):
    """Map a workbook rating string to a level, using only the rating phrases."""
    s = (s or '').lower()
    if 'low risk' in s and 'except for concerns' in s:
        return 'low except confounding'
    m = RATING.search(s)
    if not m:
        return None
    return {'very high risk': 'very high', 'high risk': 'high',
            'some concerns': 'some', 'low risk': 'low'}[m.group(1).lower()]
