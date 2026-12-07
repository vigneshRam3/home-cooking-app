/* Suggestion engine: pure logic, no DOM. Works in the browser (window.Engine) and in Node (tests). */
(function (root) {
  "use strict";

  var MAIN_NO_REPEAT_DAYS = 7;   // same main not within a rolling 7 days of being cooked
  var SIDE_NO_REPEAT_DAYS = 3;   // sides repeat less strictly
  var SET_SIZE = 5;
  var DEEP_FRIED_PER_WEEK = 2;
  var MAX_PER_STYLE_IN_SET = 2;  // avoid five sambar variants in one set
  var KEEP_DAYS = 30;

  var OIL_W = { low: 1, medium: 0.6, high: 0.15 };
  var FRY_W = [1, 0.5, 0.2];

  function pad(n) { return String(n).padStart(2, "0"); }
  function todayStr(d) { d = d || new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function dayNum(s) { var p = s.split("-").map(Number); return Math.round(Date.UTC(p[0], p[1] - 1, p[2]) / 86400000); }
  function pairKey(a, b) { return a + "|" + b; }

  function fryLevel(dish) { return dish.m === "deep_fried" ? 2 : dish.m === "shallow_fried" ? 1 : 0; }

  function buildIndex(catalog) {
    var dishes = {};
    catalog.dishes.forEach(function (d) { dishes[d.id] = d; });
    var pairs = catalog.pairs.map(function (p) {
      var main = dishes[p.a], side = dishes[p.b];
      return {
        key: pairKey(p.a, p.b), main: main, side: side, mt: p.mt, c: p.c,
        egg: main.d === "egg" || side.d === "egg",
        fry: Math.max(fryLevel(main), fryLevel(side)),
        weight: (p.c ? 1 : 0.6) * OIL_W[main.o] * OIL_W[side.o] * Math.max(FRY_W[fryLevel(main)], FRY_W[fryLevel(side)])
      };
    });
    var byKey = {};
    pairs.forEach(function (p) { byKey[p.key] = p; });
    return { dishes: dishes, pairs: pairs, byKey: byKey };
  }

  function emptyState() { return { cooked: [], sets: {}, shown: {}, favorites: [] }; }

  function prune(state, date) {
    var n = dayNum(date);
    state.cooked = state.cooked.filter(function (c) { return n - dayNum(c.date) <= KEEP_DAYS; });
    [state.sets, state.shown].forEach(function (obj) {
      Object.keys(obj).forEach(function (d) { if (n - dayNum(d) > 2) delete obj[d]; });
    });
  }

  // Rules derived from what has been cooked.
  function constraints(index, state, date, meal) {
    var n = dayNum(date);
    var mains = {}, sides = {}, eggToday = false, deepWeek = 0;
    state.cooked.forEach(function (c) {
      var p = index.byKey[c.pairKey];
      if (!p) return;
      var age = n - dayNum(c.date);
      if (age < 0) return;
      if (age < MAIN_NO_REPEAT_DAYS) mains[p.main.id] = true;
      if (age < SIDE_NO_REPEAT_DAYS) sides[p.side.id] = true;
      if (age === 0 && p.egg) eggToday = true;
      if (age < 7 && p.fry === 2) deepWeek++;
    });
    return { mains: mains, sides: sides, eggToday: eggToday, deepWeek: deepWeek };
  }

  function pickWeighted(list, rng) {
    var total = 0, i;
    for (i = 0; i < list.length; i++) total += list[i].weight;
    var r = rng() * total;
    for (i = 0; i < list.length; i++) { r -= list[i].weight; if (r <= 0) return list[i]; }
    return list[list.length - 1];
  }

  /**
   * Generate up to `count` pair keys for a meal.
   * `pinned` = pair keys that must stay in the set (already cooked).
   * `accept` = optional function(pair) -> boolean, extra rules chosen by the user (see filters.js).
   */
  function generate(index, state, date, meal, opts) {
    opts = opts || {};
    var rng = opts.rng || Math.random;
    var count = opts.count || SET_SIZE;
    var pinned = (opts.pinned || []).map(function (k) { return index.byKey[k]; }).filter(Boolean);
    var cons = constraints(index, state, date, meal);
    var shown = state.shown[date] || {};
    var shownThisMeal = {}, shownAnyMain = {}, shownAnySide = {};
    ["lunch", "dinner"].forEach(function (m) {
      (shown[m] || []).forEach(function (k) {
        var p = index.byKey[k];
        if (!p) return;
        if (m === meal) shownThisMeal[k] = true;
        shownAnyMain[p.main.id] = true; shownAnySide[p.side.id] = true;
      });
    });

    var eligible = index.pairs.filter(function (p) {
      if (p.mt.indexOf(meal) < 0 || p.main.mt.indexOf(meal) < 0) return false;
      if (cons.mains[p.main.id] || cons.sides[p.side.id]) return false;
      if (p.egg && cons.eggToday) return false;
      if (p.fry === 2 && cons.deepWeek >= DEEP_FRIED_PER_WEEK) return false;
      if (opts.accept && !opts.accept(p)) return false;   // user rules from the filter panel
      return true;
    });

    var chosen = pinned.slice();
    var used = { mains: {}, sides: {}, styles: {}, egg: 0, deep: 0, shallow: 0 };
    function register(p) {
      used.mains[p.main.id] = true; used.sides[p.side.id] = true;
      used.styles[p.main.s] = (used.styles[p.main.s] || 0) + 1;
      if (p.egg) used.egg++;
      if (p.fry === 2) used.deep++;
      if (p.fry === 1) used.shallow++;
    }
    chosen.forEach(register);

    function fits(p) {
      if (used.mains[p.main.id] || used.sides[p.side.id]) return false;
      if ((used.styles[p.main.s] || 0) >= MAX_PER_STYLE_IN_SET) return false;
      if (p.egg && used.egg >= 1) return false;
      if (p.fry === 2 && used.deep >= 1) return false;
      if (p.fry === 1 && used.shallow >= 1) return false;
      return true;
    }

    // Pass 1: fresh dishes only. Pass 2: allow dishes seen today in the other meal. Pass 3: allow re-showing pairs.
    var passes = [
      function (p) { return !shownThisMeal[p.key] && !shownAnyMain[p.main.id] && !shownAnySide[p.side.id]; },
      function (p) { return !shownThisMeal[p.key] && !shownAnyMain[p.main.id]; },
      function (p) { return !shownThisMeal[p.key]; },
      function () { return true; }
    ];
    for (var i = 0; i < passes.length && chosen.length < count; i++) {
      var pool = eligible.filter(passes[i]);
      while (chosen.length < count) {
        var usable = pool.filter(function (p) { return fits(p); });
        if (!usable.length) break;
        var pick = pickWeighted(usable, rng);
        chosen.push(pick); register(pick);
        pool = pool.filter(function (p) { return p !== pick; });
      }
    }
    return chosen.map(function (p) { return p.key; });
  }

  function recordShown(state, date, meal, keys) {
    state.shown[date] = state.shown[date] || {};
    var cur = state.shown[date][meal] || [];
    keys.forEach(function (k) { if (cur.indexOf(k) < 0) cur.push(k); });
    state.shown[date][meal] = cur;
  }

  function cookedKeys(state, date, meal) {
    return state.cooked.filter(function (c) { return c.date === date && c.meal === meal; }).map(function (c) { return c.pairKey; });
  }

  // Today's saved set for a meal; generated once per day and then kept.
  function getSet(index, state, date, meal, opts) {
    prune(state, date);
    state.sets[date] = state.sets[date] || {};
    if (!state.sets[date][meal]) {
      var keys = generate(index, state, date, meal, opts);
      state.sets[date][meal] = keys;
      recordShown(state, date, meal, keys);
    }
    return state.sets[date][meal];
  }

  // Replace the set. Already-cooked combos stay (pinned).
  function newSet(index, state, date, meal, opts) {
    opts = opts || {};
    var cooked = cookedKeys(state, date, meal);
    var keys = generate(index, state, date, meal, { rng: opts.rng, count: opts.count, pinned: cooked, accept: opts.accept });
    state.sets[date] = state.sets[date] || {};
    state.sets[date][meal] = keys;
    recordShown(state, date, meal, keys);
    return keys;
  }

  // A combo can't be cooked if it would break the one-egg-combo-per-day rule.
  function canCook(index, state, date, pairKeyStr) {
    var p = index.byKey[pairKeyStr];
    if (!p || !p.egg) return true;
    return !constraints(index, state, date, null).eggToday;
  }

  function setCooked(index, state, date, meal, key, on) {
    state.cooked = state.cooked.filter(function (c) { return !(c.date === date && c.meal === meal && c.pairKey === key); });
    if (on) {
      if (!canCook(index, state, date, key)) return false;
      state.cooked.push({ date: date, meal: meal, pairKey: key });
    }
    return true;
  }

  function toggleFavorite(state, key) {
    var i = state.favorites.indexOf(key);
    if (i >= 0) state.favorites.splice(i, 1); else state.favorites.push(key);
  }

  var api = {
    SET_SIZE: SET_SIZE, todayStr: todayStr, dayNum: dayNum, buildIndex: buildIndex, emptyState: emptyState,
    generate: generate, getSet: getSet, newSet: newSet, setCooked: setCooked, canCook: canCook,
    toggleFavorite: toggleFavorite, cookedKeys: cookedKeys, constraints: constraints
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Engine = api;
})(typeof window !== "undefined" ? window : globalThis);
