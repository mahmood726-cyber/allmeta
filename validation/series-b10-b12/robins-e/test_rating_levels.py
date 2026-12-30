import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from rating_levels import level

def test_phrases():
    assert level('Very high risk of bias') == 'very high'
    assert level('High risk of bias') == 'high'
    assert level('Some concerns') == 'some'
    assert level('Low risk of bias') == 'low'
    assert level('Low risk of bias except for concerns about uncontrolled confounding') == 'low except confounding'

def test_bare_words_are_not_ratings():
    for s in ('', 'high', 'low', 'Not a high-quality item', 'below the low bar', 'FALSE', None):
        assert level(s) is None, s
