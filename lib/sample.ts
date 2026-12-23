import type { Commit, Day, RawYear } from "./types.ts";

/** An invented person, so visitors can see a diary without using anyone's real one. */
export const SAMPLE = "~sample";

const REPOS = [
  { name: "mira-sample/tiny-bakery", language: "TypeScript", weight: 5 },
  { name: "mira-sample/recipe-parser", language: "Python", weight: 3 },
  { name: "mira-sample/portfolio-v4", language: "CSS", weight: 1 },
];
const PLAIN = [
  "fix header overlap", "add oven timer", "update readme", "fix login redirect", "add order history", "update readme",
  "fix typo in menu", "remove unused styles", "add tests for prices", "fix timer drift", "update dependencies", "refactor cart",
  "fix mobile layout", "add search to recipes", "update readme", "fix rounding in totals",
];
const SPECIAL: [string, string][] = [
  ["2026-01-04T10:12", "new year, new bakery site"],
  ["2026-03-14T02:47", "please work"],
  ["2026-05-20T23:31", "final fix"],
  ["2026-05-20T23:58", "actual final fix"],
  ["2026-08-09T16:05", "oops, forgot the flour"],
];

export function sampleYear(year = 2026): RawYear {
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const offset = 330;
  const commits: Commit[] = [];
  const days: Day[] = [];
  const add = (local: string, message: string, repo: string) =>
    commits.push({
      sha: `sample${commits.length}`,
      message, repo, offset, exact: true, url: "",
      at: new Date(Date.parse(`${local}:00Z`) - offset * 60_000).toISOString(),
    });

  for (let t = Date.UTC(year, 0, 1); t <= Date.UTC(year, 11, 20); t += 86_400_000) {
    const date = new Date(t).toISOString().slice(0, 10);
    const month = Number(date.slice(5, 7));
    const special = SPECIAL.filter(([at]) => at.startsWith(date));
    special.forEach(([at, message]) => add(at, message, REPOS[0].name));
    const busy = month === 5 || (month === 9 && Number(date.slice(8)) < 24) ? 0.97 : month === 7 ? 0.12 : 0.42;
    let n = 0;
    if (date > `${year}-01-04` && rand() < busy) {
      n = 1 + Math.floor(rand() * 4);
      for (let i = 0; i < n; i++) {
        const hour = 9 + Math.floor(rand() * 14);
        const pick = rand() * 9;
        const repo = pick < 5 ? REPOS[0] : pick < 8 ? REPOS[1] : REPOS[2];
        add(`${date}T${String(hour).padStart(2, "0")}:${String(Math.floor(rand() * 60)).padStart(2, "0")}`, PLAIN[Math.floor(rand() * PLAIN.length)], repo.name);
      }
    }
    days.push({ date, count: n + special.length });
  }
  commits.sort((a, b) => a.at.localeCompare(b.at));
  return {
    login: "mira-sample",
    name: "Mira Sample",
    year,
    now: `${year}-12-20T12:00:00Z`,
    totals: { contributions: commits.length, commits: commits.length, prs: 0, issues: 0, reviews: 0, hidden: 0 },
    days,
    repos: REPOS.map((r) => ({ name: r.name, language: r.language, count: commits.filter((c) => c.repo === r.name).length })),
    created: [
      { name: "tiny-bakery", createdAt: `${year}-01-04T05:00:00Z`, pushedAt: `${year}-12-19T05:00:00Z` },
      { name: "ai-toaster", createdAt: `${year}-02-11T05:00:00Z`, pushedAt: `${year}-02-13T05:00:00Z` },
      { name: "learn-rust", createdAt: `${year}-04-02T05:00:00Z`, pushedAt: `${year}-04-02T05:00:00Z` },
      { name: "portfolio-v4", createdAt: `${year}-06-08T05:00:00Z`, pushedAt: `${year}-06-19T05:00:00Z` },
    ],
    commits,
  };
}
