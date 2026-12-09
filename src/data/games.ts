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
    id: 'operation-forbidden-bricks',
    title: 'Operation: The Forbidden Bricks',
    description:
      'A holiday-themed digital forensics game Lily made for her CSEC 110 students to play at the class holiday party.',
    url: 'https://lilmnstr-xak3p.github.io/Operation-Forbidden-Bricks/',
    status: 'live',
    tags: ['forensics', 'holiday'],
    public: true,
  },
];
