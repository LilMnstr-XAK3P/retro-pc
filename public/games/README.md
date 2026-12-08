# Games (easter eggs)

Static game builds dropped here are served as-is at `/<base>/games/...` and
loaded **inside the retro Safari window** via a same-origin iframe. No server,
no build step for this folder — whatever you copy in just gets published.

## "Deadline" — the Help → Keyboard shortcuts easter egg

Trigger: **Help → Keyboard shortcuts** → "Do you want to proceed?" → **Yes**.
(No → "Sorry, I guess you missed the deadline.") Wired in
`src/retro/modals.tsx` (the `EASTER_EGG_GAME` constant + the `shortcuts` /
`deadline` modal blocks).

### To go live once the Antigravity build is ready

1. In Antigravity, export the game as a **self-contained static web build**:
   an `index.html` plus its JS/CSS/assets. Paths inside it **must be relative**
   (`./assets/...`, `src="game.js"`) — not absolute (`/assets/...`), or they
   break under the site's base path.
2. Copy that whole build into a folder here, e.g.:
   ```
   public/games/deadline/
     index.html
     assets/...
   ```
3. In `src/retro/modals.tsx`, change the `EASTER_EGG_GAME` constant to:
   ```ts
   const EASTER_EGG_GAME: SafariTarget = {
     title: 'Deadline — the game',
     route: '/games/deadline/',
     status: 'live',
   };
   ```
   (remove the `status: 'coming-soon'` line).
4. Run the usual checks and preview, then commit + push to deploy.

That's the only code change — the game then loads in the Safari window instead
of the "under construction" placeholder.

### Notes
- `route:` (not `url:`) is correct for anything in this repo — it's served
  same-origin under the site's base path, so the iframe loads without hitting
  the Safari allowlist.
- Keep each game self-contained in its own folder. No external CDNs if you want
  it fully static/offline-friendly.
- The game can't reach a server or secrets — it's static files only.
