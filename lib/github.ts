import { lateNights } from "./facts.ts";
import type { Commit, CreatedRepo, RawYear, RepoCount } from "./types.ts";

export class LoadError extends Error {
  code: "not_found" | "busy" | "setup" | "upstream";
  constructor(code: LoadError["code"], message: string) {
    super(message);
    this.code = code;
  }
}

const REPOS_READ = 13;
const PAGES_FOR_TOP_REPO = 3;
const CLOCK_SAMPLES = 5;
/** Giant repos such as linux can take GitHub longer than a reader will wait. */
const HISTORY_TIMEOUT = 6_000;

async function graphql<T>(token: string, query: string, variables: Record<string, unknown>, timeout = 12_000): Promise<T> {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "user-agent": "revenge-of-the-repos" },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(timeout),
    cache: "no-store",
  });
  if (res.status === 401) throw new LoadError("setup", "GitHub rejected the site's token.");
  if (res.status === 403 || res.status === 429) throw new LoadError("busy", "GitHub is rate limiting us.");
  if (!res.ok) throw new LoadError("upstream", `GitHub answered ${res.status}.`);
  const json = await res.json();
  const errors: { type?: string }[] = json.errors ?? [];
  if (errors.some((e) => e.type === "RATE_LIMITED" || e.type === "RATE_LIMIT")) throw new LoadError("busy", "GitHub is rate limiting us.");
  // Partial data is still useful: one unreadable repo must not sink the diary.
  if (!json.data) throw new LoadError("upstream", "GitHub returned no data.");
  return json.data;
}

const SUMMARY = `query($login:String!,$from:DateTime!,$to:DateTime!){
  user(login:$login){
    id login name
    contributionsCollection(from:$from,to:$to){
      totalCommitContributions totalPullRequestContributions totalIssueContributions
      totalPullRequestReviewContributions restrictedContributionsCount
      contributionCalendar{ totalContributions weeks{ contributionDays{ date contributionCount } } }
      commitContributionsByRepository(maxRepositories:50){
        contributions{ totalCount }
        repository{ nameWithOwner isPrivate primaryLanguage{ name } }
      }
      repositoryContributions(first:100){
        nodes{ repository{ name isPrivate isFork createdAt pushedAt } }
      }
    }
  }
}`;

type Summary = {
  user: null | {
    id: string;
    login: string;
    name: string | null;
    contributionsCollection: {
      totalCommitContributions: number;
      totalPullRequestContributions: number;
      totalIssueContributions: number;
      totalPullRequestReviewContributions: number;
      restrictedContributionsCount: number;
      contributionCalendar: { totalContributions: number; weeks: { contributionDays: { date: string; contributionCount: number }[] }[] };
      commitContributionsByRepository: {
        contributions: { totalCount: number };
        repository: { nameWithOwner: string; isPrivate: boolean; primaryLanguage: { name: string } | null };
      }[];
      repositoryContributions: {
        nodes: ({ repository: { name: string; isPrivate: boolean; isFork: boolean; createdAt: string; pushedAt: string | null } } | null)[];
      };
    };
  };
};

const HISTORY = `defaultBranchRef{ target{ ... on Commit{
  history(first:100, since:$from, until:$to, author:{id:$id}, after:AFTER){
    pageInfo{ hasNextPage endCursor }
    nodes{ oid messageHeadline authoredDate committedViaWeb url parents{ totalCount } }
  } } } }`;

type History = {
  isPrivate: boolean;
  defaultBranchRef: null | {
    target: null | {
      history?: {
        pageInfo: { hasNextPage: boolean; endCursor: string | null };
        nodes: { oid: string; messageHeadline: string; authoredDate: string; committedViaWeb: boolean; url: string; parents: { totalCount: number } }[];
      };
    };
  };
} | null;

type Range = { id: string; from: string; to: string };

const toCommits = (repo: string, h: History): Commit[] =>
  h?.isPrivate
    ? []
    : (h?.defaultBranchRef?.target?.history?.nodes ?? [])
        .filter((n) => n.parents.totalCount < 2)
        .map((n) => ({ sha: n.oid, message: n.messageHeadline, at: n.authoredDate, repo, url: n.url, web: n.committedViaWeb }));

async function readTopRepo(token: string, repo: string, range: Range) {
  const [owner, name] = repo.split("/");
  const out: Commit[] = [];
  let after: string | null = null;
  for (let page = 0; page < PAGES_FOR_TOP_REPO; page++) {
    const data: { repository: History } = await graphql(
      token,
      `query($id:ID!,$from:GitTimestamp!,$to:GitTimestamp!,$owner:String!,$name:String!,$after:String){
        repository(owner:$owner,name:$name){ isPrivate ${HISTORY.replace("AFTER", "$after")} } }`,
      { ...range, owner, name, after },
      HISTORY_TIMEOUT,
    );
    out.push(...toCommits(repo, data.repository));
    const info = data.repository?.defaultBranchRef?.target?.history?.pageInfo;
    if (!info?.hasNextPage) break;
    after = info.endCursor;
  }
  return out;
}

async function readRepos(token: string, repos: string[], range: Range) {
  if (!repos.length) return [];
  const vars: Record<string, unknown> = { ...range };
  const params: string[] = [];
  const fields = repos.map((repo, i) => {
    [vars[`o${i}`], vars[`n${i}`]] = repo.split("/");
    params.push(`$o${i}:String!,$n${i}:String!`);
    return `r${i}: repository(owner:$o${i},name:$n${i}){ isPrivate ${HISTORY.replace("AFTER", "null")} }`;
  });
  const data = await graphql<Record<string, History>>(
    token,
    `query($id:ID!,$from:GitTimestamp!,$to:GitTimestamp!,${params.join(",")}){ ${fields.join("\n")} }`,
    vars,
    HISTORY_TIMEOUT,
  );
  return repos.flatMap((repo, i) => toCommits(repo, data[`r${i}`]));
}

/** Reads the author's UTC offset from the header of a git patch. */
export const offsetOf = (patch: string) => {
  const m = patch.split(/\r?\n\r?\n/)[0].match(/^Date: .* ([+-])(\d\d)(\d\d)\s*$/m);
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : null;
};

/**
 * The JSON APIs convert commit times to UTC. The patch format keeps what the author's own
 * clock said. (Commit search does too, but GitHub blocks it after a dozen quick diaries.)
 */
async function readOffset(token: string, c: Commit): Promise<number | null> {
  const res = await fetch(`https://api.github.com/repos/${c.repo}/commits/${c.sha}`, {
    headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github.patch", "user-agent": "revenge-of-the-repos" },
    signal: AbortSignal.timeout(5_000),
    cache: "no-store",
  });
  if (!res.ok || !res.body) return null;
  // Only the first few lines matter, and a patch can be megabytes.
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let head = "";
  while (head.length < 8_000 && !/^Date: .*\n/m.test(head)) {
    const { done, value } = await reader.read();
    if (done) break;
    head += decoder.decode(value, { stream: true });
  }
  reader.cancel().catch(() => {});
  return offsetOf(head);
}

async function learnOffsets(token: string, commits: Commit[], offsets: Map<string, number>) {
  const found = await Promise.all(commits.map((c) => readOffset(token, c).catch(() => null)));
  found.forEach((offset, i) => offset !== null && offsets.set(commits[i].sha, offset));
}

/** Evenly spread through the year, so moves and clock changes are noticed. */
export const spread = <T,>(list: T[], n: number): T[] =>
  list.length <= n ? list : Array.from({ length: n }, (_, i) => list[Math.round((i * (list.length - 1)) / (n - 1))]);

/** Gives each commit an offset: its own when known, otherwise the nearest known one in time. */
export function applyOffsets(commits: Commit[], offsets: Map<string, number>): Commit[] {
  let known = commits.filter((c) => offsets.has(c.sha)).map((c) => ({ t: Date.parse(c.at), offset: offsets.get(c.sha)! }));
  // Commits made by GitHub or a CI box are stamped UTC. If the author has a real zone, trust that.
  const zoned = known.some((k) => k.offset !== 0);
  if (zoned) known = known.filter((k) => k.offset !== 0);
  // All-UTC tells us nothing: it may be London or it may be a server.
  if (!zoned) return commits;
  return commits.map((c) => {
    const own = offsets.get(c.sha);
    if (own) return { ...c, offset: own, exact: true };
    const t = Date.parse(c.at);
    const near = known.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
    return { ...c, offset: near.offset, exact: false };
  });
}

export async function readYear(login: string, year: number, token: string): Promise<RawYear> {
  const from = `${year}-01-01T00:00:00Z`;
  const to = `${year}-12-31T23:59:59Z`;
  const { user } = await graphql<Summary>(token, SUMMARY, { login, from, to });
  if (!user) throw new LoadError("not_found", "No GitHub user has that name.");

  const c = user.contributionsCollection;
  const repos: RepoCount[] = c.commitContributionsByRepository
    .filter((r) => !r.repository.isPrivate)
    .map((r) => ({ name: r.repository.nameWithOwner, count: r.contributions.totalCount, language: r.repository.primaryLanguage?.name ?? null }))
    .sort((a, b) => b.count - a.count);

  const range = { id: user.id, from, to };
  const names = repos.slice(0, REPOS_READ).map((r) => r.name);
  const groups = [names.slice(1, 5), names.slice(5, 9), names.slice(9)];
  const results = await Promise.allSettled([
    names[0] ? readTopRepo(token, names[0], range) : [],
    ...groups.map((g) => readRepos(token, g, range)),
  ]);
  const failed = results.filter((r) => r.status === "rejected");
  if (names.length && failed.length === results.length) throw failed[0].reason;

  const seen = new Set<string>();
  const commits = results
    .flatMap((r) => (r.status === "fulfilled" ? r.value : []))
    .filter((x) => !seen.has(x.sha) && seen.add(x.sha))
    .sort((a, b) => a.at.localeCompare(b.at));

  // Learn the author's time zone from a sample, then confirm the real clock time of the
  // late nights most worth quoting.
  const offsets = new Map<string, number>();
  const own = commits.filter((c) => !c.web);
  await learnOffsets(token, spread(own.length ? own : commits, CLOCK_SAMPLES), offsets);
  await learnOffsets(token, lateNights(applyOffsets(commits, offsets)).filter((c) => !c.exact).slice(0, 2), offsets);

  const created: CreatedRepo[] = c.repositoryContributions.nodes.flatMap((n) =>
    n && !n.repository.isPrivate && !n.repository.isFork
      ? [{ name: n.repository.name, createdAt: n.repository.createdAt, pushedAt: n.repository.pushedAt }]
      : [],
  );

  return {
    login: user.login,
    name: user.name?.trim() || user.login,
    year,
    now: new Date().toISOString(),
    totals: {
      contributions: c.contributionCalendar.totalContributions,
      commits: c.totalCommitContributions,
      prs: c.totalPullRequestContributions,
      issues: c.totalIssueContributions,
      reviews: c.totalPullRequestReviewContributions,
      hidden: c.restrictedContributionsCount,
    },
    days: c.contributionCalendar.weeks
      .flatMap((w) => w.contributionDays)
      .map((d) => ({ date: d.date, count: d.contributionCount })),
    repos,
    created,
    commits: applyOffsets(commits, offsets),
  };
}
