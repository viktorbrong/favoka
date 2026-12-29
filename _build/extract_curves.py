# -*- coding: utf-8 -*-
"""Extract EXACT vector curves (cubic Béziers / lines) of catalog shapes
from the original CorelDRAW->SVG conversions and dump them for the PDF builder."""
import os, re, json, sys, math
import xml.etree.ElementTree as ET
import numpy as np
import cv2
from svgpathtools import parse_path, Line, CubicBezier, QuadraticBezier, Arc

WORK = r"C:\Users\sale81\FavokaWork"
SVGDIR = os.path.join(WORK, "svg")
HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data")
NS = "{http://www.w3.org/2000/svg}"
DARK = ("#1b1918", "#000000", "#231f20", "#1d1d1b", "#000")

# повороты/отражения — те же, что в make_catalog.py
ORIENT = {"u187": "rot180", "u256": "flipx", "u242": "rot180", "u276": "rot180"}

def style_val(st, key):
    m = re.search(key + r":\s*([^;]+)", st or "")
    return m.group(1).strip() if m else None

def page_mm(root, text):
    w = root.get("width", "")
    m = re.match(r"([\d.]+)\s*(in|mm|px|pt)?", w)
    if m:
        v = float(m.group(1)); u = m.group(2) or "px"
        if u == "in": return v * 25.4
        if u == "mm": return v
        if u == "px": return v * 25.4 / 96.0
        if u == "pt": return v * 25.4 / 72.0
    m = re.search(r'width="([\d.]+)in"', text[:3000])
    if m: return float(m.group(1)) * 25.4
    return None

def flatten_subpath(sub):
    pts = []
    for seg in sub:
        try:
            L = seg.length(error=1e-3)
        except Exception:
            L = 1
        k = max(1, min(40, int(L / 4.0) + 1))
        for j in range(k):
            z = seg.point(j / k)
            pts.append((z.real, z.imag))
    z = sub[-1].end
    pts.append((z.real, z.imag))
    return np.array(pts, dtype=float)

def poly_area(p):
    x = p[:, 0]; y = p[:, 1]
    return 0.5 * float(np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y))

def transform_cmds(cmds, mode):
    if not mode:
        return cmds
    arr = np.array([[c[i], c[i + 1]] for c in cmds for i in range(1, len(c), 2)], dtype=float)
    x0, y0 = arr.min(axis=0); x1, y1 = arr.max(axis=0)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    out = []
    for c in cmds:
        op = c[0]; nums = np.array(c[1:], dtype=float).reshape(-1, 2)
        if mode == "rot180":
            nums = 2 * np.array([cx, cy]) - nums
        elif mode == "flipx":
            nums[:, 0] = x0 + x1 - nums[:, 0]
        elif mode == "rot90cw":
            dx = nums[:, 0] - cx; dy = nums[:, 1] - cy
            nums = np.column_stack([cx - dy, cy + dx])
        out.append([op] + [round(float(v), 3) for v in nums.reshape(-1)])
    return out

def segment_to_cmds(seg):
    """returns list of ['C', 6 nums] or ['L', 2 nums]"""
    if isinstance(seg, Line):
        e = seg.end
        return [["L", e.real, e.imag]]
    if isinstance(seg, CubicBezier):
        c1, c2, e = seg.control1, seg.control2, seg.end
        return [["C", c1.real, c1.imag, c2.real, c2.imag, e.real, e.imag]]
    if isinstance(seg, QuadraticBezier):
        p0, q, p1 = seg.start, seg.control, seg.end
        c1 = p0 + (q - p0) * (2.0 / 3.0)
        c2 = p1 + (q - p1) * (2.0 / 3.0)
        return [["C", c1.real, c1.imag, c2.real, c2.imag, p1.real, p1.imag]]
    if isinstance(seg, Arc):
        cs = seg.as_cubic_curves() if hasattr(seg, "as_cubic_curves") else None
        res = []
        if cs:
            for cb in cs:
                res.extend(segment_to_cmds(cb))
            return res
        e = seg.end
        return [["L", e.real, e.imag]]
    raise TypeError("unknown segment %r" % seg)

def main():
    shapes = json.load(open(os.path.join(WORK, "unique_shapes.json"), encoding="utf-8"))
    by_gid = {s["gid"]: s for s in shapes}
    catalog = json.load(open(os.path.join(DATA, "catalog.json"), encoding="utf-8"))
    cache = {}
    out = {}
    seg_types = {}
    chess = json.load(open(os.path.join(DATA, "chess_pieces.json"), encoding="utf-8"))
    new23 = json.load(open(os.path.join(DATA, "new2023_pieces.json"), encoding="utf-8"))
    for item in catalog:
        gid = item["gid"]; slug = item["slug"]
        if gid.startswith("ch_"):
            # шахматные фигуры: внешний контур + все внутренние контуры (перегородки/окна)
            piece = chess[slug]
            cmds = list(piece["outer"])
            for cv in piece["cavs"]:
                cmds.extend(cv)
            out[slug] = {"bw": round(piece["w"], 2), "bh": round(piece["h"], 2), "cmds": cmds, "holes": [], "src": "chess"}
            nC = sum(1 for c in cmds if c[0] == "C"); nL = sum(1 for c in cmds if c[0] == "L")
            print(f"{item['sku']} {slug:22s} chess  bbox {piece['w']}x{piece['h']}  C={nC} L={nL} subpaths={1 + len(piece['cavs'])}")
            continue
        if gid.startswith("n23_"):
            # новые фигуры 2023: внешний контур + контуры окон/вырезов (если есть)
            piece = new23[slug]
            cmds = []
            for sub in [piece["outer"]] + list(piece["cavs"]):
                cmds.extend(sub)
            out[slug] = {"bw": round(piece["w"], 2), "bh": round(piece["h"], 2), "cmds": cmds, "holes": [], "src": "all2023"}
            nC = sum(1 for c in cmds if c[0] == "C"); nL = sum(1 for c in cmds if c[0] == "L")
            print(f"{item['sku']} {slug:22s} 2023   bbox {piece['w']}x{piece['h']}  C={nC} L={nL} subpaths={1 + len(piece['cavs'])}")
            continue
        s = by_gid[gid]
        cid = s["cid"]
        if cid not in cache:
            svg = os.path.join(SVGDIR, cid + ".svg")
            text = open(svg, encoding="utf-8", errors="replace").read()
            root = ET.fromstring(text)
            pw = page_mm(root, text); vb = [float(x) for x in root.get("viewBox").split()]
            mm = pw / vb[2]
            subs = []
            for el in root.iter(NS + "path"):
                st = el.get("style", "")
                stroke = (style_val(st, "stroke") or "").lower()
                if stroke not in DARK: continue
                d = el.get("d", "")
                if not d: continue
                try:
                    path = parse_path(d)
                except Exception:
                    continue
                for sub in path.continuous_subpaths():
                    if len(sub) == 0: continue
                    subs.append(sub)
            cache[cid] = (mm, subs)
        mm, subs = cache[cid]
        tgt = np.array(s["pts"], dtype=float)
        tx0, ty0 = tgt.min(axis=0); tx1, ty1 = tgt.max(axis=0)
        tarea = s["area"]
        best = None; best_key = None
        for sub in subs:
            pts = flatten_subpath(sub) * mm
            if np.allclose(pts[0], pts[-1]): pts = pts[:-1]
            if len(pts) < 3: continue
            x0, y0 = pts.min(axis=0); x1, y1 = pts.max(axis=0)
            w = x1 - x0; h = y1 - y0
            if abs(w - (tx1 - tx0)) > 0.9 or abs(h - (ty1 - ty0)) > 0.9: continue
            area = abs(poly_area(pts))
            if tarea > 0 and abs(area - tarea) / tarea > 0.02: continue
            key = abs(w - (tx1 - tx0)) + abs(h - (ty1 - ty0)) + abs(x0 - tx0) + abs(y0 - ty0) + 10 * abs(area - tarea) / tarea
            if best is None or key < best_key:
                best = sub; best_key = key; best_pts = pts
        if best is None:
            print("NOT FOUND", slug, gid, cid, "bbox", round(tx1 - tx0, 2), round(ty1 - ty0, 2), "area", tarea)
            continue
        # build commands in mm
        start = best.start
        cmds = [["M", start.real * mm, start.imag * mm]]
        ends = [start]
        for seg in best:
            seg_types[type(seg).__name__] = seg_types.get(type(seg).__name__, 0) + 1
            for c in segment_to_cmds(seg):
                cmds.append([c[0]] + [v * mm for v in c[1:]])
            ends.append(seg.end)
        # close path if not closed
        if abs(best.end - best.start) > 1e-6:
            cmds.append(["L", start.real * mm, start.imag * mm])
        cmds.append(["Z"])
        # orientation
        cmds = transform_cmds(cmds, ORIENT.get(gid))
        # bbox from dense flattened transformed points: transform pts from best flatten
        tpts = transform_cmds([["M", p[0] * mm, p[1] * mm] for p in flatten_subpath(best)], ORIENT.get(gid))
        arr = np.array([[c[1], c[2]] for c in tpts], dtype=float)
        x0, y0 = arr.min(axis=0); x1, y1 = arr.max(axis=0)
        # normalize: subtract bbox origin, round 2 decimals
        norm = []
        for c in cmds:
            if c[0] == "Z":
                norm.append(["Z"])
            else:
                vals = [c[i] for i in range(1, len(c), 2)]
                ys = [c[i] for i in range(2, len(c), 2)]
                outv = []
                for xv, yv in zip(vals, ys):
                    outv.extend([round(xv - x0, 2), round(yv - y0, 2)])
                norm.append([c[0]] + outv)
        bw = round(float(x1 - x0), 2); bh = round(float(y1 - y0), 2)
        out[slug] = {"bw": bw, "bh": bh, "cmds": norm, "holes": s.get("holes", []), "src": cid}
        # sanity
        if abs(bw - item["w"]) > 0.6 or abs(bh - item["h"]) > 0.6:
            print("DIM MISMATCH", slug, "curve", bw, bh, "catalog", item["w"], item["h"])
        nC = sum(1 for c in norm if c[0] == "C"); nL = sum(1 for c in norm if c[0] == "L")
        print(f"{item['sku']} {slug:22s} {cid}  bbox {bw}x{bh}  C={nC} L={nL}")
    print("seg types:", seg_types)
    print("shapes:", len(out), "of", len(catalog))
    json.dump(out, open(os.path.join(DATA, "curves.json"), "w", encoding="utf-8"), ensure_ascii=False)

if __name__ == "__main__":
    main()
