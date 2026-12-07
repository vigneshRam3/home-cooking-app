# Home Cooking App: Catalog Data (Delivery 1, catalog only)

Files in this delivery
1. dishes_catalog.json  : 288 dishes (121 mains, 167 sides). Names and classification only, no recipe text.
2. pairings.json        : 1084 main to side pairings. Every id exists in dishes_catalog.json.
3. vegetable_matrix.json: 70 vegetables, greens, legumes and aromatics, each mapped to the dishes that feature them.
4. README.md            : this file, including the skipped sources note.

Counts
Lunch mains 79, dinner mains 65 (some are both). Lunch sides 148, dinner sides 160.
Diet: 278 veg, 10 egg. Oil level: 133 low, 140 medium, 15 high.
Method: sauteed 127, boiled 77, shallow_fried 24, other 19, roasted 17, raw 14, steamed 6, deep_fried 4.

## How this follows the project brief (section 5 schema)
Every dish uses the exact schema fields. For this catalog only delivery:
- ingredients is [], steps is [], recipe_available is false, nutrition is null, servings is null, name_ta is null.
- source.name is "Compiled catalog (dish names and classification only)", source.url is null, license says original compilation.
  The brief asks for a url and licence on every dish. There is no third party page behind these entries, so url is null on purpose.
  When recipe text is added later, replace source with the real page, licence and revision.
- flags always contains "catalog_only". Some dishes carry extra review flags (deep fried, high fat, modern adaptation, Indo Chinese).
- No meat, fish, seafood, gelatin, lard or meat stock anywhere. The build script checks names and ingredients for these words.
- Egg dishes (10) are marked diet = egg. Eggplant is written as brinjal, so there is no clash.

## Extra fields added (not in the brief, safe to ignore or add to schema.py)
dish_style      : poriyal, thoran, usili, podimas, fry, dry_curry, kootu, masiyal, kerala_curry, pachadi, raita, salad, chutney,
                  thogayal, pickle, papad, vathal, egg_fry, gravy, tiffin_gravy, legume_masala (sides)
                  sambar, sambar_rice, rasam, kuzhambu, dal, variety_rice, curd_rice, biryani_pulao, khichdi, pongal, idli, dosa,
                  uttapam, adai, kerala_steamed, parotta, flatbread, paratha, puri, upma, sevai, ragi_mudde (mains)
oil_level       : low, medium, high (use this for the low oil preference)
region          : TN, KL, KA, AP, NI (north), PAN (pan Indian), IC (Indo Chinese)
primary_ingredient : key used by vegetable_matrix.json. Value "mixed" means several vegetables.
key_ingredients : main ingredient names only, no quantities
serve_with      : for mains only, for example ["plain rice"] or ["plain rice","chapati"] or ["none"]

## Decisions you should know about
1. Role follows how a dish appears in a combination.
   Mains: sambar, rasam, kuzhambu, dal, variety rice, pulao and biryani, khichdi, pongal, idli, dosa, uttapam, adai,
   chapati and other breads, paratha, puri, upma, sevai, puttu, appam, idiyappam.
   Sides: poriyal, kootu, chutney, raita, pachadi, pickle, papad, and also gravies served with tiffin or roti
   (kurma, salna, tiffin sambar, paneer gravies, chana masala, rajma masala, dal tadka).
   For mains with serve_with "plain rice", the app should show "with steamed rice". Plain rice is not a dish in the catalog.
2. Rajma and chana are sides (as you asked). Rajma Chawal is also a lunch main.
3. Dal Tadka and Dal Fry are sides here (for chapati). Palak Dal, Moong Dal Tadka, Masoor Dal and Mixed Dal are lunch mains for rice.
4. Method rules
   steamed      : idli, idiyappam, puttu.
   roasted      : dry tawa breads, and dosa type batters with only a drizzle of oil.
   shallow_fried: generous oil on a pan (rava dosa, ghee roast, uttapam, paratha, varuval and roast style dry fries, omelette).
   deep_fried   : poori, fried appalam, curd chilli, vathal. Only 4 dishes, all flagged.
   Tempering alone does not make a dish fried, as the brief says.
5. Low oil support: filter or sort on oil_level and method. Pairings never put a high oil main with a high oil side.
6. Cauliflower types (white, purple, orange, green, romanesco) are listed under the cauliflower entry in the vegetable matrix,
   because they are cooked the same way. Broccoli, kohlrabi and cabbage varieties have their own entries.
7. Dishes marked "modern adaptation" or "Indo Chinese" (broccoli poriyal, baby corn masala, vegetable fried rice, egg fried rice)
   may fall outside the strict Indian cuisine rule. They are flagged so you can drop them.
8. Snacks, fritters, sweets, drinks, spice powders (idli podi), plain gravies and plain steamed rice are excluded, per the brief.

## Pairings
Pairings are built from documented meal structures (for example sambar rice with a dry poriyal, idli with coconut chutney and
tiffin sambar, puttu with kadala curry, chapati with kurma or dal). Each row has an evidence sentence and a confidence level
(high or medium, there are no low rows). Evidence is a general meal pattern, not a URL. Same vegetable clashes
(brinjal sambar with brinjal poriyal) and egg with egg are avoided. Every main has at least 2 pairings and every side appears at least once.
Pairings are a starting set, not a complete list. The app can also generate its own using dish_style.

## Known limits (please review)
1. Not checked against the ~80 Wikibooks dishes already collected. I do not have that list. Match by name or id during merge.
2. Dish names and groupings come from general knowledge of South and North Indian home cooking, not from a licensed dataset.
   Regional spellings vary, so the alias lists in vegetable_matrix.json are transliterations for search, not official names.
3. Key ingredient lists are short on purpose. Use recipe text from a licensed source for real ingredient lists.
4. Tamil names are left null as the brief says.

## Skipped sources (skipped_sources note)
No external source was fetched or used for this delivery, so nothing was copied.
Not used, and why:
- Commercial recipe blogs and sites (for example Hebbar's Kitchen, Archana's Kitchen, Swasthi's Recipes, Padhu's Kitchen):
  all rights reserved by default and no reuse permission checked. Excluded.
- IFCT 2017 nutrition values: redistribution terms not confirmed. Excluded until confirmed.
- USDA FoodData Central: public domain, but it has few Indian home dishes. Possible later for ingredient level nutrition only.
- Wikibooks Cookbook: CC BY-SA, already used in the earlier collection. Good for recipe text in the next step.
- Kaggle or other open datasets: not evaluated yet. Each needs its licence checked before use.

## Suggested next step
Recipe text in batches (side dishes first), taking only from sources whose licence I confirm, and keeping the text exactly as written.
