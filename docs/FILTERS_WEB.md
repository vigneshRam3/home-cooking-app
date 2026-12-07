# Filters in the web app (what is built)

This describes the filters shipped in `web/` (Today, All and Favorites tabs). The full design is in `FILTER_SPEC.md`.
The web app shows combinations (one main plus one side), so filters apply to the pair. Dish level filters check the main dish,
the side dish, or either one, as stated on each control.

Files
- `web/filters.js`    pure logic (search operators, synonyms, fuzzy, typed syntax, filters, facet counts, sort, group, presets). Tested in Node.
- `web/filterui.js`   the filter panel controls. Builds once, then only updates labels and counts so typing keeps focus.
- `web/filters.test.js`  tests. Run: `node --test web/filters.test.js web/engine.test.js`
- `web/data.js`       now also holds `window.CATEGORIES`, `window.VEG` and `window.SYNONYMS` (built by `tools/build_web_data.py`).
- Saved filter settings live in `localStorage` key `hc.filters.v1`, separate from cooking history (`hc.state.v1`).

## Where each filter is available
All tab (everything): search with match types, meal, diet, no fried food, oil, main and side type with sub types,
main vegetable picker, ingredient family, cooking method, region, eaten with, traditional only, same region,
different vegetables, best pairings only, favorites only, hide recently cooked, sort, group, quick filters, saved filters.
Favorites tab: search, meal, diet, no fried food, main and side type, vegetable, region, oil, sort.
Today tab ("Today's rules"): diet, no fried food, oil, main and side type, vegetable include or leave out, ingredient family,
region, eaten with, traditional, different vegetables, best pairings only. Changing a rule builds a new set for lunch and dinner.
Dishes already marked cooked stay in the set. The rules are passed to the engine as `opts.accept(pair)`.

## Search
Match types (dropdown under the search box): contains, does not contain, starts with, does not start with, ends with,
does not end with, is exactly, is not exactly, whole word, any of the words, all of the words, a word starts with,
a word ends with, sounds like (typos ok), pattern (regex).
Search in: dish names, names and ingredients, or names, ingredients and category. Look at: main or side, main only, side only.
"Match similar spellings" expands words with `SYNONYMS`. For example kathirikai, brinjal, baingan and vankaya give the same results.
Synonyms apply to contains, whole word, any word and all words. They do not apply to starts with, ends with or exactly,
so "ends with poriyal" never returns a thoran. Synonym terms match whole words only, so a short term never matches inside another word.
Starts with, ends with and exactly check both the main name and the local name in brackets.
Several plain words work as "all of the words" and the words can sit in different dishes, so "idli chutney" finds Idli with a chutney.
Results are ranked: exact name, starts with, a word starts with, contains, then the rest.

Typed shortcuts (work in the search box, shown as chips, and can be removed with one tap)
    sambar -okra            has sambar, no okra
    "tomato rice"           words together
    ^ra   poriyal$   =idli   ~thakali      starts with, ends with, exactly, sounds like
    cat:rasam  sub:poriyal  meal:dinner  method:steamed  method:fried  oil:low
    veg:cabbage  family:keerai  region:kl  with:rice  diet:veg  ingredient:coconut
    -cat:pickle_papad       a minus sign leaves it out
Unknown shortcuts are shown as "Not understood" instead of being ignored. In regex mode the whole box is one pattern.
Regex patterns over 100 characters or with nested repeats are refused so the page cannot hang.

## Counts, help and persistence
Every chip shows how many combinations it would give with the other filters applied. Zero chips are dimmed, not hidden.
When nothing matches, the panel offers the single filter whose removal gives the most results.
Chips cycle: tap once to include, twice to leave out, three times to clear. Included chips show a tick, left out chips show a cross
and a dashed outline, so the state does not depend on colour.
Filter settings are saved per tab and restored on the next visit.

## Not built yet (needs data that does not exist yet)
Recipe data: ingredient full text, no onion or garlic, cook with what I have, time, effort, nutrition ranges, overnight prep.
Tags: texture, spice level, taste, health tags, allergen free, season, occasion, kid friendly, diabetic friendly.
These are in `data/Recipe source - External/filter_schema.json` with `data_ready` set to `recipe_data` or `new_tags`.
When the data arrives, add the field to `tools/build_web_data.py`, then add the control in `filterui.js` and the check in `filters.js`.
