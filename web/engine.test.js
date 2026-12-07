// Run: node --test web/
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const win = {};
new Function("window", fs.readFileSync(path.join(__dirname, "data.js"), "utf8"))(win);
const E = require("./engine.js");
const index = E.buildIndex(win.CATALOG);

function rngSeed(seed) { let a = seed; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const day = (n) => { const d = new Date(Date.UTC(2026, 0, 1 + n)); return d.toISOString().slice(0, 10); };

test("catalog is consistent", () => {
  assert.ok(index.pairs.length > 1000);
  index.pairs.forEach((p) => { assert.ok(p.main && p.side); });
});

test("sets have 5 distinct combos, distinct mains and sides, for both meals", () => {
  for (let s = 1; s <= 30; s++) {
    for (const meal of ["lunch", "dinner"]) {
      const st = E.emptyState();
      const keys = E.getSet(index, st, day(0), meal, { rng: rngSeed(s) });
      assert.strictEqual(keys.length, 5, `${meal} seed ${s}`);
      const ps = keys.map((k) => index.byKey[k]);
      assert.strictEqual(new Set(ps.map((p) => p.main.id)).size, 5);
      assert.strictEqual(new Set(ps.map((p) => p.side.id)).size, 5);
      ps.forEach((p) => assert.ok(p.mt.includes(meal) && p.main.mt.includes(meal)));
    }
  }
});

test("per set: at most 1 egg, 1 deep-fried, 1 shallow-fried", () => {
  for (let s = 1; s <= 200; s++) {
    const st = E.emptyState();
    const ps = E.getSet(index, st, day(0), s % 2 ? "lunch" : "dinner", { rng: rngSeed(s) }).map((k) => index.byKey[k]);
    assert.ok(ps.filter((p) => p.egg).length <= 1);
    assert.ok(ps.filter((p) => p.fry === 2).length <= 1);
    assert.ok(ps.filter((p) => p.fry === 1).length <= 1);
  }
});

test("same set all day until 'new set'", () => {
  const st = E.emptyState();
  const a = E.getSet(index, st, day(0), "lunch", { rng: rngSeed(1) });
  const b = E.getSet(index, st, day(0), "lunch", { rng: rngSeed(2) });
  assert.deepStrictEqual(a, b);
});

test("new set gives different combos and keeps cooked ones", () => {
  const st = E.emptyState();
  const a = E.getSet(index, st, day(0), "lunch", { rng: rngSeed(1) });
  assert.ok(E.setCooked(index, st, day(0), "lunch", a[0], true));
  const b = E.newSet(index, st, day(0), "lunch", { rng: rngSeed(2) });
  assert.strictEqual(b.length, 5);
  assert.ok(b.includes(a[0]));
  const fresh = b.filter((k) => k !== a[0]);
  fresh.forEach((k) => assert.ok(!a.includes(k), "new combos should not repeat shown ones"));
});

test("same main is not suggested within 7 days of cooking; side within 3 days", () => {
  const st = E.emptyState();
  const start = E.getSet(index, st, day(0), "lunch", { rng: rngSeed(5) });
  const cooked = index.byKey[start[0]];
  E.setCooked(index, st, day(0), "lunch", start[0], true);
  for (let d = 1; d <= 6; d++) {
    for (let s = 1; s <= 20; s++) {
      const keys = E.generate(index, st, day(d), "lunch", { rng: rngSeed(s) });
      keys.forEach((k) => {
        const p = index.byKey[k];
        assert.notStrictEqual(p.main.id, cooked.main.id, `main repeated on day ${d}`);
        if (d < 3) assert.notStrictEqual(p.side.id, cooked.side.id, `side repeated on day ${d}`);
      });
    }
  }
  // After 7 days the main may return (it is allowed, not required)
  const later = E.constraints(index, st, day(7), "lunch");
  assert.ok(!later.mains[cooked.main.id]);
});

test("only one egg combo can be cooked per day, and egg is excluded from suggestions after", () => {
  const eggPairs = index.pairs.filter((p) => p.egg && p.mt.includes("lunch") && p.main.mt.includes("lunch"));
  const eggDinner = index.pairs.filter((p) => p.egg && p.mt.includes("dinner") && p.main.mt.includes("dinner"));
  assert.ok(eggPairs.length && eggDinner.length);
  const st = E.emptyState();
  assert.ok(E.setCooked(index, st, day(0), "lunch", eggPairs[0].key, true));
  assert.strictEqual(E.setCooked(index, st, day(0), "dinner", eggDinner[0].key, true), false);
  for (let s = 1; s <= 50; s++) {
    E.generate(index, st, day(0), "dinner", { rng: rngSeed(s) }).forEach((k) => assert.ok(!index.byKey[k].egg));
  }
  // next day egg is allowed again
  assert.ok(E.canCook(index, st, day(1), eggDinner[0].key));
});

test("deep-fried capped at 2 cooked per week", () => {
  const deep = index.pairs.filter((p) => p.fry === 2 && p.mt.includes("lunch") && p.main.mt.includes("lunch"));
  const distinct = [];
  deep.forEach((p) => { if (!distinct.some((q) => q.main.id === p.main.id || q.side.id === p.side.id)) distinct.push(p); });
  if (distinct.length < 2) return;
  const st = E.emptyState();
  E.setCooked(index, st, day(0), "lunch", distinct[0].key, true);
  E.setCooked(index, st, day(1), "lunch", distinct[1].key, true);
  for (let s = 1; s <= 50; s++) {
    E.generate(index, st, day(2), "lunch", { rng: rngSeed(s) }).forEach((k) => assert.ok(index.byKey[k].fry !== 2));
  }
});

test("deep- and shallow-fried combos are rare in suggestions", () => {
  let fried = 0, total = 0;
  for (let s = 1; s <= 300; s++) {
    E.generate(index, E.emptyState(), day(0), "dinner", { rng: rngSeed(s) }).forEach((k) => { total++; if (index.byKey[k].fry > 0) fried++; });
  }
  assert.ok(fried / total < 0.2, `fried share ${(fried / total).toFixed(2)}`);
});

test("a simulated month never breaks the rules", () => {
  const st = E.emptyState();
  const rng = rngSeed(99);
  const cookedLog = [];
  for (let d = 0; d < 30; d++) {
    for (const meal of ["lunch", "dinner"]) {
      const keys = E.getSet(index, st, day(d), meal, { rng });
      assert.ok(keys.length >= 3, `day ${d} ${meal} only ${keys.length}`);
      const pick = keys.find((k) => E.canCook(index, st, day(d), k));
      if (pick) { E.setCooked(index, st, day(d), meal, pick, true); cookedLog.push({ d, p: index.byKey[pick] }); }
    }
  }
  for (const a of cookedLog) for (const b of cookedLog) {
    if (a !== b && b.d > a.d && b.d - a.d < 7) assert.notStrictEqual(a.p.main.id, b.p.main.id);
  }
  const eggByDay = {};
  cookedLog.forEach((c) => { if (c.p.egg) eggByDay[c.d] = (eggByDay[c.d] || 0) + 1; });
  Object.values(eggByDay).forEach((n) => assert.ok(n <= 1));
});
