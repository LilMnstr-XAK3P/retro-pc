/** Registry of every retro "window" and its real URL. Opening a window
 *  navigates to its path; deep-loading a path shows the desktop with that
 *  window open. Keep paths in sync with public/sitemap.xml and siteConfig.nav. */
export type WinKey =
  | 'about'
  | 'work'
  | 'documents'
  | 'apps'
  | 'services'
  | 'notepad'
  | 'contact'
  | 'ai'
  | 'prodev'
  | 'contribution'
  | 'students'
  | 'pr'
  | 'research'
  | 'cv'
  | 'finder'
  | 'terminal'
  | 'safari'
  | 'quicktime'
  | 'basketball'
  | 'syllabi'
  | 'privacy'
  | 'terms'
  | 'games'
  | 'calendar';

export interface WinDef {
  key: WinKey;
  path: string;
  /** Window title-bar text. */
  title: string;
  /** Short dock-chip label. */
  dock: string;
}

export const WINDOWS: Record<WinKey, WinDef> = {
  about: { key: 'about', path: '/about', title: 'about — Lily Morningstar', dock: 'About' },
  work: { key: 'work', path: '/teaching', title: 'Work — courses & CSN', dock: 'Work' },
  documents: { key: 'documents', path: '/documents', title: 'Documents', dock: 'Documents' },
  apps: { key: 'apps', path: '/apps', title: 'App Store — by LilMnstR', dock: 'Apps' },
  services: { key: 'services', path: '/services', title: 'Services', dock: 'Services' },
  notepad: { key: 'notepad', path: '/notepad', title: 'NotePad', dock: 'NotePad' },
  contact: { key: 'contact', path: '/contact', title: 'Lily.app', dock: 'Contact' },
  ai: { key: 'ai', path: '/ai-leadership', title: 'AI Leadership', dock: 'AI' },
  prodev: {
    key: 'prodev',
    path: '/professional-development',
    title: 'Professional Development',
    dock: 'ProDev',
  },
  contribution: {
    key: 'contribution',
    path: '/contributions',
    title: 'Contributions',
    dock: 'Contributions',
  },
  students: {
    key: 'students',
    path: '/student-success',
    title: 'Student Success — CTF Squad',
    dock: 'Student Success',
  },
  pr: { key: 'pr', path: '/media', title: 'Public Relations', dock: 'PR' },
  research: { key: 'research', path: '/research', title: 'Research', dock: 'Research' },
  cv: { key: 'cv', path: '/cv', title: 'CV — Lily Morningstar', dock: 'CV' },
  finder: { key: 'finder', path: '/computer', title: 'Macintosh HD', dock: 'Finder' },
  terminal: { key: 'terminal', path: '/terminal', title: 'Terminal — zsh', dock: 'Terminal' },
  safari: { key: 'safari', path: '/safari', title: 'Safari', dock: 'Safari' },
  quicktime: { key: 'quicktime', path: '/quicktime', title: 'QuickTime Player', dock: 'QuickTime' },
  basketball: {
    key: 'basketball',
    path: '/office-basketball',
    title: 'Office Basketball',
    dock: 'Basketball',
  },
  syllabi: { key: 'syllabi', path: '/syllabi', title: 'Syllabi', dock: 'Syllabi' },
  privacy: { key: 'privacy', path: '/privacy', title: 'Privacy Policy', dock: 'Privacy' },
  terms: { key: 'terms', path: '/terms', title: 'Terms of Service', dock: 'Terms' },
  games: { key: 'games', path: '/games', title: 'Game Center', dock: 'Games' },
  calendar: { key: 'calendar', path: '/book', title: 'Calendar — Book a Meeting', dock: 'Calendar' },
};

/** Which window a given pathname shows. `/` boots to About. */
export const PATH_TO_KEY: Record<string, WinKey> = {
  '/': 'about',
  ...Object.fromEntries(Object.values(WINDOWS).map((w) => [w.path, w.key])),
};

/** Dock-chip order (left → right), matching the mockup. CV is reachable from
 *  the menu bar rather than the dock. */
export const DOCK_ORDER: WinKey[] = [
  'about',
  'finder',
  'terminal',
  'safari',
  'quicktime',
  'basketball',
  'syllabi',
  'work',
  'documents',
  'apps',
  'services',
  'notepad',
  'contact',
  'ai',
  'prodev',
  'contribution',
  'students',
  'pr',
  'research',
  'privacy',
  'terms',
  'games',
  'calendar',
];

export function keyForPath(pathname: string): WinKey | undefined {
  return PATH_TO_KEY[pathname];
}
