"""Collect and parse Indian recipes from the Wikibooks Cookbook (text is CC BY-SA 4.0).

Uses the official MediaWiki API with an identifying User-Agent and a polite delay.
Content is kept as written in the source: we only strip wiki markup.
"""
import json
import re
import time
from pathlib import Path
from urllib.parse import quote

import requests

import tagging
from schema import Dish, Ingredient, Source

API = "https://en.wikibooks.org/w/api.php"
HEADERS = {"User-Agent": "HomeCookingApp/0.1 (personal, non-commercial project)"}
CACHE = Path(__file__).resolve().parent.parent / "data" / "cache"
CATEGORIES = ["Category:Indian recipes", "Category:South Indian recipes", "Category:Dal recipes",
              "Category:Recipes for curry"]
LICENSE = "CC BY-SA 4.0"

UNITS = r"(?:cups?|tbsp|tablespoons?|tsp|teaspoons?|g|grams?|kg|ml|l|litres?|liters?|oz|ounces?|lb|pounds?|" \
        r"cloves?|pinch(?:es)?|inch(?:es)?|sprigs?|handfuls?|bunch(?:es)?|cans?|pieces?|slices?)"
QTY = r"(?:\d+\s+\d/\d|\d+[./]\d+|\d+|[¼½¾⅓⅔⅛])[¼½¾⅓⅔⅛]?"
ING_RE = re.compile(rf"^(?P<q>{QTY}(?:\s*[-–to]+\s*{QTY})?)\s*(?P<u>{UNITS}\b)?\s*(?P<rest>.*)$", re.I)


def _get(params: dict) -> dict:
    for attempt in range(6):
        r = requests.get(API, params={**params, "format": "json", "formatversion": 2}, headers=HEADERS, timeout=30)
        if r.status_code != 429:
            break
        time.sleep(min(int(r.headers.get("Retry-After", 10)), 60) * (attempt + 1))
    r.raise_for_status()
    time.sleep(0.3)
    return r.json()


def list_titles() -> list[str]:
    titles: list[str] = []
    for cat in CATEGORIES:
        cont = None
        while True:
            params = {"action": "query", "list": "categorymembers", "cmtitle": cat, "cmlimit": 500, "cmtype": "page"}
            if cont:
                params["cmcontinue"] = cont
            data = _get(params)
            titles += [m["title"] for m in data["query"]["categorymembers"] if m["title"].startswith("Cookbook:")]
            cont = data.get("continue", {}).get("cmcontinue")
            if not cont:
                break
    return sorted(set(titles))


def fetch_pages(titles: list[str]) -> dict[str, dict]:
    CACHE.mkdir(parents=True, exist_ok=True)
    cache_file = CACHE / "wikibooks_pages.json"
    cache: dict = json.loads(cache_file.read_text("utf-8")) if cache_file.exists() else {}
    missing = [t for t in titles if t not in cache]
    for i in range(0, len(missing), 20):
        batch = missing[i:i + 20]
        data = _get({"action": "query", "prop": "revisions", "rvprop": "content|ids", "rvslots": "main",
                     "titles": "|".join(batch)})
        for page in data["query"]["pages"]:
            if "revisions" in page:
                rev = page["revisions"][0]
                cache[page["title"]] = {"revid": rev["revid"], "text": rev["slots"]["main"]["content"]}
    cache_file.write_text(json.dumps(cache, ensure_ascii=False), "utf-8")
    return {t: cache[t] for t in titles if t in cache}


def clean(text: str) -> str:
    text = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", text)   # [[a|b]] -> b
    text = re.sub(r"\{\{[^}]*\}\}", "", text)                         # templates
    text = re.sub(r"'''?|<[^>]+>", "", text)                          # bold/italic/html
    return re.sub(r"\s+", " ", text).strip()


def _section(wikitext: str, name: str) -> str:
    m = re.search(rf"^==\s*{name}\s*==\s*$(.*?)(?=^==[^=]|\Z)", wikitext, re.I | re.M | re.S)
    return m.group(1) if m else ""


def parse_ingredients(block: str) -> list[Ingredient]:
    out, group = [], None
    for line in block.splitlines():
        line = line.strip()
        m = re.match(r"^===\s*(.*?)\s*===$", line)
        if m:
            group = clean(m.group(1))
            continue
        if line.startswith("*"):
            text = clean(line.lstrip("* "))
            if not text:
                continue
            q = ING_RE.match(text)
            out.append(Ingredient(group=group, text=text,
                                  quantity=q.group("q") if q else None,
                                  unit=(q.group("u") if q else None)))
    return out


def parse_steps(block: str) -> list[str]:
    steps = [clean(re.sub(r"^#+\s*", "", ln)) for ln in block.splitlines() if ln.strip().startswith("#")]
    return [s for s in steps if s]


def parse_page(title: str, revid: int, wikitext: str) -> Dish:
    name = re.sub(r"^Cookbook:", "", title)
    categories = re.findall(r"\[\[Category:([^\]|]+)", wikitext)
    header = wikitext[:wikitext.find("==")] if "==" in wikitext else wikitext
    ingredients = parse_ingredients(_section(wikitext, "Ingredients"))
    steps = parse_steps(_section(wikitext, "Procedure") or _section(wikitext, "Instructions"))
    ing_text = " ".join(i.text for i in ingredients)
    servings = None
    ms = re.search(r"\|\s*Servings\s*=\s*([^\n|]+)", wikitext)
    if ms:
        servings = clean(ms.group(1)) or None

    diet = tagging.tag_diet(name, ing_text)
    course = tagging.tag_course(name, categories)
    role = tagging.tag_role(name, header)
    method, method_ok = tagging.tag_method(name, " ".join(steps))
    meals, _ = tagging.tag_meal_types(name, role)

    flags = ["meal type guessed"]
    if not ingredients:
        flags.append("no ingredients found")
    if not steps:
        flags.append("recipe not available")
    if role == "unknown":
        flags.append("role (main/side) unclear")
    if not method_ok:
        flags.append("cooking method low confidence")
    if any(i.quantity is None for i in ingredients if "to taste" not in i.text.lower()):
        flags.append("some ingredient quantities missing")

    rejected = None
    if not re.search(r"India", wikitext):
        rejected = "not clearly Indian"
    elif diet == "non_veg":
        rejected = "contains meat/fish"
    elif course != "meal":
        rejected = f"course is {course}"
    elif not ingredients:
        rejected = "no ingredient list"

    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return Dish(
        id=f"wb-{slug}", name_en=name, role=role, course=course, diet=diet, method=method,
        meal_types=meals, servings=servings, ingredients=ingredients, steps=steps,
        recipe_available=bool(steps), nutrition=None,
        source=Source(name="Wikibooks Cookbook", url=f"https://en.wikibooks.org/wiki/{quote(title.replace(' ', '_'))}",
                      history_url=f"https://en.wikibooks.org/w/index.php?title={quote(title.replace(' ', '_'))}&action=history",
                      license=LICENSE, revision=revid),
        flags=flags, rejected_reason=rejected,
    )


def collect() -> list[Dish]:
    titles = list_titles()
    pages = fetch_pages(titles)
    return [parse_page(t, p["revid"], p["text"]) for t, p in pages.items()]
