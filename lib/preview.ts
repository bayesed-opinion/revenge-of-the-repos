import type { Metadata } from "next";
import { NAME, PITCH } from "./site";

/** Titles and link previews for one page. */
export function preview(title: string, login: string, query = "", index = false): Metadata {
  const images = [{ url: `/api/card/${encodeURIComponent(login)}${query}`, width: 1200, height: 630, alt: title }];
  return { title, description: PITCH, robots: { index }, openGraph: { title, description: PITCH, siteName: NAME, images }, twitter: { card: "summary_large_image", title, description: PITCH, images } };
}
