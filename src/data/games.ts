import type { GameEntry } from './types';

/**
 * Browser-playable games, hosted on GitHub Pages, shown in the retro OS
 * (desktop Games icon → Game Center, Terminal `~/Games`, Finder, and the Safari
 * start page). The Game Center plays them full screen; newest goes first.
 *
 * HOW TO ADD A GAME (owner):
 *   1. Publish the game to GitHub Pages (any repo under the LilMnstR-XAK3P
 *      account works; GitHub Pages allows iframe embedding by default).
 *   2. Add an entry below with a live `url` and `status: 'live'`.
 *   3. That's it — it appears in the Game Center, Terminal, Finder, and Safari
 *      automatically. Optional: madeBy, controls, needsKeyboard, color, glyph.
 *
 * Until then, keep a `status: 'coming-soon'` placeholder (url: '') so the Games
 * folder isn't empty. Only entries with `public: true` are shown.
 */
export const games: GameEntry[] = [
  {
    id: 'bellis-quest',
    title: "Belli's Quest",
    description:
      'Help Belli cross nine sky courses, collect silver bells and defeat Demon Bell. Ring the Platinum Bell at the end of each level to move on.',
    url: 'https://lilmnstr-xak3p.github.io/bellis-quest/',
    status: 'live',
    tags: ['platformer', 'family'],
    public: true,
    madeBy: 'Coolby',
    controls: 'Keyboard or touch · Assist, Normal & Hard modes',
    color: '#90def9',
    glyph: '🔔',
    cover: 'images/games/bellis-quest.webp',
  },
  {
    id: 'shellwood',
    title: 'Shellwood: Linux Village',
    description:
      'A 3D village where you learn Linux by playing: explore, take on quests and solve them at the terminal. Lily came up with the idea and built the game logic; Coolby designed the look, the characters and the layout of the town.',
    url: 'https://shellwood.fyi/',
    status: 'live',
    tags: ['linux', '3d'],
    public: true,
    madeBy: 'Lily & Coolby',
    controls: 'Keyboard · 3D (WebGL)',
    needsKeyboard: true,
    color: '#9ddcda',
    glyph: '$_',
    cover: 'images/games/shellwood.webp',
    coverFocus: 'center 35%',
  },
  {
    id: 'operation-forbidden-bricks',
    title: 'Operation: The Forbidden Bricks',
    description:
      'A holiday-themed digital forensics game Lily made for her CSEC 110 students to play at the class holiday party.',
    url: 'https://lilmnstr-xak3p.github.io/Operation-Forbidden-Bricks/',
    status: 'live',
    tags: ['forensics', 'holiday'],
    public: true,
    color: '#234c39',
    glyph: '🔍',
    cover: 'images/games/forbidden-bricks.webp',
    coverFit: 'contain',
  },
];
