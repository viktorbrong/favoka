# -*- coding: utf-8 -*-
import os, json, shutil
HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data")
SITE = os.path.dirname(HERE) if os.path.basename(HERE) == "_build" else os.path.join(os.path.dirname(HERE), "site")
os.makedirs(os.path.join(SITE, "js"), exist_ok=True)
items = json.load(open(os.path.join(DATA, "catalog.json"), encoding="utf-8"))
products = []
for it in items:
    p = dict(it)
    p["imgs"] = [f"images/products/{it['slug']}/mosaic.webp",
                 f"images/products/{it['slug']}/empty.webp",
                 f"images/products/{it['slug']}/size.webp",
                 f"images/products/{it['slug']}/back.webp"]
    p["thickness"] = 7      # общая толщина, мм (≈)
    p["layer"] = 4          # подложка ≈ 4 мм + верхняя часть ≈ 4 мм
    products.append(p)

CAT_ORDER = ["Кошки", "Собаки", "Звери", "Птицы", "Морские", "Растения", "Сказка", "Символы", "Транспорт", "Шахматы", "Декор"]
present = set(p["category"] for p in products)
cats = [c for c in CAT_ORDER if c in present] + sorted(present - set(CAT_ORDER))
data = {"categories": cats, "products": products}
js = "window.FAVOKA_DATA = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n"
open(os.path.join(SITE, "js", "data.js"), "w", encoding="utf-8").write(js)
print("products", len(products), "categories", cats)

# ---- EXACT vector curves for the PDF (1:1 mm, cubic Béziers from CorelDRAW files) ----
curves_path = os.path.join(DATA, "curves.json")
if not os.path.exists(curves_path):
    print("curves.json not found — run extract_curves.py first")
    raise SystemExit(1)
curves = json.load(open(curves_path, encoding="utf-8"))
rawshapes = json.load(open(os.path.join(DATA, "shapes.json"), encoding="utf-8"))
out = {}
for p in products:
    c = curves[p["slug"]]
    raw = rawshapes[p["gid"]]
    holes = []
    if raw.get("holes"):
        xs = [q[0] for q in raw["pts"]]; ys = [q[1] for q in raw["pts"]]
        mx, my = min(xs), min(ys)
        for h in raw["holes"]:
            holes.append({"x": round(h["x"] - mx, 2), "y": round(h["y"] - my, 2), "r": h["r"]})
    out[p["slug"]] = {"w": c["bw"], "h": c["bh"], "cmds": c["cmds"], "holes": holes}
sh_js = "window.FAVOKA_SHAPES = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n"
open(os.path.join(SITE, "js", "shapes.js"), "w", encoding="utf-8").write(sh_js)
print("shapes.js KB:", round(len(sh_js.encode("utf-8")) / 1024, 1),
      "cubic curves:", sum(1 for v in out.values() for c in v["cmds"] if c[0] == "C"),
      "lines:", sum(1 for v in out.values() for c in v["cmds"] if c[0] == "L"))
