import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { useTheme } from '../hooks/useTheme';
import { WINDOWS, type WinKey } from './windows.config';
import { terminalTree, type OpenAction } from './siteTree';

/** What the Safari window is currently showing. */
export interface SafariTarget {
  title: string;
  /** External (GitHub-hosted) URL. */
  url?: string;
  /** Internal app route, e.g. the classic portfolio at /classic. */
  route?: string;
  /** GitHub repo name: shows a GitHub-style repo page (not an iframe). */
  repo?: string;
  /** Show the in-Safari GitHub profile page (all repos). */
  githubProfile?: boolean;
  /** A site that refuses to be framed: Safari shows an "opens outside" notice
   *  with a button to open this URL in a new tab. */
  external?: string;
  status?: 'live' | 'coming-soon';
}

export type ModalKey =
  | ''
  | 'trash'
  | 'quit'
  | 'shortcuts'
  | 'deadline'
  | 'skynet'
  | 'booking'
  | 'settings'
  | 'expertise'
  | 'featured'
  | 'impact'
  | 'recent';

export type BotKey = '' | 'q1' | 'q2' | 'q3' | 'q4';

interface OsContextValue {
  // menu-bar dropdowns
  menu: string;
  toggleMenu: (name: string) => void;
  closeMenu: () => void;
  // modals / easter eggs
  modal: ModalKey;
  openModal: (name: ModalKey) => void;
  closeModal: () => void;
  // LilBot quick-reply
  bot: BotKey;
  askBot: (q: BotKey) => void;
  // dock / windows
  opened: WinKey[];
  minimized: WinKey[];
  openWindow: (key: WinKey) => void;
  closeWindow: (key: WinKey) => void;
  minimizeWindow: (key: WinKey) => void;
  markOpened: (key: WinKey) => void;
  // Safari (the shared app/game/portfolio viewer)
  safariTarget: SafariTarget | null;
  openSafari: (target: SafariTarget) => void;
  /** Safari calls this once it has shown a target, so reopening Safari later starts at its home page. */
  clearSafariTarget: () => void;
  /** Unified launcher used by Finder, Terminal, and Safari bookmarks. */
  launch: (action: OpenAction) => void;
  // theme
  isDark: boolean;
  toggleTheme: () => void;
}

const OsContext = createContext<OsContextValue | null>(null);

function usePrefersDark() {
  const [prefers, setPrefers] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  useEffect(() => {
    const m = window.matchMedia('(prefers-color-scheme: dark)');
    const on = () => setPrefers(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return prefers;
}

export function OsProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const prefersDark = usePrefersDark();
  const isDark = theme === 'dark' || (theme === 'system' && prefersDark);

  const [menu, setMenu] = useState('');
  const [modal, setModal] = useState<ModalKey>('');
  const [bot, setBot] = useState<BotKey>('');
  const [opened, setOpened] = useState<WinKey[]>([]);
  const [minimized, setMinimized] = useState<WinKey[]>([]);
  const [safariTarget, setSafariTarget] = useState<SafariTarget | null>(null);

  const closeMenu = useCallback(() => setMenu(''), []);
  const toggleMenu = useCallback((name: string) => setMenu((m) => (m === name ? '' : name)), []);

  const openModal = useCallback((name: ModalKey) => {
    setModal(name);
    setMenu('');
    setBot('');
  }, []);
  const closeModal = useCallback(() => {
    setModal('');
    setBot('');
  }, []);
  const askBot = useCallback((q: BotKey) => setBot(q), []);

  const markOpened = useCallback((key: WinKey) => {
    setOpened((o) => (o.includes(key) ? o : [...o, key]));
    setMinimized((m) => m.filter((k) => k !== key));
  }, []);

  const openWindow = useCallback(
    (key: WinKey) => {
      setMenu('');
      setMinimized((m) => m.filter((k) => k !== key));
      setOpened((o) => (o.includes(key) ? o : [...o, key]));
      navigate(WINDOWS[key].path);
    },
    [navigate],
  );

  const closeWindow = useCallback(
    (key: WinKey) => {
      setOpened((o) => o.filter((k) => k !== key));
      setMinimized((m) => m.filter((k) => k !== key));
      // Back to the bare desktop (not '/', which is the About window), so the
      // icons show — on phones a window covers the whole screen.
      navigate('/desktop');
    },
    [navigate],
  );

  const minimizeWindow = useCallback((key: WinKey) => {
    setMenu('');
    setMinimized((m) => (m.includes(key) ? m : [...m, key]));
  }, []);

  const openSafari = useCallback(
    (target: SafariTarget) => {
      setSafariTarget(target);
      setMenu('');
      setMinimized((m) => m.filter((k) => k !== 'safari'));
      setOpened((o) => (o.includes('safari') ? o : [...o, 'safari']));
      navigate(WINDOWS.safari.path);
    },
    [navigate],
  );

  const clearSafariTarget = useCallback(() => setSafariTarget(null), []);

  const launch = useCallback(
    (action: OpenAction) => {
      if (action.kind === 'window') {
        openWindow(action.winKey);
      } else if (action.kind === 'safari') {
        openSafari({
          title: action.title,
          url: action.url,
          route: action.route,
          repo: action.repo,
          status: action.status,
        });
      }
      // 'info' and 'folder' actions are handled by the caller (Finder preview).
    },
    [openWindow, openSafari],
  );

  // Bridge to the Terminal iframe: hand it the site tree on ready, and run the
  // launch actions it posts back from the `open` command. Same-origin only.
  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (e.origin !== window.location.origin) return;
      const data = e.data as { type?: string; action?: OpenAction } | null;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'lilmnstr:ready' && e.source) {
        (e.source as Window).postMessage(
          { type: 'lilmnstr:tree', tree: terminalTree() },
          window.location.origin,
        );
      } else if (data.type === 'lilmnstr:open' && data.action) {
        launch(data.action);
      } else if (data.type === 'lilmnstr:close-terminal') {
        // End of the `sudo -i` easter egg: the "crashed" Terminal closes itself.
        closeWindow('terminal');
      }
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [launch, closeWindow]);

  const toggleTheme = useCallback(
    () => setTheme(isDark ? 'light' : 'dark'),
    [isDark, setTheme],
  );

  const value = useMemo<OsContextValue>(
    () => ({
      menu,
      toggleMenu,
      closeMenu,
      modal,
      openModal,
      closeModal,
      bot,
      askBot,
      opened,
      minimized,
      openWindow,
      closeWindow,
      minimizeWindow,
      markOpened,
      safariTarget,
      openSafari,
      clearSafariTarget,
      launch,
      isDark,
      toggleTheme,
    }),
    [
      menu,
      toggleMenu,
      closeMenu,
      modal,
      openModal,
      closeModal,
      bot,
      askBot,
      opened,
      minimized,
      openWindow,
      closeWindow,
      minimizeWindow,
      markOpened,
      safariTarget,
      openSafari,
      clearSafariTarget,
      launch,
      isDark,
      toggleTheme,
    ],
  );

  return <OsContext.Provider value={value}>{children}</OsContext.Provider>;
}

export function useOs() {
  const ctx = useContext(OsContext);
  if (!ctx) throw new Error('useOs must be used within OsProvider');
  return ctx;
}
