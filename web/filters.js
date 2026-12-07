/* Filter and search logic: pure functions, no DOM. Works in the browser (window.Filters) and in Node (tests).
   A "pair" is a combination from Engine.buildIndex: { key, main, side, mt, c, egg, fry, weight }. */
(function (root) {
  "use strict";

  var REGION_LABEL = { TN: "Tamil Nadu", KL: "Kerala", KA: "Karnataka", AP: "Andhra", NI: "North Indian", PAN: "Pan Indian" };
  var METHOD_LABEL = { steamed: "Steamed", boiled: "Boiled", sauteed: "Sauteed", roasted: "Roasted", baked: "Baked",
    shallow_fried: "Pan fried", deep_fried: "Deep fried", raw: "Raw", other: "Other" };
  var METHOD_ORDER = ["steamed", "boiled", "sauteed", "roasted", "raw", "baked", "other", "shallow_fried", "deep_fried"];
  var FAMILY_LABEL = { keerai: "Keerai (greens)", gourd: "Gourds", root: "Roots and tubers", brassica: "Cabbage family",
    legume: "Beans and legumes", banana: "Banana plant", fruit_vegetable: "Brinjal, okra, tomato", vegetable: "Other vegetables",
    fruit_used_as_vegetable: "Raw fruits", herb: "Herbs", fungus: "Mushroom", stem_vegetable: "Stems" };
  var FAMILY_ORDER = ["keerai", "gourd", "root", "brassica", "legume", "banana", "fruit_vegetable", "vegetable", "fruit_used_as_vegetable", "herb", "fungus", "stem_vegetable"];
  var WITH_LABEL = { "plain rice": "Steamed rice", chapati: "Chapati" };
  var OIL_RANK = { low: 0, medium: 1, high: 2 };
  var MEAL_LABEL = { any: "Lunch or dinner", lunch: "Lunch", dinner: "Dinner", both: "Both" };
  var DIET_LABEL = { any: "Any", veg: "No egg", egg: "Egg only" };
  var OIL_LABEL = { any: "Any oil", medium: "Medium or less", low: "Low only" };

  var OPS = [
    ["contains", "Contains"], ["not_contains", "Does not contain"],
    ["starts_with", "Starts with"], ["not_starts_with", "Does not start with"],
    ["ends_with", "Ends with"], ["not_ends_with", "Does not end with"],
    ["equals", "Is exactly"], ["not_equals", "Is not exactly"],
    ["whole_word", "Whole word"], ["any_word", "Any of the words"], ["all_words", "All of the words"],
    ["starts_with_word", "A word starts with"], ["ends_with_word", "A word ends with"],
    ["fuzzy", "Sounds like (typos ok)"], ["regex", "Pattern (regex)"]
  ];
  var OP_LABEL = {};
  OPS.forEach(function (o) { OP_LABEL[o[0]] = o[1]; });
  var SCOPES = [["names", "Dish names"], ["ingredients", "Names and ingredients"], ["all", "Names, ingredients, category"]];
  var TARGETS = [["either", "Main or side dish"], ["main", "Main dish only"], ["side", "Side dish only"]];
  var SORTS = [["relevance", "Best match"], ["name_asc", "A to Z"], ["name_desc", "Z to A"], ["oil_asc", "Lowest oil first"],
    ["category", "By main category"], ["last_cooked", "Not cooked for longest"], ["strong", "Best pairings first"], ["random", "Surprise me"]];
  var GROUPS = [["none", "No groups"], ["mainCat", "Main category"], ["sideCat", "Side category"], ["meal", "Meal"],
    ["oil", "Oil level"], ["region", "Region"], ["mainIng", "Main vegetable"], ["letter", "First letter"]];

  // ---------- text helpers ----------
  function norm(s) {
    return String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
  }
  function splitName(n) {
    var m = /^(.*?)\s*\((.*)\)\s*$/.exec(n);
    return m ? { base: m[1], alias: m[2] } : { base: n, alias: "" };
  }
  // Rough sound key so kuzhambu = kulambu, thakali = thakkali, idly = idli, dosai = dosa.
  function phon(w) {
    return w.replace(/zh/g, "l").replace(/dh/g, "d").replace(/th/g, "t").replace(/kh/g, "k").replace(/gh/g, "g")
      .replace(/bh/g, "b").replace(/ph/g, "f").replace(/ee/g, "i").replace(/oo/g, "u").replace(/aa/g, "a")
      .replace(/w/g, "v").replace(/y$/, "i").replace(/ai$/, "a").replace(/(.)\1+/g, "$1");
  }
  // Damerau-Levenshtein (optimal string alignment) with early exit above max.
  function dl(a, b, max) {
    var al = a.length, bl = b.length, i, j;
    if (Math.abs(al - bl) > max) return max + 1;
    var prev2 = null, prev = [], cur;
    for (j = 0; j <= bl; j++) prev[j] = j;
    for (i = 1; i <= al; i++) {
      cur = [i];
      var rowMin = i;
      for (j = 1; j <= bl; j++) {
        var cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
        var v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (i > 1 && j > 1 && a.charCodeAt(i - 1) === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === b.charCodeAt(j - 1)) v = Math.min(v, prev2[j - 2] + 1);
        cur[j] = v;
        if (v < rowMin) rowMin = v;
      }
      if (rowMin > max) return max + 1;
      prev2 = prev; prev = cur;
    }
    return prev[bl];
  }
  function fuzzyWord(q, t) {
    if (q === t) return true;
    if (q.length < 4) return false;
    if (t.indexOf(q) === 0) return true;
    var pq = phon(q), pt = phon(t);
    if (pq === pt) return true;
    var max = q.length >= 7 ? 2 : 1;
    return dl(q, t, max) <= max || dl(pq, pt, max) <= max;
  }
  function hasPhrase(h, p) { return (" " + h + " ").indexOf(" " + p + " ") >= 0; }

  // ---------- synonyms ----------
  function buildSyn(groups) {
    var syn = { groups: [], byTerm: {} };
    (groups || []).forEach(function (g) {
      var terms = [];
      g.forEach(function (t) { var n = norm(t); if (n && terms.indexOf(n) < 0) terms.push(n); });
      if (terms.length < 2) return;
      var gi = syn.groups.push(terms) - 1;
      terms.forEach(function (t) { (syn.byTerm[t] = syn.byTerm[t] || []).push(gi); });
    });
    return syn;
  }
  function expand(syn, q) {
    var out = [q];
    var gs = syn && syn.byTerm[q];
    if (gs) gs.forEach(function (g) { syn.groups[g].forEach(function (t) { if (out.indexOf(t) < 0) out.push(t); }); });
    return out;
  }

  // ---------- index ----------
  function buildIndex(catalog, extras) {
    extras = extras || {};
    var cats = extras.categories || [];
    var catLabel = {}, subLabel = {}, catOrder = {}, catRole = {}, subCat = {};
    cats.forEach(function (c, i) {
      catLabel[c.id] = c.label; catOrder[c.id] = i; catRole[c.id] = c.role;
      (c.subs || []).forEach(function (s) { subLabel[s.id] = s.label; subCat[s.id] = c.id; });
    });
    var veg = extras.veg || [], vegByKey = {}, vegTerm = {};
    veg.forEach(function (v) {
      vegByKey[v.k] = v;
      [v.n].concat(v.a || []).forEach(function (t) { var n = norm(t); if (n && !vegTerm[n]) vegTerm[n] = v.k; });
    });
    var rec = {};
    catalog.dishes.forEach(function (d) {
      var sp = splitName(d.n);
      var full = norm(d.n), base = norm(sp.base), alias = norm(sp.alias);
      var ing = norm((d.k || []).join(" ") + " " + (d.pi || ""));
      rec[d.id] = {
        id: d.id, raw: d.n.toLowerCase(), full: full, base: base, alias: alias, words: full.split(" "),
        ing: ing, ingWords: ing ? ing.split(" ") : [], cat: norm((catLabel[d.ct] || "") + " " + (subLabel[d.sb] || ""))
      };
    });
    return { rec: rec, syn: buildSyn(extras.synonyms), cats: cats, catLabel: catLabel, subLabel: subLabel, catOrder: catOrder,
      catRole: catRole, subCat: subCat, veg: veg, vegByKey: vegByKey, vegTerm: vegTerm, catalog: catalog };
  }

  function resolveVeg(idx, text) {
    var t = norm(text);
    if (!t) return null;
    if (idx.vegByKey[t.replace(/ /g, "_")]) return t.replace(/ /g, "_");
    if (idx.vegTerm[t]) return idx.vegTerm[t];
    var alts = expand(idx.syn, t), i;
    for (i = 0; i < alts.length; i++) if (idx.vegTerm[alts[i]]) return idx.vegTerm[alts[i]];
    var keys = Object.keys(idx.vegTerm);
    for (i = 0; i < keys.length; i++) if (keys[i].indexOf(t) === 0) return idx.vegTerm[keys[i]];
    return null;
  }
  function resolveOption(list, text) {   // list of [id, label]; id or label, normalised
    var t = norm(text), i;
    for (i = 0; i < list.length; i++) if (norm(list[i][0]) === t || norm(list[i][1]) === t) return list[i][0];
    for (i = 0; i < list.length; i++) if (norm(list[i][1]).indexOf(t) === 0 && t.length >= 3) return list[i][0];
    return null;
  }

  // ---------- text matching on one dish ----------
  function hays(rec, scope) {
    if (scope === "names") return [rec.full];
    if (scope === "ingredients") return [rec.full, rec.ing];
    return [rec.full, rec.ing, rec.cat];
  }
  function nameCands(rec, withFull) {
    var c = rec.alias ? [rec.base, rec.alias] : [rec.base];
    if (withFull && rec.alias) c.push(rec.full);
    return c;
  }
  function containsPos(hs, q, term, idx) {
    var i, j;
    for (i = 0; i < hs.length; i++) if (hs[i].indexOf(q) >= 0) return true;
    if (term.syn) {
      var alts = expand(idx.syn, q);
      for (j = 1; j < alts.length; j++) for (i = 0; i < hs.length; i++) if (hasPhrase(hs[i], alts[j])) return true;
    }
    return false;
  }
  function safeRegex(src) {
    if (!src || src.length > 100) return null;
    if (/\([^)]*[+*][^)]*\)[+*{]/.test(src)) return null;   // nested quantifiers can hang the page
    try { return new RegExp(src, "i"); } catch (e) { return null; }
  }
  // term = { op, v, scope, syn }
  function posDish(term, rec, idx) {
    var q = term.v, hs = hays(rec, term.scope), i, c, words;
    switch (term.op) {
      case "contains": return containsPos(hs, q, term, idx);
      case "starts_with": c = nameCands(rec); for (i = 0; i < c.length; i++) if (c[i].indexOf(q) === 0) return true; return false;
      case "ends_with":
        c = nameCands(rec);
        for (i = 0; i < c.length; i++) if (c[i].length >= q.length && c[i].slice(c[i].length - q.length) === q) return true;
        return false;
      case "equals": c = nameCands(rec, true); return c.indexOf(q) >= 0;
      case "whole_word":
      case "phrase":
        for (i = 0; i < hs.length; i++) if (hasPhrase(hs[i], q)) return true;
        if (term.syn) { var alts = expand(idx.syn, q); for (var j = 1; j < alts.length; j++) for (i = 0; i < hs.length; i++) if (hasPhrase(hs[i], alts[j])) return true; }
        return false;
      case "any_word":
        words = q.split(" ");
        for (i = 0; i < words.length; i++) if (containsPos(hs, words[i], term, idx)) return true;
        return false;
      case "all_words":
        words = q.split(" ");
        for (i = 0; i < words.length; i++) if (!containsPos(hs, words[i], term, idx)) return false;
        return true;
      case "starts_with_word": return (" " + rec.full).indexOf(" " + q) >= 0;
      case "ends_with_word": return (rec.full + " ").indexOf(q + " ") >= 0;
      case "fuzzy":
        words = rec.words.concat(term.scope === "names" ? [] : rec.ingWords);
        var qw = q.split(" ");
        for (i = 0; i < qw.length; i++) {
          var ok = false;
          for (var k = 0; k < words.length && !ok; k++) ok = fuzzyWord(qw[i], words[k]);
          if (!ok) return false;
        }
        return true;
      case "regex":
        return !!(term.re && term.re.test(rec.raw));
      default: return false;
    }
  }
  function targets(p, target) { return target === "main" ? [p.main] : target === "side" ? [p.side] : [p.main, p.side]; }
  // Positive match of one term on a combination.
  function posPair(term, p, idx) {
    var ds = targets(p, term.target), i;
    if (term.op === "all_words") {
      // every word may sit in either dish, so "idli chutney" finds Idli with Coconut Chutney
      if (term.syn && term.v.indexOf(" ") > 0) {   // multi word synonyms such as "ladies finger"
        var alts = expand(idx.syn, term.v);
        for (var a = 1; a < alts.length; a++) for (i = 0; i < ds.length; i++) if (hasPhrase(idx.rec[ds[i].id].full, alts[a])) return true;
      }
      var words = term.v.split(" ");
      for (var w = 0; w < words.length; w++) {
        var found = false;
        for (i = 0; i < ds.length && !found; i++) found = containsPos(hays(idx.rec[ds[i].id], term.scope), words[w], term, idx);
        if (!found) return false;
      }
      return true;
    }
    for (i = 0; i < ds.length; i++) if (posDish(term, idx.rec[ds[i].id], idx)) return true;
    return false;
  }
  function termTest(term, p, idx) { var r = posPair(term, p, idx); return term.neg ? !r : r; }

  // ---------- query syntax ----------
  var KEYS = { cat: 1, sub: 1, meal: 1, method: 1, oil: 1, veg: 1, region: 1, ingredient: 1, diet: 1, "with": 1, family: 1 };
  function tokenize(s) {
    var out = [], re = /(-?)(?:([a-z]+):)?(?:"([^"]*)"|(\S+))/gi, m;
    while ((m = re.exec(s || ""))) {
      var key = m[2] ? m[2].toLowerCase() : null, val = m[3] != null ? m[3] : m[4];
      if (key && !KEYS[key]) { val = m[2] + ":" + val; key = null; }
      out.push({ neg: m[1] === "-", key: key, quoted: m[3] != null, val: val });
    }
    return out;
  }
  function mkTerm(op, v, neg, f) {
    var t = { op: op, neg: !!neg, v: v, scope: f.scope, target: f.target, syn: !!f.syn };
    if (op === "regex") { t.re = safeRegex(v); t.bad = !t.re; }
    return t;
  }
  function splitOp(op) { return op.indexOf("not_") === 0 ? { op: op.slice(4), neg: true } : { op: op, neg: false }; }

  function cats(idx, role) { return idx.cats.filter(function (c) { return c.role === role; }); }
  function addTo(list, id, neg, listExc) {
    var target = neg ? listExc : list;
    if (target.indexOf(id) < 0) target.push(id);
  }
  // Apply "key:value" tokens to a copy of the filter state. Returns bad tokens for a hint message.
  function applyToken(f2, tk, idx, bad) {
    var v = tk.val, id, neg = tk.neg;
    var n = norm(v);
    switch (tk.key) {
      case "cat":
        id = resolveOption(idx.cats.map(function (c) { return [c.id, c.label]; }), v);
        if (!id) { bad.push(tk); return; }
        if (idx.catRole[id] === "main") addTo(f2.mainCats.inc, id, neg, f2.mainCats.exc); else addTo(f2.sideCats.inc, id, neg, f2.sideCats.exc);
        return;
      case "sub":
        id = resolveOption(Object.keys(idx.subLabel).map(function (k) { return [k, idx.subLabel[k]]; }), v);
        if (!id) { bad.push(tk); return; }
        if (idx.catRole[idx.subCat[id]] === "main") addTo(f2.mainSubs.inc, id, neg, f2.mainSubs.exc); else addTo(f2.sideSubs.inc, id, neg, f2.sideSubs.exc);
        return;
      case "meal":
        if (n === "lunch" || n === "dinner" || n === "both") { f2.meal = neg ? (n === "lunch" ? "dinner" : n === "dinner" ? "lunch" : "any") : n; return; }
        bad.push(tk); return;
      case "method":
        if (n === "fried") { ["shallow_fried", "deep_fried"].forEach(function (m) { addTo(f2.methods.inc, m, neg, f2.methods.exc); }); return; }
        id = resolveOption(METHOD_ORDER.map(function (m) { return [m, METHOD_LABEL[m]]; }), v);
        if (!id) { bad.push(tk); return; }
        addTo(f2.methods.inc, id, neg, f2.methods.exc); return;
      case "oil":
        if (n === "low") f2.oilMax = neg ? f2.oilMax : "low";
        else if (n === "medium") f2.oilMax = neg ? f2.oilMax : "medium";
        else if (n === "high") { if (neg) f2.oilMax = f2.oilMax === "low" ? "low" : "medium"; }
        else bad.push(tk);
        return;
      case "veg":
        id = resolveVeg(idx, v);
        if (!id) { bad.push(tk); return; }
        addTo(f2.ing.inc, id, neg, f2.ing.exc); return;
      case "family":
        id = resolveOption(FAMILY_ORDER.map(function (k) { return [k, FAMILY_LABEL[k]]; }), v);
        if (!id) { bad.push(tk); return; }
        addTo(f2.fam.inc, id, neg, f2.fam.exc); return;
      case "region":
        id = resolveOption(Object.keys(REGION_LABEL).map(function (k) { return [k, REGION_LABEL[k]]; }), v);
        if (!id) { bad.push(tk); return; }
        addTo(f2.regions.inc, id, neg, f2.regions.exc); return;
      case "diet":
        if (n === "veg" || n === "egg") { f2.diet = neg ? (n === "veg" ? "egg" : "veg") : n; return; }
        bad.push(tk); return;
      case "with":
        id = n === "rice" || n === "plain rice" || n === "steamed rice" ? "plain rice" : n === "chapati" || n === "roti" ? "chapati" : null;
        if (!id) { bad.push(tk); return; }
        if (!neg && f2.eatenWith.indexOf(id) < 0) f2.eatenWith.push(id);
        return;
    }
  }

  // Turn the visible filter state plus the typed query into: extra terms and an adjusted state.
  function effective(f, idx) {
    var f2 = JSON.parse(JSON.stringify(f));
    var terms = [], bad = [], plain = [];
    var dflt = splitOp(f.qOp || "contains");
    if (dflt.op === "regex") {   // the whole box is one pattern, typed shortcuts are switched off
      if (f.q.trim()) terms.push(mkTerm("regex", f.q.trim(), false, f2));
      return { f: f2, terms: terms, bad: bad };
    }
    tokenize(f.q).forEach(function (tk) {
      if (tk.key === "ingredient") {
        var iv = norm(tk.val);
        if (iv) terms.push({ op: "contains", neg: tk.neg, v: iv, scope: "ingredients", target: "either", syn: !!f.syn, onlyIng: true });
        return;
      }
      if (tk.key) { applyToken(f2, tk, idx, bad); return; }
      var raw = tk.val, op = dflt.op, neg = dflt.neg || tk.neg, v;
      if (tk.quoted) { op = "phrase"; }
      else if (raw.charAt(0) === "^" && raw.length > 1) { op = "starts_with"; raw = raw.slice(1); }
      else if (raw.charAt(0) === "=" && raw.length > 1) { op = "equals"; raw = raw.slice(1); }
      else if (raw.charAt(0) === "~" && raw.length > 1) { op = "fuzzy"; raw = raw.slice(1); }
      else if (raw.charAt(raw.length - 1) === "$" && raw.length > 1) { op = "ends_with"; raw = raw.slice(0, -1); }
      else { plain.push({ raw: raw, neg: neg, op: op }); return; }
      v = op === "regex" ? raw : norm(raw);
      if (v) terms.push(mkTerm(op, v, tk.neg, f2));
    });
    // plain words use the operator chosen in the dropdown
    if (plain.length) {
      var op0 = plain[0].op;
      var positive = plain.filter(function (x) { return !x.neg; });
      if (op0 === "contains" && positive.length > 1 && positive.length === plain.length) {
        terms.push(mkTerm("all_words", positive.map(function (x) { return norm(x.raw); }).filter(Boolean).join(" "), false, f2));
      } else {
        plain.forEach(function (x) {
          var v2 = x.op === "regex" ? x.raw : norm(x.raw);
          if (v2) terms.push(mkTerm(x.op, v2, x.neg, f2));
        });
      }
    }
    return { f: f2, terms: terms, bad: bad };
  }

  // ---------- state ----------
  function lists() { return { inc: [], exc: [] }; }
  function defaults() {
    return { q: "", qOp: "contains", scope: "names", target: "either", syn: true,
      meal: "any", diet: "any", friedFree: false, oilMax: "any",
      methods: lists(), mainCats: lists(), mainSubs: lists(), sideCats: lists(), sideSubs: lists(),
      ing: { inc: [], exc: [], all: false }, fam: lists(), regions: lists(), eatenWith: [],
      traditional: false, sameRegion: false, noSameIng: false, strongOnly: false, favOnly: false, hideCooked: 0,
      sort: "relevance", group: "none", seed: 1 };
  }
  function pickEnum(v, allowed, dflt) { return allowed.indexOf(v) >= 0 ? v : dflt; }
  function strList(a) { return Array.isArray(a) ? a.filter(function (x) { return typeof x === "string"; }).slice(0, 80) : []; }
  function sanitize(o) {
    var d = defaults();
    if (!o || typeof o !== "object") return d;
    d.q = typeof o.q === "string" ? o.q.slice(0, 200) : "";
    d.qOp = pickEnum(o.qOp, OPS.map(function (x) { return x[0]; }), "contains");
    d.scope = pickEnum(o.scope, SCOPES.map(function (x) { return x[0]; }), "names");
    d.target = pickEnum(o.target, TARGETS.map(function (x) { return x[0]; }), "either");
    d.syn = o.syn !== false;
    d.meal = pickEnum(o.meal, ["any", "lunch", "dinner", "both"], "any");
    d.diet = pickEnum(o.diet, ["any", "veg", "egg"], "any");
    d.oilMax = pickEnum(o.oilMax, ["any", "medium", "low"], "any");
    ["friedFree", "traditional", "sameRegion", "noSameIng", "strongOnly", "favOnly"].forEach(function (k) { d[k] = o[k] === true; });
    ["methods", "mainCats", "mainSubs", "sideCats", "sideSubs", "fam", "regions"].forEach(function (k) {
      if (o[k]) { d[k].inc = strList(o[k].inc); d[k].exc = strList(o[k].exc); }
    });
    if (o.ing) { d.ing.inc = strList(o.ing.inc); d.ing.exc = strList(o.ing.exc); d.ing.all = o.ing.all === true; }
    d.eatenWith = strList(o.eatenWith);
    d.hideCooked = [0, 3, 7, 14, 30].indexOf(o.hideCooked) >= 0 ? o.hideCooked : 0;
    d.sort = pickEnum(o.sort, SORTS.map(function (x) { return x[0]; }), "relevance");
    d.group = pickEnum(o.group, GROUPS.map(function (x) { return x[0]; }), "none");
    d.seed = typeof o.seed === "number" && isFinite(o.seed) ? Math.floor(o.seed) % 100000 : 1;
    return d;
  }

  // ---------- cooked history ----------
  function dayNum(s) { var p = s.split("-").map(Number); return Math.round(Date.UTC(p[0], p[1] - 1, p[2]) / 86400000); }
  function cookedAges(state, today) {
    var ages = {};
    if (!state || !state.cooked || !today) return ages;
    var n = dayNum(today);
    state.cooked.forEach(function (c) {
      var ids = String(c.pairKey).split("|"), age = n - dayNum(c.date);
      ids.forEach(function (id) { if (ages[id] === undefined || age < ages[id]) ages[id] = age; });
    });
    return ages;
  }

  // ---------- predicates ----------
  var famOf = function (idx, key) { var v = idx.vegByKey[key]; return v ? v.f : null; };

  function mealOk(m, p) {
    if (m === "any") return true;
    if (m === "both") return p.mt.indexOf("lunch") >= 0 && p.mt.indexOf("dinner") >= 0;
    return p.mt.indexOf(m) >= 0;
  }
  function inEither(set, a, b) { return set.indexOf(a) >= 0 || set.indexOf(b) >= 0; }

  function structural(f, idx, state, today) {
    var checks = [];
    if (f.meal !== "any") checks.push(function (p) { return mealOk(f.meal, p); });
    if (f.diet === "veg") checks.push(function (p) { return !p.egg; });
    if (f.diet === "egg") checks.push(function (p) { return p.egg; });
    if (f.friedFree) checks.push(function (p) { return p.fry === 0; });
    if (f.oilMax === "low") checks.push(function (p) { return p.main.o === "low" && p.side.o === "low"; });
    if (f.oilMax === "medium") checks.push(function (p) { return p.main.o !== "high" && p.side.o !== "high"; });
    function listCheck(l, get) {
      if (l.inc.length) checks.push(function (p) { return get(p).some(function (x) { return l.inc.indexOf(x) >= 0; }); });
      if (l.exc.length) checks.push(function (p) { return !get(p).some(function (x) { return l.exc.indexOf(x) >= 0; }); });
    }
    listCheck(f.methods, function (p) { return [p.main.m, p.side.m]; });
    listCheck(f.mainCats, function (p) { return [p.main.ct]; });
    listCheck(f.mainSubs, function (p) { return [p.main.sb]; });
    listCheck(f.sideCats, function (p) { return [p.side.ct]; });
    listCheck(f.sideSubs, function (p) { return [p.side.sb]; });
    listCheck(f.fam, function (p) { return [famOf(idx, p.main.pi), famOf(idx, p.side.pi)].filter(Boolean); });
    listCheck(f.regions, function (p) { return [p.main.g, p.side.g]; });
    if (f.ing.inc.length) {
      if (f.ing.all) checks.push(function (p) { return f.ing.inc.every(function (k) { return p.main.pi === k || p.side.pi === k; }); });
      else checks.push(function (p) { return inEither(f.ing.inc, p.main.pi, p.side.pi); });
    }
    if (f.ing.exc.length) checks.push(function (p) { return !inEither(f.ing.exc, p.main.pi, p.side.pi); });
    if (f.eatenWith.length) checks.push(function (p) { return (p.main.sw || []).some(function (x) { return f.eatenWith.indexOf(x) >= 0; }); });
    if (f.traditional) checks.push(function (p) { return !p.main.md && !p.side.md; });
    if (f.sameRegion) checks.push(function (p) { return p.main.g === p.side.g; });
    if (f.noSameIng) checks.push(function (p) { return !(p.main.pi && p.main.pi === p.side.pi && p.main.pi !== "mixed"); });
    if (f.strongOnly) checks.push(function (p) { return p.c === 1; });
    if (f.favOnly) { var fav = (state && state.favorites) || []; checks.push(function (p) { return fav.indexOf(p.key) >= 0; }); }
    if (f.hideCooked > 0) {
      var ages = cookedAges(state, today);
      checks.push(function (p) {
        var a = ages[p.main.id], b = ages[p.side.id];
        return !((a !== undefined && a < f.hideCooked) || (b !== undefined && b < f.hideCooked));
      });
    }
    return checks;
  }

  // compile(f, idx, state, today) -> function(pair) -> boolean
  function compile(f, idx, state, today) {
    var eff = effective(f, idx);
    var checks = structural(eff.f, idx, state, today);
    eff.terms.forEach(function (t) {
      if (t.bad) return;
      checks.push(function (p) { return termTest(t, p, idx); });
    });
    return function (p) {
      for (var i = 0; i < checks.length; i++) if (!checks[i](p)) return false;
      return true;
    };
  }
  function apply(f, idx, state, pairs, today) { return pairs.filter(compile(f, idx, state, today)); }

  // ---------- facets (live counts) ----------
  var FACETS = {
    meal:      { clear: function (f) { f.meal = "any"; }, test: function (o) { return function (p) { return mealOk(o, p); }; } },
    diet:      { clear: function (f) { f.diet = "any"; }, test: function (o) { return function (p) { return o === "veg" ? !p.egg : o === "egg" ? p.egg : true; }; } },
    oilMax:    { clear: function (f) { f.oilMax = "any"; }, test: function (o) {
      return function (p) { return o === "low" ? p.main.o === "low" && p.side.o === "low" : o === "medium" ? p.main.o !== "high" && p.side.o !== "high" : true; }; } },
    methods:   { clear: function (f) { f.methods = lists(); }, test: function (o) { return function (p) { return p.main.m === o || p.side.m === o; }; } },
    mainCats:  { clear: function (f) { f.mainCats = lists(); }, test: function (o) { return function (p) { return p.main.ct === o; }; } },
    mainSubs:  { clear: function (f) { f.mainSubs = lists(); }, test: function (o) { return function (p) { return p.main.sb === o; }; } },
    sideCats:  { clear: function (f) { f.sideCats = lists(); }, test: function (o) { return function (p) { return p.side.ct === o; }; } },
    sideSubs:  { clear: function (f) { f.sideSubs = lists(); }, test: function (o) { return function (p) { return p.side.sb === o; }; } },
    ing:       { clear: function (f) { f.ing = { inc: [], exc: [], all: false }; }, test: function (o) { return function (p) { return p.main.pi === o || p.side.pi === o; }; } },
    fam:       { clear: function (f) { f.fam = lists(); }, test: function (o, idx) { return function (p) { return famOf(idx, p.main.pi) === o || famOf(idx, p.side.pi) === o; }; } },
    regions:   { clear: function (f) { f.regions = lists(); }, test: function (o) { return function (p) { return p.main.g === o || p.side.g === o; }; } },
    eatenWith: { clear: function (f) { f.eatenWith = []; }, test: function (o) { return function (p) { return (p.main.sw || []).indexOf(o) >= 0; }; } }
  };
  // How many combinations each option would give if added to the other active filters.
  function facetCounts(f, idx, state, pairs, facet, optionIds, today) {
    var f2 = JSON.parse(JSON.stringify(f));
    FACETS[facet].clear(f2);
    var base = apply(f2, idx, state, pairs, today), out = {};
    optionIds.forEach(function (id) {
      var t = FACETS[facet].test(id, idx), n = 0;
      for (var i = 0; i < base.length; i++) if (t(base[i])) n++;
      out[id] = n;
    });
    return out;
  }

  // ---------- sort and group ----------
  function mulberry(seed) { var a = seed | 0; return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function hashStr(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function dishScore(q, r) {
    if (r.base === q || r.full === q || r.alias === q) return 100;
    if (r.base.indexOf(q) === 0 || (r.alias && r.alias.indexOf(q) === 0)) return 80;
    if ((" " + r.full).indexOf(" " + q) >= 0) return 60;
    if (r.full.indexOf(q) >= 0) return 40;
    return 20;
  }
  function relevance(p, terms, idx) {
    var s = 0;
    terms.forEach(function (t) {
      if (t.neg || t.bad || t.onlyIng) return;
      var qs = t.op === "all_words" ? t.v.split(" ") : [t.v], best = 0;
      [p.main, p.side].forEach(function (d) {
        var r = idx.rec[d.id], tot = 0;
        qs.forEach(function (q) { tot += dishScore(q, r); });
        tot = tot / qs.length;
        if (tot > best) best = tot;
      });
      s += best;
    });
    return s;
  }
  function pname(p) { return p.main.n.toLowerCase() + " " + p.side.n.toLowerCase(); }
  function cmpName(a, b) { var x = pname(a), y = pname(b); return x < y ? -1 : x > y ? 1 : 0; }
  function sortPairs(list, f, idx, state, today) {
    var out = list.slice(), eff = effective(f, idx), ages, key = f.sort;
    if (key === "relevance") {
      var hasText = eff.terms.some(function (t) { return !t.neg; });
      if (!hasText) key = "name_asc";
    }
    if (key === "relevance") {
      var sc = {};
      out.forEach(function (p) { sc[p.key] = relevance(p, eff.terms, idx); });
      out.sort(function (a, b) { return (sc[b.key] - sc[a.key]) || (b.weight - a.weight) || cmpName(a, b); });
    } else if (key === "name_asc") out.sort(cmpName);
    else if (key === "name_desc") out.sort(function (a, b) { return cmpName(b, a); });
    else if (key === "oil_asc") out.sort(function (a, b) {
      return (OIL_RANK[a.main.o] + OIL_RANK[a.side.o] + a.fry) - (OIL_RANK[b.main.o] + OIL_RANK[b.side.o] + b.fry) || cmpName(a, b); });
    else if (key === "category") out.sort(function (a, b) {
      return ((idx.catOrder[a.main.ct] || 0) - (idx.catOrder[b.main.ct] || 0)) || ((idx.catOrder[a.side.ct] || 0) - (idx.catOrder[b.side.ct] || 0)) || cmpName(a, b); });
    else if (key === "last_cooked") {
      ages = cookedAges(state, today);
      var age = function (p) {
        var x = ages[p.main.id], y = ages[p.side.id];
        var m = Math.min(x === undefined ? 9999 : x, y === undefined ? 9999 : y);
        return m;
      };
      out.sort(function (a, b) { return age(b) - age(a) || cmpName(a, b); });
    } else if (key === "strong") out.sort(function (a, b) { return (b.c - a.c) || (b.weight - a.weight) || cmpName(a, b); });
    else if (key === "random") {
      var rng = mulberry(hashStr((today || "") + ":" + f.seed));
      var r = {};
      out.forEach(function (p) { r[p.key] = rng(); });
      out.sort(function (a, b) { return r[a.key] - r[b.key]; });
    }
    return out;
  }
  function groupLabel(p, g, idx) {
    switch (g) {
      case "mainCat": return idx.catLabel[p.main.ct] || "Other";
      case "sideCat": return idx.catLabel[p.side.ct] || "Other";
      case "meal": return p.mt.length === 2 ? "Lunch and dinner" : p.mt[0] === "lunch" ? "Lunch only" : "Dinner only";
      case "oil": return (p.main.o === "high" || p.side.o === "high") ? "Rich" : (p.main.o === "low" && p.side.o === "low") ? "Low oil" : "Medium oil";
      case "region": return REGION_LABEL[p.main.g] || "Other";
      case "mainIng": return (idx.vegByKey[p.main.pi] || {}).n || (idx.vegByKey[p.side.pi] || {}).n || "Other";
      case "letter": return p.main.n.charAt(0).toUpperCase();
    }
    return "";
  }
  function groupRank(p, g, idx, label) {
    switch (g) {
      case "mainCat": return idx.catOrder[p.main.ct] || 0;
      case "sideCat": return idx.catOrder[p.side.ct] || 0;
      case "meal": return label === "Lunch and dinner" ? 0 : label === "Lunch only" ? 1 : 2;
      case "oil": return label === "Low oil" ? 0 : label === "Medium oil" ? 1 : 2;
    }
    return 0;
  }
  // Keeps the incoming order inside each group. Groups are ordered by category order, oil level or meal,
  // and A to Z for region, vegetable and letter.
  function groupPairs(list, f, idx) {
    if (f.group === "none") return [{ label: "", items: list }];
    var order = [], map = {}, rank = {};
    list.forEach(function (p) {
      var l = groupLabel(p, f.group, idx);
      if (!map[l]) { map[l] = []; order.push(l); rank[l] = groupRank(p, f.group, idx, l); }
      map[l].push(p);
    });
    order.sort(function (a, b) { return (rank[a] - rank[b]) || (a < b ? -1 : a > b ? 1 : 0); });
    return order.map(function (l) { return { label: l, items: map[l] }; });
  }

  // ---------- active filter chips ----------
  function describe(f, idx) {
    var out = [];
    function add(key, label) { out.push({ key: key, label: label }); }
    function lab(map, id) { return map[id] || id; }
    if (f.q.trim()) add("q", "Search: " + f.q.trim() + (f.qOp !== "contains" ? " (" + OP_LABEL[f.qOp].toLowerCase() + ")" : ""));
    if (f.meal !== "any") add("meal", MEAL_LABEL[f.meal] + (f.meal === "both" ? " meals" : " only"));
    if (f.diet !== "any") add("diet", DIET_LABEL[f.diet]);
    if (f.friedFree) add("friedFree", "No fried food");
    if (f.oilMax !== "any") add("oilMax", OIL_LABEL[f.oilMax]);
    function lst(field, prefix, labels) {
      f[field].inc.forEach(function (id) { add(field + ".inc:" + id, prefix + lab(labels, id)); });
      f[field].exc.forEach(function (id) { add(field + ".exc:" + id, "Not " + prefix.toLowerCase() + lab(labels, id)); });
    }
    var vegNames = {};
    Object.keys(idx.vegByKey).forEach(function (k) { vegNames[k] = idx.vegByKey[k].n; });
    lst("methods", "", METHOD_LABEL);
    lst("mainCats", "Main: ", idx.catLabel);
    lst("mainSubs", "Main: ", idx.subLabel);
    lst("sideCats", "Side: ", idx.catLabel);
    lst("sideSubs", "Side: ", idx.subLabel);
    lst("fam", "", FAMILY_LABEL);
    lst("regions", "", REGION_LABEL);
    f.ing.inc.forEach(function (id) { add("ing.inc:" + id, "With " + lab(vegNames, id)); });
    f.ing.exc.forEach(function (id) { add("ing.exc:" + id, "Without " + lab(vegNames, id)); });
    if (f.ing.all && f.ing.inc.length > 1) add("ing.all", "Must have all vegetables");
    f.eatenWith.forEach(function (id) { add("eatenWith:" + id, "With " + lab(WITH_LABEL, id).toLowerCase()); });
    if (f.traditional) add("traditional", "Traditional only");
    if (f.sameRegion) add("sameRegion", "Same region");
    if (f.noSameIng) add("noSameIng", "Different vegetables");
    if (f.strongOnly) add("strongOnly", "Best pairings only");
    if (f.favOnly) add("favOnly", "Favorites only");
    if (f.hideCooked) add("hideCooked", "Not cooked in " + f.hideCooked + " days");
    return out;
  }
  function clearKey(f, key) {
    var d = defaults();
    if (key.indexOf(".inc:") > 0 || key.indexOf(".exc:") > 0) {
      var m = /^(\w+)\.(inc|exc):(.*)$/.exec(key);
      var arr = f[m[1]][m[2]], i = arr.indexOf(m[3]);
      if (i >= 0) arr.splice(i, 1);
      return;
    }
    if (key === "ing.all") { f.ing.all = false; return; }
    if (key.indexOf("eatenWith:") === 0) { var w = key.slice(10), j = f.eatenWith.indexOf(w); if (j >= 0) f.eatenWith.splice(j, 1); return; }
    if (key === "q") { f.q = ""; return; }
    f[key] = d[key];
  }
  // Which single filter, if removed, would give the most results. Used when nothing matches.
  function relax(f, idx, state, pairs, today, max) {
    var chips = describe(f, idx), out = [];
    chips.forEach(function (c) {
      var f2 = JSON.parse(JSON.stringify(f));
      clearKey(f2, c.key);
      out.push({ key: c.key, label: c.label, count: apply(f2, idx, state, pairs, today).length });
    });
    out = out.filter(function (x) { return x.count > 0; }).sort(function (a, b) { return b.count - a.count; });
    return out.slice(0, max || 3);
  }

  // ---------- presets ----------
  var PRESETS = [
    { id: "light_dinner", label: "Light dinner", patch: { meal: "dinner", friedFree: true, oilMax: "medium", methods: { inc: ["steamed", "boiled", "roasted"], exc: [] } } },
    { id: "low_oil_lunch", label: "Low oil lunch", patch: { meal: "lunch", friedFree: true, oilMax: "medium" } },
    { id: "no_fried", label: "No fried food", patch: { friedFree: true } },
    { id: "greens_day", label: "Greens day", patch: { fam: { inc: ["keerai"], exc: [] } } },
    { id: "kerala", label: "Kerala meal", patch: { regions: { inc: ["KL"], exc: [] } } },
    { id: "tiffin_night", label: "Tiffin night", patch: { meal: "dinner", mainCats: { inc: ["idli", "dosa_family", "upma_sevai", "kerala_tiffin"], exc: [] } } },
    { id: "roti_night", label: "Roti night", patch: { meal: "dinner", mainCats: { inc: ["bread"], exc: [] } } },
    { id: "rice_meal", label: "Rice meals", patch: { meal: "lunch", eatenWith: ["plain rice"] } },
    { id: "egg_dishes", label: "Egg dishes", patch: { diet: "egg" } },
    { id: "traditional", label: "Traditional only", patch: { traditional: true } }
  ];
  function applyPreset(id) {
    var p = PRESETS.filter(function (x) { return x.id === id; })[0];
    return p ? sanitize(JSON.parse(JSON.stringify(p.patch))) : defaults();
  }

  var api = {
    norm: norm, phon: phon, fuzzyWord: fuzzyWord, expand: expand, buildIndex: buildIndex, resolveVeg: resolveVeg,
    tokenize: tokenize, effective: effective, defaults: defaults, sanitize: sanitize, compile: compile, apply: apply,
    facetCounts: facetCounts, sortPairs: sortPairs, groupPairs: groupPairs, describe: describe, clearKey: clearKey, relax: relax,
    applyPreset: applyPreset, cookedAges: cookedAges, PRESETS: PRESETS, OPS: OPS, SCOPES: SCOPES, TARGETS: TARGETS, SORTS: SORTS, GROUPS: GROUPS,
    REGION_LABEL: REGION_LABEL, METHOD_LABEL: METHOD_LABEL, METHOD_ORDER: METHOD_ORDER, FAMILY_LABEL: FAMILY_LABEL, FAMILY_ORDER: FAMILY_ORDER,
    WITH_LABEL: WITH_LABEL, MEAL_LABEL: MEAL_LABEL, DIET_LABEL: DIET_LABEL, OIL_LABEL: OIL_LABEL, famOf: famOf
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Filters = api;
})(typeof window !== "undefined" ? window : globalThis);
