import type { GameEntry } from './types';

/**
 * Browser-playable games, hosted on GitHub Pages, shown in the retro OS
 * (Terminal `~/Games`, Finder, and the Safari start page) and launched inside
 * the in-OS Safari window.
 *
 * HOW TO ADD A GAME (owner):
 *   1. Publish the game to GitHub Pages (any repo under the LilMnstR-XAK3P
 *      account works; GitHub Pages allows iframe embedding by default).
 *   2. Add an entry below with a live `url` and `status: 'live'`.
 *   3. That's it — it appears in the Terminal, Finder, and Safari automatically.
 *
 * Until then, keep a `status: 'coming-soon'` placeholder (url: '') so the Games
 * folder isn't empty. Only entries with `public: true` are shown.
 */
export const games: GameEntry[] = [
  {
    id: 'coming-soon',
    title: 'More games coming soon',
    description:
      "Lily is building browser games to practice cybersecurity and problem-solving. Check back — they'll appear here and be playable right inside this desktop.",
    url: '',
    status: 'coming-soon',
    tags: ['placeholder'],
    public: true,
  },
];
