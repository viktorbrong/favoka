# -*- coding: utf-8 -*-
"""Extract exact cubic-Bezier contours for the NEW figures found in
«Тут все для фавоки но без космонавта 2023.cdr» (imported to FavokaWork/newbatch/p2_stripped.svg).

For each new figure: outer contour + selected cavity subpaths (exact cubic Béziers, mm, y down,
normalized to the outer bbox origin) + flattened polylines for image rendering.

Output: build/data/chess_pieces.json is left untouched; new data -> build/data/new2023_pieces.json
"""
import os, sys, json, math, re
import xml.etree.ElementTree as ET
sys.path.insert(0, r"C:\Users\sale81\ScaleBot\python\Lib\site-packages")
from svgpathtools import parse_path, Line, CubicBezier, QuadraticBezier, Arc

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data")
SVG = r"C:\Users\sale81\FavokaWork\newbatch\p2_stripped.svg"
MM = 25.4 / 72.0

# slug, source path id, outer subpath index, cavity subpath indices, name, category
ITEMS = [
    ("yashcheritsa",   "path638", 0, [1],            "Ящерица",         "Звери"),
    ("vozdushnyy-shar", "path255", 0, [],            "Воздушный шар",   "Транспорт"),
    ("tykva",          "path136", 0, [],             "Тыква",           "Растения"),
    ("klever",         "path809", 1, [],             "Клевер",          "Растения"),
    ("yolochnyy-shar", "path536", 0, [2],            "Ёлочный шар",     "Сказка"),
    ("ovechka",        "path4",   0, [],             "Овечка",          "Звери"),
    ("svinya",         "path3",   0, [],             "Свинья",          "Звери"),
    ("begemot",        "path12",  0, [1],            "Бегемот",         "Звери"),
    ("buldog",         "path11",  0, [],             "Бульдог",         "Собаки"),
    ("bobr",           "path50",  0, [],             "Бобр",            "Звери"),
    ("samokat",        "path439", 0, [1, 2, 3, 4, 5], "Самокат",        "Транспорт"),
    ("koltso",         "path639", 0, [1],            "Кольцо",          "Декор"),
    ("kolpak",         "path640", 0, [1],            "Колпак",          "Сказка"),
    ("panno-ryabina",  "path21",  0, [1, 2, 3, 4],   "Панно «Рябина»",  "Декор"),
    ("panno-svechi",   "path22",  0, [1, 2, 3, 4, 5, 6, 7, 8], "Панно «Свечи»", "Декор"),
    ("panno-yolka",    "path23",  0, [1, 2, 3, 4, 5, 6], "Панно «Ёлка»", "Декор"),
    ("fotoramka",      "path55",  0, [1],            "Фоторамка",       "Декор"),
]


def get_d(pid):
    t = open(SVG, encoding="utf-8").read()
    i = t.find('id="%s"' % pid)
    if i < 0:
        raise KeyError(pid)
    j = t.rfind("<path", 0, i); k = t.find("/>", i)
    seg = t[j:k]
    m = re.search(r'd="([^"]*)"', seg, re.S)
    return m.group(1)


def seg_cmds(seg):
    if isinstance(seg, Line):
        return [["L", seg.end.real, seg.end.imag]]
    if isinstance(seg, CubicBezier):
        c1, c2, e = seg.control1, seg.control2, seg.end
        return [["C", c1.real, c1.imag, c2.real, c2.imag, e.real, e.imag]]
    if isinstance(seg, QuadraticBezier):
        p0, q, p1 = seg.start, seg.control, seg.end
        c1 = p0 + (q - p0) * (2.0 / 3.0); c2 = p1 + (q - p1) * (2.0 / 3.0)
        return [["C", c1.real, c1.imag, c2.real, c2.imag, p1.real, p1.imag]]
    if isinstance(seg, Arc):
        res = []
        for cb in seg.as_cubic_curves():
            res.extend(seg_cmds(cb))
        return res
    raise TypeError(seg)


def sub_cmds(sub):
    cmds = [["M", sub[0].start.real, sub[0].start.imag]]
    for seg in sub:
        cmds.extend(seg_cmds(seg))
    cmds.append(["Z"])
    return cmds


def cubic_1d(a, b, c, d):
    vals = [a, d]
    qa = d - 3 * c + 3 * b - a
    qb = 2 * (c - 2 * b + a)
    qc = b - a
    ts = []
    if abs(qa) < 1e-12:
        if abs(qb) > 1e-12: ts.append(-qc / qb)
    else:
        D = qb * qb - 4 * qa * qc
        if D >= 0:
            sq = D ** 0.5
            ts += [(-qb + sq) / (2 * qa), (-qb - sq) / (2 * qa)]
    for t in ts:
        if 0 < t < 1:
            mt = 1 - t
            vals.append(mt ** 3 * a + 3 * mt * mt * t * b + 3 * mt * t * t * c + t ** 3 * d)
    return min(vals), max(vals)


def cmds_bbox(cmds):
    xs, ys = [], []
    cur = None
    for c in cmds:
        op = c[0]
        if op in ("M", "L"):
            cur = (c[1], c[2]); xs.append(cur[0]); ys.append(cur[1])
        elif op == "C":
            xa, xb = cubic_1d(cur[0], c[1], c[3], c[5])
            ya, yb = cubic_1d(cur[1], c[2], c[4], c[6])
            xs += [xa, xb]; ys += [ya, yb]
            cur = (c[5], c[6])
    return min(xs), min(ys), max(xs), max(ys)


def norm_cmds(cmds, sx, sy, ox, oy):
    out = []
    for c in cmds:
        if c[0] == "Z":
            out.append(["Z"])
        else:
            vals = []
            for i in range(1, len(c), 2):
                vals.append(round((c[i] - ox) * sx, 2)); vals.append(round((c[i + 1] - oy) * sy, 2))
            out.append([c[0]] + vals)
    return out


def flatten_cmds(cmds, step=0.25):
    pts = []
    cur = None; start = None
    for c in cmds:
        op = c[0]
        if op == "M":
            cur = (c[1], c[2]); start = cur; pts.append(cur)
        elif op == "L":
            cur = (c[1], c[2]); pts.append(cur)
        elif op == "C":
            p0 = cur; p1 = (c[1], c[2]); p2 = (c[3], c[4]); p3 = (c[5], c[6])
            L = math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + math.hypot(p2[0] - p1[0], p2[1] - p1[1]) + math.hypot(p3[0] - p2[0], p3[1] - p2[1])
            n = max(2, int(math.ceil(L / step)))
            for k in range(1, n + 1):
                t = k / n; mt = 1 - t
                x = mt ** 3 * p0[0] + 3 * mt * mt * t * p1[0] + 3 * mt * t * t * p2[0] + t ** 3 * p3[0]
                y = mt ** 3 * p0[1] + 3 * mt * mt * t * p1[1] + 3 * mt * t * t * p2[1] + t ** 3 * p3[1]
                pts.append((x, y))
            cur = p3
        elif op == "Z":
            if pts and start and (abs(pts[-1][0] - start[0]) > 1e-6 or abs(pts[-1][1] - start[1]) > 1e-6):
                pts.append(start)
    if pts and start and (abs(pts[0][0] - pts[-1][0]) > 1e-6 or abs(pts[0][1] - pts[-1][1]) > 1e-6):
        pts.append(pts[0])
    return [[round(x, 2), round(y, 2)] for x, y in pts]


def main():
    out = {}
    for slug, pid, oi, cav_idx, name, cat in ITEMS:
        d = get_d(pid)
        path = parse_path(d)
        subs = path.continuous_subpaths()
        allc = [sub_cmds(s) for s in subs]
        outer = allc[oi]
        x0, y0, x1, y1 = cmds_bbox(outer)
        sc = MM
        outer_n = norm_cmds(outer, sc, sc, x0, y0)
        w = round((x1 - x0) * sc, 2); h = round((y1 - y0) * sc, 2)
        cavs_n = [norm_cmds(allc[i], sc, sc, x0, y0) for i in cav_idx]
        # sanity: cavities must lie inside outer bbox (within 0..w / 0..h)
        for i, cv in zip(cav_idx, cavs_n):
            bx0, by0, bx1, by1 = cmds_bbox(cv)
            ok = bx0 >= -0.6 and by0 >= -0.6 and bx1 <= w + 0.6 and by1 <= h + 0.6
            if not ok:
                print("  WARNING cavity %d of %s outside outer bbox: %.1f..%.1f x %.1f..%.1f (w=%.1f h=%.1f)" % (i, slug, bx0, bx1, by0, by1, w, h))
        entry = {
            "pathid": pid, "name": name, "category": cat,
            "w": w, "h": h,
            "outer": outer_n, "cavs": cavs_n,
            "pts": flatten_cmds(outer_n), "cavs_pts": [flatten_cmds(c) for c in cavs_n],
        }
        out[slug] = entry
        nC = sum(1 for c in outer_n + [x for cv in cavs_n for x in cv] if c[0] == "C")
        nL = sum(1 for c in outer_n + [x for cv in cavs_n for x in cv] if c[0] == "L")
        print("%-15s %-9s %6.2f x %6.2f  cavs=%d  C=%d L=%d  pts=%d" % (slug, pid, w, h, len(cavs_n), nC, nL, len(entry["pts"])))
    dst = os.path.join(DATA, "new2023_pieces.json")
    json.dump(out, open(dst, "w", encoding="utf-8"), ensure_ascii=False)
    print("saved", dst, round(os.path.getsize(dst) / 1024, 1), "KB")


if __name__ == "__main__":
    main()
