# -*- coding: utf-8 -*-
import os, json
HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data")
SITE = os.path.dirname(HERE)
os.makedirs(os.path.join(SITE, "js"), exist_ok=True)
items = json.load(open(os.path.join(DATA, "catalog.json"), encoding="utf-8"))
cells_dir = os.path.join(DATA, "cells")
products = []
for it in items:
    cp = os.path.join(cells_dir, it["slug"] + ".json")
    cells = json.load(open(cp))["cells"] if os.path.exists(cp) else None
    if cells is None:
        print("NO CELLS", it["slug"]); continue
    p = dict(it)
    p["cells"] = cells
    # wall / rim info identical to renderer formulas
    mn = min(it["w"], it["h"])
    rim = max(4.2, min(8.0, mn * 0.042))
    wall = max(1.7, min(3.3, mn * 0.016))
    p["rim"] = round(rim, 1)
    p["wall"] = round(wall, 1)
    p["imgs"] = [f"images/products/{it['slug']}/mosaic.webp",
                 f"images/products/{it['slug']}/empty.webp",
                 f"images/products/{it['slug']}/size.webp",
                 f"images/products/{it['slug']}/back.webp"]
    products.append(p)

cats = []
for p in products:
    if p["category"] not in cats:
        cats.append(p["category"])
data = {"categories": cats, "products": products}
js = "window.FAVOKA_DATA = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n"
open(os.path.join(SITE, "js", "data.js"), "w", encoding="utf-8").write(js)
print("products", len(products), "categories", cats)
