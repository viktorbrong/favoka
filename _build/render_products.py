# -*- coding: utf-8 -*-
"""Render product images for the Favoka mosaic-mold catalog.

4 images per product (800x800 webp):
  mosaic.webp  - hero: plywood mold filled with crushed-stone mosaic on walnut table
  empty.webp   - empty mold: rim + cell walls + recessed 4mm plywood base
  size.webp    - dimension drawing with mm sizes (as in the source CDR)
  back.webp    - back view: solid 4mm plywood base
"""
import os, sys, json, math, hashlib, traceback, time
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from shapely.geometry import Polygon, Point, MultiPolygon
from shapely.ops import unary_union
from scipy.spatial import Voronoi

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data")
SITE = os.path.dirname(HERE)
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
    # tree rings / grain lines running along x with gentle y warp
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
    # plank seams
    seam = np.zeros((S, S), np.float32)
    for k in range(1, nb):
        y0 = int(k * bh)
        seam[max(0, y0 - 2):y0 + 2, :] = 1.0
    seam = cv2.GaussianBlur(seam, (0, 0), 1.6)
    col *= (1 - 0.42 * seam[..., None])
    # subtle highlight line right after seam
    hl = np.zeros((S, S), np.float32)
    for k in range(1, nb):
        y0 = int(k * bh) + 4
        hl[y0:y0 + 2, :] = 1.0
    hl = cv2.GaussianBlur(hl, (0, 0), 2.0)
    col += hl[..., None] * (22 if dark else 12)
    # lighting: top-left key light + vignette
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
    # warm highlights / cool shadows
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

# ------------------------------------------------------------------ masks & compositing
def poly_mask(pts_px, S=S):
    m = np.zeros((S, S), np.uint8)
    arr = np.round(np.asarray(pts_px, dtype=np.float64) * 16).astype(np.int32)
    cv2.fillPoly(m, [arr], 255, lineType=cv2.LINE_AA, shift=4)
    return m

def poly_mask_sub(pts_px, x0, y0, x1, y1):
    """mask for bbox slice [y0:y1, x0:x1]"""
    m = np.zeros((y1 - y0, x1 - x0), np.uint8)
    arr = np.round((np.asarray(pts_px, dtype=np.float64) - np.array([x0, y0])) * 16).astype(np.int32)
    cv2.fillPoly(m, [arr], 255, lineType=cv2.LINE_AA, shift=4)
    return m

def bbox_of(pts, S, pad=2):
    xs = pts[:, 0]; ys = pts[:, 1]
    x0 = max(0, int(math.floor(xs.min())) - pad); x1 = min(S, int(math.ceil(xs.max())) + pad + 1)
    y0 = max(0, int(math.floor(ys.min())) - pad); y1 = min(S, int(math.ceil(ys.max())) + pad + 1)
    return x0, y0, x1, y1

def comp_color(img, color, mask, alpha=1.0):
    a = (mask.astype(np.float32) * (alpha / 255.0))
    if a.ndim == 2: a = a[..., None]
    return img * (1 - a) + np.asarray(color, np.float32)[None, None, :] * a

def comp_img(img, src, mask, alpha=1.0):
    a = (mask.astype(np.float32) * (alpha / 255.0))
    if a.ndim == 2: a = a[..., None]
    return img * (1 - a) + src * a

def add_shadow(img, mask, dx, dy, blur, strength, color=(16, 9, 4)):
    sh = np.zeros(mask.shape, np.float32)
    M = np.float32([[1, 0, dx], [0, 1, dy]])
    sh = cv2.warpAffine(mask.astype(np.float32), M, (mask.shape[1], mask.shape[0]), flags=cv2.INTER_LINEAR, borderValue=0)
    sh = cv2.GaussianBlur(sh, (0, 0), blur) / 255.0
    a = np.clip(sh * strength, 0, 1)[..., None]
    return img * (1 - a) + np.asarray(color, np.float32)[None, None, :] * a

def shifted_union(mask, dy0, dy1, dx=0):
    out = mask.copy()
    for k in range(dy0, dy1 + 1):
        M = np.float32([[1, 0, dx], [0, 1, k]])
        sh = cv2.warpAffine(mask, M, (mask.shape[1], mask.shape[0]), flags=cv2.INTER_NEAREST, borderValue=0)
        out = np.maximum(out, sh)
    return out

def premult_blur(img, mask, sigma):
    """Return blurred color of img (only where mask) and blurred alpha 0..1"""
    a = (mask.astype(np.float32) / 255.0)
    ab = cv2.GaussianBlur(a, (0, 0), sigma)
    rgb = img * a[..., None]
    rgb = cv2.GaussianBlur(rgb, (0, 0), sigma)
    return rgb, ab

# ------------------------------------------------------------------ geometry
PALETTE = [
    (214, 54, 62), (232, 92, 44), (243, 150, 42), (247, 194, 58), (245, 222, 90),
    (150, 196, 72), (74, 168, 84), (34, 156, 128), (24, 170, 196), (38, 128, 206),
    (44, 82, 178), (76, 106, 206), (128, 86, 190), (186, 78, 174), (228, 84, 136),
    (0, 156, 172), (16, 140, 96), (206, 60, 40), (240, 122, 34), (88, 160, 220),
]

def build_geometry(pts_mm, w_mm, h_mm, seed):
    poly = Polygon(pts_mm).buffer(0)
    if poly.is_empty:
        raise RuntimeError("empty polygon")
    if isinstance(poly, MultiPolygon):
        poly = max(poly.geoms, key=lambda g: g.area)
    poly = poly.simplify(0.12, preserve_topology=True)
    rng = np.random.default_rng(seed)
    rim = clamp(min(w_mm, h_mm) * 0.042, 4.2, 8.0)
    wall = clamp(min(w_mm, h_mm) * 0.016, 1.7, 3.3)
    inner = poly.buffer(-rim, join_style=1, quad_segs=10)
    if inner.is_empty or inner.area < 100:
        rim = max(2.0, rim * 0.5)
        wall = max(1.2, wall * 0.7)
        inner = poly.buffer(-rim, join_style=1, quad_segs=10)
    if isinstance(inner, MultiPolygon):
        inner = max(inner.geoms, key=lambda g: g.area)

    cell_sz = clamp(min(w_mm, h_mm) / 7.0, 10.5, 30.0)
    dmin = cell_sz * 0.80
    minx, miny, maxx, maxy = inner.bounds
    target = max(4, int(inner.area / (dmin * dmin * 0.82)))
    seeds = []
    tries = 0
    max_tries = 60000
    dmin2 = dmin * dmin
    while len(seeds) < target and tries < max_tries:
        tries += 1
        x = rng.uniform(minx, maxx); y = rng.uniform(miny, maxy)
        if not inner.contains(Point(x, y)):
            continue
        ok = True
        for (px, py) in seeds:
            if (x - px) ** 2 + (y - py) ** 2 < dmin2:
                ok = False; break
        if ok:
            seeds.append((x, y))
    seeds = np.array(seeds, dtype=np.float64)
    n = len(seeds)
    # mirror points to bound the voronoi cells
    span = max(maxx - minx, maxy - miny) * 1.5 + 10
    mir = []
    for sx in (-1, 0, 1):
        for sy in (-1, 0, 1):
            if sx == 0 and sy == 0: continue
            mir.append(np.column_stack([seeds[:, 0] + sx * span * 2.0, seeds[:, 1] + sy * span * 2.0]))
    allpts = np.vstack([seeds] + mir)
    vor = Voronoi(allpts)
    cells = []
    for i in range(n):
        reg = vor.regions[vor.point_region[i]]
        if not reg or -1 in reg:
            continue
        vs = [vor.vertices[j] for j in reg]
        vp = Polygon(vs).buffer(0)
        if vp.is_empty: continue
        inter = vp.intersection(inner)
        if inter.is_empty: continue
        if isinstance(inter, MultiPolygon):
            inter = max(inter.geoms, key=lambda g: g.area)
        er = inter.buffer(-wall / 2.0, join_style=1, quad_segs=4)
        if er.is_empty: continue
        if isinstance(er, MultiPolygon):
            er = max(er.geoms, key=lambda g: g.area)
        if er.area < 6.0: continue
        cells.append({"poly": er, "seed": (seeds[i] / 1.0).tolist()})
    # color graph
    m = len(cells)
    neigh = [set() for _ in range(m)]
    for i in range(m):
        for j in range(i + 1, m):
            if cells[i]["poly"].distance(cells[j]["poly"]) < wall * 0.9 + 0.2:
                neigh[i].add(j); neigh[j].add(i)
    order = list(range(m))
    rng.shuffle(order)
    colors = [None] * m
    for i in order:
        used = {colors[j] for j in neigh[i] if colors[j] is not None}
        cand = [c for c in PALETTE if c not in used]
        if not cand: cand = PALETTE
        colors[i] = cand[int(rng.integers(len(cand)))]
    for i, c in enumerate(cells):
        c["color"] = colors[i]
    return {"poly": poly, "inner": inner, "cells": cells, "rim": rim, "wall": wall}

def xf(geom, scale, ox, oy):
    """shapely geometry (mm coords) -> pixel numpy array of exterior"""
    def tr(coords):
        return [(ox + x * scale, oy + y * scale) for x, y in coords]
    if isinstance(geom, Polygon):
        return np.array(tr(geom.exterior.coords), dtype=np.float64)
    raise TypeError

def make_transform(poly, S, box_w, box_h, cx, cy):
    minx, miny, maxx, maxy = poly.bounds
    w = maxx - minx; h = maxy - miny
    sc = min(box_w / w, box_h / h)
    ox = cx * S - (minx + w / 2) * sc
    oy = cy * S - (miny + h / 2) * sc
    return sc, ox, oy

# ------------------------------------------------------------------ render parts
def render_round_rect(draw, xy, radius, fill, outline=None, width=1):
    draw.rounded_rectangle(xy, radius=radius, fill=fill, outline=outline, width=width)

def draw_centered(draw, cx, cy, text, font, fill, anchor="mm"):
    draw.text((cx, cy), text, font=font, fill=fill, anchor=anchor)

def render_mold_on_table(geom, seed, mode, bg):
    """mode: 'mosaic' or 'empty'"""
    sc, ox, oy = make_transform(geom["poly"], S, S * 0.66, S * 0.66, 0.50, 0.495)
    outer_px = xf(geom["poly"], sc, ox, oy)
    inner_px = xf(geom["inner"], sc, ox, oy)
    cells_px = [(xf(c["poly"], sc, ox, oy), c["color"]) for c in geom["cells"]]

    img = bg.copy()
    outer_mask = poly_mask(outer_px)
    inner_mask = poly_mask(inner_px)

    # soft contact shadow + cast shadow
    img = add_shadow(img, outer_mask, 10, 26, 34, 0.50, (14, 8, 3))
    img = add_shadow(img, outer_mask, 0, 8, 10, 0.55, (14, 8, 3))

    # 3D side edge (two glued 4mm layers => visible thickness)
    side = shifted_union(outer_mask, 2, 9)
    side_col = np.array([158, 116, 74], np.float32)
    img = comp_color(img, side_col, side, 0.97)

    # top plywood layer (rim + walls)
    wood = plywood_tex(S, seed + 11, base=(238, 213, 176), amp=0.085)
    img = comp_img(img, wood, outer_mask, 1.0)

    # holes: crushed stone fill (mosaic) or recessed base plywood (empty)
    tex, glint = stone_textures(S, seed + 23)
    base_wood = plywood_tex(S, seed + 31, base=(226, 198, 158), amp=0.085, vertical=True)
    hole_union = np.zeros((S, S), np.uint8)
    for (hpts, color) in cells_px:
        hm = poly_mask(hpts)
        hole_union = np.maximum(hole_union, hm)
        x0, y0, x1, y1 = bbox_of(hpts, S, pad=2)
        if x1 <= x0 or y1 <= y0:
            continue
        hm_s = poly_mask_sub(hpts, x0, y0, x1, y1)
        sub = img[y0:y1, x0:x1]
        a = (hm_s.astype(np.float32) / 255.0)[..., None]
        if mode == "mosaic":
            t = tex[y0:y1, x0:x1, None]; g = glint[y0:y1, x0:x1, None]
            src = np.array(color, np.float32)[None, None, :] * (1.0 + 0.20 * t + 0.05 * g) + g * 26.0
            src = np.clip(src, 0, 255)
        else:
            src = base_wood[y0:y1, x0:x1]
        img[y0:y1, x0:x1] = sub * (1 - a) + src * a

    # inner shadow along hole edges
    dist = cv2.distanceTransform(hole_union, cv2.DIST_L2, 5)
    edge_shade = np.clip(1.0 - dist / 7.0, 0, 1) ** 1.4
    inside = (hole_union > 0)
    img *= (1.0 - (0.42 if mode == "mosaic" else 0.40) * edge_shade[..., None] * inside[..., None])

    # engraved line where rim meets cell field
    tmp = np.zeros((S, S), np.uint8)
    cv2.polylines(tmp, [np.round(inner_px * 16).astype(np.int32)], True, 255, 2, cv2.LINE_AA, shift=4)
    tmpf = cv2.GaussianBlur(tmp.astype(np.float32) / 255.0, (0, 0), 0.8)
    img *= (1.0 - 0.22 * tmpf[..., None])

    # hole outline subtle (wall edge)
    line = np.zeros((S, S), np.uint8)
    for (hpts, color) in cells_px:
        cv2.polylines(line, [np.round(hpts * 16).astype(np.int32)], True, 255, 2, cv2.LINE_AA, shift=4)
    lf = cv2.GaussianBlur(line.astype(np.float32) / 255.0, (0, 0), 0.7)
    img *= (1.0 - 0.16 * lf[..., None])
    # rim edge highlight
    outer_line = np.zeros((S, S), np.uint8)
    cv2.polylines(outer_line, [np.round(outer_px * 16).astype(np.int32)], True, 255, 3, cv2.LINE_AA, shift=4)
    olf = cv2.GaussianBlur(outer_line.astype(np.float32) / 255.0, (0, 0), 1.0)
    img += olf[..., None] * 28.0

    # subtle warm vignette
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    rad = ((xx / S - 0.5) ** 2 + (yy / S - 0.5) ** 2) / 0.5
    img *= (1 - 0.16 * rad[..., None])
    return np.clip(img, 0, 255).astype(np.uint8)

def render_size(geom, item, seed):
    img = np.zeros((S, S, 3), np.float32)
    # cream paper background
    rng = np.random.default_rng(seed + 5)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    base = np.array([247, 241, 231], np.float32)
    n = rng.standard_normal((S, S)).astype(np.float32)
    n = cv2.GaussianBlur(n, (0, 0), 1.0)
    img[:] = base[None, None, :] + n[..., None] * 4.0
    img *= (1.04 - 0.10 * (xx / S) - 0.08 * (yy / S))[..., None]

    # figure placement: left-shifted to leave room for vertical dim on the right
    sc, ox, oy = make_transform(geom["poly"], S, S * 0.50, S * 0.56, 0.415, 0.475)
    outer_px = xf(geom["poly"], sc, ox, oy)
    cells_px = [xf(c["poly"], sc, ox, oy) for c in geom["cells"]]
    outer_mask = poly_mask(outer_px)

    # soft shadow
    img = add_shadow(img, outer_mask, 4, 10, 16, 0.22, (90, 70, 45))

    # plywood fill for outer
    wood = plywood_tex(S, seed + 41, base=(237, 211, 173), amp=0.075)[..., :] * 0 + plywood_tex(S, seed + 41, base=(239, 216, 181), amp=0.07)
    # multiply texture over light fill clipped by outer mask
    col = np.array([239, 216, 181], np.float32)
    tex = wood / col[None, None, :]
    img = comp_img(img, col[None, None, :] * tex, outer_mask, 1.0)

    # recessed cells: lighter cream fill
    holes = np.zeros((S, S), np.uint8)
    for hpts in cells_px:
        hm = poly_mask(hpts)
        holes = np.maximum(holes, hm)
        img = comp_color(img, (247, 236, 217), hm, 1.0)
    # cell inner shadow (light)
    dist = cv2.distanceTransform(holes, cv2.DIST_L2, 5)
    es = np.clip(1 - dist / 6.0, 0, 1)
    img *= (1 - 0.13 * (es * (holes > 0))[..., None])
    # outlines
    line = np.zeros((S, S), np.uint8)
    for hpts in cells_px:
        cv2.polylines(line, [np.round(hpts * 16).astype(np.int32)], True, 255, 2, cv2.LINE_AA, shift=4)
    cv2.polylines(line, [np.round(outer_px * 16).astype(np.int32)], True, 255, 4, cv2.LINE_AA, shift=4)
    lf = cv2.GaussianBlur(line.astype(np.float32) / 255.0, (0, 0), 0.5)
    img = img * (1 - 0.85 * lf[..., None]) + np.array([104, 74, 46], np.float32)[None, None, :] * (0.85 * lf[..., None])

    # ---------------- annotations (PIL)
    pil = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(pil)
    ink = (74, 55, 38)
    minx, miny, maxx, maxy = outer_px[:, 0].min(), outer_px[:, 1].min(), outer_px[:, 0].max(), outer_px[:, 1].max()

    def arrow_head(d, tip, direction, size=17, color=ink):
        x, y = tip
        dx, dy = direction
        # perpendicular
        px, py = -dy, dx
        base = (x - dx * size, y - dy * size)
        p1 = (base[0] + px * size * 0.45, base[1] + py * size * 0.45)
        p2 = (base[0] - px * size * 0.45, base[1] - py * size * 0.45)
        d.polygon([tip, p1, p2], fill=color)

    def dashed_v(x, y0, y1, color=ink, w=3, dash=14, gap=10):
        y = y0
        while y < y1:
            d.line([(x, y), (x, min(y + dash, y1))], fill=color, width=w)
            y += dash + gap

    # vertical dimension (height) on the right
    xdim = maxx + 86
    y_top, y_bot = miny, maxy
    d.line([(maxx + 26, y_top), (xdim + 22, y_top)], fill=ink, width=3)
    d.line([(maxx + 26, y_bot), (xdim + 22, y_bot)], fill=ink, width=3)
    label = f'{item["h"]}'
    f_big = fnt(FONT_BOLD, 62)
    f_unit = fnt(FONT_SEMI, 40)
    tb = d.textbbox((0, 0), label, font=f_big)
    tw, th = tb[2] - tb[0], tb[3] - tb[1]
    cy = (y_top + y_bot) / 2
    gap = th / 2 + 34
    d.line([(xdim, y_top + 12), (xdim, cy - gap - 14)], fill=ink, width=4)
    d.line([(xdim, cy + gap + 14), (xdim, y_bot - 12)], fill=ink, width=4)
    arrow_head(d, (xdim, y_top + 2), (0, -1), 20)
    arrow_head(d, (xdim, y_bot - 2), (0, 1), 20)
    d.text((xdim, cy - th / 2 - 8), label, font=f_big, fill=ink, anchor="mm")
    d.text((xdim, cy + th / 2 + 18), "мм", font=f_unit, fill=ink, anchor="mm")

    # horizontal dimension (width) at the bottom
    ydim = maxy + 64
    d.line([(minx, maxy + 26), (minx, ydim + 22)], fill=ink, width=3)
    d.line([(maxx, maxy + 26), (maxx, ydim + 22)], fill=ink, width=3)
    label = f'{item["w"]} мм'
    fb = fnt(FONT_BOLD, 54)
    tb = d.textbbox((0, 0), label, font=fb)
    tw = tb[2] - tb[0]; th = tb[3] - tb[1]
    cx = (minx + maxx) / 2
    d.line([(minx + 12, ydim), (cx - tw / 2 - 22, ydim)], fill=ink, width=4)
    d.line([(cx + tw / 2 + 22, ydim), (maxx - 12, ydim)], fill=ink, width=4)
    arrow_head(d, (minx + 2, ydim), (-1, 0), 20)
    arrow_head(d, (maxx - 2, ydim), (1, 0), 20)
    d.text((cx, ydim), label, font=fb, fill=ink, anchor="mm")

    # badge "Толщина края 4 мм" top-left
    bx, by = 54, 50
    bw, bh = 350, 150
    sh = Image.new("RGBA", (bw + 40, bh + 40), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    sd.rounded_rectangle((20, 24, bw + 20, bh + 24), radius=30, fill=(80, 55, 30, 70))
    sh = sh.filter(ImageFilter.GaussianBlur(12))
    pil.paste(sh, (bx - 20, by - 20), sh)
    d = ImageDraw.Draw(pil)
    d.rounded_rectangle((bx, by, bx + bw, by + bh), radius=30, fill=(253, 247, 236), outline=(230, 216, 194), width=3)
    d.text((bx + 30, by + 26), "Толщина края", font=fnt(FONT_SEMI, 34), fill=(110, 90, 68))
    d.text((bx + 30, by + 68), "4 мм", font=fnt(FONT_BOLD, 60), fill=ink)

    # round plywood edge inset bottom-left (below the dimension line)
    cx0, cy0, r0 = 146, S - 128, 86
    # shadow
    sh = Image.new("RGBA", (2 * r0 + 80, 2 * r0 + 80), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    sd.ellipse((40, 48, 40 + 2 * r0, 48 + 2 * r0), fill=(70, 45, 20, 80))
    sh = sh.filter(ImageFilter.GaussianBlur(14))
    pil.paste(sh, (cx0 - r0 - 40, cy0 - r0 - 40), sh)
    d = ImageDraw.Draw(pil)
    # plywood edge inside circle
    bx0, by0, bx1, by1 = cx0 - r0, cy0 - r0, cx0 + r0, cy0 + r0
    # temporary circle image
    circ = Image.new("RGB", (2 * r0, 2 * r0), (206, 170, 122))
    cd = ImageDraw.Draw(circ)
    for k in range(-2, 9):
        yy0 = int(r0 * 1.24 + k * 24)
        pts = [(x, yy0 + int(6 * math.sin(x / 34.0 + k * 1.3))) for x in range(0, 2 * r0 + 1, 8)]
        cd.line(pts, fill=(150 + (k % 3) * 12, 108 + (k % 3) * 9, 66 + (k % 3) * 6), width=5)
    # top face highlight
    cd.polygon([(0, 0), (2 * r0, 0), (2 * r0, r0 - 6), (0, r0 - 18)], fill=(240, 214, 176))
    cd.line([(0, r0 - 12), (2 * r0, r0 - 4)], fill=(255, 240, 214), width=4)
    mask = Image.new("L", (2 * r0, 2 * r0), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, 2 * r0 - 1, 2 * r0 - 1), fill=255)
    pil.paste(circ, (bx0, by0), mask)
    d = ImageDraw.Draw(pil)
    d.ellipse((bx0, by0, bx1, by1), outline=(253, 247, 236), width=10)
    d.ellipse((bx0 - 2, by0 - 2, bx1 + 2, by1 + 2), outline=(190, 168, 140), width=3)
    # leader line from inset to figure bottom-left
    tgt = (minx + 28, maxy - 20)
    ang = math.atan2(cy0 - tgt[1], cx0 - tgt[0])
    p1 = (cx0 - math.cos(ang) * r0, cy0 - math.sin(ang) * r0)
    d.line([tgt, p1], fill=ink, width=3)
    d.ellipse((tgt[0] - 7, tgt[1] - 7, tgt[0] + 7, tgt[1] + 7), fill=ink)
    # small caption near inset
    # (keep clean)

    return np.asarray(pil, dtype=np.uint8)

def render_back(geom, item, seed):
    img = wood_bg(S, seed + 77, dark=False)
    sc, ox, oy = make_transform(geom["poly"], S, S * 0.62, S * 0.62, 0.50, 0.52)
    outer_px = xf(geom["poly"], sc, ox, oy)
    outer_mask = poly_mask(outer_px)

    img = add_shadow(img, outer_mask, 8, 22, 28, 0.42, (60, 40, 20))
    img = add_shadow(img, outer_mask, 0, 7, 9, 0.35, (60, 40, 20))
    side = shifted_union(outer_mask, 2, 9)
    img = comp_color(img, (158, 120, 80), side, 0.97)
    wood = plywood_tex(S, seed + 53, base=(238, 213, 175), amp=0.08)
    img = comp_img(img, wood, outer_mask, 1.0)
    # subtle engraved rim line (decorative groove)
    rim_px = xf(geom["inner"], sc, ox, oy)
    tmp = np.zeros((S, S), np.uint8)
    cv2.polylines(tmp, [np.round(rim_px * 16).astype(np.int32)], True, 255, 2, cv2.LINE_AA, shift=4)
    tf = cv2.GaussianBlur(tmp.astype(np.float32) / 255.0, (0, 0), 0.8)
    img *= (1.0 - 0.25 * tf[..., None])
    # outer edge highlight
    ol = np.zeros((S, S), np.uint8)
    cv2.polylines(ol, [np.round(outer_px * 16).astype(np.int32)], True, 255, 3, cv2.LINE_AA, shift=4)
    olf = cv2.GaussianBlur(ol.astype(np.float32) / 255.0, (0, 0), 1.0)
    img += olf[..., None] * 22.0
    # vignette
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    rad = ((xx / S - 0.5) ** 2 + (yy / S - 0.5) ** 2) / 0.5
    img *= (1 - 0.14 * rad[..., None])

    pil = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(pil)
    ink = (62, 46, 32)
    # badge top-left
    bx, by, bw, bh = 54, 50, 466, 138
    sh = Image.new("RGBA", (bw + 40, bh + 40), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    sd.rounded_rectangle((20, 24, bw + 20, bh + 24), radius=30, fill=(70, 45, 20, 60))
    sh = sh.filter(ImageFilter.GaussianBlur(12))
    pil.paste(sh, (bx - 20, by - 20), sh)
    d = ImageDraw.Draw(pil)
    d.rounded_rectangle((bx, by, bx + bw, by + bh), radius=30, fill=(253, 247, 236), outline=(224, 208, 184), width=3)
    d.text((bx + 28, by + 22), "Вид сзади", font=fnt(FONT_BOLD, 44), fill=ink)
    d.text((bx + 28, by + 80), "основание — фанера 4 мм", font=fnt(FONT_SEMI, 30), fill=(116, 94, 72))
    return np.asarray(pil, dtype=np.uint8)

def save_webp(arr, path, quality=86):
    im = Image.fromarray(arr).resize((FINAL, FINAL), Image.LANCZOS)
    im.save(path, "WEBP", quality=quality, method=4)

def render_item(item, shape):
    slug = item["slug"]
    seed = seed_of(slug)
    geom = build_geometry(shape["pts"], shape["w"], shape["h"], seed)
    # store cell count back to item
    item["cells"] = len(geom["cells"])
    out = os.path.join(OUTDIR, slug)
    os.makedirs(out, exist_ok=True)
    t0 = time.time()
    bg = wood_bg(S, seed + 1, dark=True)
    mosaic = render_mold_on_table(geom, seed + 1, "mosaic", bg)
    save_webp(mosaic, os.path.join(out, "mosaic.webp"))
    empty = render_mold_on_table(geom, seed + 2, "empty", bg)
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
    results = {}
    for it in items:
        try:
            t = render_item(it, shapes[it["gid"]])
            results[it["slug"]] = it["cells"]
            os.makedirs(os.path.join(DATA, "cells"), exist_ok=True)
            json.dump({"cells": it["cells"]}, open(os.path.join(DATA, "cells", it["slug"] + ".json"), "w"))
            print(f'{it["slug"]}: {it["w"]}x{it["h"]} cells={it["cells"]} {t}s', flush=True)
        except Exception as e:
            print("ERR", it["slug"], e, flush=True)
            traceback.print_exc()
    if not results:
        pass

if __name__ == "__main__":
    main()
