import assert from "node:assert/strict";
import { test } from "node:test";
import { Fight } from "../lib/game/fight.ts";
import { makeFighter } from "../lib/fighter.ts";
import { sampleYear } from "../lib/sample.ts";

const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const who = makeFighter(sampleYear());
const run = (f: Fight, seconds: number, each?: (f: Fight) => void) => {
  for (let i = 0; i < seconds * 60 && !f.result && !f.down; i++) { each?.(f); f.update(1 / 60); }
};

test("a competent player beats every boss in about a minute", () => {
  for (const seed of [1, 22, 333, 4444, 55555]) {
    const f = new Fight(who, "fight", null, seeded(seed), true);
    run(f, 300);
    assert.ok(f.result?.won, `seed ${seed}: down=${f.down}`);
    assert.ok(f.result.seconds > 25 && f.result.seconds < 130, `seed ${seed}: ${f.result.seconds}s`);
  }
});
test("doing nothing loses, and retry gives full health", () => {
  const f = new Fight(who, "fight", null, seeded(5));
  run(f, 120);
  assert.ok(f.down);
  f.retry();
  assert.ok(!f.down && f.hp === 8);
});
test("mashing one button does not win", () => {
  let wins = 0;
  for (const seed of [3, 14, 159, 26535]) {
    const f = new Fight(who, "fight", null, seeded(seed));
    run(f, 200, (g) => g.strike(1));
    if (f.result) wins++;
  }
  assert.equal(wins, 0);
});
test("somebody with nothing abandoned still gets a fight", () => {
  const f = new Fight({ ...who, risen: [], words: [] }, "fight", null, seeded(9), true);
  run(f, 200);
  assert.ok(f.result?.won);
});
test("the title screen can run forever", () => {
  const f = new Fight(who, "attract", null, seeded(4), true);
  run(f, 240);
  assert.ok(!f.down && f.enemies.length < 12);
});
