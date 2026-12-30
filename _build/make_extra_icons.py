# -*- coding: utf-8 -*-
"""«Другие формочки» (Экстра) по листу новогодних значков (extra_icons_src.jpg, 8x12=96 значков).

Берём подходящие для фанерной формочки значки (цельный силуэт без глаз/носов и мелких линий,
достаточно «толстый» для камешков ~11.5 мм), обводим силуэт по контуру, кладём в мм.
Каждая формочка = внешний контур (силуэт) + внутренняя полость (offset внутрь на ширину бортика),
полость передаётся в cavs (как у старых экстра-формочек), поэтому мозаика заполняет весь силуэт.

Outputs: build/data/extra_catalog.json, extra_shapes.json, extra_curves.json
Usage: python make_extra_icons.py [--write] [--preview]
"""
import os, sys, json, math
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import Polygon
from shapely.ops import unary_union
from shapely import affinity

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data")
SRC = os.path.join(DATA, "extra_icons_src.jpg")

CATS = ["Ёлочки", "Шары", "Снежинки", "Звёзды", "Колокольчики и свечи", "Снеговики",
        "Сказочные герои", "Звери и птицы", "Подарки и сладости", "Варежки и шапки", "Зимние сюжеты"]

# (номер значка на листе 1..96, slug, название, категория)
ITEMS = [
    (1, "ex-yolochka", "Ёлочка", "Ёлочки"),
    (3, "ex-yolochka-pushistaya", "Ёлочка пушистая", "Ёлочки"),
    (9, "ex-yolochka-yarusnaya", "Ёлочка ярусная", "Ёлочки"),
    (23, "ex-yolochka-prostaya", "Ёлочка простая", "Ёлочки"),
    (26, "ex-yolochka-s-makushkoy", "Ёлочка с макушкой", "Ёлочки"),
    (17, "ex-shar-klassika", "Шар классический", "Шары"),
    (20, "ex-shar-s-uzorom", "Шар с узором", "Шары"),
    (21, "ex-shar-kaplya", "Шар-капля", "Шары"),
    (24, "ex-shar-sosulka", "Шар-сосулька", "Шары"),
    (25, "ex-shar-shishka", "Шар-шишка", "Шары"),
    (27, "ex-snezhinka-pushistaya", "Снежинка пушистая", "Снежинки"),
    (28, "ex-snezhinka-reznaya", "Снежинка резная", "Снежинки"),
    (40, "ex-snezhinka-luchistaya", "Снежинка лучистая", "Снежинки"),
    (29, "ex-zvezda", "Звезда", "Звёзды"),
    (95, "ex-zvezda-puhlaya", "Звезда пухлая", "Звёзды"),
    (30, "ex-zvezda-padayushchaya", "Звезда падающая", "Звёзды"),
    (31, "ex-mesyats", "Месяц", "Звёзды"),
    (32, "ex-polumesyats", "Полумесяц", "Звёзды"),
    (19, "ex-kolokolchik-s-bantom", "Колокольчик с бантом", "Колокольчики и свечи"),
    (92, "ex-kolokolchik-v-bante", "Колокольчик в банте", "Колокольчики и свечи"),
    (93, "ex-kolokolchik-naryadnyy", "Колокольчик нарядный", "Колокольчики и свечи"),
    (77, "ex-svecha", "Свеча", "Колокольчики и свечи"),
    (78, "ex-svecha-s-padubom", "Свеча с падубом", "Колокольчики и свечи"),
    (79, "ex-svecha-na-podsvechnike", "Свеча на подсвечнике", "Колокольчики и свечи"),
    (2, "ex-snegovik-s-vetochkami", "Снеговик с веточками", "Снеговики"),
    (57, "ex-snegovik-v-shlyape", "Снеговик в шляпе", "Снеговики"),
    (4, "ex-ded-moroz", "Дед Мороз", "Сказочные герои"),
    (7, "ex-dedushka-moroz", "Дедушка Мороз", "Сказочные герои"),
    (5, "ex-snegurochka", "Снегурочка", "Сказочные герои"),
    (33, "ex-pryanichnyy-chelovechek", "Пряничный человечек", "Сказочные герои"),
    (34, "ex-pryanichnaya-devochka", "Пряничная девочка", "Сказочные герои"),
    (56, "ex-angel", "Ангел", "Сказочные герои"),
    (90, "ex-angel-s-nimbom", "Ангел с нимбом", "Сказочные герои"),
    (64, "ex-shchelkunchik", "Щелкунчик", "Сказочные герои"),
    (49, "ex-pingvin", "Пингвин", "Звери и птицы"),
    (50, "ex-belyy-medved", "Белый медведь", "Звери и птицы"),
    (58, "ex-belyy-mishka", "Белый мишка", "Звери и птицы"),
    (51, "ex-snegir", "Снегирь", "Звери и птицы"),
    (59, "ex-ptichka", "Птичка", "Звери и птицы"),
    (52, "ex-sova", "Сова", "Звери и птицы"),
    (60, "ex-lisa", "Лиса", "Звери и птицы"),
    (61, "ex-belka", "Белка", "Звери и птицы"),
    (62, "ex-zaychik", "Зайчик", "Звери и птицы"),
    (63, "ex-mishka", "Мишка", "Звери и птицы"),
    (94, "ex-koshka", "Кошка", "Звери и птицы"),
    (11, "ex-meshok-s-podarkami", "Мешок с подарками", "Подарки и сладости"),
    (22, "ex-bant", "Бант", "Подарки и сладости"),
    (36, "ex-ledenets-trost", "Леденец-трость", "Подарки и сладости"),
    (37, "ex-ledenets-na-palochke", "Леденец на палочке", "Подарки и сладости"),
    (38, "ex-pechenye", "Печенье", "Подарки и сладости"),
    (73, "ex-podarok-s-bantom", "Подарок с бантом", "Подарки и сладости"),
    (74, "ex-podarok-korobka", "Подарок-коробка", "Подарки и сладости"),
    (75, "ex-podarok-kvadratnyy", "Подарок квадратный", "Подарки и сладости"),
    (8, "ex-varezhki-na-verevochke", "Варежки на верёвочке", "Варежки и шапки"),
    (10, "ex-varezhka", "Варежка", "Варежки и шапки"),
    (53, "ex-varezhka-s-uzorom", "Варежка с узором", "Варежки и шапки"),
    (47, "ex-shapka", "Шапка", "Варежки и шапки"),
    (54, "ex-shapka-s-pomponom", "Шапка с помпоном", "Варежки и шапки"),
    (55, "ex-shapka-teplaya", "Шапка тёплая", "Варежки и шапки"),
    (48, "ex-naushniki", "Наушники", "Варежки и шапки"),
    (6, "ex-shuba", "Шуба", "Зимние сюжеты"),
    (14, "ex-sani", "Сани", "Зимние сюжеты"),
    (18, "ex-snezhnyy-shar-s-yolkoy", "Снежный шар с ёлкой", "Зимние сюжеты"),
    (89, "ex-snezhnyy-shar", "Снежный шар", "Зимние сюжеты"),
    (35, "ex-pryanichnyy-domik", "Пряничный домик", "Зимние сюжеты"),
    (86, "ex-pryanichnyy-domik-s-truboy", "Пряничный домик с трубой", "Зимние сюжеты"),
    (87, "ex-domik-v-snegu", "Домик в снегу", "Зимние сюжеты"),
    (41, "ex-novogodniy-nosok", "Новогодний носок", "Зимние сюжеты"),
    (42, "ex-sapog", "Сапог", "Зимние сюжеты"),
    (43, "ex-konyok", "Конёк", "Зимние сюжеты"),
    (69, "ex-shampanskoe", "Шампанское", "Зимние сюжеты"),
    (70, "ex-shampanskoe-igristoe", "Шампанское игристое", "Зимние сюжеты"),
    (71, "ex-bokaly", "Бокалы", "Зимние сюжеты"),
    (76, "ex-fonar", "Фонарь", "Зимние сюжеты"),
    (81, "ex-venok", "Венок", "Зимние сюжеты"),
    (82, "ex-padub", "Падуб", "Зимние сюжеты"),
    (84, "ex-shishka", "Шишка", "Зимние сюжеты"),
    (85, "ex-zhelud", "Жёлудь", "Зимние сюжеты"),
    (91, "ex-truba", "Труба", "Зимние сюжеты"),
]
CAT_ORDER = {c: i for i, c in enumerate(CATS)}
_order = {id(t): i for i, t in enumerate(ITEMS)}
ITEMS.sort(key=lambda t: (CAT_ORDER[t[3]], _order[id(t)]))

S = 4            # апскейл кропа перед обводкой
SIGMA = 3.2      # сглаживание силуэта (px при 4x)
MIN_TARGET = 120.0
BIG_TARGET = 140.0
EPS_SIMPLIFY = 0.16

# --- «дружелюбная к камешку» геометрия: все углы скруглены, узкие проходы утолщены ---
STONE_THIN_R = 6.0    # что считаем «тонкой частью» силуэта (рога, ножки бокалов, лучи снежинок, веточки)
STONE_DILATE = 6.5    # на сколько раздуваем тонкие части (толщина +13 мм)
STONE_T = 2.5         # общее лёгкое утолщение силуэта (толщина +5 мм)
STONE_RIM = 4.5       # ширина фанерного бортика вокруг полости
STONE_OPEN = 6.0      # полость: opening радиусом 6 мм => минимальная ширина «прохода» 12 мм (камешек ~11.5 мм)
STONE_CLOSE = 3.0     # скругление вогнутых углов полости (радиус 3 мм)
QSEG = 12


def row_bands(ink_b, min_gap=14, min_len=40):
    prof = ink_b.sum(axis=1)
    idx = np.where(prof > 0)[0]
    res, s, p = [], idx[0], idx[0]
    for v in idx[1:]:
        if v - p > min_gap:
            if p - s + 1 >= min_len:
                res.append((int(s), int(p)))
            s = v
        p = v
    if p - s + 1 >= min_len:
        res.append((int(s), int(p)))
    return res


def trace_one(im, idx, rb, xb):
    """Значок idx (1..96) -> shapely Polygon в мм (готовый силуэт, без дырок)."""
    r, c = (idx - 1) // 8, (idx - 1) % 8
    x0, x1 = xb[c], xb[c + 1]
    y0, y1 = max(0, rb[r][0] - 14), min(im.size[1], rb[r][1] + 14)
    crop = np.array(im.crop((x0, y0, x1, y1)).convert("RGB"))
    gray = cv2.cvtColor(crop, cv2.COLOR_RGB2GRAY)
    up = cv2.resize(gray, None, fx=S, fy=S, interpolation=cv2.INTER_CUBIC)
    _, th = cv2.threshold(up, 0, 255, cv2.THRESH_BINARY_INV | cv2.THRESH_OTSU)
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
    ink = cv2.morphologyEx(th, cv2.MORPH_CLOSE, k)
    n, lab, st, _ = cv2.connectedComponentsWithStats(ink, 8)
    ink2 = np.zeros_like(ink)
    for i in range(1, n):
        if st[i, cv2.CC_STAT_AREA] >= 40:
            ink2[lab == i] = 255
    ink = ink2
    ff = ink.copy()
    hh, ww = ff.shape
    m = np.zeros((hh + 2, ww + 2), np.uint8)
    cv2.floodFill(ff, m, (0, 0), 128)
    sil = ((ff != 128)).astype(np.uint8) * 255
    # оставляем только основную компоненту (одиночные куски отпадают)
    n, lab, st, _ = cv2.connectedComponentsWithStats(sil, 8)
    if n < 2:
        raise RuntimeError("empty silhouette")
    main_i = max(range(1, n), key=lambda i: st[i, cv2.CC_STAT_AREA])
    main = (lab == main_i).astype(np.uint8) * 255
    # сглаживание + лёгкая чистка
    blur = cv2.GaussianBlur(main, (0, 0), SIGMA)
    sm = (blur > 127).astype(np.uint8) * 255
    sm = cv2.morphologyEx(sm, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    cnts, _ = cv2.findContours(sm, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    cnt = max(cnts, key=cv2.contourArea)[:, 0, :].astype(np.float64)
    minx, miny = cnt[:, 0].min(), cnt[:, 1].min()
    cnt = cnt - np.array([minx, miny])
    bw, bh = cnt[:, 0].max(), cnt[:, 1].max()
    target = BIG_TARGET if min(bw, bh) / max(bw, bh) < 0.62 else MIN_TARGET
    s = target / max(bw, bh)
    poly = Polygon(cnt * s).buffer(0)
    if poly.geom_type == "MultiPolygon":
        poly = max(poly.geoms, key=lambda g: g.area)
    poly = Polygon(poly.exterior)          # без внутренних дырок
    poly = poly.simplify(EPS_SIMPLIFY, preserve_topology=True)
    # лёгкое скругление углов (сглаживает ступеньки растра)
    poly = poly.buffer(0.30, join_style=1, quad_segs=4).buffer(-0.30, join_style=1, quad_segs=4)
    poly = poly.buffer(0)
    if poly.geom_type == "MultiPolygon":
        poly = max(poly.geoms, key=lambda g: g.area)
    poly = Polygon(poly.exterior)
    mnx, mny = poly.bounds[0], poly.bounds[1]
    poly = affinity.translate(poly, -mnx, -mny)
    return poly


def ring_pts(coords, prec=2):
    pts = [(round(x, prec), round(y, prec)) for x, y in coords]
    if len(pts) > 1 and pts[0] == pts[-1]:
        pts = pts[:-1]
    # убрать дубли подряд
    out = [pts[0]]
    for p in pts[1:]:
        if p != out[-1]:
            out.append(p)
    if len(out) > 2 and out[0] == out[-1]:
        out.pop()
    return out


def ring_cmds(pts):
    out = [["M", pts[0][0], pts[0][1]]]
    for x, y in pts[1:]:
        out.append(["L", x, y])
    out.append(["Z"])
    return out


def clamp(v, a, b):
    return max(a, min(b, v))


def stone_shape(S):
    """Силуэт значка -> (внешний контур, полость) в мм: углы скруглены, узкие проходы утолщены
    (или отброшены, если сквозь них не пролезет камешек ~11.5 мм), бортик равномерный 4.5 мм."""
    Q = QSEG
    # 1) тонкие части (уже 12 мм) раздуваем, чтобы они стали толстыми и скруглёнными
    op = S.buffer(-STONE_THIN_R, join_style=1, quad_segs=Q).buffer(STONE_THIN_R, join_style=1, quad_segs=Q)
    thin = S.difference(op)
    if (not thin.is_empty) and thin.area > 1.0:
        S = unary_union([S, thin.buffer(STONE_DILATE, join_style=1, quad_segs=Q)])
    # 2) общее лёгкое утолщение + скругление всех наружных углов
    S = S.buffer(STONE_T, join_style=1, quad_segs=Q)
    # 3) полость = силуэт минус бортик
    C = S.buffer(-(STONE_RIM + STONE_T), join_style=1, quad_segs=Q)
    if C.is_empty or C.area < 60:
        return None
    # 4) скругление вогнутых углов полости, затем opening: убирает всё, что уже 12 мм,
    #    и скругляет выпуклые углы радиусом 6 мм (острых концов не остаётся)
    C = C.buffer(STONE_CLOSE, join_style=1, quad_segs=Q).buffer(-STONE_CLOSE, join_style=1, quad_segs=Q)
    if C.is_empty or C.area < 60:
        return None
    C = C.buffer(-STONE_OPEN, join_style=1, quad_segs=Q).buffer(STONE_OPEN, join_style=1, quad_segs=Q)
    if C.is_empty or C.area < 60:
        return None
    polys = [C] if C.geom_type == "Polygon" else [q for q in C.geoms if q.geom_type == "Polygon"]
    polys.sort(key=lambda q: q.area, reverse=True)
    tot = sum(q.area for q in polys)
    kept = [q for q in polys if q.area >= max(120.0, 0.10 * tot)]
    if not kept:
        return None
    cav = unary_union(kept)
    if cav.geom_type == "MultiPolygon":
        # близкие куски склеиваем округлой перемычкой шириной ~2*RIM
        cav2 = cav.buffer(STONE_RIM + 2.0, join_style=1, quad_segs=Q).buffer(-(STONE_RIM + 2.0), join_style=1, quad_segs=Q)
        cav = cav2 if cav2.geom_type == "Polygon" else max(cav2.geoms, key=lambda q: q.area)
    if cav.is_empty or cav.geom_type != "Polygon":
        return None
    cav = Polygon(cav.exterior)
    # 5) наружный контур = полость + равномерный бортик (все наружные углы скруглены)
    outer = cav.buffer(STONE_RIM, join_style=1, quad_segs=16)
    if outer.is_empty or outer.geom_type != "Polygon":
        return None
    outer = Polygon(outer.exterior)
    # 6) масштабируем под целевой размер (120 мм, вытянутые — 140 мм)
    mnx, mny, mxx, mxy = outer.bounds
    w = mxx - mnx; h = mxy - mny
    if w < 10 or h < 10:
        return None
    target = BIG_TARGET if min(w, h) / max(w, h) < 0.62 else MIN_TARGET
    sc = target / max(w, h)
    outer = affinity.scale(affinity.translate(outer, -mnx, -mny), sc, sc, origin=(0, 0))
    cav = affinity.scale(affinity.translate(cav, -mnx, -mny), sc, sc, origin=(0, 0))
    outer = outer.simplify(0.10, preserve_topology=True)
    cav = cav.simplify(0.10, preserve_topology=True)
    return outer, cav


def build():
    im = Image.open(SRC).convert("RGB")
    W, H = im.size
    g = np.array(im.convert("L"))
    ink0 = cv2.medianBlur((g < 170).astype(np.uint8) * 255, 3) > 127
    rb = row_bands(ink0)
    assert len(rb) == 12, rb
    xb = [round(j * W / 8.0) for j in range(9)]
    cat_items, shapes, curves, bad = [], {}, {}, []
    for n, (icon, slug, name, cat) in enumerate(ITEMS, 1):
        try:
            raw = trace_one(im, icon, rb, xb)
        except Exception as e:
            bad.append((icon, slug, "trace: %s" % e)); continue
        res = stone_shape(raw)
        if res is None:
            bad.append((icon, slug, "stone_shape failed")); continue
        outer, cav = res
        w = outer.bounds[2]; h = outer.bounds[3]
        gid = "x_" + slug
        sku = "EX-%02d" % n
        pts = ring_pts(outer.exterior.coords, 2)
        cavr = ring_pts(cav.exterior.coords, 2)
        if len(pts) < 4 or len(cavr) < 4:
            bad.append((icon, slug, "rings too short")); continue
        shapes[gid] = {"w": round(w, 1), "h": round(h, 1), "pts": pts, "source": {"extra": 1, "icon": icon}, "fill": 0.6, "cavs": [cavr]}
        curves[slug] = {"bw": round(w, 2), "bh": round(h, 2), "cmds": ring_cmds(ring_pts(outer.exterior.coords, 1)), "holes": [], "src": "extra"}
        cat_items.append({"id": 1000 + len(cat_items) + 1, "slug": slug, "gid": gid, "name": name, "category": cat, "sku": sku,
                          "w": int(round(w)), "h": int(round(h)), "extra": True})
        print("%s %-28s %-24s icon %2d  %.1f x %.1f mm  pts %d  cavA %.0f" % (sku, slug, name, icon, w, h, len(pts), cav.area))
    return cat_items, shapes, curves, bad


if __name__ == "__main__":
    cat_items, shapes, curves, bad = build()
    print("valid:", len(cat_items), "bad:", bad)
    from collections import Counter
    print("cats:", dict(Counter(it["category"] for it in cat_items)))
    if "--preview" in sys.argv:
        OUT = r"C:\Users\sale81\FavokaWork\extra_icons\preview"
        os.makedirs(OUT, exist_ok=True)
        cols, cell = 8, 200
        rows = (len(cat_items) + cols - 1) // cols
        sheet = Image.new("RGB", (cols * cell, rows * (cell + 8)), "white")
        dr = ImageDraw.Draw(sheet)
        font = ImageFont.truetype(r"C:\Windows\Fonts\arial.ttf", 11)
        by_gid = {it["gid"]: it for it in cat_items}
        for k, it in enumerate(cat_items):
            sh = shapes[it["gid"]]
            pts = sh["pts"]; w = sh["w"]; h = sh["h"]
            sc = (cell - 30) / max(w, h)
            cx = (k % cols) * cell; cy = (k // cols) * (cell + 8)
            ox = cx + (cell - w * sc) / 2; oy = cy + 16 + (cell - 30 - h * sc) / 2
            dr.polygon([(ox + x * sc, oy + y * sc) for x, y in pts], fill=(0, 150, 165), outline=(20, 20, 20))
            for c in sh.get("cavs", []):
                dr.polygon([(ox + x * sc, oy + y * sc) for x, y in c], fill=(240, 220, 170), outline=(120, 90, 50))
            dr.text((cx + 3, cy + 2), "%s %s" % (it["sku"], it["name"][:22]), fill=(0, 0, 0), font=font)
        for part in range(0, rows, 6):
            sheet.crop((0, part * (cell + 8), cols * cell, min(rows, part + 6) * (cell + 8))).save(os.path.join(OUT, "icons_sheet_%d.png" % (part // 6)))
        print("preview saved")
    if "--write" in sys.argv:
        json.dump(cat_items, open(os.path.join(DATA, "extra_catalog.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
        json.dump(shapes, open(os.path.join(DATA, "extra_shapes.json"), "w", encoding="utf-8"), ensure_ascii=False)
        json.dump(curves, open(os.path.join(DATA, "extra_curves.json"), "w", encoding="utf-8"), ensure_ascii=False)
        print("written extra_catalog/shapes/curves")
