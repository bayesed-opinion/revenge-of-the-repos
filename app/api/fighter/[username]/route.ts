import { loadFighter } from "@/lib/load";
import { failure } from "@/lib/reply";

/** Public data, read with the site's own token, so everyone can share one cached answer. */
export async function GET(_: Request, { params }: { params: Promise<{ username: string }> }) {
  try {
    const fighter = await loadFighter(decodeURIComponent((await params).username));
    return Response.json(fighter, { headers: { "cache-control": "public, max-age=300, s-maxage=21600, stale-while-revalidate=86400" } });
  } catch (error) {
    return failure(error);
  }
}
