# -*- coding: utf-8 -*-
"""Prepare the 6 chess pieces (4 from CDR + 2 designed in the same style) as exact
cubic-Bezier contours (mm, y down, normalized to bbox origin) for the catalog pipeline.

Inputs : FavokaWork/chess/chess_given.json  (extracted from 2025/new/ферзи.cdr)
         FavokaWork/chess/chess_new.json    (designed Ладья + Пешка)
Output : build/data/chess_pieces.json
"""
import os, json, math

WORK = r"C:\Users\sale81\FavokaWork\chess"
HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data")

# slug, gid, name, source key, target height (None = keep exact)
DEFS = [
    ("korol",  "ch_korol",  "Король", "korol", None),
    ("ferz",   "ch_ferz",   "Ферзь",  "ferz",  180.0),   # 179.15 -> 180.0 (as labelled in CDR)
    ("slon",   "ch_slon",   "Слон",   "slon",  None),
    ("kon",    "ch_kon",    "Конь",   "kon",   None),
    ("ladya",  "ch_ladya",  "Ладья",  "rook",  None),
    ("peshka", "ch_peshka", "Пешка",  "pawn",  None),
]


def cubic_1d(a, b, c, d):
    vals = [a, d]
    qa = d - 3 * c + 3 * b - a
    qb = 2 * (c - 2 * b + a)
    qc = b - a
    ts = []
    if abs(qa) < 1e-12:
        if abs(qb) > 1e-12:
            ts.append(-qc / qb)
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


def cmds_bbox(cmds_list):
    xs, ys = [], []
    for cmds in cmds_list:
        cur = None
        for c in cmds:
            op = c[0]
            if op == "M" or op == "L":
                cur = (c[1], c[2]); xs.append(cur[0]); ys.append(cur[1])
            elif op == "C":
                xa, xb = cubic_1d(cur[0], c[1], c[3], c[5])
                ya, yb = cubic_1d(cur[1], c[2], c[4], c[6])
                xs += [xa, xb]; ys += [ya, yb]
                cur = (c[5], c[6])
    return min(xs), min(ys), max(xs), max(ys)


def transform_cmds(cmds, sx, sy, ox, oy):
    out = []
    for c in cmds:
        if c[0] == "Z":
            out.append(["Z"])
        else:
            vals = []
            for i in range(1, len(c), 2):
                vals.append(round((c[i] - ox) * sx, 2))
                vals.append(round((c[i + 1] - oy) * sy, 2))
            out.append([c[0]] + vals)
    return out


def flatten_cmds(cmds, step=0.4):
    """Closed polyline [[x,y],...] (first point repeated at the end)."""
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
            n = max(3, int(math.ceil(L / step)))
            for k in range(1, n + 1):
                t = k / n; mt = 1 - t
                x = mt ** 3 * p0[0] + 3 * mt * mt * t * p1[0] + 3 * mt * t * t * p2[0] + t ** 3 * p3[0]
                y = mt ** 3 * p0[1] + 3 * mt * mt * t * p1[1] + 3 * mt * t * t * p2[1] + t ** 3 * p3[1]
                pts.append((x, y))
            cur = p3
        elif op == "Z":
            if pts and start and (abs(pts[-1][0] - start[0]) > 1e-6 or abs(pts[-1][1] - start[1]) > 1e-6):
                pts.append(start)
    out = [[round(x, 2), round(y, 2)] for x, y in pts]
    return out


def main():
    given = json.load(open(os.path.join(WORK, "chess_given.json"), encoding="utf-8"))
    new = json.load(open(os.path.join(WORK, "chess_new.json"), encoding="utf-8"))
    src = {"korol": given["korol"], "ferz": given["ferz"], "slon": given["slon"], "kon": given["kon"],
           "rook": new["rook"], "pawn": new["pawn"]}
    out = {}
    for slug, gid, name, key, target_h in DEFS:
        a = src[key]
        allcmds = [a["outer"]] + list(a["cavs"])
        x0, y0, x1, y1 = cmds_bbox(allcmds)
        # bbox from the OUTER contour only (its extreme points define the piece)
        ox0, oy0, ox1, oy1 = cmds_bbox([a["outer"]])
        s = 1.0
        if target_h:
            s = target_h / (oy1 - oy0)
        outer = transform_cmds(a["outer"], s, s, ox0, oy0)
        cavs = [transform_cmds(c, s, s, ox0, oy0) for c in a["cavs"]]
        bx0, by0, bx1, by1 = cmds_bbox([outer])
        w = round(bx1 - bx0, 2); h = round(by1 - by0, 2)
        # re-normalize so min is exactly 0 (tiny rounding residue)
        if abs(bx0) > 1e-9 or abs(by0) > 1e-9:
            outer = transform_cmds(outer, 1, 1, bx0, by0)
            cavs = [transform_cmds(c, 1, 1, bx0, by0) for c in cavs]
        out[slug] = {
            "gid": gid, "name": name,
            "w": w, "h": h,
            "outer": outer, "cavs": cavs,
            "pts": flatten_cmds(outer), "cavs_pts": [flatten_cmds(c) for c in cavs],
        }
        nC = sum(1 for c in outer + [x for cv in cavs for x in cv] if c[0] == "C")
        nL = sum(1 for c in outer + [x for cv in cavs for x in cv] if c[0] == "L")
        print("%-7s %-9s %6.2f x %6.2f  subpaths %d  C=%d L=%d  pts=%d" % (
            slug, gid, w, h, 1 + len(cavs), nC, nL, len(out[slug]["pts"])))
    dst = os.path.join(DATA, "chess_pieces.json")
    json.dump(out, open(dst, "w", encoding="utf-8"), ensure_ascii=False)
    print("saved", dst, round(os.path.getsize(dst) / 1024, 1), "KB")


if __name__ == "__main__":
    main()
