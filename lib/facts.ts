import type { Commit, Day } from "./types.ts";
import { isMerge, mood, quotable } from "./text.ts";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** Dates are plain "YYYY-MM-DD" and never pass through the server's time zone. */
export const longDate = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;

export function localTime(c: Commit) {
  const d = new Date(Date.parse(c.at) + (c.offset ?? 0) * 60_000);
  const h = d.getUTCHours();
  return {
    date: d.toISOString().slice(0, 10),
    hour: h,
    minutes: h * 60 + d.getUTCMinutes(),
    clock: `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`,
  };
}

export function streak(days: Day[]) {
  let best = { length: 0, from: "", to: "" };
  let run = 0;
  days.forEach((d, i) => {
    run = d.count > 0 ? run + 1 : 0;
    if (run > best.length) best = { length: run, from: days[i - run + 1].date, to: d.date };
  });
  return best;
}

/** Minutes past 10 PM, up to 5 AM. Null in ordinary hours. */
const lateness = (c: Commit) => {
  const late = (localTime(c).minutes + 120) % 1440;
  return c.offset !== undefined && late < 420 ? late : null;
};

/** Late-night messages, most quotable first. */
export function lateNights(commits: Commit[]): Commit[] {
  const rank = (c: Commit) => (mood(c.message)?.score ?? 0) * 60 + lateness(c)!;
  return commits.filter((c) => lateness(c) !== null && !isMerge(c.message) && quotable(c.message)).sort((a, b) => rank(b) - rank(a));
}
