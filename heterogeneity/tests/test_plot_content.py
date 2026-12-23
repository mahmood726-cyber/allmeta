"""Synthetic images exercise the independent downloaded-plot comparator."""
import io
import runpy
from pathlib import Path

import pytest
from PIL import Image, ImageDraw

HELPER = Path(__file__).resolve().parents[2] / 'hub/shared/tests/plot-export-pillow.py'


def png(image):
    output = io.BytesIO()
    image.save(output, format='PNG')
    return output.getvalue()


def plot(x=8):
    image = Image.new('RGB', (64, 48), 'white')
    draw = ImageDraw.Draw(image)
    draw.line((5, 5, 5, 40, 60, 40), fill='black', width=2)
    draw.ellipse((x, 15, x + 8, 23), fill='blue')
    return image


def compare(actual, expected):
    helper = runpy.run_path(str(HELPER))
    assert callable(helper.get('compare_plot_content')), 'Downloaded plots need a pixel-content comparator'
    helper['compare_plot_content'](actual, 'png', expected)


def test_matching_plot_passes():
    image = png(plot())
    compare(image, image)


@pytest.mark.parametrize('actual', ['blank', 'wrong_point', 'wrong_size', 'truncated'])
def test_blank_or_incorrect_plot_is_rejected(actual):
    expected = png(plot())
    candidates = {
        'blank': png(Image.new('RGB', (64, 48), 'white')),
        'wrong_point': png(plot(40)),
        'wrong_size': png(plot().resize((32, 24))),
        'truncated': expected[:40],
    }
    helper = runpy.run_path(str(HELPER))
    assert callable(helper.get('compare_plot_content')), 'Downloaded plots need a pixel-content comparator'
    with pytest.raises((AssertionError, OSError)):
        helper['compare_plot_content'](candidates[actual], 'png', expected)


def test_blank_reference_cannot_validate_blank_download():
    blank = png(Image.new('RGB', (64, 48), 'white'))
    helper = runpy.run_path(str(HELPER))
    assert callable(helper.get('compare_plot_content')), 'Downloaded plots need a pixel-content comparator'
    with pytest.raises(AssertionError, match='reference is blank'):
        helper['compare_plot_content'](blank, 'png', blank)
