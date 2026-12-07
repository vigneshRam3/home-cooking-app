/* Filter panel UI. Builds the controls once, then only updates labels and counts, so typing never loses focus.
   Uses textContent only, never innerHTML. Depends on window.Filters. */
(function () {
  "use strict";
  var F = window.Filters;

  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, "");
      else if (v !== false && v != null) el.setAttribute(k, v);
    });
    (kids || []).forEach(function (c) { if (c) el.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return el;
  }

  function mount(cfg) {
    var f = cfg.f, idx = cfg.idx, mode = cfg.mode;
    var root = h("div", { class: "fpanel" });
    var syncs = [], facetDefs = [], counts = {}, timer = null, searchInput = null;
    var showCounts = cfg.counts !== false && mode !== "today";

    function persist() { if (cfg.onChange) cfg.onChange(); }
    function changed() { persist(); refresh(); }
    function replaceState(next) {
      var s = F.sanitize(next);
      Object.keys(f).forEach(function (k) { delete f[k]; });
      Object.keys(s).forEach(function (k) { f[k] = s[k]; });
    }

    // ---------- small control factories ----------
    function countText(facet, id) {
      var c = counts[facet] && counts[facet][id];
      return c === undefined ? "" : " (" + c + ")";
    }
    function isZero(facet, id, on) { return showCounts && counts[facet] && counts[facet][id] === 0 && !on; }

    function segmented(title, facet, options, get, set, ids) {
      if (facet && ids) facetDefs.push({ facet: facet, ids: ids });
      var row = h("div", { class: "chips" });
      var btns = options.map(function (o) {
        var b = h("button", { class: "chip", type: "button", onclick: function () { set(o[0]); changed(); } });
        row.appendChild(b);
        return { b: b, id: o[0], label: o[1] };
      });
      syncs.push(function () {
        btns.forEach(function (x) {
          var on = get() === x.id;
          x.b.setAttribute("aria-pressed", on ? "true" : "false");
          x.b.className = "chip" + (on ? " on" : "") + (isZero(facet, x.id, on) ? " zero" : "");
          x.b.textContent = x.label + (facet && ids && ids.indexOf(x.id) >= 0 ? countText(facet, x.id) : "");
        });
      });
      return h("div", { class: "fgroup", role: "group", "aria-label": title }, [h("strong", { text: title }), row]);
    }

    function toggle(label, get, set) {
      var b = h("button", { class: "chip", type: "button", onclick: function () { set(!get()); changed(); } });
      syncs.push(function () {
        var on = get();
        b.setAttribute("aria-pressed", on ? "true" : "false");
        b.className = "chip" + (on ? " on" : "");
        b.textContent = (on ? "\u2713 " : "") + label;
      });
      return b;
    }

    function cycle(l, id) {
      var i = l.inc.indexOf(id), j = l.exc.indexOf(id);
      if (i >= 0) { l.inc.splice(i, 1); l.exc.push(id); }
      else if (j >= 0) { l.exc.splice(j, 1); }
      else l.inc.push(id);
    }
    function triChip(facet, id, label, getL) {
      var b = h("button", { class: "chip", type: "button", onclick: function () { cycle(getL(), id); changed(); } });
      function sync() {
        var l = getL(), inc = l.inc.indexOf(id) >= 0, exc = l.exc.indexOf(id) >= 0;
        b.className = "chip" + (inc ? " on" : "") + (exc ? " off" : "") + (isZero(facet, id, inc || exc) ? " zero" : "");
        b.textContent = (inc ? "\u2713 " : exc ? "\u2715 " : "") + label + countText(facet, id);
        b.setAttribute("aria-label", label + (inc ? ", included" : exc ? ", excluded" : ", not selected") + ". Tap to change.");
      }
      syncs.push(sync);
      return b;
    }
    function triGroup(title, facet, options, getL, hint) {
      facetDefs.push({ facet: facet, ids: options.map(function (o) { return o[0]; }) });
      var row = h("div", { class: "chips" }, options.map(function (o) { return triChip(facet, o[0], o[1], getL); }));
      return h("div", { class: "fgroup", role: "group", "aria-label": title }, [
        h("strong", { text: title }), hint ? h("p", { class: "hint", text: hint }) : null, row]);
    }
    function select(title, options, get, set) {
      var sel = h("select", { "aria-label": title, onchange: function (e) { set(e.target.value); changed(); } },
        options.map(function (o) { return h("option", { value: o[0], text: o[1] }); }));
      syncs.push(function () { sel.value = get(); });
      return h("label", { class: "sel" }, [h("span", { text: title }), sel]);
    }
    function details(title, kids, open) {
      return h("details", { class: "fdetails", open: !!open }, [h("summary", { text: title })].concat(kids));
    }

    // ---------- option lists ----------
    function catOptions(role) { return idx.cats.filter(function (c) { return c.role === role; }).map(function (c) { return [c.id, c.label]; }); }
    function subOptions(role) {
      var out = [];
      idx.cats.forEach(function (c) {
        if (c.role === role && c.subs.length > 1) c.subs.forEach(function (s) { out.push([s.id, c.label + ": " + s.label]); });
      });
      return out;
    }
    var regionOpts = Object.keys(F.REGION_LABEL).map(function (k) { return [k, F.REGION_LABEL[k]]; });
    var methodOpts = F.METHOD_ORDER.map(function (k) { return [k, F.METHOD_LABEL[k]]; });
    var famOpts = F.FAMILY_ORDER.filter(function (k) { return idx.veg.some(function (v) { return v.f === k; }); })
      .map(function (k) { return [k, F.FAMILY_LABEL[k]]; });
    var withOpts = [["plain rice", "Steamed rice"], ["chapati", "Chapati"]];

    // ---------- search ----------
    function searchBlock() {
      searchInput = h("input", { type: "search", class: "qbox", placeholder: "Search, e.g. sambar, ^ra, poriyal$, -fry", "aria-label": "Search dishes", value: f.q,
        oninput: function (e) {
          f.q = e.target.value.slice(0, 200);
          clearTimeout(timer);
          timer = setTimeout(function () { changed(); }, 150);
        } });
      var helpLines = [
        "sambar -okra : has sambar, no okra", "\"tomato rice\" : words together", "^ra : starts with ra", "poriyal$ : ends with poriyal",
        "=idli : exactly idli", "~thakali : sounds like", "cat:rasam  meal:dinner  method:steamed  oil:low",
        "veg:cabbage  region:kl  with:rice  diet:veg  ingredient:coconut", "Put - in front of any word to exclude it"
      ];
      var opts = details("Search options", [
        select("Match type", F.OPS, function () { return f.qOp; }, function (v) { f.qOp = v; }),
        select("Search in", F.SCOPES, function () { return f.scope; }, function (v) { f.scope = v; }),
        select("Look at", F.TARGETS, function () { return f.target; }, function (v) { f.target = v; }),
        toggle("Match similar spellings", function () { return f.syn; }, function (v) { f.syn = v; }),
        h("p", { class: "hint", text: "Typed shortcuts:" }),
        h("ul", { class: "helplist" }, helpLines.map(function (t) { return h("li", { text: t }); }))
      ]);
      syncs.push(function () { if (document.activeElement !== searchInput && searchInput.value !== f.q) searchInput.value = f.q; });
      return h("div", { class: "fsearch" }, [searchInput, opts]);
    }

    // ---------- ingredient picker ----------
    function ingredientBlock() {
      facetDefs.push({ facet: "ing", ids: idx.veg.map(function (v) { return v.k; }) });
      var listId = "veglist-" + mode;
      var dl = h("datalist", { id: listId }, idx.veg.map(function (v) { return h("option", { value: v.n, label: (v.a || []).slice(0, 3).join(", ") }); }));
      var msg = h("p", { class: "hint", role: "status" });
      var input = h("input", { type: "search", list: listId, placeholder: "Type a vegetable, e.g. cabbage or vendakkai", "aria-label": "Add a vegetable" });
      function add() {
        var k = F.resolveVeg(idx, input.value);
        if (!k) { msg.textContent = input.value.trim() ? "No vegetable found for " + input.value.trim() : ""; return; }
        msg.textContent = "";
        var ex = f.ing.exc.indexOf(k); if (ex >= 0) f.ing.exc.splice(ex, 1);
        if (f.ing.inc.indexOf(k) < 0) f.ing.inc.push(k);
        input.value = "";
        changed();
      }
      input.addEventListener("change", add);
      var chosen = h("div", { class: "chips" });
      syncs.push(function () {
        chosen.textContent = "";
        f.ing.inc.concat(f.ing.exc).forEach(function (k) {
          var v = idx.vegByKey[k];
          var b = triChip("ing", k, v ? v.n : k, function () { return f.ing; });
          chosen.appendChild(b);
          syncs[syncs.length - 1]();   // new chip syncs itself immediately
          syncs.pop();                 // and is not kept, the list is rebuilt on every sync
        });
      });
      var all = toggle("Must have all of them", function () { return f.ing.all; }, function (v) { f.ing.all = v; });
      var byFam = [];
      famOpts.forEach(function (fo) {
        var chips = idx.veg.filter(function (v) { return v.f === fo[0]; }).map(function (v) { return triChip("ing", v.k, v.n, function () { return f.ing; }); });
        if (chips.length) byFam.push(h("div", { class: "fgroup" }, [h("strong", { text: fo[1] }), h("div", { class: "chips" }, chips)]));
      });
      return h("div", { class: "fgroup" }, [
        h("strong", { text: "Main vegetable or ingredient" }),
        h("p", { class: "hint", text: "Tap once to include, twice to leave out, three times to clear." }),
        h("div", { class: "addrow" }, [input, h("button", { type: "button", class: "primary", text: "Add", onclick: add })]),
        dl, msg, chosen, all,
        details("Browse all vegetables", byFam)
      ]);
    }

    // ---------- presets and saved ----------
    function presetsBlock() {
      if (!cfg.saved) return null;
      var presetRow = h("div", { class: "chips" }, F.PRESETS.map(function (p) {
        return h("button", { class: "chip", type: "button", text: p.label, onclick: function () { replaceState(F.applyPreset(p.id)); changed(); } });
      }));
      var savedRow = h("div", { class: "chips" });
      var nameInput = h("input", { type: "search", placeholder: "Name this filter", "aria-label": "Name for saved filter", maxlength: "40" });
      function drawSaved() {
        savedRow.textContent = "";
        cfg.saved.list().forEach(function (s, i) {
          savedRow.appendChild(h("button", { class: "chip", type: "button", text: s.name, onclick: function () { replaceState(s.f); changed(); } }));
          savedRow.appendChild(h("button", { class: "chip off small", type: "button", text: "\u2715", "aria-label": "Delete saved filter " + s.name,
            onclick: function () { cfg.saved.remove(i); drawSaved(); } }));
        });
      }
      drawSaved();
      return h("div", { class: "fgroup" }, [
        h("strong", { text: "Quick filters" }), presetRow,
        h("strong", { text: "My saved filters" }), savedRow,
        h("div", { class: "addrow" }, [nameInput, h("button", { type: "button", class: "primary", text: "Save current", onclick: function () {
          var n = nameInput.value.trim();
          if (!n) { nameInput.focus(); return; }
          cfg.saved.add(n, JSON.parse(JSON.stringify(f)));
          nameInput.value = "";
          drawSaved();
        } })])
      ]);
    }

    // ---------- summary ----------
    var summary = h("div", { class: "summary" });
    var countEl = h("p", { class: "count", role: "status", "aria-live": "polite" });
    var helpEl = h("div", { class: "relax" });
    function renderSummary(total) {
      var chips = F.describe(f, idx), eff = F.effective(f, idx);
      summary.textContent = "";
      chips.forEach(function (c) {
        summary.appendChild(h("button", { class: "chip on small", type: "button", text: c.label + " \u2715", "aria-label": "Remove filter: " + c.label,
          onclick: function () { F.clearKey(f, c.key); changed(); } }));
      });
      if (chips.length) summary.appendChild(h("button", { class: "chip small", type: "button", text: "Clear all", onclick: function () { replaceState(null); changed(); } }));
      if (mode === "today") {
        countEl.textContent = chips.length ? chips.length + (chips.length === 1 ? " rule is on" : " rules are on") : "No extra rules";
      } else {
        countEl.textContent = total + (total === 1 ? " combination" : " combinations");
      }
      helpEl.textContent = "";
      eff.bad.forEach(function (t) { helpEl.appendChild(h("p", { class: "note", text: "Not understood: " + (t.neg ? "-" : "") + t.key + ":" + t.val })); });
      eff.terms.forEach(function (t) { if (t.bad) helpEl.appendChild(h("p", { class: "note", text: "That pattern is not valid or is too complex." })); });
    }
    function renderRelax(total) {
      if (mode === "today" || total > 0 || !F.describe(f, idx).length) return;
      var r = F.relax(f, idx, cfg.getState(), cfg.basePairs(), cfg.today(), 3);
      if (!r.length) return;
      helpEl.appendChild(h("p", { class: "note", text: "Nothing matches. Try removing one filter:" }));
      r.forEach(function (x) {
        helpEl.appendChild(h("button", { class: "chip", type: "button", text: x.label + ": " + x.count + " combinations",
          onclick: function () { F.clearKey(f, x.key); changed(); } }));
      });
    }

    // ---------- recompute ----------
    function refresh() {
      if (mode === "today") {
        syncs.slice().forEach(function (s) { s(); });
        renderSummary(0);
        return;
      }
      var state = cfg.getState(), today = cfg.today(), pairs = cfg.basePairs();
      var matched = F.apply(f, idx, state, pairs, today);
      var list = F.sortPairs(matched, f, idx, state, today);
      counts = {};
      if (showCounts) facetDefs.forEach(function (d) { counts[d.facet] = F.facetCounts(f, idx, state, pairs, d.facet, d.ids, today); });
      syncs.slice().forEach(function (s) { s(); });
      renderSummary(list.length);
      renderRelax(list.length);
      if (cfg.onResult) cfg.onResult({ list: list, groups: F.groupPairs(list, f, idx), total: pairs.length });
    }

    // ---------- assemble per mode ----------
    var common = {
      meal: function () { return segmented("Meal", "meal", [["any", "Any"], ["lunch", "Lunch"], ["dinner", "Dinner"], ["both", "Both"]],
        function () { return f.meal; }, function (v) { f.meal = v; }, ["lunch", "dinner", "both"]); },
      diet: function () { return segmented("Diet", "diet", [["any", "Any"], ["veg", "No egg"], ["egg", "Egg only"]],
        function () { return f.diet; }, function (v) { f.diet = v; }, ["veg", "egg"]); },
      oil: function () { return segmented("Oil", "oilMax", [["any", "Any"], ["medium", "Medium or less"], ["low", "Low only"]],
        function () { return f.oilMax; }, function (v) { f.oilMax = v; }, ["medium", "low"]); },
      fried: function () { return toggle("No fried food", function () { return f.friedFree; }, function (v) { f.friedFree = v; }); },
      mainCats: function () {
        var kids = [triGroup("Main dish type", "mainCats", catOptions("main"), function () { return f.mainCats; })];
        var subs = subOptions("main");
        if (subs.length) kids.push(details("Narrow the main dish type", [triGroup("Main dish sub type", "mainSubs", subs, function () { return f.mainSubs; })]));
        return h("div", {}, kids);
      },
      sideCats: function () {
        var kids = [triGroup("Side dish type", "sideCats", catOptions("side"), function () { return f.sideCats; })];
        var subs = subOptions("side");
        if (subs.length) kids.push(details("Narrow the side dish type", [triGroup("Side dish sub type", "sideSubs", subs, function () { return f.sideSubs; })]));
        return h("div", {}, kids);
      },
      fam: function () { return triGroup("Ingredient family", "fam", famOpts, function () { return f.fam; }); },
      region: function () { return triGroup("Region", "regions", regionOpts, function () { return f.regions; }); },
      method: function () { return triGroup("Cooking method", "methods", methodOpts, function () { return f.methods; }); },
      eaten: function () { return segmentedMulti(); },
      toggles: function (list) {
        return h("div", { class: "chips" }, list.map(function (t) { return toggle(t[0], function () { return f[t[1]]; }, function (v) { f[t[1]] = v; }); }));
      }
    };
    function segmentedMulti() {   // "Eaten with" is a plain multi choice
      facetDefs.push({ facet: "eatenWith", ids: ["plain rice", "chapati"] });
      var row = h("div", { class: "chips" }, withOpts.map(function (o) {
        var b = h("button", { class: "chip", type: "button", onclick: function () {
          var i = f.eatenWith.indexOf(o[0]);
          if (i >= 0) f.eatenWith.splice(i, 1); else f.eatenWith.push(o[0]);
          changed();
        } });
        syncs.push(function () {
          var on = f.eatenWith.indexOf(o[0]) >= 0;
          b.className = "chip" + (on ? " on" : "") + (isZero("eatenWith", o[0], on) ? " zero" : "");
          b.setAttribute("aria-pressed", on ? "true" : "false");
          b.textContent = (on ? "\u2713 " : "") + o[1] + countText("eatenWith", o[0]);
        });
        return b;
      }));
      return h("div", { class: "fgroup", role: "group", "aria-label": "Main dish is eaten with" }, [h("strong", { text: "Main dish is eaten with" }), row]);
    }
    function hideCookedSelect() {
      return select("Hide dishes cooked in the last", [[0, "Show all"], [3, "3 days"], [7, "7 days"], [14, "14 days"], [30, "30 days"]],
        function () { return String(f.hideCooked); }, function (v) { f.hideCooked = parseInt(v, 10); });
    }
    function sortGroup() {
      var kids = [select("Sort by", F.SORTS, function () { return f.sort; }, function (v) { f.sort = v; })];
      kids.push(h("button", { type: "button", class: "chip", text: "Shuffle again", onclick: function () { f.sort = "random"; f.seed = (f.seed % 99999) + 1; changed(); } }));
      if (mode === "all") kids.push(select("Group by", F.GROUPS, function () { return f.group; }, function (v) { f.group = v; }));
      return h("div", { class: "fgroup" }, kids);
    }

    if (mode === "all") {
      root.appendChild(searchBlock());
      root.appendChild(common.meal());
      root.appendChild(common.diet());
      root.appendChild(common.fried());
      root.appendChild(common.oil());
      root.appendChild(summary); root.appendChild(countEl); root.appendChild(helpEl);
      root.appendChild(details("More filters", [
        common.mainCats(), common.sideCats(), ingredientBlock(), common.fam(), common.method(), common.region(), common.eaten(),
        h("strong", { text: "Other" }),
        common.toggles([["Traditional dishes only", "traditional"], ["Same region for both dishes", "sameRegion"], ["Different vegetables in both dishes", "noSameIng"],
          ["Best pairings only", "strongOnly"], ["Favorites only", "favOnly"]]),
        hideCookedSelect()
      ]));
      root.appendChild(details("Sort, group and saved filters", [sortGroup(), presetsBlock()]));
    } else if (mode === "favs") {
      root.appendChild(searchBlock());
      root.appendChild(common.meal());
      root.appendChild(common.diet());
      root.appendChild(common.fried());
      root.appendChild(summary); root.appendChild(countEl); root.appendChild(helpEl);
      root.appendChild(details("More filters", [common.mainCats(), common.sideCats(), ingredientBlock(), common.region(), common.oil()]));
      root.appendChild(details("Sort", [sortGroup()]));
    } else {
      root.appendChild(details("Today's rules", [
        h("p", { class: "hint", text: "These rules shape the suggestions. Changing a rule gives a new set. Dishes you already cooked stay." }),
        summary, countEl, helpEl,
        common.diet(), common.fried(), common.oil(), common.mainCats(), common.sideCats(), ingredientBlock(), common.fam(), common.region(), common.eaten(),
        common.toggles([["Traditional dishes only", "traditional"], ["Different vegetables in both dishes", "noSameIng"], ["Best pairings only", "strongOnly"]])
      ]));
    }
    refresh();
    return { el: root, refresh: refresh };
  }

  window.FilterUI = { mount: mount };
})();
