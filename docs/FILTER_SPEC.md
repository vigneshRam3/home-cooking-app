# Filter and Search Specification for the Home Cooking App

Files that go with this spec
1. filter_schema.json    : 75 filters, all operators, panes, sort options, group by options (machine readable)
2. categories.json       : 24 categories and 40 sub categories with dish counts
3. search_synonyms.json  : 105 groups of spelling and language variants for search
4. dishes_catalog.json   : now v1.1, adds category, category_label, subcategory, subcategory_label to every dish
5. vegetable_matrix.json : vegetable to dish map, used by the ingredient filters
6. pairings.json         : used by the pairing and combination filters

## 1. Assumptions (please correct)
Panes: Today suggestions, All dishes library, Swap or pair picker, History and planner, Favourites and hidden.
Users: a family including elderly members, so every filter must work with large text, big tap targets and voice input.
Data: about 300 dishes now, a few thousand at most later. Offline only.

Every filter in filter_schema.json has a data_ready value:
now          : works with the current JSON (33 filters)
recipe_data  : needs ingredients, steps, times, nutrition from licensed recipes (18 filters)
new_tags     : needs a tagging pass, for example texture, spice level, season (12 filters)
user_data    : created by the app as the family uses it, for example favourites and history (12 filters)
Build the UI for all of them from day one, but hide a filter until its data exists. This avoids rework later.

## 2. Design principles
1. Simple by default, powerful on demand. Each pane shows 4 to 6 big chips. A More filters button opens the full set.
2. Any filter can be inverted. Every chip has include and exclude (tap once to include, twice to exclude, three times to clear).
3. Live counts. Every option shows how many dishes it would give, for example Poriyal (49). Options with zero results are greyed, not hidden.
4. Nothing returns an empty screen without help. On zero results, suggest which single filter to remove and show the count it would give.
5. One filter model for every pane. Panes only differ in which filters are visible and which are locked.
6. Global profile rules apply everywhere: diet, low oil preference, blocked dishes, avoid ingredients, repeat window.
7. Every active filter is shown in a summary bar with a one tap remove. Never hide an active filter.
8. Results are explainable. Search results show why a dish matched, for example matched alias kathirikai.

## 3. Filter model (logic)
Inside one filter: any_of means OR, all_of means AND, none_of means NOT.
Between filters: AND.
Advanced mode: nested groups with AND, OR, NOT up to depth 3. Example: (category sambar OR category rasam) AND NOT primary_ingredient brinjal.
Saved filters (presets) store this tree as JSON. Share it as a deep link or export.

Kotlin sketch
    sealed interface FilterNode
    data class Group(val op: BoolOp, val children: List<FilterNode>) : FilterNode
    data class Not(val child: FilterNode) : FilterNode
    data class Leaf(val filterId: String, val op: Operator, val value: FilterValue,
                    val modifiers: Set<TextModifier> = DEFAULT_MODIFIERS) : FilterNode
    enum class BoolOp { AND, OR }
    sealed interface FilterValue {
        data class Text(val v: String) : FilterValue
        data class Texts(val v: List<String>) : FilterValue
        data class Ids(val v: Set<String>) : FilterValue
        data class Range(val min: Double?, val max: Double?) : FilterValue
        data class Days(val n: Int) : FilterValue
        data class Flag(val v: Boolean) : FilterValue
    }
    interface DishPredicate { fun matches(d: DishView): Boolean }   // compile Leaf to predicate once
Recommendation: with a few thousand dishes, filter in memory with precomputed normalised strings and bit sets. It is faster to build, supports regex and fuzzy search, and avoids SQL complexity. Use Room only for user data (favourites, history, notes, saved filters). Join user data in memory.

## 4. Name and text filters (the core feature)

### 4.1 Operators for any text field
contains, not_contains          : anywhere in the text
starts_with, not_starts_with    : beginning of the full name
ends_with, not_ends_with        : end of the full name
equals, not_equals              : exact match
whole_word                      : complete word only, so rice does not match price
any_word                        : one or more words match
all_words                       : every word matches, any order
phrase                          : words together, in order
fuzzy                           : tolerates typos
regex                           : advanced, hidden behind a toggle, limited to 100 characters, run with a time limit
is_empty, is_not_empty          : useful for flags, aliases, notes

### 4.2 Four extra starts and ends options people expect
starts_with_word      : any word in the name starts with the text (poriyal finds Beans Poriyal)
ends_with_word        : any word ends with the text
word_position         : first word, last word, any word. Example: last word poriyal gives all poriyals
bracket_only          : search only inside brackets, which hold the local name

### 4.3 Modifiers (on by default except regex)
case_insensitive        : on
ignore_diacritics       : on
include_aliases         : on, searches the bracket name and the synonym groups
expand_synonyms         : on, uses search_synonyms.json (kathirikai also finds brinjal, baingan, vankaya, eggplant).
                          Applies to contains, whole word, any word and all words only. Starts with, ends with and exactly stay literal.
                          Synonym terms match whole words only, so a short term never matches inside another word.
ignore_punctuation      : on, so Mor-Kuzhambu equals Mor Kuzhambu
ignore_spaces           : off, optional, so thayirsadam finds Thayir Sadam
match_whole_field       : off

### 4.4 Where to search (search_scope)
name, aliases and synonyms, category, key ingredients, primary ingredient, region, flags.
Later: full ingredient text and steps text. Default scope is name plus aliases plus category.
Show scope as small chips under the search box so a user can add ingredients to the search with one tap.

### 4.5 Quick search syntax (for power users and for voice typed text)
    sambar                    contains sambar
    sambar -okra              contains sambar and does not contain okra
    "tomato rice"             phrase
    ^ra                       starts with ra
    poriyal$                  ends with poriyal
    =idli                     exact match
    ~kathrikai                fuzzy
    cat:rasam                 category rasam
    meal:dinner               dinner dishes
    method:steamed            steamed dishes
    oil:low                   low oil dishes
    veg:cabbage               primary ingredient cabbage
    region:kl                 Kerala dishes
    -cat:pickle_papad         exclude a category
    ingredient:coconut        key ingredient contains coconut
Combine freely: poriyal$ -fry meal:lunch veg:beans
The visual filters and the typed syntax must stay in sync. Typing cat:rasam lights up the Rasam chip, and tapping a chip writes its token into the box.

### 4.6 Matching and ranking
Normalise names once: lowercase, remove diacritics, strip punctuation, split bracket text into an alias field.
Rank in this order: exact name, name starts with, a word starts with, contains, alias match, synonym match, ingredient match, fuzzy.
Tie breakers: shorter name first, then favourites, then not recently served.
Suggestions: after 2 letters show up to 8 completions (dish names, categories, ingredients) grouped by type.
Recent searches: keep the last 10 and allow pinning.
Voice search: pass the text through the same synonym expansion. Spoken Tamil words in English letters vary a lot, so fuzzy should be on by default for voice.

### 4.7 Fuzzy rules
Length 1 to 3 letters: no fuzzy. 4 to 6 letters: edit distance 1. 7 and more: edit distance 2.
Use Damerau Levenshtein on word level, with a phonetic key to help (collapse double letters, treat a and aa, i and ee, u and oo, th and t, zh and l as close). Examples that must work: kuzhambu, kulambu, kolambu, vendakkai, bendakaya, dosa, dosai, idly, idli.

### 4.8 Match explanation
Each result row can show a small line such as Matched: synonym kathirikai, or Matched: name ends with poriyal. Elderly users benefit when the match is obvious.

## 5. Category filters
Categories come from categories.json. They are two levels: category, then sub category.
Examples: category sambar holds all 9 sambars. Category poriyal holds poriyal, thoran, usili and podimas. Category variety_rice holds mixed rice, curd rice and sambar rice.
Mains categories: sambar, rasam, kuzhambu, dal, variety_rice, biryani_pulao, khichdi_pongal, idli, dosa_family, kerala_tiffin, bread, upma_sevai, millet_meal.
Sides categories: poriyal, roast_fry, dry_curry, kootu, kerala_curry, pachadi, raita_salad, chutney, gravy, legume_curry, pickle_papad.
Behaviour
1. Multi select with include and exclude.
2. Tapping a category opens its sub categories as a second row of chips.
3. A dish has one primary category. Cross category tags (millet, sambar based, greens) should be added as tags later, so Sambar Rice can also be found under sambar.
4. Category chips show counts that update with the other active filters.
5. The category grid is the main entry point of the library pane. Use large icons and short labels.
Note: millet_meal has only one dish now (Ragi Mudde). Keep it, and grow it when more millet dishes arrive, or replace it with a grain tag.

## 6. Meal, diet, method and oil
Meal: lunch, dinner. Three modes: any of lunch (lunch or both), both (suitable for both), only lunch (lunch and not dinner). In Swap and Today the meal is locked to the slot.
Diet: veg, egg. Mode: any_of or none_of. A profile setting hides egg everywhere for households that want it.
Method: steamed, boiled, sauteed, roasted, baked, shallow_fried, deep_fried, raw, other. Include and exclude.
Oil level: low, medium, high, as a 3 step slider. Rule for the family preference: default maximum medium. High oil needs an explicit tap.
No fried food: one tap toggle in every pane. It excludes shallow_fried and deep_fried.
Region: TN, KL, KA, AP, NI, PAN, IC (Indo Chinese). Show friendly names: Tamil Nadu, Kerala, Karnataka, Andhra, North Indian, Pan Indian, Indo Chinese.
Traditional only: excludes dishes flagged as modern adaptation or Indo Chinese.
Eaten with: plain rice, chapati, none. Helps decide what to cook for the table.

## 7. Ingredient filters
primary_ingredient: a searchable picker built from vegetable_matrix.json (70 entries). Search by any alias, for example vendakkai finds Okra.
ingredient_family: vegetable, brassica, root, fruit vegetable, gourd, banana, fruit used as vegetable, keerai, legume, herb, aromatic, seed, fungus, stem vegetable. Example: all keerai dishes, all gourd dishes.
Both are any_of, all_of or none_of. Example: gourds but not bitter gourd.
key_ingredient_text: any text operator on the short ingredient list. Do not rely on it for allergies.
Needs recipe data
1. Ingredient in recipe: contains, not contains, starts with, whole word. Use this for no onion, no garlic, no peanut.
2. Must use all of these (use up what is in the fridge).
3. Avoid any of these, stored in the profile, applied in every pane.
4. Cook with what I have: pantry checklist, shows dishes where at least N percent of ingredients are available, sorted by percent.
5. Missing ingredients at most N.
Needs tagging: free from (onion and garlic, dairy, peanut, tree nut, sesame, gluten, coconut, tamarind, mustard), Jain, satvik, fasting friendly.
Safety note: never show a dish as safe for an allergy from key_ingredients alone. Show a message when allergy filters use unreviewed data.

## 8. Time and effort filters (need recipe data)
Prep time, cook time, total time. Use chips under 15, under 30, under 45, under 60, and a custom range.
Effort: easy, medium, involved (from steps and techniques).
Needs soaking or fermenting overnight: very useful because idli, dosa and some rice dishes need planning the day before. Today pane shows a reminder the evening before.
Equipment: pressure cooker, mixer grinder, tawa, steamer, kadai, oven.
Serves: minimum servings. Keeps well or reheats well.

## 9. Nutrition, health and taste
Numeric filters with between, at most, at least: calories, protein, carbs, fat, fibre (per serving).
Health tags (reviewed by a nutritionist): diabetic friendly, high fibre, high protein, light on stomach, cooling, iron rich, calcium rich, probiotic, low sodium.
Texture: soft, crunchy, semi solid, liquid, dry. The soft filter is important for elderly users.
Spice level: mild, medium, hot (3 step slider).
Taste: tangy, mild, spicy, sweet sour, bitter, creamy.
Never auto generate health tags or nutrition. The brief already forbids estimating nutrition.

## 10. Season and occasion (need tagging)
Season: summer, monsoon, winter, all year. Example: cooling dishes in summer.
Occasion: everyday, festival, guests, sadya, tiffin box, fasting, sick day.
Kid friendly. How common: everyday, occasional, special.

## 11. Personal and history filters (created by the app)
Favourite, hidden (never suggest), rating (at least N stars, unrated), times served (range), last served (this week, this month, over 30 days ago, never), has note, added by me, in meal plan.
Repeat rules (the heart of the daily suggestion):
1. Do not repeat the same dish within N days. Default 14.
2. Do not repeat the same category within N days. Default 5 (stops sambar on two days in a row).
3. Do not repeat the same primary ingredient within 3 days.
4. Skipped or swapped dishes are not shown again today.
Show these rules as visible chips on the Today pane, so the family can loosen them with one tap, for example Repeat gap: 14 days.

## 12. Pairing and combination filters
Goes well with: pick a dish. A main shows its sides, a side shows its mains. Uses pairings.json.
Pairing confidence: high (default) or medium.
Has at least one pairing, number of pairings.
Combination rules for the Today and Swap panes:
1. Combination by category: main category X with side category Y (for example sambar with poriyal).
2. Avoid the same main vegetable in both dishes (on by default).
3. Avoid two fried dishes (on by default).
4. Combined oil budget: low is 1, medium is 2, high is 3. Default sum at most 4.
5. Keep the same regional style (optional).
6. Different category from yesterday (on by default).
7. Combined nutrition range (needs recipe data).
Swap pane behaviour: the role and meal are locked. The list starts with pairings of the other dish, high confidence first. A toggle called Show all lets the user leave the pairing list.

## 13. Sort and group
Sort: best match, A to Z, Z to A, by category, lowest oil first, not served for longest, most recently served, most served, least served, highest rated, lowest calories, highest protein, quickest, best pairing first, surprise me (seeded random).
Group by: none, category, sub category, role, meal, method, oil level, region, main ingredient, ingredient family, first letter, last served bucket.
An A to Z fast scroll strip on the right edge helps long lists.

## 14. Which filters appear in each pane
Today suggestions (shown first): meal, diet, no fried food, oil level, category, repeat gap, avoid same vegetable, main vegetable, region, favourites only.
All dishes library (full set): name text with all operators, category and sub category, role, meal, diet, method, oil, region, main ingredient, ingredient family, key ingredient, eaten with, traditional only, has pairing, plus every user, recipe, nutrition and tag filter once available.
Swap or pair picker: goes well with, pairing confidence, category, oil level, method, no fried food, main ingredient, name text, last served. Role and meal locked.
History and planner: last served, meal, category, role, rating, times served, favourite, in meal plan, name text.
Favourites and hidden: name text, category, role, rating, has note, meal, diet.
Global rules from the profile (diet, blocked dishes, avoid ingredients, low oil default) apply to every pane and are shown as a small line: Profile rules on (3).

## 15. Presets and quick chips
Built in presets (each is a saved filter tree the user can edit):
Light dinner: dinner, steamed or boiled or roasted, oil low.
Low oil lunch: lunch, oil low, no fried food.
Quick sides: side, total time under 20 minutes (needs recipe data).
Use up cabbage: main ingredient cabbage, any category.
Greens day: ingredient family keerai.
Protein sides: side, legume curries or dal, protein at least 8 g.
Cooling for summer: health tag cooling, season summer.
Guests: occasion guests, oil any.
No onion no garlic: allergen free onion_garlic.
Soft food: texture soft, spice mild.
Kerala sadya: region KL, category kerala_curry or pachadi or kootu.
Tiffin night: category idli, dosa family, upma and sevai.
Users can save their own, rename, pin to the top, and share. Show the 8 most used as one tap chips.

## 16. Elderly friendly interaction rules
1. Minimum tap target 56 dp. Text at least 18 sp, scales with system font size.
2. High contrast chips: selected, excluded and disabled must differ by icon and text, not only colour (tick, cross, grey with strike through).
3. Maximum 6 chips visible per row group, rest behind More.
4. Voice search button next to the search box.
5. Clear all and Undo last change always visible.
6. No gestures that are the only way to do something. Every swipe has a button.
7. Show result count in plain words: 12 dishes found.

## 17. Implementation notes
Index at app start (or at data import): for each dish build normalised name, alias list, word list, synonym expanded word set, category ids, ingredient ids, and bit sets for enum fields. Bit sets make any_of, all_of and none_of very fast.
Facet counts: run each filter with itself removed, then count by option. With a few thousand dishes this takes a few milliseconds.
Debounce text input by 150 ms. Run filtering off the main thread (coroutines, Dispatchers.Default). Expose results as a StateFlow.
Persist the active filter tree per pane (save instance state and DataStore) so rotation and app restart keep it.
Keep the filter schema in JSON and generate the filter UI from it, so new filters need no new screens.
Regex safety: reject patterns over 100 characters, run with a time limit, catch PatternSyntaxException and show a friendly message.
If SQL is used for any part: contains is LIKE '%x%' ESCAPE, starts with is LIKE 'x%', ends with is LIKE '%x', whole word needs FTS (FTS4 with unicode61 remove_diacritics). Escape percent and underscore in user text.
Do not treat the word eggplant as egg. Diet comes only from the diet field.

## 18. Acceptance tests (give these to the developer or test LLM)
1. Name ends with poriyal (text before the bracket) returns 40 dishes today, all poriyals, and no kootu or thoran.
2. Name starts with ra returns 22 dishes today. They include Radish Sambar, Rava Idli, Ragi Dosa, Rajma Masala, Raw Banana Poriyal and Raw Mango Pickle. Starts with word ra should not be confused with this: it also matches names where a later word starts with ra.
3. Name does not contain fry removes 14 dishes, including Brinjal Fry, Dal Fry, Egg Pepper Fry and Curd Chilli Fry. It also removes poriyals whose name has Stir Fry, such as Chow Chow Poriyal (Chayote Stir Fry). To remove fried food by cooking method instead of by name, use the no fried food toggle (fried_free). Test both behaviours.
4. Search kathirikai finds 8 brinjal dishes today, for example Brinjal Sambar (Kathirikai Sambar), Brinjal Poriyal, Brinjal Fry, Kathirikai Pachadi and Kathirikai Gotsu, through the bracket name and the synonym group.
5. Search vendakkai, bendakaya, bhindi and ladies finger give the same results.
6. Search kulambu finds every kuzhambu dish.
7. Search thakali (typo) finds tomato dishes with fuzzy on.
8. Category sambar returns exactly 9 dishes. Category rasam returns exactly 9.
9. Category poriyal with name contains cabbage returns Cabbage Poriyal and Cabbage Thoran.
10. Meal only lunch returns no dish that also has dinner. Meal all_of returns only dishes with both.
11. No fried food returns zero dishes with method shallow_fried or deep_fried.
12. Oil low with diet egg returns zero dishes today because every egg dish is medium oil. The zero result screen must suggest relaxing oil level to medium and show the count it would give.
13. Include category kootu and exclude primary ingredient pumpkin returns no pumpkin kootu.
14. Exclude category pickle_papad plus none_of method deep_fried returns no papad, pickle or vathal.
15. Swap pane for Idli with confidence high returns only the high rated sides in pairings.json for Idli.
16. A dish served 3 days ago does not appear in Today when the repeat gap is 14 days, and appears when the gap is 2 days.
17. Active filters survive screen rotation and app restart.
18. Typed syntax poriyal$ -fry meal:lunch veg:beans equals the same result as setting the chips by hand.

## 19. Build order
Phase 1 (works with today's data, 33 filters): name text with all operators and synonyms, category and sub category, role, meal, diet, method, oil level, no fried food, region, traditional only, main ingredient, ingredient family, eaten with, pairing filters, combination rules, sort, group by, presets, live counts, zero result help.
Phase 2 (user data, 12 filters): favourites, hidden, rating, history, repeat gaps, notes, saved filters.
Phase 3 (after recipe text is added, 18 filters): ingredient full text, pantry match, time, effort, equipment, nutrition ranges, overnight prep.
Phase 4 (after a tagging pass, 12 filters): texture, spice level, taste, health tags, allergen free, season, occasion, kid friendly.

## 20. Things to decide
1. Confirm the five panes, or name the real ones.
2. Should the diabetic, soft food and allergy tags be added by you, or should I draft them for a nutritionist to review?
3. Should typed search syntax (like poriyal$ and cat:rasam) be shown to users, or kept hidden as an advanced feature?
4. Tamil script: when you add Tamil names, search should also accept Tamil letters and match them to the English forms. Confirm this is wanted.
