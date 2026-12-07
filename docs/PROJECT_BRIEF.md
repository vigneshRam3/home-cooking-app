# Home Cooking App - Project Brief and Recipe Sourcing Spec

Self-contained brief for another system that will source recipe data in parallel.
Deliver data in the JSON format in section 5 so it merges directly into our pipeline.

## 1. Project summary
An offline Android app (Kotlin, Jetpack Compose) for personal/family use. Every day it suggests
Indian lunch and dinner **combinations** (one main dish + one side dish). It avoids repeating dishes,
shows ingredients with quantities and nutrition, and is designed for elderly users (large text, high contrast).
English only for now; the data schema has Tamil-ready fields that stay empty.

## 2. What the app needs from the data
- **Dishes** of two roles: `main` (curry, dal, sambar, rice dish, chapati, dosa, idli, etc.) and
  `side` (chutney, poriyal/thoran, raita, pachadi, kootu, pickle, papad, etc.).
- **Pairings**: which main goes well with which side (e.g. Idli + Coconut Chutney, Sambar Rice + Beans Poriyal).
- **Ingredients with quantities** for every dish.
- **Steps**, exactly as the source gives them.
- **Nutrition per serving** where the source provides it.
- **Cooking method** (to keep fried food low in suggestions).
- **Meal type**: suitable for `lunch`, `dinner`, or both.

## 3. Hard content rules
1. **Indian cuisine only.** South Indian focus (Tamil Nadu, Kerala, Karnataka, Andhra), with some North Indian.
2. **Vegetarian or egg only.** No meat, fish, seafood, gelatin, lard, or meat stock. Reject anything else.
   - `diet` = `veg` (no egg) or `egg` (contains egg). Watch for "eggplant" - that is NOT egg.
3. **Meals only.** Exclude desserts, sweets, drinks, snacks/fritters, and basic preparations
   (spice powders, plain gravies) as standalone dishes.
4. **No rewriting.** Copy the source's ingredient and step text as written (strip HTML/markup only).
   If a source has no recipe steps, set `steps` to `[]` and `recipe_available` to `false`.
   Never invent steps, quantities, or nutrition values.
5. **Licensing is mandatory.** Only use sources that are openly licensed (CC0, CC BY, CC BY-SA, public domain)
   or whose terms and robots.txt explicitly permit the use. Record the licence and URL for every dish.
   Do not use sources that forbid scraping or reuse. If unsure, exclude and list it under "skipped sources".
6. **No personal data, no photos** in this delivery (photos are handled separately from Wikimedia Commons).

## 4. Targets and priorities
- Already collected: ~80 dishes from Wikibooks Cookbook (only ~14 clear sides). Do not duplicate these;
  check `source.url` containing `en.wikibooks.org`.
- **Highest need: side dishes** (chutneys, poriyals, kootu, raita, pachadi) and **lunch mains**
  (sambar, rasam, kuzhambu, dal, vegetable curries, rice varieties).
- Target at least 60 mains and 60 sides in total, plus pairing suggestions.
- Prefer low-fried dishes. Tag deep-fried and shallow-fried accurately.
- Good open sources to evaluate (verify the licence before use): Kaggle/other open datasets with
  CC0 or CC BY licences, Wikibooks, Wikipedia/Wikidata for dish names and typical pairings,
  government or public-domain nutrition tables (IFCT 2017 values must only be used if redistribution is allowed;
  USDA FoodData Central is public domain).

## 5. Output format (one JSON array of dishes)
```json
{
  "id": "src-short-unique-slug",
  "name_en": "Coconut Chutney (South Indian)",
  "name_ta": null,
  "role": "side",
  "course": "meal",
  "diet": "veg",
  "method": "other",
  "meal_types": ["lunch", "dinner"],
  "servings": "4",
  "ingredients": [
    {"group": "Base", "text": "1 cup finely-grated fresh coconut", "quantity": "1", "unit": "cup"}
  ],
  "steps": ["Dry roast the channa dal until browned.", "..."],
  "recipe_available": true,
  "nutrition": {
    "per_serving": true,
    "calories_kcal": null,
    "protein_g": null,
    "carbs_g": null,
    "fat_g": null,
    "fiber_g": null,
    "estimated": false
  },
  "source": {
    "name": "Source name",
    "url": "https://exact-page-url",
    "history_url": null,
    "license": "CC BY-SA 4.0",
    "revision": null
  },
  "flags": ["anything a human reviewer should double-check"],
  "rejected_reason": null
}
```
Allowed values:
- `role`: `main` | `side` | `unknown`
- `course`: `meal` | `dessert` | `beverage` | `snack` | `basic_prep`
- `diet`: `veg` | `egg` | `non_veg`
- `method`: `steamed` | `boiled` | `sauteed` | `roasted` | `baked` | `shallow_fried` | `deep_fried` | `raw` | `other`
- `meal_types`: any of `lunch`, `dinner`
- `nutrition`: use `null` for the whole object if the source has no values. Never estimate here
  (set `estimated: true` only if the source itself marks values as estimates).

Method tagging: `deep_fried` if the main cooking is fully submerged in oil; `shallow_fried` if pan-fried;
tempering (tadka/seasoning) alone does NOT make a dish fried.

## 6. Pairings file (second deliverable)
A separate JSON array:
```json
{"main_id": "src-sambar", "side_id": "src-beans-poriyal", "meal_types": ["lunch"], "evidence": "URL or note", "confidence": "high|medium|low"}
```
Use only pairings supported by the source or by well-known, widely documented pairings. Both ids must exist
in the dishes file.

## 7. Quality checklist before delivering
- Every dish has `source.url` and `source.license`.
- No duplicate dish ids or duplicate names within the delivery.
- No non-vegetarian or non-egg ingredient anywhere (check ingredient text for meat/fish words).
- Ingredients keep source wording; `quantity`/`unit` are filled only when clearly parseable, otherwise null.
- Dishes without steps have `recipe_available: false`.
- Include a short `skipped_sources.md` listing sources rejected and why (licence, robots.txt, terms).

## 8. Repo layout (for reference)
- `pipeline/` Python pipeline (`schema.py` is the source of truth for the format above)
- `data/review/` generated dishes and the HTML review report
- `android/` the Android app
- `docs/PLAN.md` high-level plan
