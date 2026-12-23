import { LoadError } from "./github";

const STATUS = { not_found: 404, busy: 503, setup: 500, upstream: 502 } as const;
export type Code = keyof typeof STATUS;

export function failure(error: unknown) {
  const code: Code = error instanceof LoadError ? error.code : "upstream";
  if (code !== "not_found") console.error("fighter failed:", code, error instanceof Error ? error.message : "");
  return Response.json({ code }, { status: STATUS[code], headers: { "cache-control": code === "not_found" ? "public, s-maxage=300" : "no-store" } });
}
