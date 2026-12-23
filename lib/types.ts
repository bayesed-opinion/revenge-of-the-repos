export type Commit = {
  sha: string;
  message: string;
  /** UTC instant */
  at: string;
  repo: string;
  url: string;
  /** Made on github.com, which often stamps UTC instead of the author's zone. */
  web?: boolean;
  /** Author's UTC offset in minutes. Absent when GitHub did not tell us. */
  offset?: number;
  /** True only when the offset came from this very commit, so its clock time can be quoted. */
  exact?: boolean;
};

export type RepoCount = { name: string; count: number; language: string | null };
export type CreatedRepo = { name: string; createdAt: string; pushedAt: string | null };
export type Day = { date: string; count: number };

export type RawYear = {
  login: string;
  name: string;
  year: number;
  /** When the data was read. */
  now: string;
  totals: { contributions: number; commits: number; prs: number; issues: number; reviews: number; hidden: number };
  days: Day[];
  repos: RepoCount[];
  created: CreatedRepo[];
  commits: Commit[];
};

export type Risen = { name: string; born: string; last: string; days: number };
export type Special = { name: string; kind: "serpent" | "storm" | "quake" };
export type Night = { clock: string; date: string; message: string };
export type Fighter = {
  login: string;
  name: string;
  year: number;
  rank: string;
  power: number;
  language: string | null;
  style: string;
  colors: [string, string];
  special: Special;
  stats: { label: string; value: number; real: string }[];
  /** Shouted on impact. Taken from the player's own commit messages. */
  words: string[];
  streak: number;
  /** Projects abandoned this year, which come back as bosses. */
  risen: Risen[];
  started: number;
  /** The latest, most desperate commit of the year. It becomes the final boss. */
  night: Night | null;
};
