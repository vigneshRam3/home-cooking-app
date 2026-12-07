(function () {
  "use strict";
  var E = window.Engine, F = window.Filters, UI = window.FilterUI;
  var index = E.buildIndex(window.CATALOG);
  var fidx = F.buildIndex(window.CATALOG, { categories: window.CATEGORIES, veg: window.VEG, synonyms: window.SYNONYMS });
  var STORE = "hc.state.v1", FONT = "hc.font", FSTORE = "hc.filters.v1";
  var MEALS = ["lunch", "dinner"];
  var LABEL = { lunch: "Lunch", dinner: "Dinner" };
  var TITLES = { today: "Today", all: "All combinations", favs: "Favorites" };

  var state = load();
  var tab = TITLES[location.hash.slice(1)] ? location.hash.slice(1) : "today";
  var fstore = loadFilters();

  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(STORE));
      if (s && s.cooked && s.sets && s.shown && s.favorites) return s;
    } catch (e) { /* fall through */ }
    return E.emptyState();
  }
  // Filter settings per tab plus the user's saved filters. Kept apart from the cooking history.
  function loadFilters() {
    var o = null;
    try { o = JSON.parse(localStorage.getItem(FSTORE)); } catch (e) { /* ignore */ }
    o = o || {};
    var saved = Array.isArray(o.saved) ? o.saved.slice(0, 30).map(function (s) {
      return { name: String((s && s.name) || "").slice(0, 40), f: F.sanitize(s && s.f) };
    }).filter(function (s) { return s.name; }) : [];
    return { all: F.sanitize(o.all), favs: F.sanitize(o.favs), today: F.sanitize(o.today), saved: saved };
  }
  function saveFilters() { try { localStorage.setItem(FSTORE, JSON.stringify(fstore)); } catch (e) { /* storage full or blocked */ } }
  var savedApi = {
    list: function () { return fstore.saved; },
    add: function (name, f) { fstore.saved.push({ name: name.slice(0, 40), f: F.sanitize(f) }); fstore.saved = fstore.saved.slice(-30); saveFilters(); },
    remove: function (i) { fstore.saved.splice(i, 1); saveFilters(); }
  };
  function acceptFn() { var pred = F.compile(fstore.today, fidx, state, E.todayStr()); return function (p) { return pred(p); }; }

  function save() { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* storage full or blocked */ } }

  // Tiny DOM helper. Uses textContent only, never innerHTML.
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

  function serveWith(main) {
    var names = (main.sw || []).filter(function (x) { return x && x !== "none"; })
      .map(function (x) { return x === "plain rice" ? "steamed rice" : x; });
    return names.length ? "with " + names.join(" or ") : "";
  }

  function badges(p) {
    var out = [];
    if (p.egg) out.push(h("span", { class: "badge", text: "Egg" }));
    if (p.fry === 2) out.push(h("span", { class: "badge warn", text: "Deep fried" }));
    else if (p.fry === 1) out.push(h("span", { class: "badge warn", text: "Pan fried" }));
    else if (p.main.o !== "high" && p.side.o !== "high") out.push(h("span", { class: "badge", text: p.main.o === "low" && p.side.o === "low" ? "Low oil" : "Light" }));
    if (p.main.o === "high" || p.side.o === "high") out.push(h("span", { class: "badge warn", text: "Rich" }));
    return h("div", { class: "badges" }, out);
  }

  function openDetail(dish) {
    var body = document.getElementById("detail-body");
    body.textContent = "";
    body.appendChild(h("h3", { text: dish.n }));
    body.appendChild(h("p", { text: (dish.r === "main" ? "Main dish" : "Side dish") + (dish.s ? " - " + dish.s.replace(/_/g, " ") : "") }));
    if (dish.k && dish.k.length) {
      body.appendChild(h("strong", { text: "Key ingredients" }));
      body.appendChild(h("ul", {}, dish.k.map(function (k) { return h("li", { text: k }); })));
    }
    body.appendChild(h("p", { text: "Full ingredient quantities and recipe: not available yet." }));
    document.getElementById("detail").showModal();
  }

  function dishLink(dish, cls) { return h("button", { class: "linkbtn " + (cls || ""), text: dish.n, onclick: function () { openDetail(dish); } }); }

  function card(p, meal, rerender) {
    var cooked = meal && E.cookedKeys(state, E.todayStr(), meal).indexOf(p.key) >= 0;
    var fav = state.favorites.indexOf(p.key) >= 0;
    var blocked = meal && !cooked && !E.canCook(index, state, E.todayStr(), p.key);
    var sw = serveWith(p.main);
    var kids = [
      h("div", { class: "main" }, [dishLink(p.main)]),
      sw ? h("p", { class: "with", text: sw }) : null,
      h("p", { class: "plus" }, ["+ ", dishLink(p.side)]),
      badges(p)
    ];
    var actions = [];
    if (meal) {
      var cb = h("input", { type: "checkbox", checked: cooked, disabled: blocked, onchange: function (e) {
        E.setCooked(index, state, E.todayStr(), meal, p.key, e.target.checked); save(); rerender();
      } });
      cb.checked = cooked;
      actions.push(h("label", { class: "cook" }, [cb, "Cooked"]));
    }
    actions.push(h("button", { "aria-pressed": fav ? "true" : "false", text: fav ? "Favorite \u2605" : "Favorite \u2606", onclick: function () {
      E.toggleFavorite(state, p.key); save(); rerender();
    } }));
    kids.push(h("div", { class: "actions" }, actions));
    if (blocked) kids.push(h("p", { class: "note", text: "One egg dish per day is already cooked." }));
    return h("article", { class: "card" + (cooked ? " cooked" : "") }, kids);
  }

  function renderToday(view) {
    var date = E.todayStr();
    var cards = h("div", {});
    function draw() {
      cards.textContent = "";
      var accept = acceptFn();
      MEALS.forEach(function (meal) {
        var keys = E.getSet(index, state, date, meal, { accept: accept });
        save();
        cards.appendChild(h("div", { class: "row" }, [
          h("h2", { text: LABEL[meal] }),
          h("button", { class: "primary", text: "Show new set", onclick: function () {
            E.newSet(index, state, date, meal, { accept: acceptFn() }); save(); draw();
          } })
        ]));
        keys.forEach(function (k) { cards.appendChild(card(index.byKey[k], meal, draw)); });
        if (keys.length < E.SET_SIZE) cards.appendChild(h("p", { class: "note", text: "Only " + keys.length + " options match your rules right now." }));
      });
    }
    var panel = UI.mount({ mode: "today", f: fstore.today, idx: fidx, getState: function () { return state; }, today: E.todayStr,
      basePairs: function () { return index.pairs; },
      onChange: function () {
        saveFilters();
        var accept = acceptFn();
        MEALS.forEach(function (meal) { E.newSet(index, state, date, meal, { accept: accept }); });
        save(); draw();
      } });
    view.appendChild(panel.el);
    view.appendChild(cards);
    draw();
  }

  // Shows a filtered list. Without groups: one list with Show more. With groups: every group heading is visible,
  // each group shows its first few combinations and a button to open the rest.
  var GROUP_PEEK = 5;
  function listView(box, res, limit, expanded, more, openGroup, refresh) {
    box.textContent = "";
    if (!res.list.length) { box.appendChild(h("p", { class: "empty", text: "No combinations match." })); return; }
    var grouped = res.groups.length > 1 || (res.groups[0] && res.groups[0].label);
    if (!grouped) {
      res.list.slice(0, limit).forEach(function (p) { box.appendChild(card(p, null, refresh)); });
      if (res.list.length > limit) box.appendChild(h("button", { class: "primary", text: "Show more", onclick: more }));
      return;
    }
    res.groups.forEach(function (g) {
      box.appendChild(h("h2", { text: g.label + " (" + g.items.length + ")" }));
      var open = expanded[g.label], n = open ? g.items.length : Math.min(GROUP_PEEK, g.items.length);
      g.items.slice(0, n).forEach(function (p) { box.appendChild(card(p, null, refresh)); });
      if (g.items.length > n) box.appendChild(h("button", { class: "primary", text: "Show all " + g.items.length + " in " + g.label, onclick: function () { openGroup(g.label); } }));
    });
  }

  function mountList(view, mode, f, basePairs, afterChange) {
    var box = h("div", {}), limit = 40, expanded = {}, last = { groups: [], list: [] }, panel;
    function draw() {
      listView(box, last, limit, expanded, function () { limit += 40; draw(); }, function (label) { expanded[label] = true; draw(); }, function () { panel.refresh(); });
    }
    panel = UI.mount({ mode: mode, f: f, idx: fidx, getState: function () { return state; }, today: E.todayStr, basePairs: basePairs,
      saved: mode === "all" ? savedApi : null,
      onChange: function () { limit = 40; expanded = {}; saveFilters(); if (afterChange) afterChange(); },
      onResult: function (res) { last = res; draw(); } });
    view.appendChild(panel.el);
    view.appendChild(box);
  }

  function renderAll(view) { mountList(view, "all", fstore.all, function () { return index.pairs; }); }

  function renderFavs(view) {
    var favs = function () { return state.favorites.map(function (k) { return index.byKey[k]; }).filter(Boolean); };
    if (!favs().length) { view.appendChild(h("p", { class: "empty", text: "No favorites yet. Tap the star on any combination." })); return; }
    mountList(view, "favs", fstore.favs, favs);
  }

  function render() {
    var view = document.getElementById("view");
    view.textContent = "";
    document.getElementById("title").textContent = TITLES[tab];
    Array.prototype.forEach.call(document.querySelectorAll("#tabs button"), function (b) {
      if (b.dataset.tab === tab) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    if (tab === "today") renderToday(view); else if (tab === "all") renderAll(view); else renderFavs(view);
  }

  // Text size
  var fs = parseInt(localStorage.getItem(FONT) || "20", 10);
  function applyFont() { document.documentElement.style.setProperty("--fs", fs + "px"); try { localStorage.setItem(FONT, String(fs)); } catch (e) { /* ignore */ } }
  document.getElementById("font-up").addEventListener("click", function () { fs = Math.min(32, fs + 2); applyFont(); });
  document.getElementById("font-down").addEventListener("click", function () { fs = Math.max(16, fs - 2); applyFont(); });
  applyFont();

  document.getElementById("detail-close").addEventListener("click", function () { document.getElementById("detail").close(); });
  Array.prototype.forEach.call(document.querySelectorAll("#tabs button"), function (b) {
    b.addEventListener("click", function () { tab = b.dataset.tab; render(); window.scrollTo(0, 0); });
  });

  // New day while the app stays open: refresh when it becomes visible again.
  var shownDate = E.todayStr();
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden && E.todayStr() !== shownDate) { shownDate = E.todayStr(); render(); }
  });

  render();
  if ("serviceWorker" in navigator && location.protocol.indexOf("http") === 0) navigator.serviceWorker.register("sw.js").catch(function () {});
})();
