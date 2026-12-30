# -*- coding: utf-8 -*-
"""Generate 100 New-Year themed molds for the «Другие формочки» (Экстра) page.

Each design = shapely polygon(s) in mm (may have holes -> cavs).
Outputs: build/data/extra_catalog.json, extra_shapes.json, extra_curves.json
"""
import os, sys, json, math, random
from math import sin, cos, radians, pi
from shapely.geometry import Polygon, Point, LineString, box
from shapely.ops import unary_union
from shapely import affinity

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data")

# ------------------------------------------------------------------ kit
def C(x, y, r):
    return Point(x, y).buffer(r, quad_segs=18)

def E(x, y, rx, ry, rot=0):
    g = affinity.scale(Point(0, 0).buffer(1, quad_segs=18), rx, ry)
    if rot:
        g = affinity.rotate(g, rot, origin=(0, 0))
    return affinity.translate(g, x, y)

def RR(x0, y0, x1, y1, r=0):
    if r <= 0:
        return box(x0, y0, x1, y1)
    r = min(r, (x1 - x0) / 2.0, (y1 - y0) / 2.0)
    return box(x0 + r, y0 + r, x1 - r, y1 - r).buffer(r, quad_segs=10)

def POLY(pts):
    return Polygon(pts).buffer(0)

def CAP(x1, y1, x2, y2, r):
    return LineString([(x1, y1), (x2, y2)]).buffer(r, cap_style=1, quad_segs=10)

def STAR(cx, cy, ro, ri, n, phase=-90):
    pts = []
    for i in range(2 * n):
        r = ro if i % 2 == 0 else ri
        a = radians(phase + i * 180.0 / n)
        pts.append((cx + r * cos(a), cy + r * sin(a)))
    return Polygon(pts)

def REG(cx, cy, r, n, phase=0):
    return Polygon([(cx + r * cos(radians(phase + i * 360.0 / n)), cy + r * sin(radians(phase + i * 360.0 / n))) for i in range(n)])

def U(*gs):
    flat = []
    for g in gs:
        if g is None: continue
        if isinstance(g, (list, tuple)): flat.extend(g)
        else: flat.append(g)
    return unary_union(flat)

def D(a, b):
    return a.difference(b)

def I(a, b):
    return a.intersection(b)

def MOV(g, dx, dy):
    return affinity.translate(g, dx, dy)

def ROT(g, deg, ox=0, oy=0):
    return affinity.rotate(g, deg, origin=(ox, oy))

def SC(g, s, ox=0, oy=0):
    return affinity.scale(g, s, s, origin=(ox, oy))

def MIR(g, cx=0):
    return affinity.scale(g, -1, 1, origin=(cx, 0))

def HEART(cx, cy, s):
    pts = []
    for i in range(100):
        t = 2 * pi * i / 100
        x = 16 * sin(t) ** 3
        y = -(13 * cos(t) - 5 * cos(2 * t) - 2 * cos(3 * t) - cos(4 * t))
        pts.append((cx + x * s / 16.0, cy + y * s / 16.0))
    return Polygon(pts)

def TEAR(x, y, r, h, rot=0):
    """flame / drop: circle r at (x,y) + tip going up by h"""
    g = U(C(x, y, r), POLY([(x - r * 0.86, y - r * 0.2), (x, y - h), (x + r * 0.86, y - r * 0.2)]))
    return ROT(g, rot, x, y) if rot else g

def bow(cx, cy, s=1.0):
    """bow tie: two looped wings + knot"""
    w1 = E(cx - 16 * s, cy - 2 * s, 15 * s, 8.5 * s, rot=22)
    w2 = E(cx + 16 * s, cy - 2 * s, 15 * s, 8.5 * s, rot=-22)
    tail1 = POLY([(cx - 2 * s, cy), (cx - 15 * s, cy + 20 * s), (cx - 4 * s, cy + 19 * s), (cx + 2 * s, cy + 2 * s)])
    tail2 = MIR(tail1, cx)
    k = C(cx, cy, 6.5 * s)
    return U(w1, w2, k, tail1, tail2)

def ring_hole(cx, cy, ro, ri):
    return D(C(cx, cy, ro), C(cx, cy, ri))

# ------------------------------------------------------------------ snowflake generator
def snowflake(R=72, n=6, aw=5.2, branches=((0.42, 0.30, 60), (0.70, 0.20, 60)), tip="round", center="disk",
              cw=0.22, sub=None, tw=None, rot=0):
    parts = []
    if center == "disk":
        parts.append(C(0, 0, R * cw))
    elif center == "hex":
        parts.append(REG(0, 0, R * cw, 6, rot+30))
    elif center == "star":
        parts.append(STAR(0, 0, R * cw * 1.25, R * cw * 0.55, n, phase=rot - 90))
    elif center == "ring":
        parts.append(D(C(0, 0, R * cw), C(0, 0, R * cw * 0.45)))
    for k in range(n):
        a = rot + k * 360.0 / n
        th = radians(a)
        dx, dy = cos(th), sin(th)
        parts.append(CAP(0, 0, R * dx, R * dy, aw))
        if tip == "diamond":
            parts.append(ROT(RR(-aw * 1.9, -aw * 2.5, aw * 1.9, aw * 2.5, aw * 0.5), a + 90, 0, 0) if False else
                         MOV(ROT(REG(0, 0, aw * 2.3, 4, 45), a + 90), R * dx, R * dy))
        elif tip == "dot":
            parts.append(C(R * dx, R * dy, aw * 1.75))
        elif tip == "fork":
            for s in (-1, 1):
                a2 = radians(a + s * 28)
                parts.append(CAP(R * 0.86 * dx, R * 0.86 * dy, R * 0.86 * dx + R * 0.16 * cos(a2), R * 0.86 * dy + R * 0.16 * sin(a2), aw * 0.7))
        for (t, l, ang) in branches:
            px, py = R * t * dx, R * t * dy
            for s in (-1, 1):
                a2 = radians(a + s * ang)
                ex, ey = px + R * l * cos(a2), py + R * l * sin(a2)
                parts.append(CAP(px, py, ex, ey, aw * 0.74))
                if tw == "dot":
                    parts.append(C(ex, ey, aw * 1.15))
                elif tw == "snow":
                    for s2 in (-1, 1):
                        a3 = radians(a + s * ang + s2 * 40)
                        parts.append(CAP(px + (ex - px) * 0.62, py + (ey - py) * 0.62,
                                         px + (ex - px) * 0.62 + R * l * 0.36 * cos(a3), py + (ey - py) * 0.62 + R * l * 0.36 * sin(a3), aw * 0.5))
    return U(parts)

# ------------------------------------------------------------------ fir tree
def fir(W=110, H=160, tiers=3, trunk_h=16, trunk_w=18, sag=0.0, roundness=0.0, top_y=0, sc=1.0, scallops=0):
    """tiers: number of triangular tiers; W = width of lowest tier"""
    parts = []
    tier_h = (H - trunk_h) / (tiers + 0.35) if tiers > 0 else H
    y = top_y
    for i in range(tiers):
        frac = (i + 1.0) / tiers
        # width of tier i base grows (0.55 .. 1)
        wi = W * (0.52 + 0.48 * frac) / 2.0
        ytop = y
        ybot = y + tier_h * (1.0 + 0.10 * (1 - frac))
        pts = [(0, ytop), (wi, ybot - (sag * tier_h if sag else 0)), (0, ybot), (-wi, ybot - (sag * tier_h if sag else 0))]
        base = POLY(pts)
        if roundness:
            base = base.buffer(-roundness, join_style=1).buffer(roundness, join_style=1) if False else base.buffer(roundness, join_style=1).buffer(-roundness, join_style=1)
        if scallops:
            # round lobes along the bottom edge
            for k in range(scallops):
                fx = -wi + (2 * wi) * (k + 0.5) / scallops
                base = U(base, C(fx, ybot - tier_h * 0.06, wi / scallops * 0.72))
        parts.append(base)
        y = ybot - tier_h * 0.42
    # trunk
    parts.append(RR(-trunk_w / 2.0, H - trunk_h, trunk_w / 2.0, H, 2))
    g = U(parts)
    return g if sc == 1.0 else SC(g, sc)

# ------------------------------------------------------------------ bell
def bell(W=62, H=86, bow_on=False, clapper=True):
    dome = E(0, -H * 0.30, W * 0.28, H * 0.17)
    body = POLY([(-W * 0.27, -H * 0.30), (W * 0.27, -H * 0.30), (W * 0.40, H * 0.26), (-W * 0.40, H * 0.26)])
    lip = RR(-W * 0.50, H * 0.22, W * 0.50, H * 0.35, 5)
    loop = ring_hole(0, -H * 0.50, 8.5, 4.2)
    parts = [dome, body, lip, loop]
    if clapper:
        parts.append(C(0, H * 0.41, 7.5))
    g = U(parts)
    if bow_on:
        g = U(g, bow(0, -H * 0.52, 0.9))
    return g

def candle(H=110, W=34, flame=True, holder=False, holes=None):
    body = RR(-W / 2.0, -H * 0.30, W / 2.0, H * 0.5, 4)
    wick = RR(-1.6, -H * 0.30 - 6, 1.6, -H * 0.30 + 2, 1)
    parts = [body, wick]
    if flame:
        parts.append(TEAR(0, -H * 0.30 - 11, 9, 30))
    if holder:
        parts.append(RR(-W * 0.95, H * 0.42, W * 0.95, H * 0.54, 5))
        parts.append(POLY([(-W * 0.55, H * 0.5), (W * 0.55, H * 0.5), (W * 0.7, H * 0.64), (-W * 0.7, H * 0.64)]))
        parts.append(RR(-W * 0.8, H * 0.62, W * 0.8, H * 0.72, 4))
    g = U(parts)
    if holes is not None:
        g = D(g, holes)
    return g

# ------------------------------------------------------------------ registry
DESIGNS = []  # (slug, name, category, geom)

def add(slug, name, cat, g):
    DESIGNS.append((slug, name, cat, g))

# ================================================================== ШАРЫ (16)
def ball_base(R=62, kind="circle", cap=True, loop=True):
    if kind == "circle":
        g = C(0, 0, R)
    elif kind == "oval":
        g = E(0, 0, R * 0.80, R)
    elif kind == "drop":
        g = U(C(0, 0, R), E(0, -R * 0.95, R * 0.46, R * 0.62))
    elif kind == "turnip":
        g = U(C(0, 0, R), POLY([(-R * 0.36, -R * 0.86), (0, -R * 1.3), (R * 0.36, -R * 0.86)]))
    elif kind == "pear":
        g = U(C(0, R * 0.2, R * 0.82), C(0, -R * 0.55, R * 0.62))
    top = g.bounds[1]
    if cap:
        g = U(g, RR(-R * 0.17, top - 9, R * 0.17, top + 6, 3))
    if loop:
        g = U(g, ring_hole(0, top - 17, 9, 4.5))
    return g

def ball_design(kind, R, cut=None, extra_top=None):
    g = ball_base(R, kind)
    if extra_top is not None:
        g = U(g, extra_top)
    if cut is not None:
        g = D(g, cut)
    return g

BALLCAT = "Шары"
add("shar-klassika",     "Шар «Классика»",     BALLCAT, ball_design("circle", 62))
add("shar-kaplya",       "Шар «Капля»",        BALLCAT, ball_design("drop", 58))
add("shar-repka",        "Шар «Репка»",        BALLCAT, ball_design("turnip", 58))
add("shar-oval",         "Шар «Овал»",         BALLCAT, ball_design("oval", 62))
add("shar-s-bantom",     "Шар «С бантом»",     BALLCAT, ball_design("circle", 60, extra_top=bow(0, -74, 1.05)))
add("shar-so-zvezdoy",   "Шар «Со звездой»",   BALLCAT, ball_design("circle", 62, cut=STAR(0, 2, 34, 15, 5)))
add("shar-so-snezhinkoy", "Шар «Со снежинкой»", BALLCAT, ball_design("circle", 64, cut=snowflake(40, 6, 3.2, ((0.42, 0.30, 60), (0.70, 0.20, 60)), "dot", "disk")))
add("shar-s-serdcem",    "Шар «С сердечком»",  BALLCAT, ball_design("circle", 62, cut=HEART(0, 2, 27)))
add("shar-goroshek",     "Шар «Горошек»",      BALLCAT, ball_design("circle", 64, cut=U(*[C(x, y, 8.5) for x, y in [(-24, -18), (22, -22), (-4, 4), (-28, 24), (20, 22), (0, -38), (4, 40), (36, 0), (-36, 0)]])))
_stripes = U(*[I(C(0, 0, 62), box(-80, y - 5.5, 80, y + 5.5)) for y in (-30, -6, 18, 42)])
add("shar-poloski",      "Шар «Полоски»",      BALLCAT, ball_design("circle", 64, cut=_stripes))
add("shar-spiral",       "Шар «Спираль»",      BALLCAT, ball_design("circle", 64, cut=LineString([(34 * cos(t * 0.30) * (1 - t / 60.0), 34 * sin(t * 0.30) * (1 - t / 60.0)) for t in range(0, 58)]).buffer(4.6, cap_style=1)))
add("shar-yolochka",     "Шар «Ёлочка»",       BALLCAT, ball_design("circle", 64, cut=MOV(SC(fir(46, 64, 3, 8, 9), 1.0), 0, -24)))
add("shar-kolokolchik",  "Шар «Колокольчик»",  BALLCAT, ball_design("circle", 64, cut=SC(bell(39, 52), 1.0)))
add("shar-snegovik",     "Шар «Снеговик»",     BALLCAT, ball_design("circle", 64, cut=U(C(0, -24, 15), C(0, 4, 20), C(0, 34, 24))))
add("shar-romby",        "Шар «Ромбы»",        BALLCAT, ball_design("circle", 64, cut=U(*[MOV(ROT(RR(-8, -13, 8, 13, 3), 0), x, y) for x, y in [(-24, -16), (0, -26), (24, -16), (-12, 8), (12, 8), (0, 32), (-26, 26), (26, 26)]])))
add("shar-konfetti",     "Шар «Конфетти»",     BALLCAT, ball_design("circle", 64, cut=U(*[C(-22, -22, 6), C(18, -28, 5), C(-8, 0, 6.5), C(24, 2, 6.2), C(-30, 18, 5.8), C(2, 32, 6.5), C(28, 30, 5.8), C(18, -28, 5.8), STAR(-26, 2, 9, 4, 5), STAR(44, 6, 8, 3.5, 4), STAR(-4, -44, 8, 3.5, 4)])))

# ================================================================== СНЕЖИНКИ (16)
SCAT = "Снежинки"
add("snezhinka-klassika",  "Снежинка «Классика»",  SCAT, snowflake(76, 6, 5.4, ((0.45, 0.30, 60), (0.72, 0.20, 60)), "round", "disk", 0.24))
add("snezhinka-pushinka",  "Снежинка «Пушинка»",   SCAT, snowflake(74, 6, 4.6, ((0.50, 0.26, 60), (0.76, 0.15, 60)), "dot", "disk", 0.20, tw="dot"))
add("snezhinka-zvezdnaya", "Снежинка «Звёздная»",  SCAT, snowflake(78, 6, 5.0, ((0.55, 0.32, 60),), "diamond", "star", 0.26))
add("snezhinka-kristall",  "Снежинка «Кристалл»",  SCAT, snowflake(74, 6, 6.0, ((0.38, 0.34, 90), (0.68, 0.24, 90)), "round", "hex", 0.26))
add("snezhinka-vyuga",     "Снежинка «Вьюга»",     SCAT, snowflake(78, 6, 4.4, ((0.35, 0.30, 60), (0.60, 0.26, 60), (0.82, 0.16, 60)), "dot", "disk", 0.18, tw="dot"))
add("snezhinka-luchistaya", "Снежинка «Лучистая»", SCAT, snowflake(80, 8, 4.6, ((0.55, 0.22, 45),), "round", "disk", 0.26))
add("snezhinka-metel",     "Снежинка «Метель»",    SCAT, snowflake(76, 6, 5.0, ((0.50, 0.34, 55), (0.78, 0.18, 55)), "fork", "disk", 0.22))
add("snezhinka-reznaya",   "Снежинка «Резная»",    SCAT, snowflake(78, 6, 4.8, ((0.40, 0.34, 60), (0.68, 0.22, 60)), "diamond", "ring", 0.28, tw="dot"))
add("snezhinka-moroznaya", "Снежинка «Морозная»",  SCAT, snowflake(76, 6, 5.4, ((0.42, 0.36, 60), (0.72, 0.22, 60)), "round", "hex", 0.24, tw="snow"))
add("snezhinka-kruzhevo",  "Снежинка «Кружево»",   SCAT, snowflake(80, 8, 4.2, ((0.38, 0.30, 45), (0.62, 0.22, 45), (0.82, 0.14, 45)), "dot", "ring", 0.24))
add("snezhinka-iney",      "Снежинка «Иней»",      SCAT, snowflake(78, 6, 3.8, ((0.33, 0.30, 42), (0.52, 0.26, 42), (0.70, 0.20, 42), (0.86, 0.12, 42)), "round", "disk", 0.16))
add("snezhinka-skazka",    "Снежинка «Зимняя сказка»", SCAT, snowflake(80, 6, 5.6, ((0.50, 0.28, 60),), "diamond", "star", 0.30))
add("snezhinka-polyarnaya", "Снежинка «Полярная»", SCAT, snowflake(82, 8, 5.0, ((0.45, 0.34, 45), (0.72, 0.20, 45)), "diamond", "star", 0.24))
add("snezhinka-azhurnaya", "Снежинка «Ажурная»",   SCAT, snowflake(80, 8, 3.6, ((0.50, 0.24, 45),), "dot", "ring", 0.30))
add("snezhinka-vosmaya",   "Снежинка «Восьмилучевая»", SCAT, snowflake(82, 8, 5.8, ((0.60, 0.26, 45),), "fork", "disk", 0.28))
add("snezhinka-zvezdochka", "Снежинка «Звёздочка»", SCAT, snowflake(70, 5, 4.6, ((0.50, 0.28, 72),), "round", "disk", 0.24))

# ================================================================== ЁЛОЧКИ (10)
FCAT = "Ёлочки"
def fir_balls(cut):
    g = fir(110, 162, 3, 16, 18)
    return D(g, cut)
add("yolochka-klassika",   "Ёлочка «Классика»",    FCAT, fir(110, 160, 3, 16, 18))
add("yolochka-pushistaya", "Ёлочка «Пушистая»",    FCAT, fir(116, 164, 3, 16, 18, scallops=4))
add("yolochka-so-zvezdoy", "Ёлочка «Со звездой»",  FCAT, U(fir(108, 150, 3, 14, 18, top_y=24), STAR(0, 10, 19, 8.5, 5)))
add("yolochka-s-igrushkami", "Ёлочка «С игрушками»", FCAT, fir_balls(U(C(0, 44, 9), C(-24, 82, 9), C(24, 82, 9), C(-10, 120, 9), C(18, 126, 9), C(-30, 132, 8), C(4, 94, 8), C(30, 104, 8), C(-14, 66, 7))))
add("yolochka-girlyanda",  "Ёлочка «Гирлянда»",    FCAT, fir_balls(U(*[C(x, y, 5.6) for x, y in [(-18, 48), (0, 56), (18, 48), (-26, 78), (-8, 86), (10, 86), (26, 78), (-34, 112), (-16, 120), (2, 120), (20, 120), (36, 112), (-10, 142), (10, 142)]])))
add("yolochka-vysokaya",   "Ёлочка «Высокая»",     FCAT, fir(100, 176, 5, 14, 16))
add("yolochka-lapki",      "Ёлочка «Лапки»",       FCAT, fir(122, 160, 3, 16, 20, roundness=5, scallops=3))
add("yolochka-lesnaya",    "Ёлочка «Лесная»",      FCAT, U(MOV(fir(68, 112, 3, 10, 12), -46, 50), fir(84, 152, 3, 12, 14), MOV(fir(68, 120, 3, 10, 12), 46, 42)))
add("yolochka-skazochnaya", "Ёлочка «Сказочная»",  FCAT, U(affinity.skew(fir(108, 150, 3, 14, 18, top_y=22), xs=0.13), MOV(ROT(STAR(0, 0, 15, 7, 5), 12), -14, 10)))
add("yolochka-mini",       "Ёлочка «Мини»",        FCAT, fir(78, 106, 3, 10, 12))

# ================================================================== СНЕГОВИКИ (8)
NCAT = "Снеговики"
def snowman(top_r=26, mid_r=34, bot_r=44, hat=None, scarf=False, broom=False, nose=False, hands=False, bird=False, two=False):
    yb = 0.0
    if two:
        ym = -(bot_r + top_r) * 0.86
        yt = ym
        parts = [C(0, yb, bot_r), C(0, yt, top_r)]
        mr = top_r
        ymid = yt
    else:
        ym = -(bot_r + mid_r) * 0.86
        yt = ym - (mid_r + top_r) * 0.88
        parts = [C(0, yb, bot_r), C(0, ym, mid_r), C(0, yt, top_r)]
        mr = mid_r
        ymid = ym
    top_y = yt - top_r
    if hat == "cylinder":
        parts += [RR(-top_r * 0.66, top_y - 34, top_r * 0.66, top_y + 4, 3), RR(-top_r * 1.0, top_y - 6, top_r * 1.0, top_y + 6, 4), C(0, top_y - 40, 9)]
    elif hat == "bucket":
        parts += [POLY([(-top_r * 0.42, top_y - 30), (top_r * 0.62, top_y - 30), (top_r * 0.78, top_y + 4), (-top_r * 0.62, top_y + 4)])]
    elif hat == "cap":
        parts += [E(0, top_y - 4, top_r * 0.92, top_r * 0.72), RR(-top_r * 1.05, top_y - 2, top_r * 1.05, top_y + 8, 5), C(top_r * 0.2, top_y - top_r * 0.86, 9)]
    if scarf:
        parts += [RR(-mr * 0.72, ymid - mr - 8, mr * 0.72, ymid - mr + 9, 5), RR(mr * 0.25, ymid - mr - 2, mr * 0.25 + 14, ymid - mr + 30, 4)]
    if hands:
        for sx in (-1, 1):
            parts.append(CAP(sx * mr * 0.8, ymid - mr * 0.1, sx * mr * 1.75, ymid - mr * 0.75, 5.5))
    if nose:
        parts.append(POLY([(top_r * 0.42, yt - 6), (top_r * 0.42, yt + 5), (top_r * 1.35, yt + 7)]))
    if broom:
        # stick from right hand down to ground and up: hand at (x0,y0)
        x0, y0 = mr * 0.85, ymid + mr * 0.15
        parts.append(CAP(x0, y0, x0 + mr * 0.95, y0 - mr * 1.25, 4.5))
        bx, by = x0 + mr * 0.95, y0 - mr * 1.25
        parts.append(POLY([(bx - 6, by + 4), (bx + 6, by - 4), (bx + 22, by - 34), (bx - 20, by - 26)]))
        parts.append(CAP(x0, y0, mr * 1.6, y0 + 6, 5.0))
    if bird:
        # small bird sitting on left hand
        hx, hy = -mr * 1.75, ymid - mr * 0.78
        parts += [E(hx, hy - 10, 11, 8), C(hx - 9, hy - 16, 6), POLY([(hx - 15, hy - 17), (hx - 23, hy - 15), (hx - 15, hy - 13)]), POLY([(hx + 8, hy - 8), (hx + 20, hy - 2), (hx + 9, hy - 3)])]
    return U(parts)

add("snegovik-klassik",    "Снеговик «Классик»",   NCAT, snowman())
add("snegovik-v-shapke",   "Снеговик «В шапке»",   NCAT, snowman(hat="cylinder"))
add("snegovik-s-vedrom",   "Снеговик «С ведром»",  NCAT, snowman(hat="bucket"))
add("snegovik-s-metloy",   "Снеговик «С метлой»",  NCAT, snowman(broom=True, hands=True))
add("snegovik-s-sharfom",  "Снеговик «С шарфом»",  NCAT, snowman(scarf=True))
add("snegovik-s-nosom",    "Снеговик «С носом»",   NCAT, snowman(nose=True, hat="cap"))
add("snegovik-malysh",     "Снеговик «Малыш»",     NCAT, snowman(top_r=30, bot_r=42, two=True, hat="cap"))
add("snegovik-s-ptichkoy", "Снеговик «С птичкой»", NCAT, snowman(hands=True, bird=True, scarf=True))

# ================================================================== ЗВЁЗДЫ (6)
ZCAT = "Звёзды"
add("zvezda-rozhdestvenskaya", "Звезда «Рождественская»", ZCAT, D(STAR(0, 0, 80, 46, 8), STAR(0, 0, 26, 11, 8)))
add("zvezda-vifleemskaya",     "Звезда «Вифлеемская»",    ZCAT, D(STAR(0, 0, 84, 30, 8, phase=-90 + 22.5), C(0, 0, 15)))
add("zvezda-kometa",           "Звезда «Комета»",         ZCAT, U(STAR(22, -8, 40, 17, 5, phase=-90 - 18), CAP(22, -8, -70, 54, 13), CAP(22, -8, -62, 30, 9), CAP(22, -8, -50, 62, 8), CAP(22, -8, -72, 6, 8)))
add("zvezda-polyarnaya",       "Звезда «Полярная»",       ZCAT, D(STAR(0, 0, 86, 26, 4), STAR(0, 0, 26, 11, 4)))
add("zvezda-snezhnaya",        "Звезда «Снежная»",        ZCAT, D(STAR(0, 0, 80, 40, 6), STAR(0, 0, 24, 10, 6)))
add("zvezda-putevodnaya",      "Звезда «Путеводная»",     ZCAT, D(STAR(0, 0, 80, 36, 5).buffer(5, join_style=1).buffer(-5, join_style=1), STAR(0, 6, 26, 11, 5)))

# ================================================================== КОЛОКОЛЬЧИКИ И СВЕЧИ (8)
BCAT = "Колокольчики и свечи"
add("kolokolchik-klassika", "Колокольчик «Классика»", BCAT, bell(64, 88))
add("kolokolchik-s-bantom", "Колокольчик «С бантом»", BCAT, bell(62, 86, bow_on=True))
add("kolokolchik-zvonkiy",  "Колокольчик «Звонкий»",  BCAT, U(bell(60, 84), STAR(0, -62, 16, 7.5, 5)))
add("kolokolchik-ostrolist", "Колокольчик «С остролистом»", BCAT, U(bell(56, 82), E(-30, -58, 22, 9, rot=32), E(30, -58, 22, 9, rot=-32), C(-10, -58, 6.5), C(4, -66, 6.5), C(8, -52, 6.5)))
add("svecha-ogonyok",      "Свеча «Огонёк»",          BCAT, candle(118, 36))
add("svecha-troynaya",     "Свеча «Тройная»",         BCAT, U(MOV(candle(86, 30), -30, 16), candle(118, 34), MOV(candle(72, 28), 30, 23), RR(-50, 53, 50, 71, 7)))
add("svecha-podsvechnik",  "Свеча «В подсвечнике»",   BCAT, candle(104, 34, holder=True))
add("svecha-s-uzorom",     "Свеча «С узором»",        BCAT, candle(112, 40, holes=U(C(0, -6, 7), C(0, 14, 7), C(0, 34, 7))))

# ================================================================== ПОДАРКИ И СЛАДОСТИ (10)
GCAT = "Подарки и сладости"
def gift(bw=42, bh=34, lid=5, bow_s=1.05, cut=None):
    box_ = RR(-bw, -bh + 10, bw, bh + 10, 5)
    lidr = RR(-bw - lid, -bh + 2, bw + lid, -bh + 16, 4)
    g = U(box_, lidr, bow(0, -bh - 2, bow_s))
    if cut is not None:
        g = D(g, cut)
    return g
add("podarok-s-bantom",   "Подарок «С бантом»",   GCAT, gift())
add("podarok-bolshoy",    "Подарок «Большой»",    GCAT, gift(52, 44, 6, 1.35))
add("podarok-goroshek",   "Подарок «Горошек»",    GCAT, gift(42, 34, 5, 0.95, cut=U(*[C(x, y, 5.2) for x, y in [(-28, -4), (-8, -2), (12, -4), (30, 0), (-20, 14), (2, 16), (22, 14), (-32, 26), (-10, 28), (12, 30), (30, 26)]])))
add("podarok-polosatyy",  "Подарок «Полосатый»",  GCAT, gift(42, 34, 5, 0.95, cut=U(*[box(x - 4, -26, x + 4, 46) for x in (-24, -8, 8, 24)])))
add("konfeta-ledenets",   "Конфета «Леденец»",    GCAT, D(U(C(0, -18, 40), CAP(0, 16, 0, 76, 5.5)), LineString([(24 * cos(t * 0.30) * (1 - t / 60.0), -18 + 24 * sin(t * 0.30) * (1 - t / 60.0)) for t in range(0, 58)]).buffer(3.4, cap_style=1)))
add("konfeta-karamelka",  "Конфета «Карамелька»", GCAT, U(E(0, 0, 30, 22), POLY([(-24, 0), (-66, -28), (-54, 0), (-66, 28)]), POLY([(24, 0), (66, -28), (54, 0), (66, 28)])))
add("konfeta-trost",      "Конфета «Трость»",     GCAT, U(I(D(C(-18, -24, 22), C(-18, -24, 10)), box(-60, -80, 4, -24)), CAP(4, -24, 4, 62, 10)))
add("pryanik-chelovechek", "Пряник «Человечек»",  GCAT, D(U(C(0, -46, 20), RR(-22, -30, 22, 22, 10), CAP(-20, -16, -52, -32, 9), CAP(20, -16, 52, -32, 9), CAP(-12, 20, -14, 54, 10), CAP(12, 20, 14, 54, 10)), U(C(0, -12, 5.8), C(0, 4, 5.8), C(0, 20, 5.8))))
add("pryanik-domik",      "Пряник «Домик»",       GCAT, D(U(box(-40, -6, 40, 44), POLY([(-52, -6), (0, -54), (52, -6)]), C(-50, -8, 7), C(50, -8, 7)), U(RR(-11, 16, 11, 44, 5), HEART(0, -14, 10))))
add("pryanik-yolochka",   "Пряник «Ёлочка»",      GCAT, D(fir(72, 98, 3, 8, 10), U(STAR(0, -4, 12, 5.5, 5), C(-14, 42, 5.8), C(12, 44, 5.8), C(0, 66, 5.8), C(-20, 70, 5.5), C(18, 74, 5.5), C(4, 54, 5.5))))

# ================================================================== ВАРЕЖКИ И ШАПКИ (8)
MCAT = "Варежки и шапки"
def mitten(cut=None):
    palm = RR(-30, -36, 30, 34, 16)
    thumb = E(-44, 2, 22, 13, rot=38)
    cuff = RR(-34, 27, 34, 50, 7)
    g = U(palm, thumb, cuff)
    if cut is not None:
        g = D(g, cut)
    return g
add("varezhka-klassika",  "Варежка «Классика»",  MCAT, mitten())
add("varezhka-snezhinka", "Варежка «Снежинка»",  MCAT, mitten(cut=U(MOV(snowflake(17, 6, 1.6, ((0.45, 0.30, 60),), "round", "disk", 0.26), 0, -8), *[C(x, y, 3.6) for x, y in [(-18, 18), (0, 20), (18, 18)]])))
add("varezhka-uzor",      "Варежка «Узор»",      MCAT, mitten(cut=U(*[C(x, y, 5.8) for x, y in [(-17, -22), (0, -26), (17, -22), (-18, -6), (0, -8), (18, -6), (-17, 10), (0, 12), (17, 10)]])))
def sock(cut=None):
    leg = RR(-24, -62, 22, 8, 8)
    foot = RR(-24, -4, 62, 32, 16)
    toe = E(48, 14, 18, 18)
    g = U(leg, foot, toe)
    if cut is not None:
        g = D(g, cut)
    return g
add("nosok-polosatyy",    "Носок «Полосатый»",   MCAT, sock(cut=U(box(-14, -48, 14, -40), box(-14, -30, 14, -22), box(-14, -12, 14, -4), box(26, 8, 36, 26), box(40, 8, 50, 26))))
add("nosok-uzor",         "Носок «Узор»",        MCAT, sock(cut=U(*[C(x, y, 5.8) for x, y in [(-10, -46), (8, -46), (-2, -32), (-14, -18), (6, -18)]], C(24, 14, 5.6), C(44, 14, 5.6), ring_hole(0, 14, 9, 4.5))))
def hat(pom=True, fold=False, cut=None):
    dome = I(E(0, 0, 46, 46), box(-60, -80, 60, 2))
    brim = RR(-52, -6 if not fold else -12, 52, 18, 9)
    g = U(dome, brim)
    if pom:
        g = U(g, C(0, -52, 14))
    if cut is not None:
        g = D(g, cut)
    return g
add("shapka-s-pomponom",  "Шапка «С помпоном»",  MCAT, hat())
add("shapka-teplaya",     "Шапка «Тёплая»",      MCAT, hat(fold=True, cut=U(*[C(x, y, 5.6) for x, y in [(-30, -2), (-10, -2), (10, -2), (30, -2)]])))
add("kolpak-gnoma",       "Колпак гнома",        MCAT, U(POLY([(-32, 24), (0, -62), (32, 24)]), C(0, -72, 13), RR(-40, 16, 40, 32, 8)))

# ================================================================== СКАЗОЧНЫЕ ГЕРОИ (12)
HCAT = "Сказочные герои"
def soft(g, r=4.0):
    return g.buffer(r, join_style=1, quad_segs=10).buffer(-r, join_style=1, quad_segs=10)

_dm_coat = I(E(0, 34, 58, 50), box(-80, -10, 80, 70))
_dm_beard = soft(POLY([(-26, -44), (26, -44), (22, -10), (0, 12), (-22, -10)]), 5)
_dm_hat = U(E(0, -86, 28, 30), E(0, -62, 36, 11))
add("ded-moroz", "Дед Мороз", HCAT, U(_dm_coat, C(0, -52, 26), _dm_beard, _dm_hat, C(24, -110, 11), E(-60, 20, 17, 13, rot=-20), E(60, 20, 17, 13, rot=20)))
_sg_coat = soft(POLY([(-48, 72), (-30, 4), (0, -6), (30, 4), (48, 72)]), 8)
add("snegurochka", "Снегурочка", HCAT, U(_sg_coat, C(0, -52, 23), POLY([(-32, -70), (0, -118), (32, -70)]), E(0, -70, 34, 10), E(0, -34, 30, 11), CAP(28, -24, 40, 36, 9), C(42, 44, 9)))
add("gnom-boroda", "Гном «С бородой»", HCAT, U(POLY([(-30, -26), (0, -118), (30, -26)]), C(6, -124, 12), E(0, -24, 13, 11), E(0, 8, 34, 32), E(0, 52, 28, 20), E(-22, 70, 15, 9), E(22, 70, 15, 9), E(-36, 6, 12, 16), E(36, 6, 12, 16)))
add("gnom-zimniy", "Гном «Зимний»", HCAT, U(POLY([(-32, -24), (-6, -122), (24, -24)]), C(-12, -126, 12), E(0, -22, 13, 11), E(0, 8, 36, 30), E(0, 48, 30, 18), E(-22, 68, 15, 9), E(22, 68, 15, 9), STAR(4, 30, 14, 6.5, 5)))
add("gnom-s-yolochkoy", "Гном «С ёлочкой»", HCAT, U(POLY([(-26, -24), (0, -120), (26, -24)]), C(4, -126, 12), E(0, -22, 12, 10), E(0, 6, 30, 28), MOV(fir(30, 46, 2, 5, 6), 34, 24), CAP(22, 14, 34, 8, 7), E(-8, 50, 22, 16), E(-22, 68, 14, 9), E(14, 68, 14, 9)))
def deer_head(ax=0, ay=0, s=1.0):
    parts = [E(0, 18, 24, 30), E(0, 42, 19, 20), E(-30, -4, 16, 8, rot=-24), E(30, -4, 16, 8, rot=24),
             E(0, 54, 12, 9)]
    for sx in (-1, 1):
        parts += [CAP(sx * 10, -8, sx * 30, -72, 5.5), CAP(sx * 20, -38, sx * 46, -52, 4.5), CAP(sx * 25, -56, sx * 10, -74, 4.5), CAP(sx * 27, -62, sx * 44, -86, 4.5)]
    g = U(parts)
    return MOV(SC(g, s), ax, ay)
add("olen-rogatyy", "Олень «Рогатый»", HCAT, U(deer_head()))
_ol_body = E(0, 16, 46, 26)
add("olen-lesnoy", "Олень «Лесной»", HCAT, U(_ol_body, CAP(32, 4, 46, -44, 13), deer_head(50, -52, 0.72), CAP(-26, 34, -28, 66, 6.5), CAP(-8, 36, -8, 68, 6.5), CAP(14, 36, 16, 68, 6.5), CAP(32, 32, 36, 64, 6.5), E(-46, 2, 11, 8)))
_bird = [E(0, 6, 34, 25), C(-26, -18, 18), POLY([(-42, -20), (-58, -13), (-42, -9)]), E(8, 4, 22, 13, rot=-14), POLY([(26, 0), (64, -16), (66, 12)]), E(-6, 36, 9, 6), E(8, 36, 9, 6)]
add("snegir", "Снегирь", HCAT, U(*_bird, CAP(-60, 30, 62, 28, 4.5), CAP(-12, 26, -8, 30, 4), CAP(8, 26, 12, 30, 4)))
add("snegir-na-vetke", "Снегирь на ветке", HCAT, U(*_bird, CAP(-66, 30, 68, 26, 5), CAP(-40, 30, -54, 50, 4), CAP(20, 28, 36, 48, 4),
    C(36, 54, 7), C(50, 52, 7), C(44, 64, 7), C(-28, 58, 6), C(-14, 52, 6)))
add("pingvin-s-sharfom", "Пингвин «С шарфом»", HCAT, D(U(E(0, 0, 38, 52), E(-42, 2, 12, 30, rot=-14), E(42, 2, 12, 30, rot=14), POLY([(22, -32), (48, -24), (22, -16)]), E(-18, 56, 17, 8), E(18, 56, 17, 8), RR(-34, -30, 34, -12, 5), RR(18, -18, 34, 16, 4)), E(0, 10, 25, 34)))
add("zayka-s-podarkom", "Зайка с подарком", HCAT, U(C(0, -40, 24), E(-13, -86, 9, 30, rot=-8), E(13, -86, 9, 30, rot=8), E(0, 8, 30, 34), E(-24, 34, 13, 10), E(-18, 50, 15, 8), RR(-18, 8, 22, 46, 5), RR(-22, 4, 26, 14, 3), bow(2, 0, 0.55)))
_nd_hat = RR(-17, -126, 17, -96, 4)
_nd_brim = RR(-22, -100, 22, -92, 3)
_nd_head = RR(-18, -92, 18, -58, 7)
_nd_body = RR(-27, -58, 27, 8, 7)
_nd_legs = U(RR(-25, 8, -4, 62, 4), RR(4, 8, 25, 62, 4), RR(-29, 58, -4, 70, 3), RR(4, 58, 29, 70, 3))
add("shchelkunchik", "Щелкунчик", HCAT, D(U(_nd_hat, _nd_brim, _nd_head, _nd_body, _nd_legs, RR(-36, -52, 36, -36, 8), RR(-64, -46, 64, -32, 6), RR(30, -46, 44, -8, 5)), U(box(-8, -22, 8, -14), C(0, -40, 5), C(0, -30, 5), box(-7, -80, 7, -74))))

# ================================================================== ЗИМНИЕ СЮЖЕТЫ (6)
WCAT = "Зимние сюжеты"
add("pryanichnyy-domik", "Пряничный домик", WCAT, D(U(box(-46, -10, 46, 48), POLY([(-58, -10), (0, -60), (58, -10)]), C(-46, -10, 11), C(46, -10, 11), C(0, -60, 10), RR(20, -60, 36, -36, 3)),
    U(RR(-13, 16, 13, 48, 6), C(0, 4, 12), STAR(0, -26, 12, 5.5, 5))))
add("izbushka", "Избушка", WCAT, U(box(-48, -6, 48, 46), POLY([(-58, -6), (0, -56), (58, -6)]), C(-46, -6, 10), C(46, -6, 10), RR(24, -56, 40, -32, 3), C(32, -62, 9), C(40, -80, 11), C(46, -100, 13)))
_runner = U(CAP(-66, 26, 46, 26, 5), I(D(C(-62, 12, 15), C(-62, 12, 7.5)), box(-90, 0, -46, 30)))
add("sani", "Сани", WCAT, U(_runner, CAP(-44, 26, -44, 0, 4.5), CAP(28, 26, 28, 0, 4.5), RR(-48, -12, 46, 4, 5), RR(34, -56, 46, 0, 6), CAP(40, -52, 58, -50, 5)))
_bar = RR(-72, -34, 72, -16, 5)
_ic = U(*[POLY([(x - w, -18), (x + w, -18), (x + 1.5, -18 + h)]) for x, w, h in [(-62, 8, 20), (-44, 9, 44), (-24, 10, 30), (-4, 9, 54), (16, 10, 34), (36, 9, 48), (56, 8, 22)]])
add("sosulki", "Сосульки", WCAT, U(_bar, _ic))
add("mesyats", "Месяц со звёздочкой", WCAT, U(D(C(0, 0, 66), C(34, -16, 60)), STAR(22, -20, 24, 11, 5, phase=-90 - 12)))
add("snezhnyy-shar", "Снежный шар", WCAT, D(U(C(0, -18, 60), RR(-24, 34, 24, 46, 4), POLY([(-40, 44), (40, 44), (54, 66), (-54, 66)])),
    U(MOV(fir(44, 62, 2, 6, 7), 0, -48), C(-30, -38, 5), C(30, -42, 5), C(-22, -56, 4), C(28, -60, 4), C(-2, -64, 4))))

print("designs:", len(DESIGNS))

# ------------------------------------------------------------------ finalize & export
from shapely.geometry import Polygon as _Poly

def finalize(g):
    g = g.buffer(0)
    if g.is_empty:
        return None
    if g.geom_type == "MultiPolygon":
        g = max(g.geoms, key=lambda p: p.area)
    # close small seams
    g2 = g.buffer(1.0, join_style=1).buffer(-1.0, join_style=1)
    if g2.geom_type == "MultiPolygon":
        g2 = max(g2.geoms, key=lambda p: p.area)
    if g2.geom_type == "Polygon" and g2.area > 0.6 * g.area:
        g = g2
    mnx, mny, mxx, mxy = g.bounds
    g = affinity.translate(g, -mnx, -mny)
    return g

def ring_pts(coords, prec=2):
    pts = [(round(x, prec), round(y, prec)) for x, y in coords]
    if len(pts) > 1 and pts[0] == pts[-1]:
        pts = pts[:-1]
    return pts

def ring_cmds(pts):
    out = [["M", pts[0][0], pts[0][1]]]
    for x, y in pts[1:]:
        out.append(["L", x, y])
    out.append(["Z"])
    return out

cat_items = []
shapes = {}
curves = {}
from shapely.geometry import LineString as _LS

bad = []
for i, (slug, name, cat, g) in enumerate(DESIGNS, 1):
    g = finalize(g)
    if g is None or g.is_empty:
        bad.append((slug, "empty")); continue
    w = g.bounds[2]; h = g.bounds[3]
    if w < 15 or h < 15:
        bad.append((slug, "tiny %.1fx%.1f" % (w, h))); continue
    gid = "x_" + slug
    sku = "EX-%02d" % i
    # render pts (outer + holes)
    gs = g.simplify(0.15, preserve_topology=True)
    pts = ring_pts(gs.exterior.coords, 2)
    # cavs (окна для мозаики) — только заметные вырезы; мелкие дырочки для подвеса/глазки остаются только в PDF-контуре
    cavs = []
    for r in gs.interiors:
        rp = ring_pts(r.coords, 2)
        if len(rp) >= 4 and abs(Polygon(rp).area) >= 80.0:
            cavs.append(rp)
    shapes[gid] = {"w": round(w, 1), "h": round(h, 1), "pts": pts, "source": {"extra": 1}, "fill": 0.6}
    if cavs:
        shapes[gid]["cavs"] = cavs
    # pdf curves (finer simplify)
    gc = g.simplify(0.2, preserve_topology=True)
    cmds = []
    for r in [gc.exterior] + list(gc.interiors):
        cmds.extend(ring_cmds(ring_pts(r.coords, 1)))
    curves[slug] = {"bw": round(w, 2), "bh": round(h, 2), "cmds": cmds, "holes": [], "src": "extra"}
    cat_items.append({"id": 1000 + i, "slug": slug, "gid": gid, "name": name, "category": cat, "sku": sku,
                      "w": int(round(w)), "h": int(round(h)), "extra": True})

print("valid:", len(cat_items), "bad:", bad)
if "--preview" in sys.argv:
    from PIL import Image, ImageDraw, ImageFont
    OUT = r"C:\Users\sale81\FavokaWork\extra_preview"
    os.makedirs(OUT, exist_ok=True)
    cols, rows, cell = 10, 10, 190
    font = ImageFont.truetype(r"C:\Windows\Fonts\arial.ttf", 12)
    for part in range(0, len(DESIGNS), 50):
        im = Image.new("RGB", (cols * cell, rows * cell), "white")
        dr = ImageDraw.Draw(im)
        for k, (slug, name, cat, g) in enumerate(DESIGNS[part:part + 50]):
            g = finalize(g)
            cx = (k % cols) * cell; cy = (k // cols) * cell
            if g is None or g.is_empty: continue
            w = g.bounds[2]; h = g.bounds[3]; sc = (cell - 34) / max(w, h)
            ox = cx + (cell - w * sc) / 2; oy = cy + 4 + (cell - 34 - h * sc) / 2
            def tr(ring):
                return [(ox + x * sc, oy + y * sc) for x, y in ring.coords]
            poly = tr(g.exterior)
            dr.polygon(poly, fill=(0, 158, 224), outline=(20, 20, 20))
            for r in g.interiors:
                dr.polygon(tr(r), fill="white", outline=(20, 20, 20))
            dr.text((cx + 4, cy + cell - 16), "%d %s" % (part + k + 1, slug[:24]), fill=(0, 0, 0), font=font)
        im.save(os.path.join(OUT, "sheet_%d.png" % (part // 50)))
    print("preview saved")

if "--write" in sys.argv:
    json.dump(cat_items, open(os.path.join(DATA, "extra_catalog.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    json.dump(shapes, open(os.path.join(DATA, "extra_shapes.json"), "w", encoding="utf-8"), ensure_ascii=False)
    json.dump(curves, open(os.path.join(DATA, "extra_curves.json"), "w", encoding="utf-8"), ensure_ascii=False)
    print("written extra_catalog/shapes/curves")
