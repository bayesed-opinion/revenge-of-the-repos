# Revenge of the Repos

Your GitHub year as a fighting game. Every project you abandoned comes back to fight it.

## Run it

1. Copy `.env.example` to `.env.local` and add a GitHub token.
2. `npm install`, then `npm run dev`, then open http://localhost:3000

"Play without an account" works without a token. `npm test` runs the tests, which include bots playing whole fights.

**Use a classic token with no scopes ticked.** The site only needs public data. A token with
`repo` access would count its owner's private work in their own stats for every visitor.

## How it plays

Strike left or right (arrow keys, A/D, or tap that side). Hit an enemy while it shows `!` to counter.
Space, or a tap on the meter, unleashes the special move once it is full.

- `/` turns a year into a fighter, then sends its abandoned projects and its latest late-night commit after it.
- `/vs/<username>` is a challenge link: the visitor's year against that person's. The opponent is played by the computer.
- `/u/<username>` opens with a name filled in.

A project counts as abandoned when it was started this year, got no pushes after its first two weeks, and has been quiet for over a month.

## Where things are

- `lib/github.ts` reads a year of activity. `lib/fighter.ts` turns it into a fighter: rank, stats, style, special move and bosses.
- `lib/game/fight.ts` is the game: rules, timing and drawing. `rig.ts` holds the characters, `card.ts` the collectible card and the image people save.
- `lib/game/audio.ts` synthesises all music and sound. There are no image or audio files to license.
- `app/api/card` draws link previews, using `lib/svg.ts` to reuse the game's characters.
- `components/game.tsx` holds the screens.

## Privacy

There are no accounts and no database. The site reads public GitHub data for the username entered and keeps the
result in temporary caches. Messages that look like they contain secrets or email addresses are never shown.

## Deploy (Vercel)

Set `GITHUB_TOKEN`, and `SITE_URL` to the public address.

In December it uses the current year; from January, the one just ended.
