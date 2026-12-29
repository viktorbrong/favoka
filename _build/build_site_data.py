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
