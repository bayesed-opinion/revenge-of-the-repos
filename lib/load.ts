import "server-only";
import { makeFighter } from "./fighter";
import { LoadError, readYear } from "./github";
import { SAMPLE, sampleYear } from "./sample";
import type { Fighter } from "./types";
import { recapYear } from "./year";

const TTL = 6 * 60 * 60_000;
const MAX = 500;
const cache = new Map<string, { at: number; fighter: Promise<Fighter> }>();

export const validLogin = (login: string) => /^[a-z\d](?:[a-z\d_]|-(?=[a-z\d_])){0,38}$/i.test(login);

/** One GitHub read per person per instance, shared by concurrent visitors. */
export function loadFighter(login: string): Promise<Fighter> {
  const year = recapYear();
  if (login === SAMPLE) return Promise.resolve(makeFighter(sampleYear(year)));
  if (!validLogin(login)) return Promise.reject(new LoadError("not_found", "That isn't a GitHub username."));
  const token = process.env.GITHUB_TOKEN;
  if (!token) return Promise.reject(new LoadError("setup", "GITHUB_TOKEN is not set."));

  const key = `${year}:${login.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.fighter;
  const fighter = readYear(login, year, token).then(makeFighter);
  cache.set(key, { at: Date.now(), fighter });
  if (cache.size > MAX) cache.delete(cache.keys().next().value!);
  fighter.catch(() => cache.delete(key));
  return fighter;
}
