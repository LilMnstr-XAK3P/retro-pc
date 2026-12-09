# Games (easter eggs)

Static game builds dropped here are served as-is at `/<base>/games/...` and can
be loaded **inside the retro Safari window** via a same-origin iframe. No
server, no build step for this folder — whatever you copy in just gets published.

## "LilMnstR vs DeadLine" — the Help → Keyboard shortcuts easter egg

Trigger: **Help → Keyboard shortcuts** → "Do you want to proceed?" → **Yes**.
(No → "Sorry, I guess you missed the deadline.")

The game lives in its own repo, `LilMnstR-XAK3P/LilMnstR-vs-DeadLine`, and is
published on GitHub Pages at
https://lilmnstr-xak3p.github.io/LilMnstR-vs-DeadLine/ — the easter egg opens
that URL in the Safari window. It's wired in `src/retro/modals.tsx` (the
`EASTER_EGG_GAME` constant). To point it somewhere else, change its `url`.

It is intentionally **not** listed in `src/data/games.ts`, so it stays hidden
from Finder, Terminal, and the Safari bookmarks.

## Hosting a game inside this site instead

1. Export the game as a **self-contained static web build** with **relative**
   paths (`./assets/...`, not `/assets/...`).
2. Copy it into its own folder here, e.g. `public/games/<name>/`.
3. Point at it with `route: '/games/<name>/'` (not `url:`) — it's served
   same-origin, so it loads without the Safari allowlist.

Games are static files only: they can't reach a server or secrets.
