"""Decoder controls use generated geometric fixtures, not research results."""
import base64
import io
from pathlib import Path
import runpy

import fitz
from PIL import Image, ImageDraw
import pytest

compare = runpy.run_path(str(Path(__file__).resolve().parents[2] / "hub/shared/tests/chart-download-reader.py"))["compare"]


def chart(kind="chart", size=(120, 80)):
    image = Image.new("RGB", size, "white")
    draw = ImageDraw.Draw(image)
    if kind == "chart":
        draw.line((10, 60, 110, 60), fill="black", width=2)
        draw.rectangle((25, 20, 45, 59), fill="#236090")
        draw.rectangle((65, 35, 85, 59), fill="#a33b32")
    elif kind == "wrong":
        draw.ellipse((10, 10, 70, 70), fill="black")
    return image


def encode(image, fmt):
    output = io.BytesIO()
    image.save(output, format="JPEG" if fmt == "jpg" else "PNG", quality=95)
    if fmt != "pdf":
        return output.getvalue()
    with fitz.open() as doc:
        page = doc.new_page(width=image.width / 2, height=image.height / 2)
        page.insert_image(page.rect, stream=output.getvalue())
        return doc.tobytes()


def payload(fmt, data):
    return {"format": fmt, "data": base64.b64encode(data).decode(),
            "reference": base64.b64encode(encode(chart(), "png")).decode()}


@pytest.mark.parametrize("fmt", ["png", "jpg", "pdf"])
def test_accepts_matching_decoded_content(fmt):
    compare(payload(fmt, encode(chart(), fmt)))


@pytest.mark.parametrize("fmt", ["png", "jpg", "pdf"])
def test_rejects_signature_only(fmt):
    prefix = {"png": b"\x89PNG", "jpg": b"\xff\xd8", "pdf": b"%PDF-"}[fmt]
    with pytest.raises(Exception):
        compare(payload(fmt, prefix))


@pytest.mark.parametrize("fmt", ["png", "jpg", "pdf"])
@pytest.mark.parametrize("kind", ["blank", "wrong"])
def test_rejects_valid_file_with_wrong_content(fmt, kind):
    with pytest.raises(ValueError, match="chart content differs"):
        compare(payload(fmt, encode(chart(kind), fmt)))


@pytest.mark.parametrize("fmt", ["png", "jpg", "pdf"])
def test_rejects_wrong_dimensions(fmt):
    with pytest.raises(ValueError, match="dimensions"):
        compare(payload(fmt, encode(chart(size=(140, 80)), fmt)))


@pytest.mark.parametrize("fmt", ["png", "jpg", "pdf"])
def test_rejects_single_moved_mark_among_unchanged_content(fmt):
    # Synthetic geometry only: many unchanged rows must not dilute one bad mark.
    reference = Image.new("RGB", (600, 600), "white")
    draw = ImageDraw.Draw(reference)
    for y in range(20, 580, 20):
        draw.line((40, y, 550, y), fill="black", width=2)
        draw.rectangle((280, y - 6, 292, y + 6), fill="#236090")
    actual = reference.copy()
    draw = ImageDraw.Draw(actual)
    draw.rectangle((280, 14, 292, 26), fill="white")
    draw.line((280, 20, 292, 20), fill="black", width=2)
    draw.rectangle((116, 14, 128, 26), fill="#236090")
    with pytest.raises(ValueError, match="chart content differs"):
        compare({"format": fmt,
                 "data": base64.b64encode(encode(actual, fmt)).decode(),
                 "reference": base64.b64encode(encode(reference, "png")).decode()})


def marks(orange_x=63, teal_x=100, teal="#3a7066", line_x=10):
    # Synthetic geometry only: two filled squares, a pale interval line and an axis.
    image = Image.new("RGB", (160, 96), "white")
    draw = ImageDraw.Draw(image)
    draw.line((line_x, 20, line_x + 60, 20), fill="#cddbd8", width=4)
    draw.rectangle((orange_x, 33, orange_x + 27, 60), fill="#ff7f0e")
    draw.rectangle((teal_x, 40, teal_x + 13, 53), fill=teal)
    draw.line((10, 80, 150, 80), fill="black", width=2)
    return image


def jpeg(image, quality=95, subsampling="4:2:0"):
    output = io.BytesIO()
    image.save(output, format="JPEG", quality=quality, subsampling=subsampling)
    return output.getvalue()


def jpg_payload(actual, reference, **options):
    return {"format": "jpg", "data": base64.b64encode(jpeg(actual, **options)).decode(),
            "reference": base64.b64encode(encode(reference, "png")).decode()}


@pytest.mark.parametrize("subsampling", ["4:2:0", "4:2:2", "4:4:4"])
@pytest.mark.parametrize("orange_x", [61, 62, 63])
def test_accepts_faithful_jpeg_of_a_coloured_mark_at_a_tile_edge(orange_x, subsampling):
    # At x=63 one pixel column of the orange square lies in the tile that ends at 64.
    # A JPEG stores colour per 2x2 pixels, so that column is half orange, half white in
    # any faithful 4:2:0 file; per-pixel colour comparison scored it 40 (limit was 28).
    image = marks(orange_x=orange_x)
    compare(jpg_payload(image, image, subsampling=subsampling))


@pytest.mark.parametrize("changed", [
    {"teal_x": 102},          # one square moved by 2px
    {"teal": "#9a4e17"},      # one square in the other series' colour
    {"line_x": 18},           # the interval line moved by 8px
    {"orange_x": 65},         # the square at the tile edge moved by 2px
])
def test_rejects_jpeg_with_one_changed_mark(changed):
    with pytest.raises(ValueError, match="chart content differs"):
        compare(jpg_payload(marks(**changed), marks()))
