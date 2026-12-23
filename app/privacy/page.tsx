import type { Metadata } from "next";
import Link from "next/link";
import { NAME } from "@/lib/site";

export const metadata: Metadata = { title: `Privacy, ${NAME}` };

export default function Privacy() {
  return (
    <main className="paper">
      <h1>Privacy</h1>
      <h2>What we read</h2>
      <p>There is no sign-in. When someone enters a GitHub username, we read that account&apos;s public GitHub activity for the year: contribution counts, public repositories, and public commit messages. Anyone can see this on GitHub already. The finished fighter is kept in temporary caches so the next visit is fast, and the site has no database.</p>
      <h2>What we don&apos;t do</h2>
      <p>No advertising and no tracking cookies. Messages that look like they contain passwords, keys or email addresses are never shown.</p>
      <p>This is an independent project, not affiliated with or endorsed by GitHub.</p>
      <p><Link href="/">Back to the fight</Link></p>
    </main>
  );
}
