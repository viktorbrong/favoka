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

CAT_ORDER = ["Кошки", "Собаки", "Звери", "Птицы", "Морские", "Растения", "Сказка", "Символы", "Транспорт"]
present = set(p["category"] for p in products)
cats = [c for c in CAT_ORDER if c in present] + sorted(present - set(CAT_ORDER))
data = {"categories": cats, "products": products}
js = "window.FAVOKA_DATA = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n"
open(os.path.join(SITE, "js", "data.js"), "w", encoding="utf-8").write(js)
print("products", len(products), "categories", cats)

# ---- vector contours for the PDF (1:1 in mm), loaded lazily on checkout ----
try:
    from shapely.geometry import Polygon, MultiPolygon
except Exception as e:
    print("shapely not available, shapes.js skipped:", e)
    raise SystemExit(0)
raw = json.load(open(os.path.join(DATA, "shapes.json"), encoding="utf-8"))
out = {}
for p in products:
    s = raw[p["gid"]]
    poly = Polygon(s["pts"]).buffer(0)
    if isinstance(poly, MultiPolygon):
        poly = max(poly.geoms, key=lambda g: g.area)
    poly = poly.simplify(0.10, preserve_topology=True)
    ext = [[round(x, 2), round(y, 2)] for x, y in list(poly.exterior.coords)[:-1]]
    out[p["slug"]] = {"w": p["w"], "h": p["h"], "pts": ext, "holes": s.get("holes", [])}
sh_js = "window.FAVOKA_SHAPES = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n"
open(os.path.join(SITE, "js", "shapes.js"), "w", encoding="utf-8").write(sh_js)
print("shapes.js KB:", round(len(sh_js.encode("utf-8")) / 1024, 1), "pts total:", sum(len(v["pts"]) for v in out.values()))
