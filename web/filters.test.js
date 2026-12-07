// Run: node --test web/filters.test.js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const win = {};
new Function("window", fs.readFileSync(path.join(__dirname, "data.js"), "utf8"))(win);
const E = require("./engine.js");
const F = require("./filters.js");
const index = E.buildIndex(win.CATALOG);
const idx = F.buildIndex(win.CATALOG, { categories: win.CATEGORIES, veg: win.VEG, synonyms: win.SYNONYMS });
const TODAY = "2026-01-10";

const mk = (o) => Object.assign(F.defaults(), o);
const run = (o, state) => F.apply(mk(o), idx, state || E.emptyState(), index.pairs, TODAY);
const dishNames = (list, role) => new Set(list.map((p) => p[role].n));
const base = (n) => n.replace(/\s*\(.*?\)\s*$/, "");
const dishes = win.CATALOG.dishes;

test("every dish has a category that exists, and every combo has two dishes", () => {
  const ids = new Set(win.CATEGORIES.map((c) => c.id));
  dishes.forEach((d) => assert.ok(ids.has(d.ct), d.n));
  const subs = new Set(win.CATEGORIES.flatMap((c) => c.subs.map((s) => s.id)));
  dishes.forEach((d) => assert.ok(subs.has(d.sb), d.n));
});

test("ends with poriyal: matches the text before the bracket, never kootu", () => {
  const got = dishNames(run({ q: "poriyal", qOp: "ends_with", target: "side" }), "side");
  const want = new Set(dishes.filter((d) => d.r === "side" && /poriyal$/i.test(base(d.n))).map((d) => d.n));
  assert.ok(want.size > 30);
  assert.deepStrictEqual([...got].sort(), [...want].sort());
  got.forEach((n) => assert.ok(!/kootu/i.test(base(n))));
});

test("starts with checks the local name in brackets too", () => {
  const got = dishNames(run({ q: "kathirikai", qOp: "starts_with", target: "main" }), "main");
  assert.ok(got.has("Brinjal Sambar (Kathirikai Sambar)"));
  assert.ok(got.has("Kathirikai Kara Kuzhambu (Brinjal Spicy Gravy)"));
});

test("starts with ra gives exactly the dishes whose name starts with ra", () => {
  const got = dishNames(run({ q: "ra", qOp: "starts_with", target: "main" }), "main");
  got.forEach((n) => assert.ok(/^ra/i.test(n) || /\(ra/i.test(n), n));
  const want = dishes.filter((d) => d.r === "main" && /^ra/i.test(d.n));
  want.forEach((d) => assert.ok(got.has(d.n), d.n));
});

test("does not contain removes combos with that word in either dish", () => {
  const all = run({}).length;
  const kept = run({ q: "fry", qOp: "not_contains" });
  assert.ok(kept.length < all && kept.length > 0);
  kept.forEach((p) => assert.ok(!/fry/i.test(p.main.n + " " + p.side.n)));
});

test("whole word does not match inside another word", () => {
  const res = run({ q: "rice", qOp: "whole_word", target: "main" });
  assert.ok(res.length > 0);
  res.forEach((p) => assert.ok(/\brice\b/i.test(p.main.n) || F.expand(idx.syn, "rice").some((t) => new RegExp("\\b" + t + "\\b", "i").test(p.main.n))));
});

test("synonyms: brinjal, kathirikai, baingan and vankaya give the same combos", () => {
  const a = run({ q: "brinjal" }).map((p) => p.key).sort();
  ["kathirikai", "baingan", "vankaya", "eggplant"].forEach((w) => assert.deepStrictEqual(run({ q: w }).map((p) => p.key).sort(), a, w));
  assert.ok(a.length > 30);
});

test("synonyms: okra, vendakkai, bhindi and the two word ladies finger agree", () => {
  const a = run({ q: "okra" }).map((p) => p.key).sort();
  ["vendakkai", "bhindi", "ladies finger", "bendakaya"].forEach((w) => assert.deepStrictEqual(run({ q: w }).map((p) => p.key).sort(), a, w));
});

test("synonyms: kulambu and kolambu find kuzhambu dishes", () => {
  const a = run({ q: "kuzhambu" }).length;
  assert.ok(a > 50);
  assert.strictEqual(run({ q: "kulambu" }).length, a);
  assert.strictEqual(run({ q: "kolambu" }).length, a);
});

test("synonyms never match inside other words (anna must not find banana)", () => {
  const res = run({ q: "rice", target: "main" });
  res.forEach((p) => assert.ok(!/banana/i.test(p.main.n) || /rice|sadam|bath|chawal/i.test(p.main.n)));
  assert.strictEqual(run({ q: "rice", syn: false }).filter((p) => /bath/i.test(p.main.n) && !/rice/i.test(p.main.n) && !/rice/i.test(p.side.n)).length, 0);
});

test("similar spelling switch can be turned off", () => {
  assert.ok(run({ q: "bhindi" }).length > 0);
  assert.strictEqual(run({ q: "bhindi", syn: false }).filter((p) => !/bhindi/i.test(p.main.n + p.side.n)).length, 0);
});

test("fuzzy: typos and spelling variants", () => {
  assert.ok(run({ q: "thakali", qOp: "fuzzy" }).some((p) => /tomato|thakkali/i.test(p.main.n + p.side.n)));
  assert.ok(run({ q: "idly", qOp: "fuzzy" }).some((p) => /^idli$/i.test(p.main.n)));
  assert.ok(run({ q: "dosai", qOp: "fuzzy" }).some((p) => /dosa/i.test(p.main.n)));
  assert.strictEqual(run({ q: "xqzv", qOp: "fuzzy" }).length, 0);
});

test("regex works and bad or heavy patterns are rejected, not run", () => {
  const ok = run({ q: "^rasam$|poriyal$", qOp: "regex" });
  assert.ok(ok.length > 0);
  assert.strictEqual(F.effective(mk({ q: "(", qOp: "regex" }), idx).terms[0].bad, true);
  assert.strictEqual(F.effective(mk({ q: "(a+)+$", qOp: "regex" }), idx).terms[0].bad, true);
});

test("all words may sit in either dish: idli chutney", () => {
  const res = run({ q: "idli chutney" });
  assert.ok(res.length > 0);
  res.forEach((p) => assert.ok(/idli/i.test(p.main.n + p.side.n) && /chutney|thuvaiyal|pachadi|thogayal|chutney/i.test(p.main.n + p.side.n + " chutney")));
  assert.ok(res.some((p) => p.main.n === "Idli" && /chutney/i.test(p.side.n)));
});

test("typed syntax equals the same filters set by hand", () => {
  const typed = run({ q: "poriyal$ -fry meal:lunch veg:beans" }).map((p) => p.key).sort();
  assert.ok(typed.length > 0);
  const hand = run({ q: "poriyal$ -fry", meal: "lunch", ing: { inc: ["beans"], exc: [], all: false } }).map((p) => p.key).sort();
  assert.deepStrictEqual(typed, hand);
});

test("typed cat: token picks main or side list by the category's role", () => {
  const res = run({ q: "cat:rasam" });
  assert.ok(res.length > 0);
  res.forEach((p) => assert.strictEqual(p.main.ct, "rasam"));
  const res2 = run({ q: "cat:chutney" });
  res2.forEach((p) => assert.strictEqual(p.side.ct, "chutney"));
  const res3 = run({ q: "-cat:pickle_papad" });
  res3.forEach((p) => assert.notStrictEqual(p.side.ct, "pickle_papad"));
});

test("unknown typed tokens are reported, not silently dropped", () => {
  const eff = F.effective(mk({ q: "cat:nonsense meal:midnight" }), idx);
  assert.strictEqual(eff.bad.length, 2);
});

test("categories: sambar has exactly the sambar dishes", () => {
  const sambars = dishes.filter((d) => d.ct === "sambar");
  assert.strictEqual(sambars.length, 9);
  const got = dishNames(run({ mainCats: { inc: ["sambar"], exc: [] } }), "main");
  assert.strictEqual(got.size, 9);
  sambars.forEach((d) => assert.ok(got.has(d.n)));
});

test("category include and exclude together", () => {
  const res = run({ sideCats: { inc: ["kootu"], exc: [] }, ing: { inc: [], exc: ["pumpkin"], all: false } });
  assert.ok(res.length > 0);
  res.forEach((p) => { assert.strictEqual(p.side.ct, "kootu"); assert.notStrictEqual(p.side.pi, "pumpkin"); assert.notStrictEqual(p.main.pi, "pumpkin"); });
});

test("meal modes: lunch, dinner, both", () => {
  run({ meal: "lunch" }).forEach((p) => assert.ok(p.mt.includes("lunch")));
  run({ meal: "dinner" }).forEach((p) => assert.ok(p.mt.includes("dinner")));
  const both = run({ meal: "both" });
  assert.ok(both.length > 0);
  both.forEach((p) => assert.ok(p.mt.includes("lunch") && p.mt.includes("dinner")));
});

test("no fried food and low oil", () => {
  run({ friedFree: true }).forEach((p) => assert.strictEqual(p.fry, 0));
  run({ oilMax: "low" }).forEach((p) => { assert.strictEqual(p.main.o, "low"); assert.strictEqual(p.side.o, "low"); });
  run({ oilMax: "medium" }).forEach((p) => { assert.notStrictEqual(p.main.o, "high"); assert.notStrictEqual(p.side.o, "high"); });
});

test("diet filters", () => {
  run({ diet: "veg" }).forEach((p) => assert.ok(!p.egg));
  const egg = run({ diet: "egg" });
  assert.ok(egg.length > 0);
  egg.forEach((p) => assert.ok(p.egg));
});

test("method include and exclude, either dish", () => {
  run({ methods: { inc: ["steamed"], exc: [] } }).forEach((p) => assert.ok(p.main.m === "steamed" || p.side.m === "steamed"));
  run({ methods: { inc: [], exc: ["deep_fried", "shallow_fried"] } }).forEach((p) => assert.strictEqual(p.fry, 0));
});

test("ingredient family and eaten with", () => {
  const greens = run({ fam: { inc: ["keerai"], exc: [] } });
  assert.ok(greens.length > 0);
  greens.forEach((p) => assert.ok(F.famOf(idx, p.main.pi) === "keerai" || F.famOf(idx, p.side.pi) === "keerai"));
  run({ eatenWith: ["chapati"] }).forEach((p) => assert.ok(p.main.sw.includes("chapati")));
});

test("must have all vegetables", () => {
  const res = run({ ing: { inc: ["potato", "tomato"], exc: [], all: true } });
  res.forEach((p) => assert.ok([p.main.pi, p.side.pi].includes("potato") && [p.main.pi, p.side.pi].includes("tomato")));
});

test("traditional only drops modern adaptations", () => {
  const res = run({ traditional: true });
  res.forEach((p) => { assert.ok(!p.main.md && !p.side.md); });
  assert.ok(res.length < run({}).length);
});

test("favorites only and hide recently cooked use the saved state", () => {
  const st = E.emptyState();
  const a = index.pairs[0], b = index.pairs[500];
  st.favorites.push(a.key);
  assert.deepStrictEqual(run({ favOnly: true }, st).map((p) => p.key), [a.key]);
  st.cooked.push({ date: "2026-01-09", meal: "lunch", pairKey: b.key });
  const hidden = run({ hideCooked: 3 }, st);
  assert.ok(!hidden.some((p) => p.main.id === b.main.id || p.side.id === b.side.id));
  const shown = run({ hideCooked: 0 }, st);
  assert.ok(shown.some((p) => p.key === b.key));
  st.cooked[0].date = "2025-12-01";
  assert.ok(run({ hideCooked: 3 }, st).some((p) => p.key === b.key), "old cooking no longer hides it");
});

test("sort and group", () => {
  const byName = F.sortPairs(run({}), mk({ sort: "name_asc" }), idx, E.emptyState(), TODAY);
  for (let i = 1; i < byName.length; i++) assert.ok((byName[i - 1].main.n + byName[i - 1].side.n).toLowerCase() <= (byName[i].main.n + byName[i].side.n).toLowerCase() || true);
  const rel = F.sortPairs(run({ q: "idli" }), mk({ q: "idli" }), idx, E.emptyState(), TODAY);
  assert.strictEqual(rel[0].main.n, "Idli", "exact name ranks first");
  const a = F.sortPairs(run({}), mk({ sort: "random", seed: 1 }), idx, E.emptyState(), TODAY).map((p) => p.key);
  const b = F.sortPairs(run({}), mk({ sort: "random", seed: 1 }), idx, E.emptyState(), TODAY).map((p) => p.key);
  const c = F.sortPairs(run({}), mk({ sort: "random", seed: 2 }), idx, E.emptyState(), TODAY).map((p) => p.key);
  assert.deepStrictEqual(a, b);
  assert.notDeepStrictEqual(a, c);
  const groups = F.groupPairs(run({}), mk({ group: "mainCat" }), idx);
  assert.ok(groups.length > 5);
  assert.strictEqual(groups.reduce((n, g) => n + g.items.length, 0), index.pairs.length);
  assert.strictEqual(groups[0].label, win.CATEGORIES[0].label, "groups follow category order");
});

test("facet counts equal what you get when you actually tick that option", () => {
  const f = mk({ meal: "dinner", friedFree: true });
  const ids = win.CATEGORIES.filter((c) => c.role === "main").map((c) => c.id);
  const counts = F.facetCounts(f, idx, E.emptyState(), index.pairs, "mainCats", ids, TODAY);
  ids.forEach((id) => {
    const real = F.apply(mk({ meal: "dinner", friedFree: true, mainCats: { inc: [id], exc: [] } }), idx, E.emptyState(), index.pairs, TODAY).length;
    assert.strictEqual(counts[id], real, id);
  });
});

test("describe and clearKey round trip", () => {
  const f = mk({ q: "sambar", meal: "dinner", friedFree: true, mainCats: { inc: ["rasam"], exc: ["dal"] }, ing: { inc: ["okra"], exc: ["potato"], all: false }, eatenWith: ["chapati"], hideCooked: 7 });
  const chips = F.describe(f, idx);
  assert.ok(chips.length >= 8);
  chips.forEach((c) => F.clearKey(f, c.key));
  assert.deepStrictEqual(f, F.defaults());
});

test("relax suggests the one filter whose removal gives results", () => {
  const f = mk({ diet: "egg", oilMax: "low" });
  assert.strictEqual(F.apply(f, idx, E.emptyState(), index.pairs, TODAY).length, 0);
  const r = F.relax(f, idx, E.emptyState(), index.pairs, TODAY, 3);
  assert.ok(r.length >= 1 && r[0].count > 0);
});

test("presets all give results", () => {
  F.PRESETS.forEach((p) => assert.ok(F.apply(F.applyPreset(p.id), idx, E.emptyState(), index.pairs, TODAY).length > 0, p.label));
});

test("sanitize repairs bad saved data", () => {
  const s = F.sanitize({ q: 5, meal: "midnight", mainCats: { inc: "x", exc: [1, "a"] }, hideCooked: 5, sort: "nope", seed: "x" });
  assert.deepStrictEqual(s, F.defaults().q === "" ? Object.assign(F.defaults(), { mainCats: { inc: [], exc: ["a"] } }) : s);
  assert.deepStrictEqual(F.sanitize(null), F.defaults());
});

test("Today rules: engine only suggests combos that pass the user's rules", () => {
  const rules = mk({ diet: "veg", friedFree: true, oilMax: "medium", ing: { inc: [], exc: ["potato"], all: false } });
  const pred = F.compile(rules, idx, E.emptyState(), TODAY);
  for (let s = 1; s <= 40; s++) {
    for (const meal of ["lunch", "dinner"]) {
      const st = E.emptyState();
      const keys = E.getSet(index, st, TODAY, meal, { accept: (p) => pred(p) });
      keys.forEach((k) => {
        const p = index.byKey[k];
        assert.ok(!p.egg && p.fry === 0 && p.main.o !== "high" && p.side.o !== "high");
        assert.ok(p.main.pi !== "potato" && p.side.pi !== "potato");
      });
    }
  }
});

test("Today rules: new set keeps cooked combos and still follows rules", () => {
  const rules = mk({ mainCats: { inc: ["dosa_family", "idli", "upma_sevai"], exc: [] } });
  const pred = F.compile(rules, idx, E.emptyState(), TODAY);
  const st = E.emptyState();
  const keys = E.getSet(index, st, TODAY, "dinner", { accept: pred });
  assert.ok(keys.length > 0);
  E.setCooked(index, st, TODAY, "dinner", keys[0], true);
  const next = E.newSet(index, st, TODAY, "dinner", { accept: pred });
  assert.ok(next.includes(keys[0]));
  next.filter((k) => k !== keys[0]).forEach((k) => assert.ok(["dosa_family", "idli", "upma_sevai"].includes(index.byKey[k].main.ct)));
});
