"""Build web/data.js from the external catalog. Run from repo root: python tools/build_web_data.py"""
import json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "Recipe source - External"
OUT = ROOT / "web" / "data.js"

dishes = json.loads((SRC / "dishes_catalog.json").read_text("utf-8"))
pairings = json.loads((SRC / "pairings.json").read_text("utf-8"))
categories = json.loads((SRC / "categories.json").read_text("utf-8"))
synonyms = json.loads((SRC / "search_synonyms.json").read_text("utf-8"))
vegetables = json.loads((SRC / "vegetable_matrix.json").read_text("utf-8"))

# Drop dishes the supplier flagged as possibly outside the strict Indian-cuisine rule.
def dropped(d):
    f = " ".join(d.get("flags", [])).lower()
    return "indo chinese" in f or d.get("region") == "IC" or d.get("diet") == "non_veg" or d.get("rejected_reason")

kept = {d["id"]: d for d in dishes if not dropped(d)}
print(f"dishes: {len(dishes)} -> {len(kept)} (dropped {len(dishes) - len(kept)})")

seen, pairs = set(), []
for p in pairings:
    k = (p["main_id"], p["side_id"])
    if k in seen or p["main_id"] not in kept or p["side_id"] not in kept:
        continue
    if kept[p["main_id"]]["role"] != "main" or kept[p["side_id"]]["role"] != "side":
        continue
    seen.add(k)
    pairs.append({"a": p["main_id"], "b": p["side_id"], "mt": p["meal_types"],
                  "c": 1 if p.get("confidence") == "high" else 0})
print(f"pairings: {len(pairings)} -> {len(pairs)}")

used = Counter()
for p in pairs:
    used[p["a"]] += 1
    used[p["b"]] += 1
orphans = [d["name_en"] for i, d in kept.items() if used[i] == 0]
print("dishes without pairings (removed):", orphans)

out_dishes = []
for i, d in kept.items():
    if used[i] == 0:
        continue
    out_dishes.append({"id": i, "n": d["name_en"], "r": d["role"], "d": d["diet"], "m": d["method"],
                       "o": d.get("oil_level", "medium"), "s": d.get("dish_style", ""), "g": d.get("region", ""),
                       "mt": d["meal_types"], "k": d.get("key_ingredients", []), "sw": d.get("serve_with", []),
                       "ct": d.get("category", ""), "sb": d.get("subcategory", ""), "pi": d.get("primary_ingredient", ""),
                       "md": 1 if "modern" in " ".join(d.get("flags", [])).lower() else 0})

data = {"dishes": out_dishes, "pairs": pairs}

# Category tree for the filter chips (ids match dish "ct" and "sb").
cats_out = [{"id": c["id"], "label": c["label"], "role": c["role"],
             "subs": [{"id": s["id"], "label": s["label"]} for s in c["subcategories"]]} for c in categories]

# Vegetable picker: only ingredients that at least one shipped dish uses as its main ingredient.
used_pi = {d["pi"] for d in out_dishes}
veg_out = [{"k": v["key"], "n": v["name"], "f": v["category"], "a": v["aliases"]} for v in vegetables if v["key"] in used_pi]

# Search synonyms: flat list of equivalence groups.
syn_out = [g for grp in synonyms["groups"].values() for g in grp]

def js(name, obj):
    return "window." + name + " = " + json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + ";\n"

OUT.parent.mkdir(exist_ok=True)
OUT.write_text(js("CATALOG", data) + js("CATEGORIES", cats_out) + js("VEG", veg_out) + js("SYNONYMS", syn_out), "utf-8")
print(f"wrote {OUT} ({OUT.stat().st_size // 1024} KB), mains={sum(d['r']=='main' for d in out_dishes)}, "
      f"sides={sum(d['r']=='side' for d in out_dishes)}")
