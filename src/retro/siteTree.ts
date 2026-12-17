/**
 * The single site-map / virtual-filesystem model shared by three surfaces:
 *   - Finder (the Computer icon) — a macOS column-view of this tree.
 *   - Terminal — the tree is walked to seed the emulator's `~` filesystem.
 *   - Safari — every node with a `url`/`route` forms the browser's allowlist +
 *     start-page bookmarks.
 *
 * Layout mirrors a Mac home folder (~):
 *   ~/Applications   → every public GitHub repo (opens a GitHub-style repo
 *                      page inside Safari — the code, not the running app)
 *   ~/Games          → your games (open inside Safari)
 *   ~/Documents      → CV, contact card, certificates (open desktop windows)
 *   ~/Sites/lilmnstr.com → the full portfolio; its children are the section
 *                          "pages", each of which opens its desktop window.
 *
 * Opening a node resolves to one action (see `nodeAction`):
 *   - a section/doc → open that desktop WINDOW (windows are real URLs)
 *   - an app/game/portfolio → open it INSIDE the Safari window
 *   - a repo → open its GitHub-style repo page inside Safari
 *
 * Runnable web apps are NOT in this tree: they live in the desktop Apps window
 * (src/retro/Apps.tsx), fed by projects with a `demoUrl`.
 */
import type { WinKey } from './windows.config';
import { projects } from '../data/projects';
import { games } from '../data/games';
import { repos } from '../data/repos';
import { profile } from '../data/profile';

export type NodeKind = 'folder' | 'section' | 'doc' | 'app' | 'game' | 'portfolio' | 'repo';

export interface TreeNode {
  /** Filesystem + display name (what `ls` and Finder show). */
  name: string;
  kind: NodeKind;
  description?: string;
  /** Child nodes for folders / the portfolio site. */
  children?: TreeNode[];
  /** Section/doc nodes open this desktop window. */
  winKey?: WinKey;
  /** App/game/portfolio nodes open this URL inside Safari. */
  url?: string;
  /** Internal app route to open inside Safari (e.g. the classic portfolio). */
  route?: string;
  /** Repo nodes: the GitHub repository name to show inside Safari. */
  repo?: string;
  /** Plain-text body, shown by `cat` in the Terminal and the Finder preview. */
  text?: string;
  status?: 'live' | 'coming-soon';
}

/** What happens when a node is opened, resolved once for all three surfaces. */
export type OpenAction =
  | { kind: 'window'; winKey: WinKey; title: string }
  | {
      kind: 'safari';
      title: string;
      url?: string;
      route?: string;
      repo?: string;
      status?: 'live' | 'coming-soon';
    }
  | { kind: 'info'; title: string; text: string }
  | { kind: 'folder' };

/** The live portfolio shown as "the full website" inside Safari. */
export const PORTFOLIO_ROUTE = '/classic';

/** Runnable web apps (projects with a live demoUrl) — Safari bookmarks only. */
const appNodes: TreeNode[] = projects
  .filter((p) => p.public && p.demoUrl)
  .map((p) => ({
    name: p.title,
    kind: 'app' as const,
    description: p.description,
    url: p.demoUrl,
    status: 'live' as const,
  }));

/** Every public GitHub repo — the Finder's ~/Applications folder. */
/** A→Z, case-insensitive (how Finder sorts by name). */
const byName = (a: TreeNode, b: TreeNode) =>
  a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });

const repoNodes: TreeNode[] = repos
  .map((r) => ({
    name: r.name,
    kind: 'repo' as const,
    description: r.description || `GitHub repository${r.language ? ` · ${r.language}` : ''}`,
    repo: r.name,
    status: 'live' as const,
  }))
  .sort(byName);

const gameNodes: TreeNode[] = games
  .filter((g) => g.public)
  .map((g) => ({
    name: g.title,
    kind: 'game' as const,
    description: g.description,
    url: g.url || '',
    status: g.status,
  }))
  .sort(byName);

/** Content sections, in the order they appear under Sites/lilmnstr.com. */
const sectionPages: Array<{ name: string; winKey: WinKey; description: string }> = [
  { name: 'About', winKey: 'about', description: 'Who Lily is.' },
  { name: 'Teaching', winKey: 'work', description: 'Courses built & redesigned at CSN.' },
  {
    name: 'AI Leadership',
    winKey: 'ai',
    description: 'AI in curriculum, faculty dev, and policy.',
  },
  { name: 'Research', winKey: 'research', description: 'Women in CTF study & doctoral work.' },
  {
    name: 'Contributions',
    winKey: 'contribution',
    description: 'National and local contributions.',
  },
  { name: 'Student Success', winKey: 'students', description: 'CTF squad & competition results.' },
  {
    name: 'Professional Development',
    winKey: 'prodev',
    description: 'The full record of PD activities.',
  },
  { name: 'Public Relations', winKey: 'pr', description: 'TV, podcast, and articles.' },
  { name: 'Services', winKey: 'services', description: 'Consulting, training, and talks.' },
  { name: 'NotePad', winKey: 'notepad', description: 'Short writing & notes.' },
];

const README = [
  'Welcome to LilMnstR OS.',
  '',
  "This isn't a real Mac — it's Professor Lily Morningstar's portfolio, built to",
  'behave like a desktop. Everything here is navigable:',
  '',
  "  ~/Applications   Lily's GitHub repos (open one to browse its code)",
  '  ~/Games          browser games to play (open them in Safari)',
  '  ~/Documents      CV, contact card, certificates',
  '  ~/Sites          the full lilmnstr.com portfolio',
  '',
  'Try:  ls, cd Games, open "<name>", help',
  '',
  'Skynet status: summoned. (Help → Summon Skynet.) No promises.',
].join('\n');

/** The root of the home folder (~). Folders and files are kept A→Z (README last). */
export const homeTree: TreeNode = {
  name: '~',
  kind: 'folder',
  children: [
    {
      name: 'Applications',
      kind: 'folder',
      description: "Lily's GitHub repositories.",
      children: repoNodes,
    },
    {
      name: 'Documents',
      kind: 'folder',
      description: 'Certificates, contact, CV, diplomas, pictures, and syllabi.',
      children: [
        {
          name: 'Certificates',
          kind: 'doc',
          winKey: 'prodev',
          description: '24 certificates / 336 PD hours.',
        },
        { name: 'Contact.card', kind: 'doc', winKey: 'contact', description: 'How to reach Lily.' },
        { name: 'CV.pdf', kind: 'doc', winKey: 'cv', description: 'Curriculum vitae.' },
        {
          name: 'Diplomas',
          kind: 'doc',
          winKey: 'documents',
          description: 'Degrees, in the Documents window.',
        },
        {
          name: 'Pictures',
          kind: 'doc',
          winKey: 'documents',
          description: 'Art & craft photos, in the Documents window.',
        },
        {
          name: 'Syllabi',
          kind: 'doc',
          winKey: 'syllabi',
          description: 'Course syllabi, by semester.',
        },
      ],
    },
    {
      name: 'Games',
      kind: 'folder',
      description: 'Browser games — playable right here.',
      children: gameNodes,
    },
    {
      name: 'Sites',
      kind: 'folder',
      description: 'Websites.',
      children: [
        {
          name: 'lilmnstr.com',
          kind: 'portfolio',
          description: 'The full portfolio website.',
          route: PORTFOLIO_ROUTE,
          children: sectionPages.map((s) => ({
            name: s.name,
            kind: 'section' as const,
            winKey: s.winKey,
            description: s.description,
          })),
        },
      ],
    },
    { name: 'README.txt', kind: 'doc', description: 'Start here.', text: README },
  ],
};

/** Resolve what opening a node should do. */
export function nodeAction(node: TreeNode): OpenAction {
  switch (node.kind) {
    case 'section':
    case 'doc':
      if (node.winKey) return { kind: 'window', winKey: node.winKey, title: node.name };
      if (node.text) return { kind: 'info', title: node.name, text: node.text };
      return { kind: 'folder' };
    case 'app':
    case 'game':
      return {
        kind: 'safari',
        title: node.name,
        url: node.url,
        status: node.status,
      };
    case 'portfolio':
      return { kind: 'safari', title: node.name, route: node.route, status: 'live' };
    case 'repo':
      return { kind: 'safari', title: node.name, repo: node.repo, status: 'live' };
    case 'folder':
    default:
      return { kind: 'folder' };
  }
}

/** Flattened Safari allowlist / bookmarks: apps, games, and the portfolio. */
export interface Bookmark {
  title: string;
  description?: string;
  url?: string;
  route?: string;
  kind: 'app' | 'game' | 'portfolio' | 'site' | 'code';
  status: 'live' | 'coming-soon';
  /** Opens the in-Safari GitHub profile page. */
  githubProfile?: boolean;
  /** Site that can't be framed — Safari shows an "opens outside" notice. */
  external?: string;
}

/**
 * Pinned to the TOP of Safari's search results, in this order.
 * Owner: reorder or edit here.
 */
export const featuredBookmarks: Bookmark[] = [
  {
    title: 'CourseCraft',
    description: 'Coursecraft 1.0 Beta — Course Shell Studio. Build complete course shells, fast.',
    url: 'https://www.coursecraft.build/',
    kind: 'site',
    status: 'live',
  },
  {
    title: 'CourseCraft for Claude',
    description:
      'CourseCraft running inside Claude: plan and build a course shell using your own Claude account. Opens on claude.ai.',
    external: 'https://claude.ai/artifact/4AAhDT5B1cNvmtBsKWyRSq',
    kind: 'site',
    status: 'live',
  },
  {
    title: 'coursecraft.courses',
    description: 'Courses built with CourseCraft. Coming soon.',
    kind: 'site',
    status: 'coming-soon',
  },
  {
    title: 'Book a Meeting — LilMnstR',
    description:
      'Book a 15-minute services chat or a 30-minute demo / collaboration call over Google Meet.',
    url: profile.personalBookingUrl,
    kind: 'site',
    status: 'live',
  },
  {
    title: 'GitHub — LilMnstR-XAK3P',
    description: "Every public repository: course labs, apps, games, and this website's code.",
    kind: 'code',
    status: 'live',
    githubProfile: true,
  },
  {
    title: 'CSN Cyber Security Center',
    description: "The College of Southern Nevada's Cyber Security Center.",
    external: 'https://www.csn.edu/cybercenter',
    kind: 'site',
    status: 'live',
  },
  {
    title: 'AI Today — News',
    description:
      'Node AI Today: a FidoNet-style bulletin board with a daily AI-written report on what is new in AI.',
    url: profile.newsUrl || undefined,
    kind: 'site',
    status: profile.newsUrl ? 'live' : 'coming-soon',
  },
];

export const safariBookmarks: Bookmark[] = (() => {
  const marks: Bookmark[] = [
    ...featuredBookmarks,
    {
      title: 'lilmnstr.com',
      description: 'The full portfolio website.',
      route: PORTFOLIO_ROUTE,
      kind: 'portfolio',
      status: 'live',
    },
  ];
  for (const a of appNodes) {
    marks.push({
      title: a.name,
      description: a.description,
      url: a.url,
      kind: 'app',
      status: a.status ?? 'coming-soon',
    });
  }
  for (const g of gameNodes) {
    marks.push({
      title: g.name,
      description: g.description,
      url: g.url,
      kind: 'game',
      status: g.status ?? 'coming-soon',
    });
  }
  return marks;
})();

/** Is a URL allowed to load in Safari? (allowlist = bookmarked live URLs + the portfolio) */
export function isAllowedUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith(PORTFOLIO_ROUTE)) return true;
  return safariBookmarks.some((b) => b.url && b.status === 'live' && url.startsWith(b.url));
}

/**
 * A plain-data version of the tree for the Terminal iframe (which can't import
 * this module). Each openable node carries its resolved `action`, so the
 * iframe's `open` command just posts the action back to the OS.
 */
export interface TermNode {
  name: string;
  kind: NodeKind;
  description?: string;
  text?: string;
  action?: OpenAction;
  children?: TermNode[];
}

export function terminalTree(): TermNode {
  const walk = (node: TreeNode): TermNode => {
    const action = node.kind === 'folder' ? undefined : nodeAction(node);
    const t: TermNode = { name: node.name, kind: node.kind };
    if (node.description) t.description = node.description;
    if (node.text) t.text = node.text;
    if (action && action.kind !== 'folder') t.action = action;
    if (node.children) t.children = node.children.map(walk);
    return t;
  };
  return walk(homeTree);
}
