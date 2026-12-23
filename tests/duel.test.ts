import assert from "node:assert/strict";
import { test } from "node:test";
import { Fight } from "../lib/game/fight.ts";
import { makeFighter } from "../lib/fighter.ts";
import { sampleYear } from "../lib/sample.ts";
import type { Fighter } from "../lib/types.ts";

const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const me = makeFighter(sampleYear());
const legend: Fighter = { ...me, login: "legend", power: 9000, rank: "Legend", stats: me.stats.map((s) => ({ ...s, value: 99 })) };
const run = (f: Fight, seconds: number, each?: (f: Fight) => void) => {
  for (let i = 0; i < seconds * 60 && !f.result && !f.down; i++) { each?.(f); f.update(1 / 60); }
};

test("the sample's latest night becomes the final boss, quoted exactly", () => {
  assert.deepEqual(me.night, { clock: "2:47 AM", date: "March 14", message: "please work" });
  const f = new Fight({ ...me, risen: me.risen.slice(0, 1) }, "fight", null, seeded(8), true);
  let met = false;
  run(f, 300, (g) => { met ||= g.enemies.some((e) => e.boss?.kind === "bug"); });
  assert.ok(met && f.result?.won);
});
test("the bug hits a player who never answers its dive", () => {
  const f = new Fight({ ...me, risen: me.risen.slice(0, 1) }, "fight", null, seeded(8), true);
  run(f, 300, (g) => { if (g.enemies.some((e) => e.boss?.kind === "bug")) (g as { bot: boolean }).bot = false; });
  assert.ok(f.down);
});
test("a weaker fighter can still beat a legend, so skill counts", () => {
  let wins = 0;
  for (const seed of [1, 22, 333, 4444, 55555, 666]) {
    const f = new Fight(me, "duel", null, seeded(seed), true, legend);
    run(f, 200);
    assert.ok(f.result, `seed ${seed} never finished`);
    if (f.result.won) wins++;
  }
  assert.ok(wins >= 3, `${wins} of 6`);
});
test("mashing loses duels, and standing still loses quickly", () => {
  let wins = 0;
  for (const seed of [3, 14, 159, 2653]) {
    let i = 0;
    const f = new Fight(me, "duel", null, seeded(seed), false, legend);
    run(f, 240, (g) => { if (i++ % 7 === 0) g.strike(i % 2 ? 1 : -1); });
    if (f.result?.won) wins++;
  }
  assert.ok(wins <= 1, `mashing won ${wins} of 4`);
  const idle = new Fight(me, "duel", null, seeded(5), false, legend);
  run(idle, 90);
  assert.equal(idle.result?.won, false);
});
