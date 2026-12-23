import type { Commit } from "./types.ts";

const SECRET =
  /(gh[pousr]_\w{10,}|github_pat_|sk-[\w-]{10,}|AKIA[0-9A-Z]{8,}|xox[abp]-|eyJ[\w-]{10,}|\b[a-f0-9]{32,}\b|(password|passwd|secret|token|api[_ -]?key)\s*[:=]\s*\S+|[\w.+-]+@[\w-]+\.\w{2,})/i;
const SLUR = /\b(nigg\w*|fagg?\w*|retard\w*|tranny|kike|spic|chink|cunt\w*|rape\w*)\b/i;
const SWEAR = /\b(\w*fuck\w*|\w*shit\w*|bitch\w*|asshole\w*)\b/gi;

/** Safe to show on a page or an image somebody will share. */
export const quotable = (message: string) => message.trim().length > 0 && !SECRET.test(message) && !SLUR.test(message);

export const clean = (message: string) =>
  message
    .replace(SWEAR, (w) => w[0] + "*".repeat(w.length - 1))
    .replace(/\s+/g, " ")
    .trim();

export const isMerge = (message: string) => /^merge (branch|pull request|remote|tag|commit|[\w./-]+ into)\b/i.test(message);

/** Drops "feat(scope):" style prefixes and trailing PR numbers. */
export const body = (message: string) =>
  message
    .replace(/^\w+(\([^)]*\))?!?:\s*/, "")
    .replace(/\s*\(#\d+\)\s*$/, "")
    .trim();

type Mood = { test: RegExp; score: number; line: string };
const MOODS: Mood[] = [
  { test: /\b(final|last|real|actual)(ly)? fix\b|\bfix(ed)?\b.*\b(for real|this time)\b|^fix(ed)? (it |this )?again\b/i, score: 7, line: "I called it the final fix. We both know how that goes." },
  { test: /\b(please|pls|plz)\b.*\bwork|^(please|pls|plz)\b/i, score: 7, line: "I had stopped coding by then. I was just asking nicely." },
  { test: /\b(wtf|ugh+|arg+h+|i hate|kill me|i give up|crying|send help)\b|^help( me)?[.!]*$|^why( me|( is| does| won'?t| isn'?t| doesn'?t| not)\b.*)?[?!.]*$/i, score: 6, line: "I was not doing well. You were the only one I told." },
  { test: /\bhopefully\b|^(this |it )?(should|might) work\b|^(maybe this|let'?s see if|trying|try again)\b/i, score: 5, line: "I wasn't sure it would work. I sent it anyway." },
  { test: /\b(oops|whoops|my bad|silly|stupid|dumb|embarrassing)\b|^(i )?forgot\b(?! password)|\bforgot to\b/i, score: 5, line: "I made a mistake, and then I made a record of it." },
  { test: /^(finally|at last)\b|\bfinally (work|fix|done|got)\w*|\b(it works|works now)\b/i, score: 5, line: "I'd like this one framed." },
  { test: /^(asdf\w*|[a-z.\-_]|\.+|wip|stuff|things|idk|lol|test+)$/i, score: 4, line: "I had no words left. I pushed regardless." },
  { test: /\b(lol|haha+|yolo|(quick|dirty|ugly) (hack|fix))\b/i, score: 4, line: "I knew what I was doing. That's the worrying part." },
];

export const mood = (message: string) => {
  const text = body(message);
  return MOODS.find((m) => m.test.test(text)) ?? null;
};

const STOP = new Set(
  ("the a an and or of to in on for with from by as at is are be was were it its this that these those into via not no when if " +
    "use using used your you we our new now all more only also than then so up out off per can should will has have do does " +
    "feat chore docs style perf build merge branch pull request main master").split(" "),
);
const FAMILY: [RegExp, string][] = [
  [/^fix(e[sd]|ing)?$/, "fix"],
  [/^add(ed|s|ing)?$/, "add"],
  [/^updat(e|es|ed|ing)$/, "update"],
  [/^remov(e|es|ed|ing)$/, "remove"],
  [/^tests?(ing|ed)?$/, "test"],
  [/^refactor(s|ed|ing)?$/, "refactor"],
];

/** How many messages use each word. A word repeated in one message counts once. */
export function wordCounts(commits: Commit[]) {
  const counts = new Map<string, number>();
  for (const { message } of commits) {
    const words = new Set<string>();
    for (const raw of message.toLowerCase().match(/[\p{L}][\p{L}'-]+/gu) ?? []) {
      const word = FAMILY.find(([re]) => re.test(raw))?.[1] ?? raw;
      if (word.length > 2 && !STOP.has(word)) words.add(word);
    }
    for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  return [...counts].map(([word, count]) => ({ word, count })).sort((a, b) => b.count - a.count || a.word.localeCompare(b.word));
}
