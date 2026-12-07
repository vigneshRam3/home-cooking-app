(function () {
  "use strict";
  var E = window.Engine;
  var index = E.buildIndex(window.CATALOG);
  var STORE = "hc.state.v1", FONT = "hc.font";
  var MEALS = ["lunch", "dinner"];
  var LABEL = { lunch: "Lunch", dinner: "Dinner" };
  var TITLES = { today: "Today", all: "All combinations", favs: "Favorites" };

  var state = load();
  var tab = TITLES[location.hash.slice(1)] ? location.hash.slice(1) : "today";
  var filters = { meal: "any", q: "", lowOil: false, vegOnly: false, limit: 40 };

  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(STORE));
      if (s && s.cooked && s.sets && s.shown && s.favorites) return s;
    } catch (e) { /* fall through */ }
    return E.emptyState();
  }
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
    var rerender = function () { render(); };
    MEALS.forEach(function (meal) {
      var keys = E.getSet(index, state, date, meal);
      save();
      view.appendChild(h("div", { class: "row" }, [
        h("h2", { text: LABEL[meal] }),
        h("button", { class: "primary", text: "Show new set", onclick: function () {
          E.newSet(index, state, date, meal); save(); render();
        } })
      ]));
      keys.forEach(function (k) { view.appendChild(card(index.byKey[k], meal, rerender)); });
      if (keys.length < E.SET_SIZE) view.appendChild(h("p", { class: "note", text: "Only " + keys.length + " options match your rules right now." }));
    });
  }

  function matches(p) {
    if (filters.meal !== "any" && p.mt.indexOf(filters.meal) < 0) return false;
    if (filters.vegOnly && p.egg) return false;
    if (filters.lowOil && (p.fry > 0 || p.main.o === "high" || p.side.o === "high")) return false;
    var q = filters.q.trim().toLowerCase();
    if (q && (p.main.n + " " + p.side.n).toLowerCase().indexOf(q) < 0) return false;
    return true;
  }

  function renderAll(view) {
    var list = h("div", {});
    var refresh = function () {
      list.textContent = "";
      var found = index.pairs.filter(matches);
      list.appendChild(h("p", { class: "empty", text: found.length + " combinations" }));
      found.slice(0, filters.limit).forEach(function (p) { list.appendChild(card(p, null, refresh)); });
      if (found.length > filters.limit) {
        list.appendChild(h("button", { class: "primary", text: "Show more", onclick: function () { filters.limit += 40; refresh(); } }));
      }
    };
    var mealSel = h("select", { "aria-label": "Meal", onchange: function (e) { filters.meal = e.target.value; filters.limit = 40; refresh(); } },
      [["any", "Lunch or dinner"], ["lunch", "Lunch only"], ["dinner", "Dinner only"]].map(function (o) {
        return h("option", { value: o[0], text: o[1], selected: filters.meal === o[0] });
      }));
    var search = h("input", { type: "search", placeholder: "Search a dish", "aria-label": "Search a dish", value: filters.q, oninput: function (e) {
      filters.q = e.target.value; filters.limit = 40; refresh();
    } });
    var low = h("input", { type: "checkbox", checked: filters.lowOil, onchange: function (e) { filters.lowOil = e.target.checked; filters.limit = 40; refresh(); } });
    low.checked = filters.lowOil;
    var veg = h("input", { type: "checkbox", checked: filters.vegOnly, onchange: function (e) { filters.vegOnly = e.target.checked; filters.limit = 40; refresh(); } });
    veg.checked = filters.vegOnly;
    view.appendChild(h("div", { class: "filters" }, [
      search, mealSel, h("label", {}, [low, "Low oil, not fried"]), h("label", {}, [veg, "No egg"])
    ]));
    view.appendChild(list);
    refresh();
  }

  function renderFavs(view) {
    var favs = state.favorites.map(function (k) { return index.byKey[k]; }).filter(Boolean);
    if (!favs.length) { view.appendChild(h("p", { class: "empty", text: "No favorites yet. Tap the star on any combination." })); return; }
    favs.forEach(function (p) { view.appendChild(card(p, null, render)); });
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
