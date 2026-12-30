# -*- coding: utf-8 -*-
"""Re-render only back.webp (mirrored back view) for all (or selected) catalog items."""
import os, sys, json, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import render_products as rp

shapes = json.load(open(os.path.join(rp.DATA, "shapes.json"), encoding="utf-8"))
items = json.load(open(os.path.join(rp.DATA, "catalog.json"), encoding="utf-8"))
sel = set(sys.argv[1:])
t0 = time.time()
n = 0
for it in items:
    if sel and it["slug"] not in sel and it["sku"] not in sel:
        continue
    s = shapes[it["gid"]]
    seed = rp.seed_of(it["slug"])
    geom = rp.build_geometry(s["pts"], s["w"], s["h"], seed, s.get("holes"), s.get("cavs"))
    back = rp.render_back(geom, it, seed)
    rp.save_webp(back, os.path.join(rp.OUTDIR, it["slug"], "back.webp"))
    n += 1
    print(it["slug"], "ok", flush=True)
print("done", n, "in %.1fs" % (time.time() - t0))
