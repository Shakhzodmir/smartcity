#!/usr/bin/env python3
"""Self-test for tools/qa/diff.py.

Run (from anywhere):   python -I tools/qa/test_diff.py
Optional:              QA_KEEP=1     keep the scratch files for a look
                       QA_SKIP_PERF=1  skip the 6000x4000 speed run

Everything is synthetic.  Scratch files live in <repo>/.work/qa/diff-selftest-<pid>/ (git-ignored, one folder per run)
and only that folder is deleted afterwards.  Expected numbers are never copied from the tool:
they come from independent numpy code or from a naive loop implementation written here.
"""
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
import time
import unittest
from pathlib import Path

sys.dont_write_bytecode = True       # no __pycache__ in the repo (python -I does not add the script folder)

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
DIFF_PY = HERE / "diff.py"
WORK = ROOT / ".work" / "qa" / ("diff-selftest-%d" % os.getpid())     # one folder per run: runs cannot collide

_spec = importlib.util.spec_from_file_location("qa_diff", DIFF_PY)
diff = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(diff)

_counter = [0]

# Cyrillic + Korean letters, built from code points so this file stays pure ASCII
NON_ASCII_NAME = ("".join(chr(c) for c in (0x41F, 0x440, 0x438, 0x432, 0x435, 0x442))
                  + " " + chr(0xD654) + chr(0xBA74))


# ----------------------------------------------------------------------------- helpers

def setUpModule():
    base = (ROOT / ".work" / "qa").resolve()
    if WORK.resolve().parent != base or not WORK.name.startswith("diff-selftest-"):   # paranoia before any delete
        raise RuntimeError("scratch folder is not where it should be: %s" % WORK)
    WORK.mkdir(parents=True, exist_ok=True)


def tearDownModule():
    if os.environ.get("QA_KEEP") == "1":
        print("\nQA_KEEP=1: scratch files kept in %s" % WORK)
        return
    shutil.rmtree(WORK, ignore_errors=True)


def fresh_dir(label="t"):
    _counter[0] += 1
    d = WORK / ("%s-%03d" % (label, _counter[0]))
    d.mkdir(parents=True, exist_ok=True)
    return d


def save(img, path):
    if isinstance(img, np.ndarray):
        img = Image.fromarray(img)
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, compress_level=1)
    return path


def text_like(w=360, h=640, seed=1):
    """A UI-ish picture: lots of crisp text lines, buttons and bars (RGB)."""
    rng = np.random.default_rng(seed)
    img = Image.new("RGB", (w, h), (245, 246, 248))
    d = ImageDraw.Draw(img)
    words = ["Seoul", "bus", "stop", "arrives", "in", "3", "min", "Line", "7016", "Gangnam",
             "weather", "clear", "air", "good", "transfer", "route", "next", "AION", "city"]
    y = 6
    while y < h - 8:
        size = int(rng.choice([13, 15, 18, 22]))
        f = ImageFont.load_default(size=size)
        line = " ".join(rng.choice(words, size=int(rng.integers(3, 7))))
        d.text((int(rng.integers(4, 40)), y), line, font=f, fill=(20, 24, 40))
        y += size + 7
        if rng.random() < 0.25 and y < h - 40:            # a button / card
            x0 = int(rng.integers(6, 60))
            d.rounded_rectangle([x0, y, w - x0, y + 26], radius=6, fill=(40, 90, 200), outline=(10, 30, 90))
            y += 34
    return img


def shifted(img, dx, dy=0):
    canvas = Image.new("RGB", img.size, (245, 246, 248))
    canvas.paste(img, (dx, dy))
    return canvas


def brighter(img, amount):
    return Image.fromarray(np.clip(np.asarray(img).astype(np.int16) + amount, 0, 255).astype(np.uint8))


def compare(ref, test, **kw):
    out = fresh_dir("cmp")
    ref_p = save(ref, out / "ref.png")
    test_p = save(test, out / "test.png")
    res, files = diff.run_compare(str(ref_p), str(test_p), str(out / "out"), **kw)
    return res


def run_cli(*args, cwd=ROOT, timeout=600):
    cmd = [sys.executable, "-I", "-B", *map(str, args)]
    p = subprocess.run(cmd, cwd=str(cwd), capture_output=True, timeout=timeout)
    p.stdout = p.stdout.decode("utf-8", errors="replace")
    p.stderr = p.stderr.decode("utf-8", errors="replace")
    return p


def read_rgb(path):
    """Open, decode, close: returns an RGB uint8 array."""
    with Image.open(path) as im:
        return np.asarray(im.convert("RGB")).copy()


def strict_json(text):
    def reject(c):
        raise ValueError("JSON contains %s" % c)
    return json.loads(text, parse_constant=reject)


def naive_ssim(a, b):
    """Plain-loop SSIM written straight from the documented formula (tiny images only)."""
    c1, c2 = (0.01 * 255) ** 2, (0.03 * 255) ** 2

    def gray(x):
        x = x.astype(np.float64)
        return 0.299 * x[..., 0] + 0.587 * x[..., 1] + 0.114 * x[..., 2]
    ga, gb = gray(a), gray(b)
    h, w = ga.shape
    bh, bw = min(8, h), min(8, w)
    vals = []
    for by in range(h // bh):
        for bx in range(w // bw):
            x = ga[by * bh:(by + 1) * bh, bx * bw:(bx + 1) * bw].ravel()
            y = gb[by * bh:(by + 1) * bh, bx * bw:(bx + 1) * bw].ravel()
            mx, my = x.mean(), y.mean()
            vx, vy = ((x - mx) ** 2).mean(), ((y - my) ** 2).mean()
            cxy = ((x - mx) * (y - my)).mean()
            vals.append(((2 * mx * my + c1) * (2 * cxy + c2)) / ((mx * mx + my * my + c1) * (vx + vy + c2)))
    return sum(vals) / len(vals)


# ----------------------------------------------------------------------------- metrics

class MetricsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.base = text_like()
        cls.same = compare(cls.base, cls.base.copy())

    def test_identical_is_perfect(self):
        r = self.same
        self.assertEqual(r["mae"], 0.0)
        self.assertEqual(r["pct_pixels_over_tolerance"], 0.0)
        self.assertGreaterEqual(r["ssim"], 0.999999)
        self.assertEqual(r["worst_cells"], [])
        self.assertFalse(r["size_mismatch"])
        self.assertEqual(r["ref_size"], [360, 640])
        self.assertEqual(r["test_size"], [360, 640])
        for key in ("side", "diff", "grid", "json"):
            self.assertTrue(Path(r["files"][key]).is_file(), key)

    def test_flat_image_shifted_onto_itself_is_still_identical(self):
        flat = Image.new("RGB", (120, 90), (245, 246, 248))     # same colour as the shift canvas
        r = compare(flat, shifted(flat, 2))
        self.assertEqual(r["mae"], 0.0)          # proves the shift test below needs real structure
        self.assertGreaterEqual(r["ssim"], 0.999999)

    def test_shifted_text_is_worse_than_identical(self):
        r = compare(self.base, shifted(self.base, 2))
        self.assertGreater(r["mae"], self.same["mae"])
        self.assertGreater(r["pct_pixels_over_tolerance"], self.same["pct_pixels_over_tolerance"])
        self.assertLess(r["ssim"], self.same["ssim"])
        self.assertTrue(r["worst_cells"])

    def test_colour_shift_is_worse_than_identical(self):
        # a luma change (+24 on every channel): SSIM on grayscale sees it, MAE certainly does
        test = brighter(self.base, 24)
        r = compare(self.base, test)
        self.assertGreater(r["mae"], self.same["mae"])
        self.assertLess(r["ssim"], self.same["ssim"])
        a = np.asarray(self.base).astype(int)
        b = np.asarray(test).astype(int)
        self.assertAlmostEqual(r["mae"], np.abs(a - b).mean(), places=3)

    def test_mae_and_percent_match_independent_numpy(self):
        rng = np.random.default_rng(5)
        a = rng.integers(0, 256, (53, 71, 3), dtype=np.uint8)
        b = np.clip(a.astype(int) + rng.integers(-40, 41, a.shape), 0, 255).astype(np.uint8)
        for tol in (0, 16, 30):
            r = compare(a, b, tolerance=tol)
            d = np.abs(a.astype(int) - b.astype(int))
            self.assertAlmostEqual(r["mae"], d.mean(), places=3)
            self.assertAlmostEqual(r["pct_pixels_over_tolerance"], 100.0 * (d.max(axis=2) > tol).mean(), places=3)
            self.assertEqual(r["tolerance"], tol)

    def test_single_pixel_difference_is_not_rounded_away(self):
        a = np.full((600, 800, 3), 100, np.uint8)
        b = a.copy()
        b[10, 10] = 200
        r = compare(a, b)
        self.assertGreater(r["mae"], 0)
        self.assertGreater(r["pct_pixels_over_tolerance"], 0)
        self.assertEqual(len(r["worst_cells"]), 1)
        self.assertGreater(r["worst_cells"][0]["mae"], 0)
        first = diff.summary_lines(r)[0]
        self.assertNotIn("MAE 0.0,", first)
        self.assertNotIn(" 0.0% over", first)

    def test_tolerance_is_strictly_greater_than(self):
        a = np.full((20, 20, 3), 100, np.uint8)
        b = a.copy()
        b[:10] += 16                                  # exactly 16 off in the top half
        self.assertEqual(compare(a, b, tolerance=16)["pct_pixels_over_tolerance"], 0.0)
        self.assertEqual(compare(a, b, tolerance=15)["pct_pixels_over_tolerance"], 50.0)

    def test_ssim_equals_naive_loop_implementation(self):
        rng = np.random.default_rng(11)
        for shape in [(37, 29), (16, 16), (64, 48), (5, 40), (40, 3), (1, 1), (8, 8), (9, 17)]:
            a = rng.integers(0, 256, shape + (3,), dtype=np.uint8)
            b = np.clip(a.astype(int) + rng.integers(-60, 61, a.shape), 0, 255).astype(np.uint8)
            self.assertAlmostEqual(diff.ssim_gray(a, b), naive_ssim(a, b), places=9, msg=str(shape))
            self.assertAlmostEqual(diff.ssim_gray(a, a), 1.0, places=12, msg=str(shape))

    def test_ssim_known_value_for_flat_images(self):
        a = np.full((16, 16, 3), 100, np.uint8)
        b = np.full((16, 16, 3), 200, np.uint8)
        c1 = (0.01 * 255) ** 2
        expected = (2 * 100 * 200 + c1) / (100 ** 2 + 200 ** 2 + c1)
        self.assertAlmostEqual(diff.ssim_gray(a, b), expected, places=9)

    def test_rounded_values_never_nan_or_inf(self):
        for crop in [(0, 0, 5, 3), (0, 0, 1, 1), (10, 10, 7, 200), (0, 0, 360, 4)]:
            r = compare(self.base, shifted(self.base, 2), crop=crop)
            text = Path(r["files"]["json"]).read_text(encoding="utf-8")
            data = strict_json(text)
            for key in ("mae", "pct_pixels_over_tolerance", "ssim"):
                self.assertTrue(np.isfinite(data[key]), (crop, key))
            for cell in data["worst_cells"]:
                self.assertTrue(np.isfinite(cell["mae"]))


# ----------------------------------------------------------------------------- grid / cells / crop

class GridTest(unittest.TestCase):
    def test_single_block_lands_in_the_right_cell_with_the_right_numbers(self):
        a = np.full((80, 120, 3), 100, np.uint8)
        b = a.copy()
        b[30:40, 40:50] = 200                               # 10x10 block, +100 on every channel
        r = compare(a, b, grid=(12, 8))                      # cells are exactly 10x10
        self.assertEqual(len(r["worst_cells"]), 1)
        cell = r["worst_cells"][0]
        self.assertEqual((cell["col"], cell["row"], cell["x"], cell["y"], cell["w"], cell["h"]),
                         (4, 3, 40, 30, 10, 10))
        self.assertAlmostEqual(cell["mae"], 100.0, places=3)
        self.assertAlmostEqual(r["mae"], 100 * 100 * 3 / (120 * 80 * 3), places=3)
        self.assertAlmostEqual(r["pct_pixels_over_tolerance"], 100.0 * 100 / (120 * 80), places=3)

    def test_cells_use_their_real_area(self):
        rng = np.random.default_rng(3)
        a = rng.integers(0, 256, (77, 101, 3), dtype=np.uint8)           # does not divide by the grid
        b = np.clip(a.astype(int) + rng.integers(-50, 51, a.shape), 0, 255).astype(np.uint8)
        an = diff.Analysis(a, b, 16, 12, 8)
        area = np.outer(np.diff(an.row_edges), np.diff(an.col_edges))
        self.assertGreater(len(set(area.ravel().tolist())), 1)            # cells really differ in size
        self.assertAlmostEqual(float((an.cell_mae * area * 3).sum()), an.mae * 77 * 101 * 3, places=6)
        # and every cell equals a direct numpy computation on its own pixels
        d = np.abs(a.astype(int) - b.astype(int))
        for r in range(8):
            for c in range(12):
                x, y, w, h = an.cell_rect(c, r)
                self.assertAlmostEqual(an.cell_mae[r, c], d[y:y + h, x:x + w].mean(), places=9)

    def test_worst_cells_sorted_limited_and_paste_into_zoom(self):
        rng = np.random.default_rng(9)
        a = rng.integers(0, 256, (200, 300, 3), dtype=np.uint8)
        b = np.clip(a.astype(int) + rng.integers(-90, 91, a.shape), 0, 255).astype(np.uint8)
        r = compare(a, b, grid=(10, 10))
        cells = r["worst_cells"]
        self.assertEqual(len(cells), 10)
        maes = [c["mae"] for c in cells]
        self.assertEqual(maes, sorted(maes, reverse=True))
        for c in cells:
            self.assertTrue(0 <= c["x"] and c["x"] + c["w"] <= 300 and 0 <= c["y"] and c["y"] + c["h"] <= 200)
        # the first cell's rectangle works as a zoom --crop unchanged
        out = fresh_dir("zoomfromcell")
        ra, rb = save(a, out / "a.png"), save(b, out / "b.png")
        c = cells[0]
        p = run_cli("tools/qa/diff.py", "zoom", ra, rb, "--crop", "%d,%d,%d,%d" % (c["x"], c["y"], c["w"], c["h"]),
                    "--scale", 4, "--out", out / "z.png")
        self.assertEqual(p.returncode, 0, p.stderr)
        self.assertTrue((out / "z.png").is_file())

    def test_crop_adds_its_offset_to_cell_coordinates(self):
        a = np.full((400, 500, 3), 90, np.uint8)
        b = a.copy()
        b[300:320, 200:220] = 250
        r = compare(a, b, crop=(140, 240, 120, 120), grid=(6, 6))       # 20x20 cells, block fills one
        self.assertEqual(r["crop"], [140, 240, 120, 120])
        self.assertEqual(r["compared_size"], [500, 400])
        self.assertEqual(len(r["worst_cells"]), 1)
        cell = r["worst_cells"][0]
        self.assertEqual((cell["x"], cell["y"], cell["w"], cell["h"]), (200, 300, 20, 20))
        self.assertEqual((cell["col"], cell["row"]), (3, 3))               # index inside the crop
        self.assertAlmostEqual(cell["mae"], 160.0, places=3)
        self.assertAlmostEqual(r["mae"], 160 * 20 * 20 / (120 * 120), places=3)

    def test_block_straddling_cells_ties_break_row_major(self):
        a = np.full((400, 500, 3), 90, np.uint8)
        b = a.copy()
        b[300:320, 200:220] = 250
        r = compare(a, b, crop=(150, 250, 120, 120), grid=(6, 6))       # cell edges at 150,170,190,210...
        cells = r["worst_cells"]
        self.assertEqual(len(cells), 4)                                     # one quarter in each of 4 cells
        self.assertEqual([(c["x"], c["y"]) for c in cells], [(190, 290), (210, 290), (190, 310), (210, 310)])
        self.assertEqual(len({c["mae"] for c in cells}), 1)

    def test_crop_outside_is_clamped_or_rejected(self):
        a = np.full((100, 100, 3), 50, np.uint8)
        r = compare(a, a, crop=(60, 60, 100, 100))
        self.assertEqual(r["crop"], [60, 60, 40, 40])
        self.assertTrue(any("--crop" in w for w in r["warnings"]))
        with self.assertRaises(diff.QAError):
            compare(a, a, crop=(100, 0, 10, 10))

    def test_grid_finer_than_the_region_is_clamped_not_crashing(self):
        a = text_like(60, 40)
        r = compare(a, shifted(a, 1), crop=(0, 0, 5, 3))                 # default grid is 12x20
        self.assertEqual(r["grid"], {"cols": 5, "rows": 3})
        self.assertTrue(any("--grid" in w for w in r["warnings"]))
        self.assertTrue(np.isfinite(r["mae"]))

    def test_strip_height_does_not_change_any_number(self):
        base = text_like(300, 211, seed=4)
        a, b = np.asarray(base), np.asarray(shifted(base, 2, 1))
        results = []
        saved = diff.STRIP_ROWS
        try:
            for strip in (256, 40, 24, 8, 7, 1):
                diff.STRIP_ROWS = strip
                an = diff.Analysis(a, b, 16, 12, 20)
                results.append((an.mae, an.pct_over, an.ssim, an.cell_mae.tobytes(), an.err.tobytes()))
        finally:
            diff.STRIP_ROWS = saved
        for other in results[1:]:
            self.assertEqual(results[0], other)

    def test_grid_option_forms(self):
        self.assertEqual(diff.parse_grid("12x20"), (12, 20))
        self.assertEqual(diff.parse_grid(" 3 X 4 "), (3, 4))
        for bad in ("12", "axb", "0x5", "5x0", "12x", "x20", "401x2"):
            with self.assertRaises(Exception):
                diff.parse_grid(bad)
        self.assertEqual(diff.parse_rect("1, 2,3 ,4"), (1, 2, 3, 4))
        for bad in ("1,2,3", "a,b,c,d", "-1,0,5,5", "0,0,0,5", "1,2,3,4,5"):
            with self.assertRaises(Exception):
                diff.parse_rect(bad)


# ----------------------------------------------------------------------------- sizes and fit

class FitTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.ref = text_like(360, 640)
        cls.small = cls.ref.crop((0, 0, 340, 600))            # same content, top-left aligned, smaller

    def test_default_none_compares_the_common_top_left_area_and_flags_it(self):
        r = compare(self.ref, self.small)
        self.assertTrue(r["size_mismatch"])
        self.assertEqual(r["ref_size"], [360, 640])
        self.assertEqual(r["test_size"], [340, 600])
        self.assertEqual(r["compared_size"], [340, 600])
        self.assertEqual(r["fit"], "none")
        self.assertEqual(r["mae"], 0.0)                         # that area is identical

    def test_resize_uses_the_ref_size(self):
        r = compare(self.ref, self.small, fit="resize")
        self.assertTrue(r["size_mismatch"])                     # stays true although fit resolved it
        self.assertEqual(r["compared_size"], [360, 640])
        self.assertGreater(r["mae"], 0.0)

    def test_crop_is_centred_on_the_common_size(self):
        r = compare(self.ref, self.small, fit="crop")
        self.assertEqual(r["compared_size"], [340, 600])
        a = np.asarray(self.ref)[20:620, 10:350]                # (640-600)//2, (360-340)//2
        b = np.asarray(self.small)
        self.assertAlmostEqual(r["mae"], np.abs(a.astype(int) - b.astype(int)).mean(), places=3)

    def test_pad_makes_the_larger_canvas_with_grey(self):
        r = compare(self.ref, self.small, fit="pad")
        self.assertEqual(r["compared_size"], [360, 640])
        canvas = np.full((640, 360, 3), 128, np.uint8)
        canvas[20:620, 10:350] = np.asarray(self.small)
        expected = np.abs(np.asarray(self.ref).astype(int) - canvas.astype(int)).mean()
        self.assertAlmostEqual(r["mae"], expected, places=3)

    def test_pad_with_both_directions_uses_the_union(self):
        wide = Image.new("RGB", (400, 100), (10, 10, 10))
        tall = Image.new("RGB", (100, 300), (10, 10, 10))
        r = compare(wide, tall, fit="pad")
        self.assertEqual(r["compared_size"], [400, 300])
        r = compare(wide, tall, fit="crop")
        self.assertEqual(r["compared_size"], [100, 100])

    def test_equal_sizes_ignore_fit(self):
        for fit in diff.FIT_MODES:
            r = compare(self.ref, self.ref, fit=fit)
            self.assertFalse(r["size_mismatch"])
            self.assertEqual(r["mae"], 0.0)

    def test_summary_names_the_mismatch(self):
        text = "\n".join(diff.summary_lines(compare(self.ref, self.small, fit="resize")))
        self.assertIn("SIZE MISMATCH", text)
        self.assertIn("resize", text)


# ----------------------------------------------------------------------------- alpha and decoding

class DecodeTest(unittest.TestCase):
    def rgba(self, rgb, alpha, size=(32, 24)):
        a = np.zeros(size[::-1] + (4,), np.uint8)
        a[..., :3] = rgb
        a[..., 3] = alpha
        return a

    def test_alpha_is_never_ignored(self):
        red_opaque = self.rgba((255, 0, 0), 255)
        red_half = self.rgba((255, 0, 0), 128)
        self.assertGreater(compare(red_opaque, red_half)["mae"], 0.0)               # alpha differs -> differs
        rgb_twin = red_opaque[..., :3].copy()
        r = compare(red_opaque, rgb_twin)                                              # alpha 255 == plain RGB
        self.assertEqual((r["mae"], r["pct_pixels_over_tolerance"]), (0.0, 0.0))
        hidden_a, hidden_b = self.rgba((255, 0, 0), 0), self.rgba((0, 255, 0), 0)
        self.assertEqual(compare(hidden_a, hidden_b)["mae"], 0.0)                     # hidden colour is irrelevant
        grey = np.full((24, 32, 3), 128, np.uint8)
        self.assertEqual(compare(hidden_a, grey)["mae"], 0.0)                         # transparent == mid-grey

    def test_composite_formula(self):
        arr = self.rgba((255, 0, 0), 128, (2, 2))
        out = diff._composite_over_grey(arr)
        self.assertEqual(tuple(out[0, 0]), ((255 * 128 + 128 * 127 + 127) // 255,
                                            (0 * 128 + 128 * 127 + 127) // 255,
                                            (0 * 128 + 128 * 127 + 127) // 255))

    def test_other_transparency_forms_match_rgba(self):
        d = fresh_dir("alpha")
        rgba = self.rgba((10, 200, 30), 255)
        rgba[:6] = (0, 0, 0, 0)
        want = diff._composite_over_grey(rgba)
        # palette image with a transparent index
        pal = Image.new("P", (32, 24), 1)
        pal.putpalette([0, 0, 0, 10, 200, 30] + [0, 0, 0] * 254)
        pal.paste(0, (0, 0, 32, 6))
        pal.save(d / "p.png", transparency=0)
        got, _ = diff.load_rgb(d / "p.png", "TEST")
        np.testing.assert_array_equal(got, want)
        # grey + alpha
        la = np.zeros((24, 32, 2), np.uint8)
        la[..., 0], la[..., 1] = 90, 255
        la[:6, :, 1] = 0
        Image.fromarray(la, "LA").save(d / "la.png")
        got, _ = diff.load_rgb(d / "la.png", "TEST")
        self.assertEqual(tuple(got[0, 0]), (128, 128, 128))
        self.assertEqual(tuple(got[10, 10]), (90, 90, 90))
        # single transparent colour on an RGB image
        rgb = np.zeros((24, 32, 3), np.uint8)
        rgb[...] = (1, 2, 3)
        rgb[:6] = (255, 0, 255)
        Image.fromarray(rgb).save(d / "t.png", transparency=(255, 0, 255))
        got, _ = diff.load_rgb(d / "t.png", "TEST")
        self.assertEqual(tuple(got[0, 0]), (128, 128, 128))
        self.assertEqual(tuple(got[10, 10]), (1, 2, 3))

    def test_sixteen_bit_grey_and_exif_orientation(self):
        d = fresh_dir("deep")
        g = np.array([[0, 257, 65535], [1000, 40000, 65535]], np.uint16)
        Image.fromarray(g).save(d / "g16.png")
        got, _ = diff.load_rgb(d / "g16.png", "REF")
        self.assertEqual(got.shape, (2, 3, 3))
        self.assertEqual((int(got[0, 0, 0]), int(got[0, 1, 0]), int(got[0, 2, 0])), (0, 1, 255))
        img = Image.new("RGB", (40, 20), (0, 0, 0))
        img.paste((255, 0, 0), (0, 0, 10, 10))
        exif = Image.Exif()
        exif[0x0112] = 6                                                    # "rotate 90 clockwise to view"
        img.save(d / "rot.png", exif=exif)
        got, _ = diff.load_rgb(d / "rot.png", "REF")
        self.assertEqual(got.shape, (40, 20, 3))                              # width and height swapped

    def test_colour_profile_warning(self):
        from PIL import ImageCms
        d = fresh_dir("icc")
        base = text_like(60, 40)
        odd = ImageCms.ImageCmsProfile(ImageCms.createProfile("LAB")).tobytes()
        srgb = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
        odd_p = d / "odd.png"
        base.save(odd_p, icc_profile=odd)
        srgb_p = d / "srgb.png"
        base.save(srgb_p, icc_profile=srgb)
        plain_p = save(base, d / "plain.png")
        r, _ = diff.run_compare(str(plain_p), str(odd_p), str(d / "o1"))
        self.assertTrue(any("colour profiles" in w for w in r["warnings"]), r["warnings"])
        r, _ = diff.run_compare(str(plain_p), str(srgb_p), str(d / "o2"))
        self.assertEqual(r["warnings"], [])

    def test_loader_errors_are_one_clear_line(self):
        d = fresh_dir("bad")
        (d / "notes.png").write_text("this is not an image", encoding="utf-8")
        good = save(text_like(80, 60), d / "good.png")
        raw = good.read_bytes()
        (d / "cut.png").write_bytes(raw[: len(raw) // 2])
        for name, needle in [("missing.png", "not found"), ("notes.png", "cannot read"),
                             ("cut.png", "cannot read")]:
            with self.assertRaises(diff.QAError) as cm:
                diff.load_rgb(d / name, "TEST")
            self.assertNotIn("\n", str(cm.exception))
            self.assertIn(needle, str(cm.exception))
            self.assertIn("TEST", str(cm.exception))
        with self.assertRaises(diff.QAError) as cm:
            diff.load_rgb(d, "REF")
        self.assertIn("folder", str(cm.exception))


# ----------------------------------------------------------------------------- pictures

class PictureTest(unittest.TestCase):
    def test_diff_picture_is_full_size_and_marks_exactly_the_bad_pixels(self):
        base = text_like(360, 640)
        r = compare(base, shifted(base, 2))
        out = read_rgb(r["files"]["diff"]).astype(int)
        self.assertEqual(out.shape, (640, 360, 3))                  # full size
        an = diff.Analysis(np.asarray(base), np.asarray(shifted(base, 2)), 16, 12, 20)
        calm = an.err <= 16
        expected_faded = (np.asarray(base).astype(int) * diff.FADE_KEEP + 255 * (100 - diff.FADE_KEEP)) // 100
        np.testing.assert_array_equal(out[calm], expected_faded[calm])      # untouched where within tolerance
        self.assertTrue((np.abs(out[~calm] - expected_faded[~calm]).sum(axis=1) > 0).all())
        self.assertGreater(int((~calm).sum()), 100)

    def test_side_picture_is_scaled_to_the_requested_width(self):
        base = text_like(720, 1280)
        r = compare(base, shifted(base, 2), side_width=1800)
        with Image.open(r["files"]["side"]) as side:
            self.assertEqual(side.size[0], 1800)                    # three panels fill the width
            self.assertLess(side.size[1], 1500)                     # and the height stays viewable
        with Image.open(r["files"]["grid"]) as grid:
            self.assertGreater(grid.size[0], 300)
        small = compare(text_like(360, 640), text_like(360, 640, seed=9), side_width=1800)
        with Image.open(small["files"]["side"]) as side:
            self.assertEqual(side.size[0], 20 + 3 * 360 + 28)       # smaller than the panels: shown 1:1

    def test_thin_one_pixel_line_survives_downscaling_in_the_side_panel(self):
        a = np.full((900, 1800, 3), 120, np.uint8)
        b = a.copy()
        b[450, :] = 250                                            # a single 1 px line
        r = compare(a, b, side_width=1500)
        side = read_rgb(r["files"]["side"]).astype(int)
        w3 = side.shape[1] // 3
        panel = side[:, 2 * w3:]                                    # DIFF panel region (third)
        bright = (panel.max(axis=2) > 150) & (panel[..., 0] > panel[..., 2] + 60)   # warm heat colour
        self.assertGreater(int(bright.sum()), 100)

    def test_identical_images_still_produce_all_pictures(self):
        base = text_like(100, 80)
        r = compare(base, base.copy())
        for key in ("side", "diff", "grid", "json"):
            self.assertTrue(Path(r["files"][key]).stat().st_size > 0)

    def test_tiny_images_are_enlarged_pixel_exact_in_the_side_picture(self):
        a = np.zeros((16, 16, 3), np.uint8)
        a[:, :, 0] = np.arange(16)[None, :] * 10
        b = a.copy()
        b[4:8, 4:8] = 255
        r = compare(a, b)
        side = read_rgb(r["files"]["side"])
        k, margin, header = 16, 10, 32                               # enlargement capped at 16x
        self.assertEqual(side.shape[1], 2 * margin + 3 * 16 * k + 2 * 14)
        panel = side[margin + header:margin + header + 16 * k, margin:margin + 16 * k]
        np.testing.assert_array_equal(panel, np.repeat(np.repeat(a, k, 0), k, 1))   # nearest-neighbour

    def test_zoom_is_nearest_neighbour_and_hatches_outside(self):
        rng = np.random.default_rng(2)
        ref = rng.integers(0, 256, (50, 60, 3), dtype=np.uint8)
        test = rng.integers(0, 256, (30, 40, 3), dtype=np.uint8)          # smaller than the region
        x, y, w, h, s = 20, 10, 30, 25, 3
        sheet, layout = diff.render_zoom(ref, test, (x, y, w, h), s, ("r.png", "t.png"),
                                         [(60, 50), (40, 30)])
        arr = np.asarray(sheet.convert("RGB"))
        (rx, ry), (tx, ty) = layout
        got_ref = arr[ry:ry + h * s, rx:rx + w * s]
        want_ref = np.repeat(np.repeat(ref[y:y + h, x:x + w], s, 0), s, 1)
        np.testing.assert_array_equal(got_ref, want_ref)
        got_test = arr[ty:ty + h * s, tx:tx + w * s]
        inside_h, inside_w = 30 - y, 40 - x                                 # part of TEST that exists
        want_inside = np.repeat(np.repeat(test[y:30, x:40], s, 0), s, 1)
        np.testing.assert_array_equal(got_test[:inside_h * s, :inside_w * s], want_inside)
        outside = got_test[inside_h * s:, :]
        self.assertTrue(set(np.unique(outside)).issubset({58, 88}))          # hatch, nothing else

    def test_zoom_cli_and_auto_scale(self):
        d = fresh_dir("zoomcli")
        a, b = save(text_like(200, 300), d / "a.png"), save(text_like(200, 300, seed=2), d / "b.png")
        p = run_cli("tools/qa/diff.py", "zoom", a, b, "--crop", "10,20,40,30", "--out", d / "z.jpg")
        self.assertEqual(p.returncode, 0, p.stderr)
        self.assertIn("zoom:", p.stdout)
        self.assertTrue((d / "z.jpg").is_file())
        p = run_cli("tools/qa/diff.py", "zoom", a, b, "--crop", "500,500,10,10", "--out", d / "z2.png")
        self.assertEqual(p.returncode, 1)
        self.assertEqual(len(p.stderr.strip().splitlines()), 1)
        p = run_cli("tools/qa/diff.py", "zoom", a, b, "--crop", "0,0,10,10", "--scale", 4,
                    "--fit", "resize", "--out", d / "z3.png")
        self.assertEqual(p.returncode, 0, p.stderr)


# ----------------------------------------------------------------------------- command line

class CliTest(unittest.TestCase):
    def test_compare_cli_end_to_end(self):
        d = fresh_dir("cli")
        base = text_like(360, 640)
        ref, test = save(base, d / "ref.png"), save(shifted(base, 2), d / "home.png")
        p = run_cli("tools/qa/diff.py", "compare", ref, test, "--out", d / "out", "--grid", "12x20")
        self.assertEqual(p.returncode, 0, p.stderr)
        first = p.stdout.splitlines()[0]
        self.assertRegex(first, r"^home: MAE [\d.]+, [\d.]+% over tolerance, SSIM [\d.]+, worst cell \(\d+,\d+\)$")
        data = strict_json((d / "out" / "home.json").read_text(encoding="utf-8"))
        for key in ("ref_size", "test_size", "size_mismatch", "mae", "pct_pixels_over_tolerance",
                    "ssim", "worst_cells"):
            self.assertIn(key, data)
        self.assertEqual(data["ref_size"], [360, 640])
        self.assertIsInstance(data["size_mismatch"], bool)
        self.assertLessEqual(len(data["worst_cells"]), 10)
        for cell in data["worst_cells"]:
            self.assertEqual(set(cell), {"col", "row", "x", "y", "w", "h", "mae"})
            self.assertLess(cell["col"], 12)
            self.assertLess(cell["row"], 20)
        for suffix in ("-side.png", "-diff.png", "-grid.png"):
            self.assertTrue((d / "out" / ("home" + suffix)).is_file(), suffix)
        # the same call again gives byte-identical numbers
        p2 = run_cli("tools/qa/diff.py", "compare", ref, test, "--out", d / "out", "--grid", "12x20")
        self.assertEqual(p.stdout, p2.stdout)

    def test_compare_cli_name_and_default_name(self):
        d = fresh_dir("name")
        a = save(text_like(80, 60), d / "a.png")
        b = save(text_like(80, 60, seed=3), d / "Screen 7.png")
        p = run_cli("tools/qa/diff.py", "compare", a, b, "--out", d / "o")
        self.assertEqual(p.returncode, 0, p.stderr)
        self.assertTrue((d / "o" / "Screen 7.json").is_file())
        p = run_cli("tools/qa/diff.py", "compare", a, b, "--out", d / "o", "--name", "../evil:name")
        self.assertEqual(p.returncode, 0, p.stderr)
        self.assertEqual(sorted(x.name for x in d.iterdir()), ["Screen 7.png", "a.png", "o"])   # nothing escaped
        self.assertTrue((d / "o" / "_evil_name.json").is_file())
        p = run_cli("tools/qa/diff.py", "compare", a, b, "--out", d / "o", "--name", "...")
        self.assertEqual(p.returncode, 1)
        self.assertEqual(len(p.stderr.strip().splitlines()), 1)

    def test_errors_are_one_line_without_traceback(self):
        d = fresh_dir("err")
        good = save(text_like(80, 60), d / "good.png")
        (d / "text.png").write_text("not a picture", encoding="utf-8")
        raw = good.read_bytes()
        (d / "cut.png").write_bytes(raw[: len(raw) * 2 // 3])
        folder = d / "folder.png"
        folder.mkdir()
        file_as_out = d / "iamafile"
        file_as_out.write_text("x", encoding="utf-8")
        cases = [
            ("missing file", ["compare", d / "nope.png", good, "--out", d / "o"], 1),
            ("missing test", ["compare", good, d / "nope.png", "--out", d / "o"], 1),
            ("text named png", ["compare", good, d / "text.png", "--out", d / "o"], 1),
            ("truncated png", ["compare", d / "cut.png", good, "--out", d / "o"], 1),
            ("folder as file", ["compare", good, folder, "--out", d / "o"], 1),
            ("out is a file", ["compare", good, good, "--out", file_as_out], 1),
            ("zoom missing", ["zoom", good, d / "nope.png", "--crop", "0,0,5,5", "--out", d / "z.png"], 1),
            ("zoom bad out", ["zoom", good, good, "--crop", "0,0,5,5", "--out", d / "z.txt"], 1),
            ("zoom too big", ["zoom", good, good, "--crop", "0,0,80,80", "--scale", "64", "--out", d / "z.png"], 1),
            ("contact missing dir", ["contact", d / "no_such_dir", "--out", d / "c.png"], 1),
            ("contact file as dir", ["contact", good, "--out", d / "c.png"], 1),
            ("contact empty dir", ["contact", d / "empty", "--out", d / "c.png"], 1),
            ("bad grid", ["compare", good, good, "--out", d / "o", "--grid", "banana"], 2),
            ("bad crop", ["compare", good, good, "--out", d / "o", "--crop", "1,2,3"], 2),
            ("bad tolerance", ["compare", good, good, "--out", d / "o", "--tolerance", "999"], 2),
            ("bad fit", ["compare", good, good, "--out", d / "o", "--fit", "stretch"], 2),
            ("no command", [], 2),
        ]
        (d / "empty").mkdir()
        for label, args, code in cases:
            p = run_cli("tools/qa/diff.py", *args)
            text = p.stdout + p.stderr
            self.assertEqual(p.returncode, code, "%s: %r" % (label, text))
            self.assertNotIn("Traceback", text, label)
            lines = [ln for ln in p.stderr.splitlines() if ln.strip()]
            self.assertEqual(len(lines), 1, "%s: %r" % (label, p.stderr))
            self.assertTrue(lines[0].startswith("diff.py: error:"), "%s: %r" % (label, lines[0]))
        self.assertFalse((d / "o").exists() and any((d / "o").iterdir()))     # failed runs wrote nothing

    def test_isolated_mode_and_help(self):
        p = run_cli("tools/qa/diff.py", "--help")
        self.assertEqual(p.returncode, 0)
        for word in ("compare", "zoom", "contact"):
            self.assertIn(word, p.stdout)
        for sub in ("compare", "zoom", "contact"):
            self.assertEqual(run_cli("tools/qa/diff.py", sub, "--help").returncode, 0)
        self.assertEqual(run_cli(DIFF_PY, "--help", cwd=WORK).returncode, 0)  # absolute path, other cwd

    def test_nothing_is_left_in_the_source_folder(self):
        self.assertEqual([p.name for p in HERE.iterdir() if p.name == "__pycache__"], [])


class ContactTest(unittest.TestCase):
    def test_contact_sheet(self):
        d = fresh_dir("contact")
        pics = d / "shots"
        pics.mkdir()
        save(text_like(100, 200), pics / "10-late.png")
        save(text_like(100, 200, seed=2), pics / "2-early.png")
        Image.fromarray(np.asarray(text_like(300, 100))).save(pics / "wide.jpg")
        icon = np.zeros((20, 20, 4), np.uint8)
        icon[5:15, 5:15] = (255, 0, 0, 255)
        save(icon, pics / "icon.png")
        long_name = "a" * 80 + ".png"
        save(text_like(50, 50), pics / long_name)
        save(text_like(50, 50), pics / (NON_ASCII_NAME + ".png"))     # non-ASCII name
        (pics / "notes.txt").write_text("not an image", encoding="utf-8")
        (pics / "broken.png").write_bytes(b"\x89PNG\r\n\x1a\nnot really")
        out = pics / "sheet.png"                                      # the sheet lands inside DIR
        p = run_cli("tools/qa/diff.py", "contact", pics, "--out", out, "--cols", 3, "--thumb", 200)
        self.assertEqual(p.returncode, 0, p.stderr)
        listed = [ln.split(None, 1)[1] for ln in p.stdout.splitlines() if re.match(r"^  \d\d ", ln)]
        self.assertEqual(len(listed), 7)       # 10-late, 2-early, wide, icon, long name, non-ASCII, broken
        self.assertLess(listed.index("2-early.png"), listed.index("10-late.png"))      # natural order
        self.assertNotIn("notes.txt", listed)
        self.assertIn("broken.png", listed)
        self.assertIn("warning: broken.png", p.stdout)
        self.assertTrue(any(NON_ASCII_NAME in name for name in listed))   # real name kept
        with Image.open(out) as sheet:
            self.assertEqual(sheet.size[0], 12 + 3 * (200 + 12))
            self.assertGreater(sheet.size[1], 3 * 100)
        again = run_cli("tools/qa/diff.py", "contact", pics, "--out", out, "--cols", 3, "--thumb", 200)
        self.assertEqual(again.returncode, 0, again.stderr)
        again_listed = [ln.split(None, 1)[1] for ln in again.stdout.splitlines() if re.match(r"^  \d\d ", ln)]
        self.assertEqual(again_listed, listed)                                          # own output skipped
        self.assertNotIn("sheet.png", again_listed)

    def test_thumbnail_rules(self):
        d = fresh_dir("thumbs")
        save(np.zeros((5000, 400, 3), np.uint8), d / "tall.png")
        img, size = diff._make_thumb(d / "tall.png", 200)
        self.assertEqual(size, (400, 5000))
        self.assertLessEqual(img.size[1], 400)                                         # at most 2x the width
        self.assertLessEqual(img.size[0], 200)
        save(np.zeros((10, 10, 3), np.uint8), d / "tiny.png")
        img, _ = diff._make_thumb(d / "tiny.png", 200)
        self.assertEqual(img.size, (40, 40))                                            # enlarged 4x, crisp


# ----------------------------------------------------------------------------- speed on big images

class SpeedTest(unittest.TestCase):
    @unittest.skipIf(os.environ.get("QA_SKIP_PERF") == "1", "QA_SKIP_PERF=1")
    def test_6000x4000_compare_runs_and_reports_its_time(self):
        d = fresh_dir("big")
        tile = np.asarray(text_like(600, 400, seed=8))
        ref = np.tile(tile, (10, 10, 1))                                  # 4000 x 6000
        test = np.roll(ref, 2, axis=1).copy()
        test[1000:1400, 2000:3000] = 30
        rgba = np.concatenate([ref, np.full(ref.shape[:2] + (1,), 255, np.uint8)], axis=2)
        rgba[:200, :300, 3] = 0                                              # a transparent corner
        ref_p = save(rgba, d / "ref.png")
        test_p = save(test, d / "test.png")
        t0 = time.perf_counter()
        p = run_cli("tools/qa/diff.py", "compare", ref_p, test_p, "--out", d / "out")
        took = time.perf_counter() - t0
        self.assertEqual(p.returncode, 0, p.stderr)
        data = strict_json((d / "out" / "test.json").read_text(encoding="utf-8"))
        self.assertEqual(data["ref_size"], [6000, 4000])
        self.assertGreater(data["mae"], 0)
        self.assertTrue((d / "out" / "test-diff.png").stat().st_size > 0)
        print("\n[speed] compare of two 6000x4000 PNGs incl. writing 4 files: %.1f s" % took)
        t0 = time.perf_counter()
        p = run_cli("tools/qa/diff.py", "zoom", ref_p, test_p, "--crop", "1900,950,200,150", "--out", d / "z.png")
        self.assertEqual(p.returncode, 0, p.stderr)
        print("[speed] zoom on the same pair: %.1f s" % (time.perf_counter() - t0))


if __name__ == "__main__":
    unittest.main(verbosity=2)
