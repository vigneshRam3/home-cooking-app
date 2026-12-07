"""Run the content pipeline and write the review report.

Usage (from repo root):  python pipeline/run.py
Outputs: data/review/dishes.json, data/review/review.html
"""
import html
import json
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import wikibooks  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "data" / "review"


def write_report(dishes) -> None:
    kept = [d for d in dishes if not d.rejected_reason]
    rejected = [d for d in dishes if d.rejected_reason]
    rows = []
    for d in sorted(kept, key=lambda x: (x.role, x.name_en)):
        flags = "".join(f"<span class=f>{html.escape(f)}</span>" for f in d.flags)
        rows.append(
            f"<tr><td><a href='{d.source.url}'>{html.escape(d.name_en)}</a></td><td>{d.role}</td><td>{d.diet}</td>"
            f"<td>{d.method}</td><td>{'yes' if d.recipe_available else 'NO'}</td><td>{len(d.ingredients)}</td>"
            f"<td>{flags}</td><td><select><option>pending</option><option>approve</option><option>reject</option></select></td></tr>")
    rej = "".join(f"<tr><td>{html.escape(d.name_en)}</td><td>{html.escape(d.rejected_reason or '')}</td></tr>" for d in rejected)
    page = f"""<!doctype html><meta charset=utf-8><title>Recipe review</title>
<style>body{{font:16px sans-serif;margin:20px}}table{{border-collapse:collapse}}td,th{{border:1px solid #ccc;padding:4px 8px;vertical-align:top}}
.f{{display:inline-block;background:#fff3cd;margin:1px;padding:1px 6px;border-radius:8px;font-size:13px}}</style>
<h1>Recipe review</h1><p>{len(kept)} kept, {len(rejected)} auto-rejected. Source: Wikibooks Cookbook (CC BY-SA 4.0).</p>
<h2>Kept (needs your review)</h2><table><tr><th>Dish</th><th>Role</th><th>Diet</th><th>Method</th><th>Recipe</th><th>#Ingr</th><th>Flags</th><th>Decision</th></tr>
{''.join(rows)}</table><h2>Auto-rejected</h2><table><tr><th>Dish</th><th>Reason</th></tr>{rej}</table>"""
    (OUT / "review.html").write_text(page, "utf-8")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    dishes = wikibooks.collect()
    (OUT / "dishes.json").write_text(
        json.dumps([d.model_dump() for d in dishes], ensure_ascii=False, indent=1), "utf-8")
    write_report(dishes)
    kept = [d for d in dishes if not d.rejected_reason]
    print(f"total={len(dishes)} kept={len(kept)} rejected={len(dishes) - len(kept)}")
    print("kept by role:", dict(Counter(d.role for d in kept)))
    print("kept by diet:", dict(Counter(d.diet for d in kept)))
    print("kept by method:", dict(Counter(d.method for d in kept)))
    print("kept without recipe:", sum(1 for d in kept if not d.recipe_available))


if __name__ == "__main__":
    main()
