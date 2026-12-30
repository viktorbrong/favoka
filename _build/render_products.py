# -*- coding: utf-8 -*-
"""Render product images for the Favoka mosaic-mold catalog.

Mold construction (no cells / no grid inside):
  * bottom backing  — full silhouette, plywood ~4 mm
  * top part        — outer rim (obdok) ~4 mm plywood glued on top
  * total thickness — about 7 mm (±)

4 images per product (800x800 webp):
  mosaic.webp  - hero: rim + continuous crushed-stone mosaic inside, walnut table
  empty.webp   - empty tray: rim + recessed plywood base, no partitions
  size.webp    - dimension drawing: W/H in mm, "Общая толщина ≈ 7 мм"
  back.webp    - back view: solid 4 mm plywood base
"""
import os, sys, json, math, hashlib, traceback, time
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from shapely.geometry import Polygon, Point, MultiPolygon
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data")
SITE = os.path.dirname(HERE) if os.path.basename(HERE) == "_build" else os.path.join(os.path.dirname(HERE), "site")
OUTDIR = os.path.join(SITE, "images", "products")
os.makedirs(OUTDIR, exist_ok=True)

S = 1200  # working canvas
FINAL = 800

def _font(*names):
    for n in names:
        p = n if os.path.isabs(n) else os.path.join(r"C:\Windows\Fonts", n)
        if os.path.exists(p):
            return p
    return "DejaVuSans.ttf"

FONT_BOLD = _font("segoeuib.ttf", "arialbd.ttf")
FONT_SEMI = _font("seguisb.ttf", "segoeuib.ttf", "arialbd.ttf")
FONT_REG = _font("segoeui.ttf", "arial.ttf")

def fnt(path, size):
    return ImageFont.truetype(path, size)

def seed_of(s):
    return int(hashlib.md5(s.encode("utf-8")).hexdigest()[:8], 16)

def clamp(v, a, b):
    return max(a, min(b, v))

# ------------------------------------------------------------------ textures
def wood_bg(S, seed, dark=True):
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    nb = 5
    bh = S / nb
    board = np.minimum((yy / bh).astype(np.int32), nb - 1)
    tint = rng.uniform(-0.05, 0.05, nb)[board].astype(np.float32)
    warp = cv2.GaussianBlur(rng.standard_normal((S, S)).astype(np.float32), (0, 0), sigmaX=70, sigmaY=2.2)
    warp /= (warp.std() + 1e-6)
    fine = cv2.GaussianBlur(rng.standard_normal((S, S)).astype(np.float32), (0, 0), sigmaX=22, sigmaY=1.4)
    fine /= (fine.std() + 1e-6)
    ring = np.sin((yy / S * 46.0) + warp * 2.4 + board * 2.1)
    grain = 0.66 * warp + 0.14 * fine + 0.20 * ring + tint * 1.8
    if dark:
        lo = np.array([58, 35, 19], np.float32)
        hi = np.array([150, 100, 58], np.float32)
    else:
        lo = np.array([170, 142, 106], np.float32)
        hi = np.array([228, 205, 172], np.float32)
    lum = np.clip(0.50 + 0.30 * grain, 0, 1)[..., None]
    col = lo[None, None, :] * (1 - lum) + hi[None, None, :] * lum
    seam = np.zeros((S, S), np.float32)
    for k in range(1, nb):
        y0 = int(k * bh)
        seam[max(0, y0 - 2):y0 + 2, :] = 1.0
    seam = cv2.GaussianBlur(seam, (0, 0), 1.6)
    col *= (1 - 0.42 * seam[..., None])
    hl = np.zeros((S, S), np.float32)
    for k in range(1, nb):
        y0 = int(k * bh) + 4
        hl[y0:y0 + 2, :] = 1.0
    hl = cv2.GaussianBlur(hl, (0, 0), 2.0)
    col += hl[..., None] * (22 if dark else 12)
    gx = xx / S; gy = yy / S
    light = 1.10 - 0.26 * gx - 0.20 * gy
    rad = ((gx - 0.5) ** 2 + (gy - 0.5) ** 2) / 0.5
    light *= (1 - 0.30 * rad)
    col *= light[..., None]
    return np.clip(col, 0, 255).astype(np.float32)

def plywood_tex(S, seed, base=(236, 211, 173), amp=0.075, vertical=False):
    rng = np.random.default_rng(seed)
    n = rng.standard_normal((S, S)).astype(np.float32)
    n = cv2.GaussianBlur(n, (0, 0), sigmaX=2.2 if vertical else 24.0, sigmaY=24.0 if vertical else 2.2)
    n /= (n.std() + 1e-6)
    fine = rng.standard_normal((S, S)).astype(np.float32)
    fine = cv2.GaussianBlur(fine, (0, 0), sigmaX=0.9, sigmaY=4.0)
    fine /= (fine.std() + 1e-6)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    wave = np.sin((xx if vertical else yy) / S * 38.0 + n * 1.7)
    v = 1.0 + amp * (0.62 * n + 0.20 * fine + 0.18 * wave)
    col = np.array(base, np.float32)[None, None, :] * v[..., None]
    col[..., 0] += 3.0 * n
    col[..., 2] -= 2.5 * n
    return np.clip(col, 0, 255).astype(np.float32)

def stone_textures(S, seed):
    rng = np.random.default_rng(seed)
    n1 = rng.standard_normal((S, S)).astype(np.float32)
    n1 = cv2.GaussianBlur(n1, (0, 0), 1.3); n1 /= (n1.std() + 1e-6)
    n2 = rng.standard_normal((S, S)).astype(np.float32)
    n2 = cv2.GaussianBlur(n2, (0, 0), 4.5); n2 /= (n2.std() + 1e-6)
    n3 = rng.standard_normal((S, S)).astype(np.float32)
    n3 = cv2.GaussianBlur(n3, (0, 0), 0.6); n3 /= (n3.std() + 1e-6)
    tex = 0.46 * n1 + 0.36 * n2 + 0.18 * n3
    glint = np.clip((tex - 0.95) * 2.4, 0, 1)
    return tex.astype(np.float32), glint.astype(np.float32)

def mosaic_field(S, seed, inner_px, chip_px):
    """Continuous crushed-stone surface: many small coloured chips of the SAME
    physical size (chip_px is computed from mm * page scale) filling the cavity.
    No grout walls / no grid."""
    rng = np.random.default_rng(seed)
    poly = np.asarray(inner_px, dtype=np.float32)
    contour = poly.reshape(-1, 1, 2)
    xs, ys = poly[:, 0], poly[:, 1]
    x0, x1 = float(xs.min()), float(xs.max()); y0, y1 = float(ys.min()), float(ys.max())
    # points along the boundary so edge chips are not bigger than inner ones
    boundary = []
    P = np.vstack([poly, poly[:1]])
    step = max(8.0, chip_px * 0.62)
    for i in range(len(P) - 1):
        a = P[i]; b = P[i + 1]
        L = float(np.hypot(*(b - a)))
        n = max(1, int(round(L / step)))
        for k in range(n):
            boundary.append(a + (b - a) * (k / n))
    boundary = np.array(boundary, dtype=np.float64)
    # interior centres ~ Poisson-disc with spacing 0.8 * chip size
    dmin = chip_px * 0.80
    area_px = cv2.contourArea(contour)
    target = int(clamp(area_px / (chip_px * chip_px * 0.80), 3, 1400))
    acc = []
    tries = 0
    while len(acc) < target and tries < target * 700:
        tries += 1
        x = rng.uniform(x0, x1); y = rng.uniform(y0, y1)
        if cv2.pointPolygonTest(contour, (float(x), float(y)), False) < 0:
            continue
        if acc:
            A = np.array(acc)
            if np.min((A[:, 0] - x) ** 2 + (A[:, 1] - y) ** 2) < dmin * dmin:
                continue
        acc.append((x, y))
    pts = np.vstack([np.array(acc, dtype=np.float64), boundary]) if acc else boundary
    n = len(pts)
    cols = list(PALETTE); rng.shuffle(cols)
    colors = np.array([cols[i % len(cols)] for i in range(n)], dtype=np.float32)
    colors *= rng.uniform(0.90, 1.08, size=(n, 1)).astype(np.float32)
    g = 220
    gy, gx = np.mgrid[0:g, 0:g].astype(np.float32)
    coords = np.column_stack([gx.ravel() * (S / g), gy.ravel() * (S / g)])
    tree = cKDTree(pts)
    _, idx = tree.query(coords)
    idx = idx.reshape(g, g)
    colmap = colors[idx]
    big = cv2.resize(colmap, (S, S), interpolation=cv2.INTER_LINEAR)
    big_near = cv2.resize(colmap, (S, S), interpolation=cv2.INTER_NEAREST)
    big = 0.5 * big + 0.5 * big_near
    tex, glint = stone_textures(S, seed + 7)
    src = big * (1.0 + 0.20 * tex[..., None] + 0.05 * glint[..., None]) + glint[..., None] * 24.0
    return np.clip(src, 0, 255).astype(np.float32)

PALETTE = [
    (214, 54, 62), (232, 92, 44), (243, 150, 42), (247, 194, 58), (245, 222, 90),
    (150, 196, 72), (74, 168, 84), (34, 156, 128), (24, 170, 196), (38, 128, 206),
    (44, 82, 178), (76, 106, 206), (128, 86, 190), (186, 78, 174), (228, 84, 136),
    (0, 156, 172), (16, 140, 96), (206, 60, 40), (240, 122, 34), (88, 160, 220),
]

# ------------------------------------------------------------------ masks & compositing
def poly_mask(pts_px, S=S):
    m = np.zeros((S, S), np.uint8)
    arr = np.round(np.asarray(pts_px, dtype=np.float64) * 16).astype(np.int32)
    cv2.fillPoly(m, [arr], 255, lineType=cv2.LINE_AA, shift=4)
    return m

def comp_color(img, color, mask, alpha=1.0):
    a = (mask.astype(np.float32) * (alpha / 255.0))
    if a.ndim == 2: a = a[..., None]
    return img * (1 - a) + np.asarray(color, np.float32)[None, None, :] * a

def comp_img(img, src, mask, alpha=1.0):
    a = (mask.astype(np.float32) * (alpha / 255.0))
    if a.ndim == 2: a = a[..., None]
    return img * (1 - a) + src * a

def add_shadow(img, mask, dx, dy, blur, strength, color=(16, 9, 4)):
    M = np.float32([[1, 0, dx], [0, 1, dy]])
    sh = cv2.warpAffine(mask.astype(np.float32), M, (mask.shape[1], mask.shape[0]), flags=cv2.INTER_LINEAR, borderValue=0)
    sh = cv2.GaussianBlur(sh, (0, 0), blur) / 255.0
    a = np.clip(sh * strength, 0, 1)[..., None]
    return img * (1 - a) + np.asarray(color, np.float32)[None, None, :] * a

def shifted_union(mask, dy0, dy1, dx=0):
    out = np.zeros_like(mask)
    for k in range(dy0, dy1 + 1):
        M = np.float32([[1, 0, dx], [0, 1, k]])
        sh = cv2.warpAffine(mask, M, (mask.shape[1], mask.shape[0]), flags=cv2.INTER_NEAREST, borderValue=0)
        out = np.maximum(out, sh)
    return out

# ------------------------------------------------------------------ geometry
def build_geometry(pts_mm, w_mm, h_mm, seed, holes=None, cavs_mm=None):
    """Geometry of the mold.
    Old figures: single contour -> rim = buffer(min(w,h)*5%, 5..10 mm), one big cavity.
    Chess pieces: explicit multi-cavity frame (outer silhouette + inner window contours
    taken from the drawing: rim ~4-6 mm, crossbars between windows)."""
    poly = Polygon(pts_mm).buffer(0)
    if poly.is_empty:
        raise RuntimeError("empty polygon")
    if isinstance(poly, MultiPolygon):
        poly = max(poly.geoms, key=lambda g: g.area)
    poly = poly.simplify(0.12, preserve_topology=True)
    if cavs_mm:
        cavs = []
        for c in cavs_mm:
            pc = Polygon(c).buffer(0)
            if pc.is_empty:
                continue
            if isinstance(pc, MultiPolygon):
                pc = max(pc.geoms, key=lambda g: g.area)
            pc = pc.simplify(0.12, preserve_topology=True)
            cavs.append(pc)
        return {"poly": poly, "inner": None, "cavs": cavs, "rim": 0.0, "holes": holes or []}
    rim = clamp(min(w_mm, h_mm) * 0.050, 5.0, 10.0)
    inner = poly.buffer(-rim, join_style=1, quad_segs=12)
    if inner.is_empty or inner.area < 100:
        rim = max(2.5, rim * 0.5)
        inner = poly.buffer(-rim, join_style=1, quad_segs=12)
    if isinstance(inner, MultiPolygon):
        inner = max(inner.geoms, key=lambda g: g.area)
    return {"poly": poly, "inner": inner, "cavs": [inner], "rim": rim, "holes": holes or []}

def cavs_px_xf(geom, sc, ox, oy):
    return [xf(c, sc, ox, oy) for c in geom["cavs"]]

def cavs_mask_of(cavs_px):
    m = None
    for pts in cavs_px:
        pm = poly_mask(pts)
        m = pm if m is None else np.maximum(m, pm)
    if m is None:
        m = np.zeros((S, S), np.uint8)
    return m

# ------------------------------------------------------------------ holes (отверстия)
def holes_px(holes, sc, ox, oy):
    return [(ox + h["x"] * sc, oy + h["y"] * sc, h["r"] * sc) for h in (holes or [])]

def holes_mask(hp, grow=0.0):
    m = np.zeros((S, S), np.uint8)
    for cx, cy, r in hp:
        cv2.circle(m, (int(round(cx * 16)), int(round(cy * 16))), int(round(max(0.5, r + grow) * 16)), 255, -1, cv2.LINE_AA, shift=4)
    return m

def punch_holes_table(img, bg, hp):
    """Сквозное отверстие: видно фон, внутри — тень от стенки и светлая фаска."""
    if not hp:
        return img
    hole = holes_mask(hp)
    img = comp_img(img, bg * 0.80, hole, 1.0)
    dist = cv2.distanceTransform(hole, cv2.DIST_L2, 5)
    rmin = min(r for _, _, r in hp)
    wsh = max(3.0, min(7.0, rmin * 0.55))
    edge = np.clip(1.0 - dist / wsh, 0, 1) ** 1.3
    img *= (1.0 - 0.60 * edge[..., None] * (hole > 0)[..., None])
    ring = np.zeros((S, S), np.uint8)
    for cx, cy, r in hp:
        cv2.circle(ring, (int(round(cx * 16)), int(round(cy * 16))), int(round((r + 1.2) * 16)), 255, 2, cv2.LINE_AA, shift=4)
    rf = cv2.GaussianBlur(ring.astype(np.float32) / 255.0, (0, 0), 0.9)
    img += rf[..., None] * 22.0
    return img

def xf(geom, scale, ox, oy):
    def tr(coords):
        return [(ox + x * scale, oy + y * scale) for x, y in coords]
    return np.array(tr(geom.exterior.coords), dtype=np.float64)

def make_transform(poly, S, box_w, box_h, cx, cy):
    minx, miny, maxx, maxy = poly.bounds
    w = maxx - minx; h = maxy - miny
    sc = min(box_w / w, box_h / h)
    ox = cx * S - (minx + w / 2) * sc
    oy = cy * S - (miny + h / 2) * sc
    return sc, ox, oy

# ------------------------------------------------------------------ product views
def draw_two_layer_side(img, outer_mask, top_col=(182, 138, 90), bot_col=(126, 86, 50)):
    """Visible glued edge: top rim layer (~4 mm) + bottom backing (~4 mm)."""
    bot = shifted_union(outer_mask, 9, 19)
    img = comp_color(img, bot_col, bot, 0.97)
    top = shifted_union(outer_mask, 1, 9)
    img = comp_color(img, top_col, top, 0.97)
    return img

def render_mold_on_table(geom, seed, mode, bg, w_mm, h_mm):
    """mode: 'mosaic' or 'empty'. No cells / no partitions inside cavities."""
    sc, ox, oy = make_transform(geom["poly"], S, S * 0.66, S * 0.66, 0.50, 0.495)
    outer_px = xf(geom["poly"], sc, ox, oy)
    cavs_px = cavs_px_xf(geom, sc, ox, oy)
    outer_mask = poly_mask(outer_px)
    cav_masks = [poly_mask(cp) for cp in cavs_px]
    inner_mask = cavs_mask_of(cavs_px)

    img = bg.copy()
    # shadows
    img = add_shadow(img, outer_mask, 10, 28, 34, 0.50, (14, 8, 3))
    img = add_shadow(img, outer_mask, 0, 9, 10, 0.55, (14, 8, 3))

    # glued two-layer edge
    img = draw_two_layer_side(img, outer_mask)

    # top plywood layer (rim + everything outside cavities)
    wood = plywood_tex(S, seed + 11, base=(238, 213, 176), amp=0.085)
    img = comp_img(img, wood, outer_mask, 1.0)

    # cavity content
    if mode == "mosaic":
        # chips of the same physical size (~11.5 mm) for every cavity / figure
        chip_px = 11.5 * sc
        for k, (cp, cm) in enumerate(zip(cavs_px, cav_masks)):
            field = mosaic_field(S, seed + 23 + k * 13, cp, chip_px)
            img = comp_img(img, field, cm, 1.0)
    else:
        base_wood = plywood_tex(S, seed + 31, base=(226, 197, 156), amp=0.085, vertical=True)
        img = comp_img(img, base_wood, inner_mask, 1.0)

    # depth shadow inside cavity along the rim (rim is 4 mm higher than base)
    dist = cv2.distanceTransform(inner_mask, cv2.DIST_L2, 5)
    px_per_mm = sc
    shadow_w = max(6.0, 3.2 * px_per_mm)
    edge = np.clip(1.0 - dist / shadow_w, 0, 1) ** 1.5
    inside = inner_mask > 0
    k = 0.46 if mode == "mosaic" else 0.52
    img *= (1.0 - k * edge[..., None] * inside[..., None])

    # thin engraved / bevel line at rim inner boundary
    tmp = np.zeros((S, S), np.uint8)
    for cp in cavs_px:
        cv2.polylines(tmp, [np.round(cp * 16).astype(np.int32)], True, 255, 2, cv2.LINE_AA, shift=4)
    tf = cv2.GaussianBlur(tmp.astype(np.float32) / 255.0, (0, 0), 0.8)
    img *= (1.0 - 0.30 * tf[..., None])

    # rim outer edge highlight
    outer_line = np.zeros((S, S), np.uint8)
    cv2.polylines(outer_line, [np.round(outer_px * 16).astype(np.int32)], True, 255, 3, cv2.LINE_AA, shift=4)
    olf = cv2.GaussianBlur(outer_line.astype(np.float32) / 255.0, (0, 0), 1.0)
    img += olf[..., None] * 28.0

    # warm vignette
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    rad = ((xx / S - 0.5) ** 2 + (yy / S - 0.5) ** 2) / 0.5
    img *= (1 - 0.16 * rad[..., None])
    # through-holes (e.g. in the top ball of the fairy-tale house)
    hp = holes_px(geom.get("holes"), sc, ox, oy)
    img = punch_holes_table(img, bg, hp)
    return np.clip(img, 0, 255).astype(np.uint8)

def render_size(geom, item, seed):
    img = np.zeros((S, S, 3), np.float32)
    rng = np.random.default_rng(seed + 5)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    base = np.array([247, 241, 231], np.float32)
    n = rng.standard_normal((S, S)).astype(np.float32)
    n = cv2.GaussianBlur(n, (0, 0), 1.0)
    img[:] = base[None, None, :] + n[..., None] * 4.0
    img *= (1.04 - 0.10 * (xx / S) - 0.08 * (yy / S))[..., None]

    sc, ox, oy = make_transform(geom["poly"], S, S * 0.50, S * 0.55, 0.415, 0.485)
    outer_px = xf(geom["poly"], sc, ox, oy)
    cavs_px = cavs_px_xf(geom, sc, ox, oy)
    outer_mask = poly_mask(outer_px)
    inner_mask = cavs_mask_of(cavs_px)

    img = add_shadow(img, outer_mask, 4, 10, 16, 0.22, (90, 70, 45))

    # rim = plywood, cavity = light recessed base
    wood = plywood_tex(S, seed + 41, base=(239, 216, 181), amp=0.07)
    img = comp_img(img, wood, outer_mask, 1.0)
    img = comp_color(img, (247, 236, 217), inner_mask, 1.0)

    # inner shadow of the cavity
    dist = cv2.distanceTransform(inner_mask, cv2.DIST_L2, 5)
    es = np.clip(1 - dist / 12.0, 0, 1)
    img *= (1 - 0.20 * (es * (inner_mask > 0))[..., None])

    # outlines: outer cut + inner cavity boundaries (no grid)
    line_outer = np.zeros((S, S), np.uint8)
    cv2.polylines(line_outer, [np.round(outer_px * 16).astype(np.int32)], True, 255, 4, cv2.LINE_AA, shift=4)
    line_inner = np.zeros((S, S), np.uint8)
    for cp in cavs_px:
        cv2.polylines(line_inner, [np.round(cp * 16).astype(np.int32)], True, 255, 2, cv2.LINE_AA, shift=4)
    fo = cv2.GaussianBlur(line_outer.astype(np.float32) / 255.0, (0, 0), 0.5)
    fi = cv2.GaussianBlur(line_inner.astype(np.float32) / 255.0, (0, 0), 0.5)
    ink_col = np.array([104, 74, 46], np.float32)
    img = img * (1 - 0.86 * fo[..., None]) + ink_col[None, None, :] * (0.86 * fo[..., None])
    img = img * (1 - 0.55 * fi[..., None]) + ink_col[None, None, :] * (0.55 * fi[..., None])

    # through-holes on the drawing: paper colour inside + dark rim
    hp = holes_px(geom.get("holes"), sc, ox, oy)
    if hp:
        hm = holes_mask(hp)
        img = comp_color(img, (247, 241, 231), hm, 1.0)
        dist_h = cv2.distanceTransform(hm, cv2.DIST_L2, 5)
        eh = np.clip(1.0 - dist_h / 7.0, 0, 1) ** 1.4
        img *= (1 - 0.28 * eh[..., None] * (hm > 0)[..., None])
        lh = np.zeros((S, S), np.uint8)
        for cx, cy, r in hp:
            cv2.circle(lh, (int(round(cx * 16)), int(round(cy * 16))), int(round(r * 16)), 255, 3, cv2.LINE_AA, shift=4)
        flh = cv2.GaussianBlur(lh.astype(np.float32) / 255.0, (0, 0), 0.5)
        img = img * (1 - 0.85 * flh[..., None]) + ink_col[None, None, :] * (0.85 * flh[..., None])

    # ---------------- annotations (PIL)
    pil = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(pil)
    ink = (74, 55, 38)
    minx, miny, maxx, maxy = outer_px[:, 0].min(), outer_px[:, 1].min(), outer_px[:, 0].max(), outer_px[:, 1].max()

    def arrow_head(d, tip, direction, size=17, color=ink):
        x, y = tip; dx, dy = direction
        px, py = -dy, dx
        bx, by = x - dx * size, y - dy * size
        p1 = (bx + px * size * 0.45, by + py * size * 0.45)
        p2 = (bx - px * size * 0.45, by - py * size * 0.45)
        d.polygon([tip, p1, p2], fill=color)

    # vertical dimension
    xdim = maxx + 86
    y_top, y_bot = miny, maxy
    d.line([(maxx + 26, y_top), (xdim + 22, y_top)], fill=ink, width=3)
    d.line([(maxx + 26, y_bot), (xdim + 22, y_bot)], fill=ink, width=3)
    label = f'{item["h"]}'
    f_big = fnt(FONT_BOLD, 62); f_unit = fnt(FONT_SEMI, 40)
    tb = d.textbbox((0, 0), label, font=f_big); th = tb[3] - tb[1]
    cy = (y_top + y_bot) / 2
    gap = th / 2 + 34
    d.line([(xdim, y_top + 12), (xdim, cy - gap - 14)], fill=ink, width=4)
    d.line([(xdim, cy + gap + 14), (xdim, y_bot - 12)], fill=ink, width=4)
    arrow_head(d, (xdim, y_top + 2), (0, -1), 20)
    arrow_head(d, (xdim, y_bot - 2), (0, 1), 20)
    d.text((xdim, cy - th / 2 - 8), label, font=f_big, fill=ink, anchor="mm")
    d.text((xdim, cy + th / 2 + 18), "мм", font=f_unit, fill=ink, anchor="mm")

    # horizontal dimension
    ydim = maxy + 64
    d.line([(minx, maxy + 26), (minx, ydim + 22)], fill=ink, width=3)
    d.line([(maxx, maxy + 26), (maxx, ydim + 22)], fill=ink, width=3)
    label = f'{item["w"]} мм'
    fb = fnt(FONT_BOLD, 54)
    tb = d.textbbox((0, 0), label, font=fb); tw = tb[2] - tb[0]
    cx = (minx + maxx) / 2
    d.line([(minx + 12, ydim), (cx - tw / 2 - 22, ydim)], fill=ink, width=4)
    d.line([(cx + tw / 2 + 22, ydim), (maxx - 12, ydim)], fill=ink, width=4)
    arrow_head(d, (minx + 2, ydim), (-1, 0), 20)
    arrow_head(d, (maxx - 2, ydim), (1, 0), 20)
    d.text((cx, ydim), label, font=fb, fill=ink, anchor="mm")

    # badge: overall thickness ~7 mm (backing ~4 + top ~4)
    bx, by = 50, 42
    bw, bh = 505, 186
    sh = Image.new("RGBA", (bw + 40, bh + 40), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    sd.rounded_rectangle((20, 24, bw + 20, bh + 24), radius=30, fill=(80, 55, 30, 70))
    sh = sh.filter(ImageFilter.GaussianBlur(12))
    pil.paste(sh, (bx - 20, by - 20), sh)
    d = ImageDraw.Draw(pil)
    d.rounded_rectangle((bx, by, bx + bw, by + bh), radius=30, fill=(253, 247, 236), outline=(230, 216, 194), width=3)
    d.text((bx + 28, by + 20), "Общая толщина", font=fnt(FONT_SEMI, 34), fill=(110, 90, 68))
    d.text((bx + 28, by + 54), "≈ 7 мм", font=fnt(FONT_BOLD, 62), fill=ink)
    d.text((bx + 28, by + 132), "подложка ≈ 4 мм  +  верхняя часть ≈ 4 мм", font=fnt(FONT_SEMI, 25), fill=(120, 98, 76))

    # round inset: two glued plywood layers edge (4 + 4 -> ~7 mm)
    cx0, cy0, r0 = 146, S - 128, 86
    sh = Image.new("RGBA", (2 * r0 + 80, 2 * r0 + 80), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    sd.ellipse((40, 48, 40 + 2 * r0, 48 + 2 * r0), fill=(70, 45, 20, 80))
    sh = sh.filter(ImageFilter.GaussianBlur(14))
    pil.paste(sh, (cx0 - r0 - 40, cy0 - r0 - 40), sh)
    d = ImageDraw.Draw(pil)
    circ = Image.new("RGB", (2 * r0, 2 * r0), (204, 168, 120))
    cd = ImageDraw.Draw(circ)
    # bottom layer (darker, lower half) + top layer (lighter, upper half)
    cd.rectangle((0, r0, 2 * r0, 2 * r0), fill=(182, 143, 96))
    for k in range(0, 6):
        yy0 = int(r0 * 1.05 + k * 15)
        pts = [(x, yy0 + int(5 * math.sin(x / 30.0 + k * 1.4))) for x in range(0, 2 * r0 + 1, 8)]
        cd.line(pts, fill=(132 + (k % 3) * 10, 94 + (k % 3) * 8, 56 + (k % 3) * 5), width=5)
    cd.rectangle((0, 0, 2 * r0, int(r0 * 0.62)), fill=(240, 214, 176))
    for k in range(0, 2):
        yy0 = int(r0 * 0.22 + k * 15)
        pts = [(x, yy0 + int(4 * math.sin(x / 26.0 + k * 1.7))) for x in range(0, 2 * r0 + 1, 8)]
        cd.line(pts, fill=(214 + k * 6, 182 + k * 6, 140 + k * 6), width=5)
    # glue seam between layers
    cd.line([(0, int(r0 * 0.62)), (2 * r0, int(r0 * 0.60))], fill=(108, 74, 42), width=6)
    cd.line([(0, int(r0 * 0.655)), (2 * r0, int(r0 * 0.635))], fill=(255, 238, 208), width=3)
    mask = Image.new("L", (2 * r0, 2 * r0), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, 2 * r0 - 1, 2 * r0 - 1), fill=255)
    pil.paste(circ, (cx0 - r0, cy0 - r0), mask)
    d = ImageDraw.Draw(pil)
    d.ellipse((cx0 - r0, cy0 - r0, cx0 + r0, cy0 + r0), outline=(253, 247, 236), width=10)
    d.ellipse((cx0 - r0 - 2, cy0 - r0 - 2, cx0 + r0 + 2, cy0 + r0 + 2), outline=(190, 168, 140), width=3)
    tgt = (minx + 30, maxy - 24)
    ang = math.atan2(cy0 - tgt[1], cx0 - tgt[0])
    p1 = (cx0 - math.cos(ang) * r0, cy0 - math.sin(ang) * r0)
    d.line([tgt, p1], fill=ink, width=3)
    d.ellipse((tgt[0] - 7, tgt[1] - 7, tgt[0] + 7, tgt[1] + 7), fill=ink)

    # article number pill in the top-right corner
    sku = item.get("sku", "")
    if sku:
        f_sku = fnt(FONT_SEMI, 31)
        txt = "Арт. " + sku
        tw = d.textlength(txt, font=f_sku)
        px1 = S - 46; px0 = px1 - tw - 40; py0 = 46; py1 = py0 + 58
        d.rounded_rectangle((px0, py0, px1, py1), radius=29, fill=(253, 247, 236), outline=(214, 196, 170), width=3)
        d.text(((px0 + px1) / 2, (py0 + py1) / 2 - 1), txt, font=f_sku, fill=ink, anchor="mm")
    return np.asarray(pil, dtype=np.uint8)

def render_back(geom, item, seed):
    """Вид сзади: тот же контур, но зеркально отражённый по горизонтали
    (с обратной стороны фигурка выглядит зеркально, а не так же, как спереди)."""
    bg0 = wood_bg(S, seed + 77, dark=False)
    img = bg0.copy()
    sc, ox, oy = make_transform(geom["poly"], S, S * 0.62, S * 0.62, 0.50, 0.52)
    bminx, bminy, bmaxx, bmaxy = geom["poly"].bounds
    cxp = ox + (bminx + bmaxx) / 2.0 * sc
    def flipx(pts):
        q = np.array(pts, dtype=np.float64, copy=True)
        q[:, 0] = 2.0 * cxp - q[:, 0]
        return q
    outer_px = flipx(xf(geom["poly"], sc, ox, oy))
    outer_mask = poly_mask(outer_px)

    img = add_shadow(img, outer_mask, 8, 24, 28, 0.42, (60, 40, 20))
    img = add_shadow(img, outer_mask, 0, 8, 9, 0.35, (60, 40, 20))
    img = draw_two_layer_side(img, outer_mask, top_col=(186, 146, 98), bot_col=(150, 112, 72))
    wood = plywood_tex(S, seed + 53, base=(238, 213, 175), amp=0.08)
    img = comp_img(img, wood, outer_mask, 1.0)
    # engraved line showing where the back of the rim / crossbars is (decorative)
    tmp = np.zeros((S, S), np.uint8)
    for rim_px in cavs_px_xf(geom, sc, ox, oy):
        cv2.polylines(tmp, [np.round(flipx(rim_px) * 16).astype(np.int32)], True, 255, 2, cv2.LINE_AA, shift=4)
    tf = cv2.GaussianBlur(tmp.astype(np.float32) / 255.0, (0, 0), 0.8)
    img *= (1.0 - 0.22 * tf[..., None])
    ol = np.zeros((S, S), np.uint8)
    cv2.polylines(ol, [np.round(outer_px * 16).astype(np.int32)], True, 255, 3, cv2.LINE_AA, shift=4)
    olf = cv2.GaussianBlur(ol.astype(np.float32) / 255.0, (0, 0), 1.0)
    img += olf[..., None] * 22.0
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    rad = ((xx / S - 0.5) ** 2 + (yy / S - 0.5) ** 2) / 0.5
    img *= (1 - 0.14 * rad[..., None])
    hp = [(2.0 * cxp - x, y, r) for (x, y, r) in holes_px(geom.get("holes"), sc, ox, oy)]
    img = punch_holes_table(img, bg0, hp)

    pil = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(pil)
    ink = (62, 46, 32)
    bx, by, bw, bh = 54, 50, 478, 150
    sh = Image.new("RGBA", (bw + 40, bh + 40), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    sd.rounded_rectangle((20, 24, bw + 20, bh + 24), radius=30, fill=(70, 45, 20, 60))
    sh = sh.filter(ImageFilter.GaussianBlur(12))
    pil.paste(sh, (bx - 20, by - 20), sh)
    d = ImageDraw.Draw(pil)
    d.rounded_rectangle((bx, by, bx + bw, by + bh), radius=30, fill=(253, 247, 236), outline=(224, 208, 184), width=3)
    d.text((bx + 28, by + 20), "Вид сзади", font=fnt(FONT_BOLD, 44), fill=ink)
    d.text((bx + 28, by + 82), "подложка ≈ 4 мм · общая ≈ 7 мм", font=fnt(FONT_SEMI, 28), fill=(116, 94, 72))
    return np.asarray(pil, dtype=np.uint8)

def save_webp(arr, path, quality=86):
    im = Image.fromarray(arr).resize((FINAL, FINAL), Image.LANCZOS)
    im.save(path, "WEBP", quality=quality, method=4)

def render_item(item, shape):
    slug = item["slug"]
    seed = seed_of(slug)
    geom = build_geometry(shape["pts"], shape["w"], shape["h"], seed, shape.get("holes"), shape.get("cavs"))
    out = os.path.join(OUTDIR, slug)
    os.makedirs(out, exist_ok=True)
    t0 = time.time()
    bg = wood_bg(S, seed + 1, dark=True)
    mosaic = render_mold_on_table(geom, seed + 1, "mosaic", bg, shape["w"], shape["h"])
    save_webp(mosaic, os.path.join(out, "mosaic.webp"))
    empty = render_mold_on_table(geom, seed + 2, "empty", bg, shape["w"], shape["h"])
    save_webp(empty, os.path.join(out, "empty.webp"))
    size = render_size(geom, item, seed)
    save_webp(size, os.path.join(out, "size.webp"), quality=88)
    back = render_back(geom, item, seed)
    save_webp(back, os.path.join(out, "back.webp"))
    return round(time.time() - t0, 1)

def main():
    shapes = json.load(open(os.path.join(DATA, "shapes.json"), encoding="utf-8"))
    items = json.load(open(os.path.join(DATA, "catalog.json"), encoding="utf-8"))
    sel = sys.argv[1:]
    if sel:
        items = [it for it in items if it["slug"] in sel or it["gid"] in sel]
    for it in items:
        try:
            t = render_item(it, shapes[it["gid"]])
            print(f'{it["slug"]}: {it["w"]}x{it["h"]} {t}s', flush=True)
        except Exception as e:
            print("ERR", it["slug"], e, flush=True)
            traceback.print_exc()

if __name__ == "__main__":
    main()
