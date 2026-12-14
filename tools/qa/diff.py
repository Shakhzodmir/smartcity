#!/usr/bin/env python3
"""diff.py - visual diff for the AION demo: design export (REF) vs screenshot (TEST).

Run it isolated:  python -I tools/qa/diff.py <command> ...
Needs only Python 3, Pillow and numpy.  Image labels use Pillow's built-in font,
which draws ASCII only (other characters are shown as "?" inside the pictures;
stdout and the JSON keep the real names).

COMMANDS
  compare REF TEST --out OUTDIR [--name NAME] [--grid 12x20] [--crop x,y,w,h]
                   [--tolerance 16] [--fit none|resize|crop|pad] [--side-width 2400]
      OUTDIR/NAME-side.png  REF | TEST | DIFF heat map, scaled to --side-width.
      OUTDIR/NAME-diff.png  full-size heat map laid over the faded REF.
      OUTDIR/NAME-grid.png  grid cells coloured by error, MAE printed in each.
      OUTDIR/NAME.json      numbers (see below).  NAME defaults to the TEST file name.
  zoom REF TEST --crop x,y,w,h [--scale N] --out FILE [--fit ...]
      The same region of both images, enlarged with nearest-neighbour, side by side.
      Without --scale the enlargement is chosen so a picture is about 900 px wide.
      A part of the region that lies outside an image is hatched.
  contact DIR --out FILE [--cols 4] [--thumb 360]
      One contact sheet of every PNG/JPG in DIR (not sub-folders), natural name order.
      --thumb is the width of a thumbnail (its height is at most twice that); each tile
      shows "NN file name" and the pixel size.  An unreadable file gets a red tile and
      a warning instead of stopping the sheet.  The --out file is skipped if it is in DIR.

HOW THE NUMBERS ARE DEFINED
  Decoding   Every image becomes 8-bit RGB.  Alpha (also palette / single-colour
             transparency) is composited over mid-grey (128,128,128), never ignored:
             c = (c*a + 128*(255-a) + 127) // 255.  16-bit grey is scaled to 8 bit,
             EXIF orientation is applied, animated files use their first frame.
             Embedded ICC profiles are NOT applied; a warning is given when either file
             embeds a profile that is not sRGB (colours are compared as raw RGB values).
  Fit        Applied first (only when the sizes differ).  none: the common top-left
             area is compared.  resize: TEST is resized to the REF size with LANCZOS
             (aspect ratio is not kept).  crop: both are cut to the common size around
             their centres.  pad: both are centred on a mid-grey canvas of the larger
             size.  JSON ref_size / test_size are the original sizes, size_mismatch is
             true whenever they differ (even when --fit resolved it), compared_size is
             what was really compared.
  Crop       --crop x,y,w,h is applied after the fit, in the coordinates of the
             compared image, and limits every metric and every picture to that region.
  pixel err  e = max(|dR|,|dG|,|dB|), 0..255.
  mae        mean of |REF-TEST| over all compared pixels and the 3 channels (0..255).
  pct_pixels_over_tolerance
             100 * (pixels with e > tolerance) / compared pixels.  Strictly greater, so
             --tolerance 0 counts every pixel that differs at all.
  ssim       Own numpy implementation, grayscale, 8x8 blocks.  gray = 0.299 R + 0.587 G
             + 0.114 B (float).  Non-overlapping 8x8 blocks; incomplete blocks at the
             right/bottom edge (at most 7 px) are ignored; an image smaller than 8 px in
             one direction uses one block as big as the image.  Per block: means mx,my,
             population variances vx,vy, covariance cxy,
               s = (2 mx my + C1)(2 cxy + C2) / ((mx^2 + my^2 + C1)(vx + vy + C2)),
             C1 = (0.01*255)^2, C2 = (0.03*255)^2.  ssim = mean of s over all blocks
             (1.0 = identical).  It sees brightness and structure only: a hue change at
             equal luma does not move it, mae / pct_pixels_over_tolerance do.
  grid       COLSxROWS = columns x rows (default 12x20 = 12 across, 20 down; wide images
             read better with 20x12).  Cell edges are
             floor(i*size/n), so cells differ by at most 1 px; the grid is clamped to
             the region size.  Indexes are 0-based: col from the left, row from the top.
             A cell mae uses the same definition as the global mae, over the cell's own
             area.  worst_cells = up to 10 cells with mae > 0, worst first; x,y,w,h are in
             compared-image coordinates (crop offset included), so they can be pasted
             into  zoom --crop x,y,w,h  (add the same --fit when one was used).
  colours    NAME-diff.png highlights only pixels with e > tolerance (yellow = small,
             red = large, purple = maximal).  NAME-side.png also shows 0 < e <= tolerance
             as a faint blue-grey on its DIFF panel.  Thin differences survive the
             down-scaling of NAME-side.png because it takes the maximum, not the average.

EXIT CODE  0 = done, 1 = a problem with the input/output (one line on stderr, no
           traceback; set DIFF_PY_TRACEBACK=1 to see one), 2 = wrong command line.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import re
import sys
import warnings
from pathlib import Path

try:
    import numpy as np
    from PIL import Image, ImageDraw, ImageFont, ImageOps
except ImportError as _exc:  # pragma: no cover - only without the dependencies
    sys.stderr.write("diff.py: error: this tool needs Pillow and numpy (%s)\n" % _exc)
    raise SystemExit(1)

PROG = "diff.py"
GREY = 128                      # colour that transparent pixels are composited over
STRIP_ROWS = 256                # rows handled at once (keeps memory flat on huge images)
SSIM_BLOCK = 8
SSIM_C1 = (0.01 * 255.0) ** 2
SSIM_C2 = (0.03 * 255.0) ** 2
MAX_PIXELS = 80_000_000         # refuse bigger inputs (about 8900 x 8900)
MAX_OUTPUT_PIXELS = 150_000_000     # contact sheet
MAX_ZOOM_PIXELS = 40_000_000        # zoom sheet (about 8000 x 5000)
TOP_CELLS = 10
FIT_MODES = ("none", "resize", "crop", "pad")
IMAGE_SUFFIXES = (".png", ".jpg", ".jpeg")
OUT_SUFFIXES = (".png", ".jpg", ".jpeg", ".webp", ".bmp")

# Look of the pictures
BG = (28, 28, 32)               # background of every sheet
FG = (232, 232, 236)
FG_DIM = (150, 152, 162)
FRAME = (78, 80, 90)
HEAT_BG = (16, 16, 20)
SUBTOL = (64, 84, 120)          # faint colour for 0 < error <= tolerance (side panel)
HEAT_STOPS = [(0, (255, 235, 59)), (32, (255, 193, 7)), (64, (255, 111, 0)),
              (128, (229, 57, 53)), (255, (156, 39, 176))]
FADE_KEEP = 35                  # % of the REF kept in the faded base of NAME-diff.png
OVERLAY_ALPHA = 90              # % of the heat colour over the faded base
GRID_STOPS = [(0.0, (200, 230, 201)), (1.0, (165, 214, 167)), (3.0, (255, 241, 118)),
              (8.0, (255, 183, 77)), (16.0, (239, 83, 80)), (32.0, (136, 14, 79))]


class QAError(Exception):
    """A problem the user can fix.  Shown as one line, never as a traceback.

    .reason is the message without file paths (used where the path is already on screen)."""

    def __init__(self, message, reason=None):
        super().__init__(message)
        self.reason = reason or message


# --------------------------------------------------------------------------- helpers

def _one_line(value, limit: int = 220) -> str:
    text = " ".join(str(value).split())
    return text if len(text) <= limit else text[: limit - 3] + "..."


def _ascii(text) -> str:
    """Pillow's built-in font draws ASCII only; everything else becomes '?'."""
    return "".join(c if 32 <= ord(c) < 127 else "?" for c in str(text))


def _safe_name(raw: str) -> str:
    name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", str(raw)).strip(" .")
    if not name:
        raise QAError("--name is empty after removing characters that file names cannot hold")
    return name


_FONTS: dict = {}


def font(size: int):
    f = _FONTS.get(size)
    if f is None:
        try:
            f = ImageFont.load_default(size=size)
        except Exception:  # very old Pillow: fixed-size bitmap font
            f = ImageFont.load_default()
        _FONTS[size] = f
    return f


def text_width(draw, text: str, fnt) -> float:
    return float(draw.textlength(text, font=fnt))


def put_text(draw, xy, text: str, fnt, fill, anchor: str = "la") -> None:
    try:
        draw.text(xy, text, font=fnt, fill=fill, anchor=anchor)
    except (ValueError, TypeError):  # bitmap fallback font cannot anchor
        draw.text(xy, text, font=fnt, fill=fill)


def clip_text(draw, text: str, fnt, max_width: float) -> str:
    """Shorten text with '...' until it fits max_width pixels."""
    text = _ascii(text)
    if text_width(draw, text, fnt) <= max_width:
        return text
    while len(text) > 1 and text_width(draw, text + "...", fnt) > max_width:
        text = text[:-1]
    return text + "..."


def save_image(img, path: Path, quality: int = 90) -> None:
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        suffix = path.suffix.lower()
        if suffix == ".png":
            img.save(path, format="PNG", compress_level=1)   # big images: speed over size
        elif suffix in (".jpg", ".jpeg"):
            img.convert("RGB").save(path, format="JPEG", quality=quality)
        else:
            img.save(path)
    except OSError as exc:
        raise QAError(f"cannot write {path}: {_one_line(exc)}")


def check_out_suffix(path: Path, what: str = "--out") -> None:
    if path.suffix.lower() not in OUT_SUFFIXES:
        raise QAError(f"{what} must end in one of {', '.join(OUT_SUFFIXES)} (got '{path.name}')")


# ------------------------------------------------------------------ argument parsing

_GRID_SEPARATOR = "[" + re.escape("xX,*:" + chr(0xD7)) + "]"      # x, X, comma, *, colon or the times sign


def parse_grid(text: str):
    m = re.fullmatch(r"\s*(\d+)\s*" + _GRID_SEPARATOR + r"\s*(\d+)\s*", str(text))
    if not m:
        raise argparse.ArgumentTypeError(
            f"'{text}' is not a grid; write COLUMNSxROWS, for example 12x20")
    cols, rows = int(m.group(1)), int(m.group(2))
    if not (1 <= cols <= 400 and 1 <= rows <= 400):
        raise argparse.ArgumentTypeError("grid columns and rows must each be 1 to 400")
    return cols, rows


def parse_rect(text: str):
    parts = [p for p in re.split(r"[,\s]+", str(text).strip()) if p != ""]
    if len(parts) != 4 or not all(re.fullmatch(r"-?\d+", p) for p in parts):
        raise argparse.ArgumentTypeError(
            f"'{text}' is not a region; write x,y,w,h as whole numbers, for example 0,0,540,960")
    x, y, w, h = (int(p) for p in parts)
    if x < 0 or y < 0:
        raise argparse.ArgumentTypeError("region x and y must be 0 or more")
    if w < 1 or h < 1:
        raise argparse.ArgumentTypeError("region w and h must be at least 1")
    return x, y, w, h


def int_range(lo: int, hi: int, what: str):
    def convert(text: str) -> int:
        try:
            value = int(text)
        except ValueError:
            raise argparse.ArgumentTypeError(f"'{text}' is not a whole number")
        if not lo <= value <= hi:
            raise argparse.ArgumentTypeError(f"{what} must be between {lo} and {hi}")
        return value
    return convert


# ------------------------------------------------------------------ image decoding

_HIGH_DEPTH = ("I;16", "I;16L", "I;16B", "I;16N", "I")


def _composite_over_grey(rgba: np.ndarray) -> np.ndarray:
    alpha = rgba[..., 3]
    if int(alpha.min()) == 255:                     # fully opaque: nothing to blend
        return np.ascontiguousarray(rgba[..., :3])
    h = rgba.shape[0]
    out = np.empty(rgba.shape[:2] + (3,), np.uint8)
    for y0 in range(0, h, STRIP_ROWS):
        blk = rgba[y0:y0 + STRIP_ROWS].astype(np.uint16)
        a = blk[..., 3:4]
        # worst case 255*a + 128*(255-a) + 127 = 65152, so uint16 is enough
        out[y0:y0 + STRIP_ROWS] = ((blk[..., :3] * a + GREY * (255 - a) + 127) // 255).astype(np.uint8)
    return out


def _decode(im) -> np.ndarray:
    try:  # honour the camera/EXIF rotation the way a viewer would
        if im.getexif().get(0x0112, 1) not in (None, 1):
            im = ImageOps.exif_transpose(im)
    except Exception:
        pass
    mode = im.mode
    if mode in _HIGH_DEPTH:
        data = np.asarray(im).astype(np.float64)
        if data.size and data.max() > 255:
            data = data / 257.0
        grey = np.clip(np.rint(data), 0, 255).astype(np.uint8)
        return np.ascontiguousarray(np.repeat(grey[..., None], 3, axis=2))
    if mode in ("RGBA", "LA", "PA", "RGBa", "La") or "transparency" in im.info:
        return _composite_over_grey(np.asarray(im.convert("RGBA")))
    return np.ascontiguousarray(np.asarray(im.convert("RGB")))


def _icc_description(profile: bytes) -> str:
    try:
        import io
        from PIL import ImageCms
        return str(ImageCms.getProfileDescription(ImageCms.ImageCmsProfile(io.BytesIO(profile)))).strip() or "unnamed"
    except Exception:
        return "unreadable profile"


def load_rgb(path, role: str):
    """Return (H x W x 3 uint8 array, info dict).  Raises QAError with one clear line.

    role is 'REF', 'TEST' or '' (a bare file, e.g. in the contact sheet); it only words the messages."""
    who = f"{role} " if role else ""
    try:
        p = Path(path)
        if not p.exists():
            raise QAError(f"{who}file not found: {path}")
        if p.is_dir():
            raise QAError(f"{who or 'the '}file must be an image but this is a folder: {path}")
    except OSError as exc:
        raise QAError(f"cannot access {who}path {path}: {_one_line(exc)}")
    Image.MAX_IMAGE_PIXELS = MAX_PIXELS
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(p) as im:
                info = {"format": im.format, "mode": im.mode, "icc": im.info.get("icc_profile")}
                im.load()                        # decoding happens here; truncation shows here
                arr = _decode(im)
    except QAError:
        raise
    except (Image.DecompressionBombError, Image.DecompressionBombWarning):
        why = f"image is too large (limit {MAX_PIXELS // 1_000_000} megapixels)"
        raise QAError(f"{who}{why}: {path}", reason=why)
    except MemoryError:
        raise QAError(f"not enough memory to open {who}image {path}", reason="not enough memory")
    except Exception as exc:                     # UnidentifiedImageError, OSError, SyntaxError, ...
        why = _one_line(exc) or type(exc).__name__
        raise QAError(f"cannot read {who}image {path}: {why}", reason=why)
    if arr.shape[0] < 1 or arr.shape[1] < 1:
        raise QAError(f"{who}image has no pixels: {path}", reason="image has no pixels")
    return arr, info


# ------------------------------------------------------------------ geometry

def _resize_rgb(arr: np.ndarray, w: int, h: int) -> np.ndarray:
    img = Image.fromarray(arr).resize((w, h), Image.Resampling.LANCZOS)
    return np.ascontiguousarray(np.asarray(img))


def _center_crop(arr: np.ndarray, w: int, h: int) -> np.ndarray:
    ah, aw = arr.shape[:2]
    x0, y0 = (aw - w) // 2, (ah - h) // 2
    return arr[y0:y0 + h, x0:x0 + w]


def _center_pad(arr: np.ndarray, w: int, h: int) -> np.ndarray:
    ah, aw = arr.shape[:2]
    canvas = np.full((h, w, 3), GREY, np.uint8)
    x0, y0 = (w - aw) // 2, (h - ah) // 2
    canvas[y0:y0 + ah, x0:x0 + aw] = arr
    return canvas


def fit_pair(ref: np.ndarray, test: np.ndarray, fit: str):
    """Make both images the same size (see the module docstring); no-op when equal."""
    rh, rw = ref.shape[:2]
    th, tw = test.shape[:2]
    if (rh, rw) == (th, tw):
        return ref, test
    if fit == "none":
        h, w = min(rh, th), min(rw, tw)
        return ref[:h, :w], test[:h, :w]
    if fit == "resize":
        return ref, _resize_rgb(test, rw, rh)
    if fit == "crop":
        h, w = min(rh, th), min(rw, tw)
        return _center_crop(ref, w, h), _center_crop(test, w, h)
    if fit == "pad":
        h, w = max(rh, th), max(rw, tw)
        return _center_pad(ref, w, h), _center_pad(test, w, h)
    raise QAError(f"unknown --fit '{fit}'")


def cell_edges(size: int, parts: int) -> np.ndarray:
    """parts+1 strictly increasing integers from 0 to size (needs parts <= size)."""
    return (np.arange(parts + 1, dtype=np.int64) * size) // parts


# ------------------------------------------------------------------ metrics

class Analysis:
    """Everything measured on one pair of equally sized RGB arrays."""

    def __init__(self, ref, test, tol, cols, rows):
        h, w = ref.shape[:2]
        self.h, self.w, self.tol = h, w, int(tol)
        self.cols, self.rows = max(1, min(int(cols), w)), max(1, min(int(rows), h))
        self.col_edges = cell_edges(w, self.cols)
        self.row_edges = cell_edges(h, self.rows)
        self.err = np.empty((h, w), np.uint8)
        per_row = np.zeros((h, self.cols), np.int64)
        over = 0
        for y0 in range(0, h, STRIP_ROWS):
            y1 = min(h, y0 + STRIP_ROWS)
            d = np.abs(ref[y0:y1].astype(np.int16) - test[y0:y1].astype(np.int16))
            d0, d1, d2 = d[..., 0], d[..., 1], d[..., 2]
            e = np.maximum(np.maximum(d0, d1), d2)
            self.err[y0:y1] = e
            over += int(np.count_nonzero(e > self.tol))
            per_row[y0:y1] = np.add.reduceat(d0 + d1 + d2, self.col_edges[:-1], axis=1, dtype=np.int64)
        cell_sad = np.add.reduceat(per_row, self.row_edges[:-1], axis=0)
        area = np.outer(np.diff(self.row_edges), np.diff(self.col_edges)).astype(np.float64)
        self.cell_mae = cell_sad / (area * 3.0)
        self.mae = int(cell_sad.sum()) / (h * w * 3.0)
        self.pct_over = 100.0 * over / (h * w)
        self.ssim = ssim_gray(ref, test)

    def worst_cells(self, limit: int = TOP_CELLS):
        flat = [(float(self.cell_mae[r, c]), r, c)
                for r in range(self.rows) for c in range(self.cols) if self.cell_mae[r, c] > 0]
        flat.sort(key=lambda t: (-t[0], t[1], t[2]))
        return flat[:limit]

    def cell_rect(self, col: int, row: int):
        x0, x1 = int(self.col_edges[col]), int(self.col_edges[col + 1])
        y0, y1 = int(self.row_edges[row]), int(self.row_edges[row + 1])
        return x0, y0, x1 - x0, y1 - y0


def _luma(rgb: np.ndarray) -> np.ndarray:
    """BT.601 gray as float64, written out so the rounding never depends on a BLAS kernel."""
    return 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]


def ssim_gray(ref: np.ndarray, test: np.ndarray) -> float:
    """Mean SSIM over non-overlapping 8x8 blocks of the grayscale images (see docstring)."""
    h, w = ref.shape[:2]
    bh, bw = min(SSIM_BLOCK, h), min(SSIM_BLOCK, w)
    nby, nbx = h // bh, w // bw
    used_w = nbx * bw
    n = float(bh * bw)
    col_idx = np.arange(0, used_w, bw)
    values = np.empty((nby, nbx), np.float64)
    step = max(1, STRIP_ROWS // bh)                    # whole block rows per strip
    for b0 in range(0, nby, step):
        b1 = min(nby, b0 + step)
        y0, y1 = b0 * bh, b1 * bh
        x = _luma(ref[y0:y1, :used_w])
        y = _luma(test[y0:y1, :used_w])
        row_idx = np.arange(0, y1 - y0, bh)

        def block_sum(a):
            return np.add.reduceat(np.add.reduceat(a, row_idx, axis=0), col_idx, axis=1)

        mx, my = block_sum(x) / n, block_sum(y) / n
        vx = np.maximum(block_sum(x * x) / n - mx * mx, 0.0)
        vy = np.maximum(block_sum(y * y) / n - my * my, 0.0)
        cxy = block_sum(x * y) / n - mx * my
        values[b0:b1] = ((2 * mx * my + SSIM_C1) * (2 * cxy + SSIM_C2)) / \
                        ((mx * mx + my * my + SSIM_C1) * (vx + vy + SSIM_C2))
    return float(values.sum() / values.size)


# ------------------------------------------------------------------ colours and pictures

def heat_lut() -> np.ndarray:
    xs = [s[0] for s in HEAT_STOPS]
    lut = np.empty((256, 3), np.uint8)
    for c in range(3):
        ys = [s[1][c] for s in HEAT_STOPS]
        lut[:, c] = np.rint(np.interp(np.arange(256), xs, ys)).astype(np.uint8)
    return lut


def heat_panel_lut(tol: int) -> np.ndarray:
    """Error value -> colour for the standalone DIFF panel (dark background)."""
    lut = heat_lut().astype(np.float64)
    e = np.arange(256, dtype=np.float64)
    bg, sub = np.array(HEAT_BG, np.float64), np.array(SUBTOL, np.float64)
    t = e / max(tol, 1)
    faint = bg + (sub - bg) * t[:, None]
    return np.rint(np.where((e <= tol)[:, None], faint, lut)).astype(np.uint8)


def grid_colour(mae: float):
    xs = [s[0] for s in GRID_STOPS]
    return tuple(int(round(np.interp(mae, xs, [s[1][c] for s in GRID_STOPS]))) for c in range(3))


def pool_max(a: np.ndarray, f: int) -> np.ndarray:
    """Shrink a 2-D map by f using the maximum of each f x f block (keeps thin lines)."""
    if f <= 1:
        return a
    h, w = a.shape
    pooled = np.maximum.reduceat(a, np.arange(0, h, f), axis=0)
    return np.maximum.reduceat(pooled, np.arange(0, w, f), axis=1)


def render_overlay(ref: np.ndarray, err: np.ndarray, tol: int) -> np.ndarray:
    """NAME-diff.png: heat colours (error > tol) on the faded REF, full size."""
    h = ref.shape[0]
    out = np.empty_like(ref)
    lut = heat_lut()
    for y0 in range(0, h, STRIP_ROWS):
        y1 = min(h, y0 + STRIP_ROWS)
        base = (ref[y0:y1].astype(np.uint16) * FADE_KEEP + 255 * (100 - FADE_KEEP)) // 100
        e = err[y0:y1]
        hot = e > tol
        if hot.any():
            heat = lut[e].astype(np.uint16)
            mixed = (base * (100 - OVERLAY_ALPHA) + heat * OVERLAY_ALPHA) // 100
            base = np.where(hot[..., None], mixed, base)
        out[y0:y1] = base.astype(np.uint8)
    return out


def render_side(ref, test, err, tol, labels, side_width: int):
    """NAME-side.png: REF | TEST | DIFF.  labels = (ref, test, diff) header texts."""
    h, w = ref.shape[:2]
    margin, gap, header = 10, 14, 32
    panel_w = (side_width - 2 * margin - 2 * gap) // 3
    max_panel_h = 1500 - header - 2 * margin
    scale = min(panel_w / w, max_panel_h / h)
    if scale >= 1.0:                                  # small image: whole-number enlargement, pixel-exact
        k = int(min(16, math.floor(scale)))
        pw, ph = w * k, h * k
        to_panel = lambda a: Image.fromarray(a).resize((pw, ph), Image.Resampling.NEAREST)
        heat_small = np.repeat(np.repeat(err, k, axis=0), k, axis=1)
        heat_img = Image.fromarray(heat_panel_lut(tol)[heat_small])
    else:
        pw, ph = max(1, int(round(w * scale))), max(1, int(round(h * scale)))
        to_panel = lambda a: Image.fromarray(a).resize(
            (pw, ph), Image.Resampling.LANCZOS, reducing_gap=2.0)
        pooled = pool_max(err, max(1, int(math.floor(1.0 / scale))))
        heat_img = Image.fromarray(heat_panel_lut(tol)[pooled])
        if heat_img.size != (pw, ph):
            heat_img = heat_img.resize((pw, ph), Image.Resampling.BILINEAR)
    panels = [to_panel(ref), to_panel(test), heat_img]
    width = 2 * margin + 3 * pw + 2 * gap
    height = 2 * margin + header + ph
    sheet = Image.new("RGB", (width, height), BG)
    draw = ImageDraw.Draw(sheet)
    fnt = font(15)
    for i, (panel, label) in enumerate(zip(panels, labels)):
        x = margin + i * (pw + gap)
        sheet.paste(panel, (x, margin + header))
        draw.rectangle([x - 1, margin + header - 1, x + pw, margin + header + ph], outline=FRAME)
        put_text(draw, (x, margin + header // 2), clip_text(draw, label, fnt, pw), fnt, FG, "lm")
    return sheet


def _fmt_cell(m: float) -> str:
    if m == 0:
        return "0"
    if m < 0.1:
        return "<0.1"
    return f"{m:.1f}" if m < 100 else f"{m:.0f}"


def render_grid(an: Analysis, title: str, subtitle: str):
    """NAME-grid.png: one coloured box per cell with its MAE, axis indexes, colour key."""
    rows, cols = an.cell_mae.shape
    src_w = float(np.diff(an.col_edges).mean())
    src_h = float(np.diff(an.row_edges).mean())
    cw = int(np.clip(round(900 / cols), 44, 110))
    ch = int(np.clip(round(cw * src_h / src_w), 30, 150))
    left, top, bottom, right = 40, 70, 58, 14
    width = max(left + cols * cw + right, 560)
    height = top + rows * ch + bottom
    img = Image.new("RGB", (width, height), BG)
    d = ImageDraw.Draw(img)
    f_title, f_small, f_idx = font(17), font(13), font(12)
    put_text(d, (10, 8), clip_text(d, title, f_title, width - 20), f_title, FG)
    put_text(d, (10, 33), clip_text(d, subtitle, f_small, width - 20), f_small, FG_DIM)
    for c in range(cols):
        put_text(d, (left + c * cw + cw // 2, top - 10), str(c), f_idx, FG_DIM, "mm")
    for r in range(rows):
        put_text(d, (left - 6, top + r * ch + ch // 2), str(r), f_idx, FG_DIM, "rm")
    for r in range(rows):
        for c in range(cols):
            m = float(an.cell_mae[r, c])
            colour = grid_colour(m)
            x0, y0 = left + c * cw, top + r * ch
            d.rectangle([x0, y0, x0 + cw - 1, y0 + ch - 1], fill=colour, outline=BG)
            dark = (0.299 * colour[0] + 0.587 * colour[1] + 0.114 * colour[2]) < 135
            label = _fmt_cell(m)
            fnt = f_small
            if text_width(d, label, fnt) > cw - 4:
                fnt = f_idx
            put_text(d, (x0 + cw // 2, y0 + ch // 2), label, fnt,
                     (250, 250, 250) if dark else (30, 30, 34), "mm")
    # colour key: absolute MAE scale, the same for every picture
    y = top + rows * ch + 16
    put_text(d, (left, y + 7), "MAE", f_small, FG_DIM, "lm")
    x = left + 40
    for value, label in [(0, "0"), (1, "1"), (3, "3"), (8, "8"), (16, "16"), (32, "32+")]:
        d.rectangle([x, y, x + 26, y + 14], fill=grid_colour(float(value)), outline=FRAME)
        put_text(d, (x + 32, y + 7), label, f_small, FG, "lm")
        x += 32 + int(text_width(d, label, f_small)) + 16
    return img


# ------------------------------------------------------------------ compare

def _sig(v: float) -> float:
    """6 significant digits, so one differing pixel in 24 megapixels does not round to 0."""
    return float(f"{float(v):.6g}")


def _fmt_num(v: float) -> str:
    if v == 0:
        return "0.0"
    if v < 0.001:
        return f"{v:.1e}"
    return f"{v:.3f}" if v < 0.05 else f"{v:.1f}"


def _fmt_ssim(v: float) -> str:
    s = f"{v:.2f}"
    if v < 1.0 and s == "1.00":
        s = f"{min(v, 0.999999):.6f}".rstrip("0")
    return "0.00" if s == "-0.00" else s


def _crop_to(ref, test, rect):
    """Cut rect (x,y,w,h) out of both arrays, clamped to the image.  Returns arrays, rect, note."""
    x, y, w, h = rect
    ih, iw = ref.shape[:2]
    x0, y0, x1, y1 = max(0, x), max(0, y), min(iw, x + w), min(ih, y + h)
    if x1 <= x0 or y1 <= y0:
        raise QAError(f"--crop {x},{y},{w},{h} lies outside the compared image ({iw}x{ih})")
    note = None
    if (x0, y0, x1 - x0, y1 - y0) != (x, y, w, h):
        note = (f"--crop {x},{y},{w},{h} reaches outside the compared image ({iw}x{ih}); "
                f"using {x0},{y0},{x1 - x0},{y1 - y0}")
    return ref[y0:y1, x0:x1], test[y0:y1, x0:x1], (x0, y0, x1 - x0, y1 - y0), note


def _panel_label(role: str, file_name: str, orig_size, shown: str, where: str) -> str:
    """Header text of a side-by-side panel; says so when the picture is not the whole file."""
    orig = f"{orig_size[0]}x{orig_size[1]}"
    text = f"{role}  {file_name}  {orig}"
    if shown != orig or where:
        text += f"  -> {shown}{where}"
    return text


def _json_text(obj, level: int = 0) -> str:
    """json.dumps with indent 2, but short number lists and flat objects in lists stay on one line."""
    pad = "  " * level
    scalar = (str, int, float, bool, type(None))
    if isinstance(obj, dict):
        if not obj:
            return "{}"
        rows = [f"{pad}  {json.dumps(str(k), ensure_ascii=False)}: {_json_text(v, level + 1)}"
                for k, v in obj.items()]
        return "{\n" + ",\n".join(rows) + "\n" + pad + "}"
    if isinstance(obj, list):
        if not obj:
            return "[]"
        if all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in obj):
            return "[" + ", ".join(json.dumps(v, allow_nan=False) for v in obj) + "]"
        rows = []
        for v in obj:
            if isinstance(v, dict) and all(isinstance(x, scalar) for x in v.values()):
                inline = ", ".join(f"{json.dumps(str(k), ensure_ascii=False)}: "
                                   f"{json.dumps(x, ensure_ascii=False, allow_nan=False)}" for k, x in v.items())
                rows.append(f"{pad}  {{{inline}}}")
            else:
                rows.append(f"{pad}  {_json_text(v, level + 1)}")
        return "[\n" + ",\n".join(rows) + "\n" + pad + "]"
    return json.dumps(obj, ensure_ascii=False, allow_nan=False)


def _icc_warnings(ref_info, test_info):
    def usable(info):
        return info.get("icc") is not None and "srgb" not in _icc_description(info["icc"]).lower()
    if not (usable(ref_info) or usable(test_info)):
        return []
    names = []
    for role, info in (("REF", ref_info), ("TEST", test_info)):
        names.append(f"{role}: {_icc_description(info['icc'])}" if info.get("icc") else f"{role}: none")
    return ["colour profiles are not applied and are not both sRGB (" + "; ".join(names) +
            "); colour differences may come from the profile, not the design"]


def run_compare(ref_path, test_path, out_dir, name=None, grid=(12, 20), crop=None,
                tolerance=16, fit="none", side_width=2400):
    """Do the whole comparison; returns (result dict for the JSON, list of written files)."""
    name = _safe_name(name if name else Path(test_path).stem)
    out_dir = Path(out_dir)
    if out_dir.exists() and not out_dir.is_dir():
        raise QAError(f"--out must be a folder, but this is a file: {out_dir}")
    ref, ref_info = load_rgb(ref_path, "REF")
    test, test_info = load_rgb(test_path, "TEST")
    notes = _icc_warnings(ref_info, test_info)
    ref_size = [int(ref.shape[1]), int(ref.shape[0])]
    test_size = [int(test.shape[1]), int(test.shape[0])]
    mismatch = ref_size != test_size
    ref, test = fit_pair(ref, test, fit)
    compared = [int(ref.shape[1]), int(ref.shape[0])]
    origin, crop_used = (0, 0), None
    if crop is not None:
        ref, test, crop_used, note = _crop_to(ref, test, crop)
        origin = (crop_used[0], crop_used[1])
        if note:
            notes.append(note)
    cols, rows = grid
    if cols > ref.shape[1] or rows > ref.shape[0]:
        notes.append(f"--grid {cols}x{rows} is finer than the compared area "
                     f"({ref.shape[1]}x{ref.shape[0]} px); using "
                     f"{min(cols, ref.shape[1])}x{min(rows, ref.shape[0])}")
    an = Analysis(ref, test, tolerance, cols, rows)

    worst = []
    for mae, r, c in an.worst_cells():
        x, y, w, h = an.cell_rect(c, r)
        worst.append({"col": int(c), "row": int(r), "x": int(x + origin[0]), "y": int(y + origin[1]),
                      "w": int(w), "h": int(h), "mae": _sig(mae)})
    result = {
        "name": name,
        "ref": str(ref_path),
        "test": str(test_path),
        "ref_size": ref_size,
        "test_size": test_size,
        "size_mismatch": bool(mismatch),
        "fit": fit,
        "compared_size": compared,
        "crop": list(crop_used) if crop_used else None,
        "tolerance": int(tolerance),
        "grid": {"cols": int(an.cols), "rows": int(an.rows)},
        "mae": _sig(an.mae),
        "pct_pixels_over_tolerance": _sig(an.pct_over),
        "ssim": round(float(an.ssim), 6) + 0.0,
        "worst_cells": worst,
        "warnings": notes,
    }

    # ---- pictures (only after every number is known and no error can happen any more)
    size_txt = f"{ref.shape[1]}x{ref.shape[0]}"
    where = f" crop {','.join(map(str, crop_used))}" if crop_used else ""
    labels = (
        _panel_label("REF", Path(ref_path).name, ref_size, size_txt, where),
        _panel_label("TEST", Path(test_path).name, test_size, size_txt, where),
        f"DIFF  error > {tolerance}: {_fmt_num(an.pct_over)}% of pixels   MAE {_fmt_num(an.mae)}",
    )
    files = {"side": out_dir / f"{name}-side.png", "diff": out_dir / f"{name}-diff.png",
             "grid": out_dir / f"{name}-grid.png", "json": out_dir / f"{name}.json"}
    try:
        out_dir.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        raise QAError(f"cannot create output folder {out_dir}: {_one_line(exc)}")
    save_image(render_side(ref, test, an.err, tolerance, labels, side_width), files["side"])
    save_image(Image.fromarray(render_overlay(ref, an.err, tolerance)), files["diff"])
    title = f"{name}   cell MAE (0-255), mean {_fmt_num(an.mae)}"
    sub = (f"grid {an.cols} columns x {an.rows} rows, indexes from 0 (col,row)   "
           f"compared {size_txt}{where}   SSIM {_fmt_ssim(an.ssim)}")
    save_image(render_grid(an, title, sub), files["grid"])
    result["files"] = {k: str(v) for k, v in files.items()}
    try:
        with open(files["json"], "w", encoding="utf-8", newline="\n") as fh:
            fh.write(_json_text(result) + "\n")
    except OSError as exc:
        raise QAError(f"cannot write {files['json']}: {_one_line(exc)}")
    return result, list(files.values())


def summary_lines(res: dict):
    w = res["worst_cells"][0] if res["worst_cells"] else None
    worst = f"worst cell ({w['col']},{w['row']})" if w else "worst cell none"
    lines = [f"{res['name']}: MAE {_fmt_num(res['mae'])}, "
             f"{_fmt_num(res['pct_pixels_over_tolerance'])}% over tolerance, "
             f"SSIM {_fmt_ssim(res['ssim'])}, {worst}"]
    rs, ts, cs = res["ref_size"], res["test_size"], res["compared_size"]
    lines.append(f"  REF {rs[0]}x{rs[1]}, TEST {ts[0]}x{ts[1]}, compared {cs[0]}x{cs[1]}"
                 + (f" (crop {','.join(map(str, res['crop']))})" if res["crop"] else "")
                 + f", tolerance {res['tolerance']}, grid {res['grid']['cols']}x{res['grid']['rows']}")
    if res["size_mismatch"]:
        how = {"none": "fit none: only the common top-left area was compared",
               "resize": "fit resize: TEST was resized to the REF size (LANCZOS)",
               "crop": "fit crop: both were cut to the common size around their centres",
               "pad": "fit pad: both were centred on a mid-grey canvas of the larger size"}[res["fit"]]
        lines.append(f"  SIZE MISMATCH: REF {rs[0]}x{rs[1]} vs TEST {ts[0]}x{ts[1]} ({how})")
    for note in res["warnings"]:
        lines.append(f"  warning: {note}")
    return lines


def cmd_compare(args) -> int:
    res, files = run_compare(args.ref, args.test, args.out, args.name, args.grid, args.crop,
                             args.tolerance, args.fit, args.side_width)
    for line in summary_lines(res):
        print(line)
    for f in files:
        print(f"  wrote {f}")
    return 0


# ------------------------------------------------------------------ zoom

def _cut_region(arr: np.ndarray, x: int, y: int, w: int, h: int):
    """The region x,y,w,h of arr; the part outside the image is grey.  Also the outside mask."""
    ih, iw = arr.shape[:2]
    out = np.full((h, w, 3), GREY, np.uint8)
    x0, y0, x1, y1 = max(x, 0), max(y, 0), min(x + w, iw), min(y + h, ih)
    outside = None
    if x1 > x0 and y1 > y0:
        out[y0 - y:y1 - y, x0 - x:x1 - x] = arr[y0:y1, x0:x1]
    if (x1 - x0) * (y1 - y0) < w * h or x1 <= x0 or y1 <= y0:
        outside = np.ones((h, w), bool)
        if x1 > x0 and y1 > y0:
            outside[y0 - y:y1 - y, x0 - x:x1 - x] = False
    return out, outside


_HATCH = (58 + 30 * ((np.add.outer(np.arange(12), np.arange(12)) // 6) % 2)).astype(np.uint8)  # 12x12 stripes


def render_zoom(ref, test, rect, scale, names, sizes):
    """Build the zoom sheet.  Returns (image, layout) - layout gives the panel positions."""
    x, y, w, h = rect
    pw, ph = w * scale, h * scale
    margin, gap, header = 10, 18, 44
    width, height = 2 * margin + 2 * pw + gap, 2 * margin + header + ph
    if width * height > MAX_ZOOM_PIXELS or width > 20000 or height > 20000:
        raise QAError(f"the zoom picture would be {width}x{height} px; use a smaller --crop or --scale")
    sheet = Image.new("RGB", (width, height), BG)
    draw = ImageDraw.Draw(sheet)
    f1, f2 = font(16), font(13)
    layout = []
    for i, (arr, role, nm, size) in enumerate(zip((ref, test), ("REF", "TEST"), names, sizes)):
        region, outside = _cut_region(arr, x, y, w, h)
        big = np.repeat(np.repeat(region, scale, axis=0), scale, axis=1)
        note = ""
        if outside is not None:
            om = np.repeat(np.repeat(outside, scale, axis=0), scale, axis=1)
            reps = (ph // _HATCH.shape[0] + 1, pw // _HATCH.shape[1] + 1)
            hatch = np.tile(_HATCH, reps)[:ph, :pw]
            big[om] = hatch[om][:, None]
            note = "  (hatched = outside the image)"
        px = margin + i * (pw + gap)
        sheet.paste(Image.fromarray(big), (px, margin + header))
        draw.rectangle([px - 1, margin + header - 1, px + pw, margin + header + ph], outline=FRAME)
        put_text(draw, (px, margin + 4), clip_text(draw, f"{role}  {nm}  {size[0]}x{size[1]}", f1, pw), f1, FG)
        put_text(draw, (px, margin + 26),
                 clip_text(draw, f"x={x} y={y} w={w} h={h}   {scale}x{note}", f2, pw), f2, FG_DIM)
        layout.append((px, margin + header))
    return sheet, layout


def cmd_zoom(args) -> int:
    out = Path(args.out)
    check_out_suffix(out)
    ref, _ = load_rgb(args.ref, "REF")
    test, _ = load_rgb(args.test, "TEST")
    sizes = [(ref.shape[1], ref.shape[0]), (test.shape[1], test.shape[0])]
    if args.fit != "none":
        ref, test = fit_pair(ref, test, args.fit)
    x, y, w, h = args.crop
    if all(x >= a.shape[1] or y >= a.shape[0] for a in (ref, test)):
        raise QAError(f"--crop {x},{y},{w},{h} starts outside both images "
                      f"({sizes[0][0]}x{sizes[0][1]} and {sizes[1][0]}x{sizes[1][1]})")
    scale = args.scale
    if scale is None:
        scale = int(max(1, min(32, math.floor(min(900 / w, 1400 / h)))))
    sheet, _ = render_zoom(ref, test, (x, y, w, h), scale,
                           (Path(args.ref).name, Path(args.test).name), sizes)
    save_image(sheet, out)
    print(f"zoom: region {x},{y},{w},{h} at {scale}x -> {out} ({sheet.size[0]}x{sheet.size[1]})")
    return 0


# ------------------------------------------------------------------ contact sheet

def _natural_key(path: Path):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", path.name)]


def _make_thumb(path: Path, thumb: int):
    """(PIL image, (orig_w, orig_h)) for the contact sheet; raises QAError."""
    arr, _ = load_rgb(path, "")
    h, w = arr.shape[:2]
    max_h = thumb * 2
    scale = min(thumb / w, max_h / h)
    img = Image.fromarray(arr)
    if scale < 1.0:
        tw, th = max(1, int(round(w * scale))), max(1, int(round(h * scale)))
        img = img.resize((tw, th), Image.Resampling.LANCZOS, reducing_gap=2.0)
    elif w * 2 <= thumb:                              # tiny image (icon): enlarge crisply
        k = int(min(4, math.floor(scale)))
        img = img.resize((w * k, h * k), Image.Resampling.NEAREST)
    return img, (w, h)


def cmd_contact(args) -> int:
    folder, out = Path(args.dir), Path(args.out)
    check_out_suffix(out)
    if not folder.exists():
        raise QAError(f"folder not found: {folder}")
    if not folder.is_dir():
        raise QAError(f"DIR must be a folder but this is a file: {folder}")
    try:
        skip = out.resolve()
        files = sorted((p for p in folder.iterdir()
                        if p.is_file() and p.suffix.lower() in IMAGE_SUFFIXES and p.resolve() != skip),
                       key=_natural_key)
    except OSError as exc:
        raise QAError(f"cannot list folder {folder}: {_one_line(exc)}")
    if not files:
        raise QAError(f"no PNG or JPG images in {folder}")
    thumb, cols = args.thumb, min(args.cols, len(files))
    pad, label_h = 12, 40
    tiles, problems = [], []
    for p in files:
        try:
            img, size = _make_thumb(p, thumb)
            tiles.append((p, img, size, None))
        except QAError as exc:
            problems.append(f"{p.name}: {_one_line(exc.reason, 160)}")
            tiles.append((p, None, None, _one_line(exc.reason, 80)))
    rows = [tiles[i:i + cols] for i in range(0, len(tiles), cols)]
    row_h = [max((t[1].size[1] if t[1] is not None else thumb // 2) for t in row) for row in rows]
    width = pad + cols * (thumb + pad)
    height = pad + sum(rh + label_h + pad for rh in row_h)
    if width * height > MAX_OUTPUT_PIXELS:
        raise QAError(f"{len(files)} images do not fit one sheet ({width}x{height} px); "
                      f"use a smaller --thumb or --cols, or split the folder")
    sheet = Image.new("RGB", (width, height), BG)
    draw = ImageDraw.Draw(sheet)
    f1, f2 = font(14), font(12)
    y, index = pad, 0
    for row, rh in zip(rows, row_h):
        for c, (p, img, size, err) in enumerate(row):
            index += 1
            x = pad + c * (thumb + pad)
            if img is not None:
                ox = x + (thumb - img.size[0]) // 2
                sheet.paste(img, (ox, y))
                draw.rectangle([ox - 1, y - 1, ox + img.size[0], y + img.size[1]], outline=FRAME)
                sub = f"{size[0]}x{size[1]}"
            else:
                box = [x, y, x + thumb - 1, y + thumb // 2 - 1]
                draw.rectangle(box, fill=(70, 30, 34), outline=(150, 60, 66))
                put_text(draw, (x + thumb // 2, y + thumb // 4),
                         clip_text(draw, "cannot read: " + err, f2, thumb - 12), f2, FG, "mm")
                sub = "unreadable"
            put_text(draw, (x + thumb // 2, y + rh + 14),
                     clip_text(draw, f"{index:02d} {p.name}", f1, thumb - 6), f1, FG, "mm")
            put_text(draw, (x + thumb // 2, y + rh + 31), sub, f2, FG_DIM, "mm")
        y += rh + label_h + pad
    save_image(sheet, out)
    print(f"contact: {len(files)} images, {cols} columns, thumbnails {thumb} px wide -> {out} "
          f"({width}x{height})")
    for i, p in enumerate(files, 1):
        print(f"  {i:02d} {p.name}")
    for line in problems:
        print(f"  warning: {line}")
    return 0


# ------------------------------------------------------------------ command line

class _Parser(argparse.ArgumentParser):
    def error(self, message):  # one line instead of the long usage dump
        command = self.prog.split()[-1] + ": " if self.prog != PROG else ""
        self.exit(2, f"{PROG}: error: {command}{message} (use --help for the options)\n")


def build_parser() -> argparse.ArgumentParser:
    p = _Parser(prog=PROG, formatter_class=argparse.RawDescriptionHelpFormatter,
                description="Compare a Figma export (REF) with a demo screenshot (TEST).",
                epilog="Run 'python -I tools/qa/diff.py <command> --help' for a command; the metric "
                       "definitions are at the top of tools/qa/diff.py.")
    sub = p.add_subparsers(dest="command", metavar="{compare,zoom,contact}", parser_class=_Parser)
    sub.required = True

    c = sub.add_parser("compare", formatter_class=argparse.RawDescriptionHelpFormatter,
                       help="metrics + side-by-side, heat map, grid and JSON",
                       description="Compare REF with TEST; write NAME-side.png, NAME-diff.png, "
                                   "NAME-grid.png and NAME.json into OUTDIR.")
    c.add_argument("ref", metavar="REF.png")
    c.add_argument("test", metavar="TEST.png")
    c.add_argument("--out", required=True, metavar="OUTDIR", help="folder for the results (created)")
    c.add_argument("--name", help="prefix of the result files (default: TEST file name without extension)")
    c.add_argument("--grid", type=parse_grid, default=(12, 20), metavar="COLSxROWS",
                   help="columns x rows of the error grid, default 12x20 (use 20x12 for wide images)")
    c.add_argument("--crop", type=parse_rect, metavar="x,y,w,h",
                   help="compare only this region (after --fit); worst_cells keep full-image coordinates")
    c.add_argument("--tolerance", type=int_range(0, 255, "tolerance"), default=16, metavar="N",
                   help="a pixel counts as different when a channel differs by more than N (default 16)")
    c.add_argument("--fit", choices=FIT_MODES, default="none",
                   help="when sizes differ: none = compare the common top-left area (default), "
                        "resize = resize TEST to REF (LANCZOS), crop = centre-crop both to the common "
                        "size, pad = centre both on mid-grey of the larger size")
    c.add_argument("--side-width", type=int_range(600, 8000, "side width"), default=2400, metavar="PX",
                   help="width of NAME-side.png (default 2400)")
    c.set_defaults(func=cmd_compare)

    z = sub.add_parser("zoom", formatter_class=argparse.RawDescriptionHelpFormatter,
                       help="the same region of both images, enlarged",
                       description="Cut the same region out of REF and TEST, enlarge it with "
                                   "nearest-neighbour and put both side by side.")
    z.add_argument("ref", metavar="REF.png")
    z.add_argument("test", metavar="TEST.png")
    z.add_argument("--crop", type=parse_rect, required=True, metavar="x,y,w,h")
    z.add_argument("--scale", type=int_range(1, 64, "scale"), metavar="N",
                   help="whole-number enlargement (default: fits about 900 px per picture)")
    z.add_argument("--out", required=True, metavar="FILE", help="output picture (.png or .jpg)")
    z.add_argument("--fit", choices=FIT_MODES, default="none",
                   help="same meaning as in compare; pass the one used there so coordinates match "
                        "(default none: the region is cut from each file as it is)")
    z.set_defaults(func=cmd_zoom)

    k = sub.add_parser("contact", formatter_class=argparse.RawDescriptionHelpFormatter,
                       help="contact sheet of all PNG/JPG files in a folder",
                       description="One picture with a thumbnail and file name of every PNG/JPG in DIR "
                                   "(not sub-folders), in natural name order.")
    k.add_argument("dir", metavar="DIR")
    k.add_argument("--out", required=True, metavar="FILE", help="output picture (.png or .jpg)")
    k.add_argument("--cols", type=int_range(1, 50, "cols"), default=4, metavar="N")
    k.add_argument("--thumb", type=int_range(32, 2000, "thumb"), default=360, metavar="PX",
                   help="width of each thumbnail in pixels (height follows, at most twice as much); default 360")
    k.set_defaults(func=cmd_contact)
    return p


def _setup_stdio() -> None:
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass


def main(argv=None) -> int:
    _setup_stdio()
    args = build_parser().parse_args(argv)
    try:
        return int(args.func(args) or 0)
    except QAError as exc:
        sys.stderr.write(f"{PROG}: error: {_one_line(exc, 400)}\n")
        return 1
    except KeyboardInterrupt:
        sys.stderr.write(f"{PROG}: error: interrupted\n")
        return 130
    except MemoryError:
        sys.stderr.write(f"{PROG}: error: out of memory - use smaller images or --crop\n")
        return 1
    except Exception as exc:  # last resort: still one line
        if os.environ.get("DIFF_PY_TRACEBACK"):
            raise
        sys.stderr.write(f"{PROG}: error: unexpected {type(exc).__name__}: {_one_line(exc)} "
                         f"(set DIFF_PY_TRACEBACK=1 for details)\n")
        return 1


if __name__ == "__main__":
    sys.exit(main())
