# Home Cooking web app (offline PWA)

Plain HTML/CSS/JS, no dependencies, no network calls after loading. Data stays in the browser (localStorage).

- Run locally: `python -m http.server 8123 --directory web` then open http://localhost:8123
- Tests: `node --test web/engine.test.js`
- Rebuild data after changing the catalog: `python tools/build_web_data.py`
- After changing any file in `web/`, bump `VERSION` in `sw.js` so phones pick up the update.
- Install on Android: open the hosted HTTPS URL in Chrome, menu, "Add to Home screen". It then works fully offline.
  (Service workers need HTTPS or localhost, so a free static host such as GitHub Pages or Netlify is needed for phones.)

Rules implemented in `engine.js`: 5 lunch + 5 dinner combos per day (saved all day), "Show new set",
cooked checkbox, same main not within rolling 7 days, side not within 3 days, max 1 egg combo cooked per day
(and 1 per set), deep-fried max 1 per set and 2 per week, pan-fried max 1 per set, fried and oily combos down-weighted.
