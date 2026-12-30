# -*- coding: utf-8 -*-
"""Render 4 product images for the «Другие формочки» (Экстра) items."""
import os, sys, json, time, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import render_products as rp

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data")
items = json.load(open(os.path.join(DATA, "extra_catalog.json"), encoding="utf-8"))
shapes = json.load(open(os.path.join(DATA, "extra_shapes.json"), encoding="utf-8"))
sel = set(sys.argv[1:])
t0 = time.time()
n = 0
for it in items:
    if sel and it["slug"] not in sel:
        continue
    try:
        t = rp.render_item(it, shapes[it["gid"]])
        n += 1
        print(it["slug"], it["w"], it["h"], t, flush=True)
    except Exception as e:
        print("ERR", it["slug"], e, flush=True)
        traceback.print_exc()
print("done", n, "in %.1fs" % (time.time() - t0))
