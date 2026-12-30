# -*- coding: utf-8 -*-
import json, os
import numpy as np

WORK = r"C:\Users\sale81\FavokaWork"
PROJ = r"C:\Users\sale81\FavokaShop"
os.makedirs(os.path.join(PROJ, "build", "data"), exist_ok=True)

ITEMS = [
 # 01-06
 ("kaban", "u188", "Кабан", "Звери"),
 ("kot-siluet", "u221", "Кот-силуэт", "Кошки"),
 ("edinorozhka", "u187", "Единорожка", "Звери"),
 ("kotik", "u268", "Котик", "Кошки"),
 ("kotyonok", "u510", "Котёнок", "Кошки"),
 ("kot-neposeda", "u406", "Кот-непоседа", "Кошки"),
 # 07-10
 ("grusha-07", "u267", "Груша", "Растения"),
 ("sobaka-sidyashchaya", "u279", "Собака сидящая", "Собаки"),
 ("sobaka-drug", "u195", "Лошадка", "Звери"),
 ("dinozavrik-10", "u235", "Динозаврик", "Звери"),
 # 11-16
 ("zayats", "u162", "Заяц", "Звери"),
 ("krolik", "u275", "Кролик", "Звери"),
 ("belka", "u220", "Белка", "Звери"),
 ("lisenok", "u309", "Лисёнок", "Звери"),
 ("myshka", "u312", "Мышка", "Звери"),
 ("lyagushka", "u227", "Лягушка", "Звери"),
 # 17-24
 ("medvezhonok", "u453", "Медвежонок", "Звери"),
 ("edinorog", "u256", "Единорог", "Звери"),
 ("olenyonok", "u472", "Оленёнок", "Звери"),
 ("zhiraf", "u355", "Жираф", "Звери"),
 ("dinozavr", "u340", "Динозавр", "Звери"),
 ("dinozavrik", "u174", "Динозаврик", "Звери"),
 ("loshadka", "u236", "Лошадка", "Звери"),
 ("koza-dereza", "u185", "Коза-дереза", "Звери"),
 # 25-31
 ("kurochka", "u273", "Курочка", "Птицы"),
 ("petushok", "u297", "Петушок", "Птицы"),
 ("utochka", "u270", "Уточка", "Птицы"),
 ("loshadka-28", "u210", "Лошадка", "Звери"),
 ("pingvin", "u178", "Пингвин", "Птицы"),
 ("sova", "u186", "Сова", "Птицы"),
 ("oryol", "u240", "Орёл", "Птицы"),
 # 32-43
 ("osminog", "u104", "Осьминог", "Морские"),
 ("kalmar", "u132", "Кальмар", "Морские"),
 ("krab", "u111", "Краб", "Морские"),
 ("ryba", "u083", "Рыба", "Морские"),            # 35 — удалён
 ("kit", "u241", "Кит", "Морские"),
 ("kashalot", "u242", "Кашалот", "Морские"),
 ("delfin", "u192", "Дельфин", "Морские"),
 ("delfinenok", "u378", "Дельфинчик", "Морские"),
 ("cherepakha", "u289", "Черепаха", "Морские"),
 ("cherepashka", "u204", "Черепашка", "Морские"),
 ("morskaya-zvezda", "u145", "Морская звезда", "Морские"),
 ("morskoy-konyok", "u205", "Морской конёк", "Морские"),
 # 44-54
 ("klenovyy-list", "u155", "Кленовый лист", "Растения"),
 ("dubovyy-list", "u207", "Единорожка", "Звери"),
 ("yabloko", "u184", "Лимончелло", "Растения"),
 ("raketa", "u197", "Ракета", "Транспорт"),
 ("kaktus", "u323", "Кактус", "Растения"),
 ("derevo-v-gorshke", "u215", "Дерево в горшке", "Растения"),
 ("tyulpan", "u343", "Тюльпан", "Растения"),
 ("tyulpan-izognutyy", "u356", "Тюльпан изогнутый", "Растения"),
 ("tsvetok", "u398", "Цветок", "Растения"),
 ("lvenok", "u243", "Львёнок", "Звери"),
 ("tsvetok-s-listyami", "u276", "Цветок с листьями", "Растения"),
 # 55-69
 ("angel", "u183", "Ангел", "Сказка"),
 ("angel-so-zvezdoy", "u269", "Ангел со звездой", "Сказка"),
 ("pryanichnyy-chelovechek", "u313", "Пряничный человечек", "Сказка"),
 ("snegovik", "u354", "Снеговик", "Сказка"),
 ("korablik", "u151", "Кораблик", "Транспорт"),
 ("yolochka", "u371", "Ёлочка", "Сказка"),
 ("domik", "u322", "Домик", "Сказка"),           # 61 — удалён
 ("skazochnyy-domik", "u380", "Сказочный домик", "Сказка"),
 ("sneginka", "u153", "Снежинка", "Сказка"),
 ("babochka", "u148", "Бабочка", "Сказка"),
 ("strekoza", "u171", "Стрекоза", "Сказка"),
 ("drakon", "u257", "Дракон", "Сказка"),          # 66 — удалён
 ("drakonchik", "u258", "Дракончик", "Сказка"),   # 67 — удалён
 ("zmeyka-i-bokal", "u261", "Змейка и бокал", "Сказка"),
 ("angel-khranitel", "u090", "Ангел-хранитель", "Сказка"),
 # 70-76
 ("serdtse", "u417", "Сердце", "Символы"),
 ("zvezda", "u419", "Звезда", "Символы"),
 ("rukavichka", "u303", "Рукавичка", "Символы"),
 ("yakor", "u393", "Якорь", "Символы"),
 ("mashinka", "u387", "Машинка", "Транспорт"),
 ("furgonchik", "u131", "Фургончик", "Транспорт"),
 ("parovozik", "u141", "Паровозик", "Транспорт"),
]

# удалённые позиции (номера артикулов не сдвигаются!)
DELETED = {
    "u083", "u322", "u257", "u258",   # FV-35, FV-61, FV-66, FV-67
    "u235", "u220", "u178", "u240", "u241", "u378", "u204", "u276", "u269", "u131",
    # FV-10 Динозаврик, FV-13 Белка, FV-29 Пингвин, FV-31 Орёл, FV-36 Кит,
    # FV-39 Дельфинчик, FV-41 Черепашка, FV-54 Цветок с листьями,
    # FV-56 Ангел со звездой, FV-75 Фургончик
    "u343", "u356",                   # FV-50 Тюльпан, FV-51 Тюльпан изогнутый
}

# поворот / отражение фигуры
ORIENT = {"u187": "rot180", "u256": "flipx", "u242": "rot180", "u276": "rot180"}

def _transform(pts, mode):
    arr = np.array(pts, dtype=float)
    x0, y0 = arr.min(axis=0); x1, y1 = arr.max(axis=0)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    if mode == "rot180":
        arr = 2 * np.array([cx, cy]) - arr
    elif mode == "flipx":
        arr[:, 0] = x0 + x1 - arr[:, 0]
    elif mode == "rot90cw":
        dx = arr[:, 0] - cx; dy = arr[:, 1] - cy
        arr = np.column_stack([cx - dy, cy + dx])
    return arr

shapes = {s["gid"]: s for s in json.load(open(os.path.join(WORK, "unique_shapes.json"), encoding="utf-8"))}
out_shapes = {}
items = []
for i, (slug, gid, name, cat) in enumerate(ITEMS, 1):
    if gid in DELETED:
        continue
    s = shapes[gid]
    arr = _transform(s["pts"], ORIENT[gid]) if gid in ORIENT else np.array(s["pts"], dtype=float)
    x0, y0 = arr.min(axis=0); x1, y1 = arr.max(axis=0)
    w = float(x1 - x0); h = float(y1 - y0)
    sh = {"w": round(w, 1), "h": round(h, 1), "pts": np.round(arr, 2).tolist(),
          "source": s["sources"], "fill": s["fill"]}
    # отверстие в верхнем шарике у «Сказочного домика» (FV-62)
    if gid == "u380":
        sh["holes"] = [{"x": round(float(x0) + 43.75, 2), "y": round(float(y0) + 5.6, 2), "r": 2.3}]
    out_shapes[gid] = sh
    items.append({
        "id": i, "slug": slug, "gid": gid, "name": name, "category": cat,
        "sku": "FV-%02d" % i,
        "w": int(round(w)), "h": int(round(h)),
    })

# ---- шахматные фигуры (FV-77..FV-82): 4 из CDR «ферзи.cdr» + Ладья и Пешка в том же стиле ----
CHESS = [
    ("korol",  "ch_korol",  "Король", "Шахматы"),
    ("ferz",   "ch_ferz",   "Ферзь",  "Шахматы"),
    ("slon",   "ch_slon",   "Слон",   "Шахматы"),
    ("kon",    "ch_kon",    "Конь",   "Шахматы"),
    ("ladya",  "ch_ladya",  "Ладья",  "Шахматы"),
    ("peshka", "ch_peshka", "Пешка",  "Шахматы"),
]
chess_meta = {}
chess_path = os.path.join(PROJ, "build", "data", "chess_pieces.json")
if os.path.exists(chess_path):
    cp = json.load(open(chess_path, encoding="utf-8"))
    for i, (slug, gid, name, cat) in enumerate(CHESS, len(ITEMS) + 1):
        c = cp[slug]
        out_shapes[gid] = {
            "w": round(c["w"], 1), "h": round(c["h"], 1),
            "pts": c["pts"], "cavs": c["cavs_pts"],
            "source": {"chess": 1}, "fill": 0.6,
        }
        items.append({
            "id": i, "slug": slug, "gid": gid, "name": name, "category": cat,
            "sku": "FV-%02d" % i,
            "w": int(round(c["w"])), "h": int(round(c["h"])),
        })
        chess_meta[slug] = {"gid": gid, "w": c["w"], "h": c["h"]}
    json.dump(chess_meta, open(os.path.join(PROJ, "build", "data", "chess_meta.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)

# ---- новые фигуры из CDR «Тут все для фавоки но без космонавта 2023.cdr» (FV-83..FV-99) ----
# отобраны только те, которых ещё нет в каталоге (по сюжету); если фигура есть в нескольких размерах — взят один
NEW23 = [
    ("yashcheritsa",    "Ящерица",         "Звери"),
    ("vozdushnyy-shar", "Воздушный шар",   "Транспорт"),
    ("tykva",           "Гранат",           "Растения"),
    ("klever",          "Пчёлка",           "Звери"),
    ("yolochnyy-shar",  "Ёлочный шар",     "Сказка"),
    ("ovechka",         "Овечка",          "Звери"),
    ("svinya",          "Свинюша",         "Звери"),
    ("begemot",         "Бегемот",         "Звери"),
    ("buldog",          "Бульдог",         "Собаки"),
    ("bobr",            "Самолётик",       "Транспорт"),
    ("samokat",         "Тигроид",         "Звери"),
    ("koltso",          "Кольцо",          "Декор"),
    ("kolpak",          "Парусник",        "Транспорт"),
    ("panno-ryabina",   "Новый год",       "Декор"),
    ("panno-svechi",    "Панно «Свечи»",   "Декор"),
    ("panno-yolka",     "Панно «Ёлка»",    "Декор"),
    ("fotoramka",       "Фоторамка",       "Декор"),
    # партия 2 — новые рисунки на те же сюжеты (FV-100..FV-129)
    ("filin",               "Филин",                 "Птицы"),
    ("sovenok",             "Совёнок",               "Птицы"),
    ("petukh",              "Тигр",                  "Звери"),
    ("belka-s-orekhom",     "Белка с орехом",       "Звери"),
    ("zaychik",             "Зайчик",                "Звери"),
    ("lisa",                "Лисичка",               "Звери"),
    ("lisonka",             "Лисонька",              "Звери"),
    ("zhirafik",            "Жирафик",               "Звери"),
    ("olen",                "Олень",                 "Звери"),
    ("los",                 "Лось",                  "Звери"),
    ("kozlik",              "Лошадка",               "Звери"),
    ("poni",                "Пони",                  "Звери"),
    ("mishka",              "Мишка",                 "Звери"),
    ("myshonok",            "Мышонок",               "Звери"),
    ("yagnyonok",           "Ягнёнок",               "Звери"),
    ("tirannozavr",         "Тираннозавр",           "Звери"),
    ("koshka",              "Кошечка",               "Кошки"),
    ("kot-polosatik",       "Тигр",                  "Звери"),
    ("cherepakha-morskaya", "Черепаха морская",     "Морские"),
    ("kityonok",            "Китёнок",               "Морские"),
    ("rybka",               "Самолёт",               "Транспорт"),
    ("domik-s-truboy",      "Домик с трубой",        "Сказка"),
    ("babochka-krapivnitsa", "Бабочка-крапивница",   "Сказка"),
    ("snegovik-v-shlyape",  "Снеговик в шляпе",      "Сказка"),
    ("snegovik-v-kolpake",  "Снеговик в колпаке",    "Сказка"),
    ("tulpan-s-listikami",  "Тюльпан с листиками",   "Растения"),
    ("tulpan-ostrolist",    "Тюльпан-остролист",     "Растения"),
    ("tulpan-stroynyy",     "Тюльпан стройный",      "Растения"),
    ("tulpan-korona",       "Тюльпан-корона",        "Растения"),
    ("tulpan-zubchatyy",    "Тюльпан зубчатый",      "Растения"),
]
# удалённые из партии 2 (номера не сдвигаются)
NEW23_DEL = {"snegovik-v-shlyape", "tulpan-ostrolist", "tulpan-stroynyy", "tulpan-zubchatyy"}
new23_path = os.path.join(PROJ, "build", "data", "new2023_pieces.json")
if os.path.exists(new23_path):
    np23 = json.load(open(new23_path, encoding="utf-8"))
    base = max(int(it["sku"].split("-")[1]) for it in items)
    for k, (slug, name, cat) in enumerate(NEW23):
        if slug in NEW23_DEL:
            continue
        c = np23[slug]
        gid = "n23_" + slug
        sh = {
            "w": round(c["w"], 1), "h": round(c["h"], 1),
            "pts": c["pts"], "source": {"all2023": 1}, "fill": 0.6,
        }
        if c["cavs_pts"]:
            sh["cavs"] = c["cavs_pts"]
        out_shapes[gid] = sh
        items.append({
            "id": base + k + 1, "slug": slug, "gid": gid, "name": name, "category": cat,
            "sku": "FV-%02d" % (base + k + 1),
            "w": int(round(c["w"])), "h": int(round(c["h"])),
        })

json.dump(out_shapes, open(os.path.join(PROJ, "build", "data", "shapes.json"), "w", encoding="utf-8"), ensure_ascii=False)
json.dump(items, open(os.path.join(PROJ, "build", "data", "catalog.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("items", len(items), "shapes", len(out_shapes))
cats = {}
for it in items: cats[it["category"]] = cats.get(it["category"], 0) + 1
print(cats)
print("last sku:", items[-1]["sku"], "FV-54:", [it for it in items if it["sku"] == "FV-54"])
