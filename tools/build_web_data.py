"""Build web/data.js from the external catalog. Run from repo root: python tools/build_web_data.py"""
import json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "Recipe source - External"
OUT = ROOT / "web" / "data.js"

dishes = json.loads((SRC / "dishes_catalog.json").read_text("utf-8"))
pairings = json.loads((SRC / "pairings.json").read_text("utf-8"))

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
                       "mt": d["meal_types"], "k": d.get("key_ingredients", []), "sw": d.get("serve_with", [])})

data = {"dishes": out_dishes, "pairs": pairs}
OUT.parent.mkdir(exist_ok=True)
OUT.write_text("window.CATALOG = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n", "utf-8")
print(f"wrote {OUT} ({OUT.stat().st_size // 1024} KB), mains={sum(d['r']=='main' for d in out_dishes)}, "
      f"sides={sum(d['r']=='side' for d in out_dishes)}")
