"""Independent libtiff/Pillow check used by Playwright and pytest."""
import sys
import io
import json
import base64
from PIL import Image, ImageChops


def compare_plot_content(artifact, fmt, reference, content_bottom=None):
    """Decode independently; require exact RGB agreement in the live SVG's plot area.

    The caller may exclude the bottom padding containing the export-only TruthCert footer.

    PDF exports embed a lossless raster. Check its placement as well as its pixels,
    so an unused image resource or an image placed outside the page cannot pass.
    """
    expected = Image.open(io.BytesIO(reference)).convert('RGB')
    white = Image.new('RGB', expected.size, 'white')
    assert ImageChops.difference(expected, white).getbbox(), 'Plot reference is blank'
    if fmt == 'pdf':
        import fitz
        with fitz.open(stream=artifact, filetype='pdf') as pdf:
            assert len(pdf) == 1, 'Expected one PDF page'
            page = pdf[0]
            images = page.get_images(full=True)
            assert len(images) == 1, 'Expected one PDF plot image'
            xref = images[0][0]
            rects = page.get_image_rects(xref)
            assert len(rects) == 1, 'PDF plot must be drawn once'
            assert max(abs(a - b) for a, b in zip(rects[0], page.rect)) < 0.01, 'PDF plot does not fill the page'
            actual = Image.open(io.BytesIO(pdf.extract_image(xref)['image'])).convert('RGB')
    else:
        assert fmt in ('png', 'tiff'), 'Unsupported plot format'
        actual = Image.open(io.BytesIO(artifact)).convert('RGB')
    assert actual.size == expected.size, 'Plot dimensions differ from live SVG'
    if content_bottom is not None:
        assert 0 < content_bottom <= expected.height, 'Invalid plot content bounds'
        box = (0, 0, expected.width, content_bottom)
        actual, expected, white = (image.crop(box) for image in (actual, expected, white))
        assert ImageChops.difference(expected, white).getbbox(), 'Plot reference is blank'
    assert ImageChops.difference(actual, white).getbbox(), 'Downloaded plot is blank'
    assert not ImageChops.difference(actual, expected).getbbox(), 'Downloaded plot pixels differ from live SVG'


def check(path, width, height, dpi):
    with Image.open(path) as image:
        image.load()
        assert image.size == (width, height)
        assert image.mode == 'RGB'
        assert image.info['compression'] == 'tiff_lzw'
        assert image.info['dpi'] == (dpi, dpi)
        assert image.getpixel((0, 0)) == (255, 255, 255)


if __name__ == '__main__':
    if sys.argv[1] == '--compare':
        data = json.load(sys.stdin)
        compare_plot_content(base64.b64decode(data['artifact']), data['format'], base64.b64decode(data['reference']), data.get('contentBottom'))
        print('Downloaded plot pixels match live SVG')
    else:
        check(sys.argv[1], *map(int, sys.argv[2:]))
        print('Pillow: RGB, tiff_lzw, dimensions, DPI and white pixel PASS')
