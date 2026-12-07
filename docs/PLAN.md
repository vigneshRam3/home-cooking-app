# Home Cooking App - High-Level Plan

Offline Android app suggesting Indian vegetarian/egg lunch + dinner combinations (main + side) daily.

## Decisions
- Android only (Kotlin, Jetpack Compose, Room, DataStore, WorkManager). Fully offline, no accounts.
- English now; data schema is Tamil-ready.
- Content: used as-is from open/permitted sources with attribution. No rewriting. Missing recipe -> "Recipe not available".
- Nutrition: source value, else USDA estimate (flagged), else "Nutrition not available".
- Suggestions: 5 lunch + 5 dinner combos per day, saved once per day, "new set" button, cooked checkbox.
- Rules: same main not within rolling 7 days of being cooked; sides repeat after 2-3 days;
  max 1 egg combo cooked per day; deep-fried max 1/day and ~2/week; shallow-fried max 1 per set of 5.
- Tabs: Today, All combinations, Favorites. Large fonts, 7:1 contrast, 56dp+ touch targets.
- Security: no INTERNET permission, allowBackup=false, R8, signed release, MASVS L1 checklist.

## Milestones
1. Repo + data schema                      <- done
2. Content pipeline (collect/parse/tag/review report)  <- in progress
3. Manual review of dataset (you)
4. Android app core (DB, All combinations, Detail)
5. Daily suggestion engine + Today tab
6. Favorites + Settings (text size, language)
7. Notifications + accessibility pass
8. Security hardening, tests, signed APK

## Layout
- `pipeline/`  Python content pipeline (output: `data/review/`)
- `data/`      raw cache, review report, approved dataset
- `android/`   Android project (created once Android Studio is installed)
- `docs/`      plan and notes
