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


if __name__ == "__main__":
    compare(json.load(sys.stdin))
