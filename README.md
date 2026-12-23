# WAXLE

A daily word game on a honeycomb. Spell words on a 19-tile hex board while a flood of letters pours in from the top. Clear space fast enough and you survive another wave. When a letter has nowhere to land, the run is over.

Play at https://waxle.netlify.app

## How to play

- **Build words.** Tap or swipe across tiles in order, each touching the last (or just type), to spell a word of 3+ letters. Each picked tile keys into the next, so the seam between them bends into an arrow along the word. Every tile shows its Scrabble value; a word scores its letter total ×2 at 5–6 letters and ×3 at 7+.
- **Gold tiles** arrive in some waves and double any word that uses them (two make it ×4).
- **The flood.** Submitting a word or passing ends your turn. The tiles under **NEXT** then drop in and sink as deep as they can. Waves start at 3 tiles and grow by one every 4 waves. If the next wave won't fit, NEXT turns red and warns you.
- **Spin.** Tap one tile, then drag around it (or scroll, or use ←/→ and Enter) to rotate its neighbours. The first spin each turn is free; each extra spin adds one tile to that turn's wave only.
- **Out-spell the flood.** A word at least as long as the NEXT row shrinks that wave by one.
- **Daily vs practice.** The daily gives everyone the same tiles and 3 turn undos (spin undos are free). After the run you can share an emoji summary and post your score to the leaderboard. Practice is a random board with unlimited undos and hints.
- **Medals.** Each daily has its own bronze, silver and gold score. They come from what simulated players score on the same tiles, so an unlucky board asks for less.
- **Words you missed.** After a run, the results show the three turns where the board held much more than the word you played.
- **Midnight.** A daily you have started stays open under its own date until the end of the next day. Older than that, it counts as it stands.
- **Past days.** Stats lists the dailies you missed in the last two weeks. They play under daily rules and count for no stats, medals or leaderboard.

Keyboard: type letters to pick a path that spells them, Enter submits, Backspace drops the last letter, Esc clears, Ctrl/⌘+Z undoes. Sound can be muted from the speaker icon.

## Development

```bash
npm install
npm run dev        # Vite dev server on :5173
npm run build      # typecheck + production build
npm run lint
npm run test:unit       # rules, solver and a pinned daily (node's test runner)
npm run test:functions  # leaderboard functions against a fake blob store
npm run test:e2e        # Playwright (needs the dev server running)
npm run sim             # bots play many dailies: scores, waves, medal rates
```

Leaderboard functions live in `netlify/functions` and run under `netlify dev`. See `docs/claude.md` for how the blob stores work.

### Layout

- `src/pages/OrbitGame.tsx`: the game screen (input, spin dial, animation, persistence)
- `src/lib/orbit.ts`: pure game logic and tuning (board, flood placement, scoring, seeded per-wave tile streams, stats, sharing)
- `src/lib/orbitPath.ts`: path search for typed words
- `src/lib/orbitSolver.ts`: finds every word on a board, plays bots, sets the medal scores
- `src/workers/`: runs the solver off the main thread (medals, missed words, hints)
- `src/lib/sfx.ts`: synthesized WebAudio sound effects
- `src/components/orbit/`: lesson, help and results dialogs, medals, stats storage
- `public/dictionary.txt`: word list, built by `npm run build:dictionary`

The classic game (`WaxleGame.tsx`, `DailyChallenge.tsx` and the zustand store) is still in the source tree but no longer routed.
