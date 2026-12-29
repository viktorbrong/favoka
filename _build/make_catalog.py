# -*- coding: utf-8 -*-
import json, os
import numpy as np

WORK = r"C:\Users\sale81\FavokaWork"
PROJ = r"C:\Users\sale81\FavokaShop"
os.makedirs(os.path.join(PROJ, "build", "data"), exist_ok=True)

ITEMS = [
 # cats
 ("kot-zavytok", "u188", "Кот с хвостом-завитком", "Кошки"),
 ("kot-siluet", "u221", "Кот-силуэт", "Кошки"),
 ("kot-tolstyachok", "u187", "Кот-толстячок", "Кошки"),
 ("kotik", "u268", "Котик", "Кошки"),
 ("kotyonok", "u510", "Котёнок", "Кошки"),
 ("kot-neposeda", "u406", "Кот-непоседа", "Кошки"),
 # dogs
 ("shchenok", "u267", "Щенок", "Собаки"),
 ("sobaka-sidyashchaya", "u279", "Собака сидящая", "Собаки"),
 ("sobaka-drug", "u195", "Собака-друг", "Собаки"),
 ("sobachka", "u235", "Собачка", "Собаки"),
 # beasts
 ("zayats", "u162", "Заяц", "Звери"),
 ("krolik", "u275", "Кролик", "Звери"),
 ("belka", "u220", "Белка", "Звери"),
 ("yozhik", "u309", "Ёжик", "Звери"),
 ("myshka", "u312", "Мышка", "Звери"),
 ("mishka", "u227", "Мишка", "Звери"),
 ("medvezhonok", "u453", "Медвежонок", "Звери"),
 ("edinorog", "u256", "Единорог", "Звери"),
 ("olenyonok", "u472", "Оленёнок", "Звери"),
 ("zhiraf", "u355", "Жираф", "Звери"),
 ("dinozavr", "u340", "Динозавр", "Звери"),
 ("dinozavrik", "u174", "Динозаврик", "Звери"),
 ("loshadka", "u236", "Лошадка", "Звери"),
 ("loshadka-kachalka", "u185", "Лошадка-качалка", "Звери"),
 # birds
 ("kurochka", "u273", "Курочка", "Птицы"),
 ("petushok", "u297", "Петушок", "Птицы"),
 ("utochka", "u270", "Уточка", "Птицы"),
 ("lebed", "u210", "Лебедь", "Птицы"),
 ("pingvin", "u178", "Пингвин", "Птицы"),
 ("sova", "u186", "Сова", "Птицы"),
 ("oryol", "u240", "Орёл", "Птицы"),
 # sea
 ("osminog", "u104", "Осьминог", "Морские"),
 ("kalmar", "u132", "Кальмар", "Морские"),
 ("krab", "u111", "Краб", "Морские"),
 ("ryba", "u083", "Рыба", "Морские"),
 ("kit", "u241", "Кит", "Морские"),
 ("kashalot", "u242", "Кашалот", "Морские"),
 ("delfin", "u192", "Дельфин", "Морские"),
 ("delfinenok", "u378", "Дельфинчик", "Морские"),
 ("cherepakha", "u289", "Черепаха", "Морские"),
 ("cherepashka", "u204", "Черепашка", "Морские"),
 ("morskaya-zvezda", "u145", "Морская звезда", "Морские"),
 ("morskoy-konyok", "u205", "Морской конёк", "Морские"),
 # plants
 ("klenovyy-list", "u155", "Кленовый лист", "Растения"),
 ("dubovyy-list", "u207", "Дубовый лист", "Растения"),
 ("yabloko", "u184", "Яблоко", "Растения"),
 ("grusha", "u197", "Груша", "Растения"),
 ("kaktus", "u323", "Кактус", "Растения"),
 ("derevo-v-gorshke", "u215", "Дерево в горшке", "Растения"),
 ("tyulpan", "u343", "Тюльпан", "Растения"),
 ("tyulpan-izognutyy", "u356", "Тюльпан изогнутый", "Растения"),
 ("tsvetok", "u398", "Цветок", "Растения"),
 ("palma", "u243", "Пальма", "Растения"),
 ("tsvetok-s-listyami", "u276", "Цветок с листьями", "Растения"),
 # fairy
 ("angel", "u183", "Ангел", "Сказка"),
 ("angel-so-zvezdoy", "u269", "Ангел со звездой", "Сказка"),
 ("pryanichnyy-chelovechek", "u313", "Пряничный человечек", "Сказка"),
 ("snegovik", "u354", "Снеговик", "Сказка"),
 ("kolokolchik", "u151", "Колокольчик", "Сказка"),
 ("yolochka", "u371", "Ёлочка", "Сказка"),
 ("domik", "u322", "Домик", "Сказка"),
 ("skazochnyy-domik", "u380", "Сказочный домик", "Сказка"),
 ("sneginka", "u153", "Снежинка", "Сказка"),
 ("babochka", "u148", "Бабочка", "Сказка"),
 ("strekoza", "u171", "Стрекоза", "Сказка"),
 ("drakon", "u257", "Дракон", "Сказка"),
 ("drakonchik", "u258", "Дракончик", "Сказка"),
 ("zmeyka-i-kubok", "u261", "Змейка и кубок", "Сказка"),
 ("angel-khranitel", "u090", "Ангел-хранитель", "Сказка"),
 # symbols
 ("serdtse", "u417", "Сердце", "Символы"),
 ("zvezda", "u419", "Звезда", "Символы"),
 ("rukavichka", "u303", "Рукавичка", "Символы"),
 ("yakor", "u393", "Якорь", "Символы"),
 # transport
 ("mashinka", "u387", "Машинка", "Транспорт"),
 ("furgonchik", "u131", "Фургончик", "Транспорт"),
 ("parovozik", "u141", "Паровозик", "Транспорт"),
]

def _transform(pts, mode):
    arr = np.array(pts, dtype=float)
    if mode == "rot180":
        x0, y0 = arr.min(axis=0); x1, y1 = arr.max(axis=0)
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        arr = 2 * np.array([cx, cy]) - arr
    elif mode == "flipx":
        x0, x1 = arr[:, 0].min(), arr[:, 0].max()
        arr[:, 0] = x0 + x1 - arr[:, 0]
    return np.round(arr, 2).tolist()

# ориентация фигур: u187 (Кот-толстячок) был вверх ногами, u256 (Единорог) смотрел влево
ORIENT = {"u187": "rot180", "u256": "flipx"}

shapes = {s["gid"]: s for s in json.load(open(os.path.join(WORK, "unique_shapes.json"), encoding="utf-8"))}
# copy only needed shapes
out_shapes = {}
items = []
for i, (slug, gid, name, cat) in enumerate(ITEMS, 1):
    s = shapes[gid]
    pts = _transform(s["pts"], ORIENT[gid]) if gid in ORIENT else s["pts"]
    out_shapes[gid] = {"w": s["w"], "h": s["h"], "pts": pts, "source": s["sources"], "fill": s["fill"]}
    items.append({
        "id": i, "slug": slug, "gid": gid, "name": name, "category": cat,
        "sku": "FV-%02d" % i,
        "w": round(s["w"]), "h": round(s["h"]),
    })
json.dump(out_shapes, open(os.path.join(PROJ, "build", "data", "shapes.json"), "w", encoding="utf-8"), ensure_ascii=False)
json.dump(items, open(os.path.join(PROJ, "build", "data", "catalog.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("items", len(items), "shapes", len(out_shapes))
cats = {}
for it in items: cats[it["category"]] = cats.get(it["category"], 0) + 1
print(cats)
