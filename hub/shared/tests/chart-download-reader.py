"""Decode a chart download and compare its rendered content with a reference PNG.

JSON on stdin keeps all artifacts in memory. Missing decoders are errors, not skips.
"""
import base64
import io
import json
import sys

import fitz
from PIL import Image, ImageChops, ImageStat


def raster(data, expected_format):
    with Image.open(io.BytesIO(data)) as image:
        if image.format != expected_format:
            raise ValueError(f"expected {expected_format}, got {image.format}")
        image.verify()
    with Image.open(io.BytesIO(data)) as image:
        image.load()  # Force full decompression; headers alone are insufficient.
        rgba = image.convert("RGBA")
        white = Image.new("RGBA", rgba.size, "white")
        return Image.alpha_composite(white, rgba).convert("RGB")


def jpeg_chroma(image):
    """Colour at the resolution a baseline JPEG stores it (4:2:0: one value per 2x2 pixels)."""
    y, cb, cr = image.convert("YCbCr").split()
    half = ((image.width + 1) // 2, (image.height + 1) // 2)
    cb, cr = (c.resize(half, Image.BOX).resize(image.size, Image.BILINEAR) for c in (cb, cr))
    return Image.merge("YCbCr", (y, cb, cr)).convert("RGB")


def compare(payload):
    # The SVG export must also match the independently captured live chart.
    if "svg" in payload:
        compare({"format": "png", "reference": payload["reference"], "data": payload["svg"]})
    data = base64.b64decode(payload["data"], validate=True)
    reference = raster(base64.b64decode(payload["reference"], validate=True), "PNG")
    if payload["format"] == "pdf":
        with fitz.open(stream=data, filetype="pdf") as document:
            if document.is_repaired or document.page_count != 1:
                raise ValueError("expected an intact single-page PDF")
            pixmap = document[0].get_pixmap(matrix=fitz.Matrix(2, 2), alpha=False)
            actual = Image.frombytes("RGB", (pixmap.width, pixmap.height), pixmap.samples)
    else:
        actual = raster(data, {"png": "PNG", "jpg": "JPEG"}[payload["format"]])
    if actual.size != reference.size:
        raise ValueError(f"dimensions {actual.size} != reference {reference.size}")

    # A JPEG keeps brightness per pixel but colour only per 2x2 pixels, so at the
    # edge of a coloured mark its colour is by design an average with the white
    # beside it. Compared per pixel, that scored up to 24.8 on a tile holding only
    # a one-pixel sliver of a mark (the genuine forest at device scale factor 2,
    # which is what the WebKit project uses; Chromium at that scale gives the same
    # tile and number) and moved by several units when the chart shifted by a
    # pixel. Bring both images to JPEG's colour resolution first; brightness,
    # which carries position and shape, is still compared pixel by pixel.
    if payload["format"] == "jpg":
        actual, reference = jpeg_chroma(actual), jpeg_chroma(reference)

    # Score the union of ink pixels, so the large white background cannot hide
    # missing labels/marks or a blank image. Tolerate JPEG loss and PDF resampling.
    def ink(image):
        r, g, b = image.split()
        return ImageChops.darker(ImageChops.darker(r, g), b).point(lambda p: 255 if p < 245 else 0)

    reference_ink = ink(reference)
    if reference_ink.histogram()[255] < 100:
        raise ValueError("reference chart has no meaningful content")
    mask = ImageChops.lighter(reference_ink, ink(actual))
    diff = ImageChops.difference(actual, reference)
    error = max(ImageStat.Stat(diff, mask).mean)
    if error > 12:
        raise ValueError(f"chart content differs from displayed chart (ink-pixel error {error:.3f} > 12)")

    # Bound the comparison area too: unchanged labels/marks elsewhere must not
    # dilute a displaced estimate. Check each 32px tile, including partial edge
    # tiles and added ink outside the reference. JPEG keeps a wider local limit
    # for compression ringing next to edges: at colour resolution the genuine
    # charts peak at 9.6 (three charts, device scale factors 1 and 2, the chart
    # shifted through 24 pixel offsets; 11.9 if re-encoded at quality 90), while
    # one estimate square moved by 2px scores 43, a square given the other
    # series' colour 29, and a confidence-interval line moved by 8px 28.
    # Empty tiles have nothing to compare.
    local_limit = 16 if payload["format"] == "jpg" else 12
    for y in range(0, reference.height, 32):
        for x in range(0, reference.width, 32):
            box = (x, y, min(x + 32, reference.width), min(y + 32, reference.height))
            local_mask = mask.crop(box)
            if local_mask.getbbox() is None:
                continue
            local_error = max(ImageStat.Stat(diff.crop(box), local_mask).mean)
            if local_error > local_limit:
                raise ValueError(
                    f"chart content differs from displayed chart "
                    f"(tile {box} ink-pixel error {local_error:.3f} > {local_limit})"
                )


if __name__ == "__main__":
    compare(json.load(sys.stdin))
