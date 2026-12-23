import { lateNights, localTime, longDate, streak } from "./facts.ts";
import { clean, isMerge, quotable, wordCounts } from "./text.ts";
import type { Fighter, Night, RawYear, Risen, Special } from "./types.ts";

const DAY = 86_400_000;
type Style = { style: string; colors: [string, string]; special: Special };
const s = (style: string, a: string, b: string, name: string, kind: Special["kind"]): Style => ({ style, colors: [a, b], special: { name, kind } });

const STYLES: Record<string, Style> = {
  Python: s("Serpent style", "#2f7fd1", "#ffd43b", "Constrictor", "serpent"),
  "Jupyter Notebook": s("Lab rat style", "#f37626", "#ffffff", "Run All Cells", "storm"),
  JavaScript: s("Chaos style", "#f7df1e", "#1b1b1b", "Callback Storm", "storm"),
  TypeScript: s("Iron form", "#2f74d0", "#ffffff", "Strict Mode", "quake"),
  Rust: s("Crab stance", "#e4472b", "#2b1a12", "Borrow Breaker", "quake"),
  Go: s("Swift gopher", "#00b8dc", "#ffffff", "Ten Thousand Goroutines", "storm"),
  Java: s("Heavyweight", "#e76f00", "#2a5caa", "Garbage Collector", "quake"),
  Kotlin: s("Smooth heavyweight", "#a259ff", "#ff7a2f", "Null Killer", "storm"),
  C: s("Bare knuckle", "#7d8da3", "#ffffff", "Segfault", "quake"),
  "C++": s("Bare knuckle deluxe", "#e0488b", "#ffffff", "Undefined Behaviour", "storm"),
  "C#": s("Sharp hand", "#27a243", "#ffffff", "LINQ Breaker", "storm"),
  Ruby: s("Gemstone style", "#d8232f", "#ffffff", "Monkey Patch", "storm"),
  PHP: s("Old master", "#6c78c4", "#ffffff", "Double Dollar", "quake"),
  Swift: s("Falling bird", "#ff5a36", "#ffffff", "Force Unwrap", "quake"),
  Dart: s("Needlepoint", "#00b4ab", "#ffffff", "Hot Reload", "storm"),
  HTML: s("Structure style", "#e34f26", "#ffffff", "Div Avalanche", "storm"),
  CSS: s("Drunken pixel", "#8a4fd3", "#ffffff", "Z-Index 9999", "quake"),
  Shell: s("Ghost hand", "#52c41a", "#111111", "Sudo", "quake"),
};
const UNKNOWN = s("Nameless style", "#00b5a0", "#ffffff", "Force Push", "quake");

const RANKS: [number, string][] = [[4000, "Legend"], [1500, "Champion"], [600, "Veteran"], [200, "Brawler"], [50, "Contender"], [0, "Rookie"]];

/** 0-99 on a curve, so a hundred contributions already looks like something. */
const scale = (n: number, top: number) => Math.min(99, Math.round((Math.log1p(n) / Math.log1p(top)) * 99));
const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

function risen(raw: RawYear): Risen[] {
  const now = Date.parse(raw.now);
  return raw.created
    .filter((r) => r.pushedAt && quotable(r.name))
    .map((r) => ({ r, born: Date.parse(r.createdAt), last: Date.parse(r.pushedAt!) }))
    .filter(({ born, last }) => now - born > 45 * DAY && now - last > 30 * DAY && last - born < 14 * DAY)
    .map(({ r, born, last }) => ({ name: clean(r.name), born: longDate(r.createdAt), last: longDate(r.pushedAt!), days: Math.max(0, Math.round((last - born) / DAY)) }))
    // The longest-lived one makes the best final boss.
    .sort((a, b) => b.days - a.days)
    .slice(0, 3)
    .reverse();
}

function night(raw: RawYear): Night | null {
  // Only a commit whose own clock was confirmed may be quoted with a time.
  const pick = lateNights(raw.commits.filter((c) => c.exact))[0];
  if (!pick) return null;
  const t = localTime(pick);
  return { clock: t.clock, date: longDate(t.date), message: clean(pick.message) };
}

export function makeFighter(raw: RawYear): Fighter {
  const { totals } = raw;
  const langs = new Map<string, number>();
  for (const r of raw.repos) if (r.language) langs.set(r.language, (langs.get(r.language) ?? 0) + r.count);
  const language = [...langs].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const active = raw.days.filter((d) => d.count > 0).length;
  const run = streak(raw.days).length;
  const words = wordCounts(raw.commits.filter((c) => !isMerge(c.message)))
    .filter((w) => w.count >= 2 && w.word.length <= 9 && quotable(w.word) && /^[a-z]+$/.test(w.word) && clean(w.word) === w.word)
    .slice(0, 8)
    .map((w) => w.word);
  return {
    login: raw.login,
    name: raw.name,
    year: raw.year,
    rank: RANKS.find(([min]) => totals.contributions >= min)![1],
    power: totals.contributions,
    language,
    ...(STYLES[language ?? ""] ?? UNKNOWN),
    stats: [
      { label: "Power", value: scale(totals.contributions, 5000), real: count(totals.contributions, "contribution") },
      { label: "Stamina", value: scale(run, 100), real: `${count(run, "day")} in a row` },
      { label: "Grit", value: scale(active, 300), real: count(active, "active day") },
      { label: "Range", value: scale(raw.repos.length, 40), real: raw.repos.length >= 50 ? "50+ projects" : count(raw.repos.length, "project") },
      { label: "Teamwork", value: scale(totals.prs + totals.reviews, 500), real: count(totals.prs + totals.reviews, "PR and review", "PRs and reviews") },
    ],
    words,
    streak: run,
    risen: risen(raw),
    started: raw.created.length,
    night: night(raw),
  };
}
