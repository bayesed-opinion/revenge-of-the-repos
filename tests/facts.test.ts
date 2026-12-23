import assert from "node:assert/strict";
import { test } from "node:test";
import { lateNights, localTime, streak } from "../lib/facts.ts";
import { applyOffsets, offsetOf, spread } from "../lib/github.ts";
import { makeFighter } from "../lib/fighter.ts";
import { sampleYear } from "../lib/sample.ts";
import { clean, isMerge, mood, quotable, wordCounts } from "../lib/text.ts";
import type { Commit, RawYear } from "../lib/types.ts";
import { recapYear } from "../lib/year.ts";

const commit = (sha: string, message: string, at = "2026-03-01T12:00:00Z", extra: Partial<Commit> = {}): Commit => ({ sha, message, at, repo: "a/b", url: "", ...extra });
const empty: RawYear = {
  login: "x", name: "X", year: 2026, now: "2026-12-20T00:00:00Z",
  totals: { contributions: 0, commits: 0, prs: 0, issues: 0, reviews: 0, hidden: 0 },
  days: [{ date: "2026-01-01", count: 0 }], repos: [], created: [], commits: [],
};

test("secrets, emails and slurs are never quotable", () => {
  for (const m of ["add ghp_abcdefghijklmnop1234", "password: hunter2", "mail me@site.com", "sk-ant-abcdefghijk", ""]) assert.equal(quotable(m), false, m);
  assert.equal(quotable("fix token refresh"), true);
});
test("swearing is masked", () => assert.equal(clean("fix this fucking  thing"), "fix this f****** thing"));
test("merges are spotted, ordinary messages are not", () => {
  assert.ok(isMerge("Merge branch 'main' into dev"));
  assert.ok(!isMerge("merge the two carts"));
});
test("moods ignore ordinary engineering talk", () => {
  for (const m of ["feat: add help command", "docs: explain why cache expires", "fix: header (#12)", "Fix final float -> int conversion", "add forgot password page"]) assert.equal(mood(m), null, m);
  assert.ok(mood("please work"));
  assert.ok(mood("fix: actual final fix"));
});
test("a word counts once per message, and fix/fixed/fixes are one word", () => {
  assert.deepEqual(wordCounts([commit("1", "fix fix fix"), commit("2", "fixed header"), commit("3", "fixes header")])[0], { word: "fix", count: 3 });
});
test("streak finds the longest run and its dates", () => {
  const days = [1, 1, 0, 2, 3, 1, 0].map((count, i) => ({ date: `2026-01-0${i + 1}`, count }));
  assert.deepEqual(streak(days), { length: 3, from: "2026-01-04", to: "2026-01-06" });
});
test("offsets come only from the patch header, including half hours", () => {
  const patch = (date: string) => `From abc Mon Sep 17 00:00:00 2001\nFrom: A <a@b.c>\nDate: ${date}\nSubject: [PATCH] x\n\nDate: Mon, 1 Jan 2026 00:00:00 +0900\n`;
  assert.equal(offsetOf(patch("Sat, 14 Mar 2026 02:47:00 +0530")), 330);
  assert.equal(offsetOf(patch("Thu, 5 Nov 2026 11:53:06 -0800")), -480);
  assert.equal(offsetOf("nonsense\n\nDate: Mon, 1 Jan 2026 00:00:00 +0900\n"), null);
});
test("clock samples span the whole list", () => {
  assert.deepEqual(spread([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 3), [0, 5, 10]);
  assert.deepEqual(spread([1, 2], 8), [1, 2]);
});
test("only a commit's own offset is exact; all-UTC tells us nothing", () => {
  const list = [commit("a", "x"), commit("b", "y")];
  assert.deepEqual(applyOffsets(list, new Map([["a", 330]])).map((c) => [c.offset, c.exact]), [[330, true], [330, false]]);
  assert.equal(applyOffsets(list, new Map([["a", 0]]))[0].offset, undefined);
});
test("late night runs from 10 PM to 5 AM in the author's own time", () => {
  const at = (iso: string) => commit("a", "tidy cart", iso, { offset: 330 });
  assert.equal(localTime(at("2026-03-13T21:17:00Z")).clock, "2:47 AM");
  assert.equal(lateNights([at("2026-03-13T21:17:00Z"), at("2026-03-10T18:18:00Z"), at("2026-03-10T12:00:00Z")]).length, 2);
});
test("the recap year rolls over in December", () => {
  assert.equal(recapYear(new Date("2026-12-23")), 2026);
  assert.equal(recapYear(new Date("2027-01-05")), 2026);
});

test("abandoned projects come back, longest-lived last; living ones do not", () => {
  const f = makeFighter(sampleYear());
  assert.deepEqual(f.risen.map((r) => r.name), ["learn-rust", "ai-toaster", "portfolio-v4"]);
  assert.deepEqual([f.language, f.style, f.special.name], ["TypeScript", "Iron form", "Strict Mode"]);
});
test("an empty year still makes a complete fighter", () => {
  const f = makeFighter(empty);
  assert.deepEqual([f.rank, f.power, f.risen.length, f.stats.length], ["Rookie", 0, 0, 5]);
  assert.ok(f.stats.every((s) => Number.isFinite(s.value)));
});
test("a repo pushed to recently is never called abandoned", () => {
  const raw = { ...empty, created: [{ name: "fresh", createdAt: "2026-12-01T00:00:00Z", pushedAt: "2026-12-02T00:00:00Z" }] };
  assert.equal(makeFighter(raw).risen.length, 0);
});
