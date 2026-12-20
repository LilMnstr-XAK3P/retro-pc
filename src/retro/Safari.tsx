import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Window } from './Window';
import { useOs, type SafariTarget } from './osState';
import { safariBookmarks, featuredBookmarks, isAllowedUrl, type Bookmark } from './siteTree';
import { profile, socialLinks } from '../data/profile';
import { GITHUB_USER, repos } from '../data/repos';
import { RepoPage, GitHubProfilePage } from './RepoPage';
import { ads, advertiseAd, pickAds, type Ad, type AdOpen } from '../data/ads';
import { ago, type NewsItem } from '../lib/aiNews';

/** A page shown in Safari. `null` is the start / home page. */
type Page = SafariTarget | null;

const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

/** The browser's bookmarks bar. `page` opens inside this Safari, `href` opens a
 *  new tab (sites that cannot be framed), `soon` shows the "coming soon" page.
 *  Owner: when coursecraft.courses launches, give it a `page` and drop `soon`. */
interface BkMark {
  label: string;
  icon: string;
  display: string;
  /** Opens in a new tab (sites that can't be shown in a frame). */
  href?: string;
  /** Opens inside this Safari. */
  page?: SafariTarget;
  soon?: boolean;
}
const ALL_BOOKMARKS: BkMark[] = [
  {
    label: 'GitHub',
    icon: '🐙',
    display: 'github.com/LilMnstr-XAK3P',
    page: { title: 'GitHub — LilMnstR-XAK3P', githubProfile: true, status: 'live' },
  },
  {
    label: 'LinkedIn',
    icon: '💼',
    display: 'linkedin.com/in/lily-morningstar',
    href: socialLinks.find((s) => s.id === 'linkedin')?.url,
  },
  {
    label: 'Book a Meeting',
    icon: '📅',
    display: 'book.lilmnstr.com',
    page: { title: 'Book a Meeting — LilMnstR', url: profile.personalBookingEmbedUrl, status: 'live' },
  },
  {
    label: 'www.coursecraft.build',
    icon: '⚒️',
    display: 'www.coursecraft.build',
    page: { title: 'CourseCraft', url: 'https://www.coursecraft.build/', status: 'live' },
  },
  {
    label: 'CourseCraft for Claude',
    icon: '✳️',
    display: 'claude.ai — CourseCraft',
    href: 'https://claude.ai/artifact/4AAhDT5B1cNvmtBsKWyRSq',
  },
  { label: 'coursecraft.courses', icon: '🎓', display: 'coursecraft.courses', soon: true },
];
const BOOKMARKS = ALL_BOOKMARKS.filter((b) => b.soon || b.href || b.page);

function pageSrc(page: Page): string | undefined {
  if (!page) return undefined;
  if (page.route) return BASE + page.route;
  if (page.url) return page.url;
  return undefined;
}

function displayUrl(page: Page): string {
  if (!page) return '';
  if (page.repo) return `github.com/${GITHUB_USER}/${page.repo}`;
  if (page.githubProfile) return `github.com/${GITHUB_USER}`;
  if (page.external) return page.external.replace(/^https?:\/\//, '');
  if (page.route) return 'lilmnstr.com' + page.route.replace('/classic', '');
  if (page.url) return page.url.replace(/^https?:\/\//, '');
  return page.title;
}

/** The URL a bookmark points at, for the status bar / address field. */
function markUrl(m: Bookmark): string {
  if (m.githubProfile) return `github.com/${GITHUB_USER}`;
  if (m.external) return m.external.replace(/^https?:\/\//, '');
  if (!m.url && !m.route && m.status !== 'live') return m.title;
  if (m.url) return m.url.replace(/^https?:\/\//, '');
  if (m.route) return 'lilmnstr.com' + m.route.replace('/classic', '');
  return 'lilmnstr.com';
}

export function SafariWindow() {
  const { safariTarget, clearSafariTarget } = useOs();
  const [nav, setNav] = useState<{ stack: Page[]; idx: number }>({ stack: [null], idx: 0 });
  const [typed, setTyped] = useState('');
  const [blocked, setBlocked] = useState('');
  const [visited, setVisited] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [hover, setHover] = useState('');
  const lastTarget = useRef<SafariTarget | null>(null);
  const loadTimer = useRef<number | null>(null);

  const page = nav.stack[nav.idx];

  // A launch elsewhere (Terminal / Finder / desktop / Apps) sets a new target.
  useEffect(() => {
    if (safariTarget && safariTarget !== lastTarget.current) {
      lastTarget.current = safariTarget;
      setVisited((v) => new Set(v).add(safariTarget.title));
      setNav((n) => {
        const base = n.stack.slice(0, n.idx + 1);
        return { stack: [...base, safariTarget], idx: base.length };
      });
      setBlocked('');
      // Consume it: otherwise opening Safari again (desktop icon, dock) would
      // reload this same page instead of Safari's home page.
      clearSafariTarget();
    }
  }, [safariTarget, clearSafariTarget]);

  useEffect(() => {
    setTyped(displayUrl(page));
    setBlocked('');
  }, [page]);

  const src = pageSrc(page);

  // Simulate page loading: throbber + progress until the iframe's onLoad fires.
  useEffect(() => {
    if (loadTimer.current) window.clearTimeout(loadTimer.current);
    if (src) {
      setLoading(true);
      // Fallback in case a cross-origin frame never reports load.
      loadTimer.current = window.setTimeout(() => setLoading(false), 4000);
    } else {
      setLoading(false);
    }
    return () => {
      if (loadTimer.current) window.clearTimeout(loadTimer.current);
    };
  }, [src]);

  const openPage = (p: Page) =>
    setNav((n) => {
      const base = n.stack.slice(0, n.idx + 1);
      return { stack: [...base, p], idx: base.length };
    });

  const openMark = (m: Bookmark) => {
    setVisited((v) => new Set(v).add(m.title));
    // Sites that refuse to be framed (csn.edu) open in a real browser tab.
    if (m.external && m.status === 'live') {
      window.open(m.external, '_blank', 'noopener,noreferrer');
      return;
    }
    openPage(markToPage(m));
  };

  const canBack = nav.idx > 0;
  const canFwd = nav.idx < nav.stack.length - 1;
  const go = (delta: number) => setNav((n) => ({ ...n, idx: n.idx + delta }));
  const goHome = () => openPage(null);

  const iframeRef = useRef<HTMLIFrameElement>(null);
  // Full screen: the page's own frame grows over the whole screen (no reload,
  // the app keeps its state), plus real browser full screen where allowed.
  const [full, setFull] = useState(false);
  const enterFull = () => {
    document.documentElement.requestFullscreen?.().catch(() => {});
    setFull(true);
  };
  const exitFull = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    setFull(false);
  };
  useEffect(() => {
    if (!src) setFull(false);
  }, [src]);
  useEffect(() => {
    document.documentElement.classList.toggle('sf-full', full);
    return () => document.documentElement.classList.remove('sf-full');
  }, [full]);
  const reload = () => {
    if (iframeRef.current && src) {
      setLoading(true);
      iframeRef.current.src = src;
    }
  };
  const stop = () => {
    setLoading(false);
    if (loadTimer.current) window.clearTimeout(loadTimer.current);
  };

  const submitUrl = (e: FormEvent) => {
    e.preventDefault();
    const raw = typed.trim();
    if (!raw) return;
    const url = /^https?:\/\//.test(raw) ? raw : 'https://' + raw;
    // github.com/LilMnstR-XAK3P/<repo> → the in-Safari repo page.
    const ghUser = url.match(/^https?:\/\/(?:www\.)?github\.com\/([^/?#]+)\/?$/i);
    if (ghUser && ghUser[1].toLowerCase() === GITHUB_USER.toLowerCase()) {
      openPage({ title: `GitHub — ${GITHUB_USER}`, githubProfile: true, status: 'live' });
      return;
    }
    const gh = url.match(/^https?:\/\/(?:www\.)?github\.com\/([^/?#]+)\/([^/?#]+)/i);
    if (gh && gh[1].toLowerCase() === GITHUB_USER.toLowerCase()) {
      const r = repos.find((x) => x.name.toLowerCase() === gh[2].toLowerCase());
      if (r) {
        openPage({ title: r.name, repo: r.name, status: 'live' });
        return;
      }
    }
    if (isAllowedUrl(url) || isAllowedUrl(raw)) {
      const mark = safariBookmarks.find((b) => b.url && (url.startsWith(b.url) || raw.startsWith(b.url)));
      if (mark) openMark(mark);
      else openPage({ title: raw, url });
    } else {
      setBlocked(
        "Safari (LilMnstR edition) only opens Lily's apps, games, and portfolio. Pick one from the home page.",
      );
    }
  };

  const apps = useMemo(() => safariBookmarks.filter((b) => b.kind === 'app'), []);
  const gamesList = useMemo(() => safariBookmarks.filter((b) => b.kind === 'game'), []);
  const portfolio = useMemo(() => safariBookmarks.find((b) => b.kind === 'portfolio'), []);

  const statusText = hover || (loading ? 'Opening page…' : page ? 'Done' : 'Home');

  return (
    <Window winKey="safari" seoTitle="Safari" seoDescription="Browse Lily's apps, games, and portfolio.">
      <div className="winbody sfbody">
        {/* toolbar */}
        <div className="sfbar">
          <div className="sfnav">
            <button type="button" onClick={() => go(-1)} disabled={!canBack} aria-label="Back">
              ◀
            </button>
            <button type="button" onClick={() => go(1)} disabled={!canFwd} aria-label="Forward">
              ▶
            </button>
            <button type="button" onClick={reload} disabled={!src} aria-label="Reload">
              ⟳
            </button>
            <button type="button" onClick={stop} disabled={!loading} aria-label="Stop">
              ✕
            </button>
            <button type="button" className="sfhome" onClick={goHome} aria-label="Home">
              ⌂
            </button>
            <button
              type="button"
              className="sffs"
              onClick={enterFull}
              disabled={!src}
              aria-label="Full screen"
              title="Full screen: see the whole app"
            >
              ⛶ <span className="sffslbl">Full screen</span>
            </button>
          </div>
          <form className="sfurlform" onSubmit={submitUrl}>
            <span className="sflabel" aria-hidden="true">
              Location:
            </span>
            <span className="sflock" aria-hidden="true">
              🔒
            </span>
            <input
              className="sfurl"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              aria-label="Address"
              placeholder="Search Lily's sites"
              spellCheck={false}
            />
          </form>
          <span
            className={`sfthrob${loading ? ' spin' : ''}`}
            aria-hidden="true"
            title={loading ? 'Loading…' : 'LilMnstR'}
          />
        </div>

        {/* bookmarks bar */}
        <div className="sffav">
          {BOOKMARKS.map((b) =>
            b.page ? (
              <button
                key={b.label}
                type="button"
                className="sfbk"
                onClick={() => b.page && openPage(b.page)}
                onMouseEnter={() => setHover(b.display)}
                onMouseLeave={() => setHover('')}
                onFocus={() => setHover(b.display)}
                onBlur={() => setHover('')}
              >
                <span aria-hidden="true">{b.icon}</span> {b.label}
              </button>
            ) : b.href ? (
              <a
                key={b.label}
                className="sfbk"
                href={b.href}
                target="_blank"
                rel="noopener noreferrer"
                onMouseEnter={() => setHover(b.display)}
                onMouseLeave={() => setHover('')}
                onFocus={() => setHover(b.display)}
                onBlur={() => setHover('')}
              >
                <span aria-hidden="true">{b.icon}</span> {b.label}
              </a>
            ) : (
              <button
                key={b.label}
                type="button"
                className="sfbk dim"
                onClick={() => openPage({ title: b.label, status: 'coming-soon' })}
                onMouseEnter={() => setHover(`${b.display} — coming soon`)}
                onMouseLeave={() => setHover('')}
              >
                <span aria-hidden="true">{b.icon}</span> {b.label}
              </button>
            ),
          )}
        </div>

        {blocked && <div className="sfnote">{blocked}</div>}

        {/* content */}
        <div
          className={`sfview${full && src ? ' full' : ''}`}
          onKeyDown={(e) => {
            if (!full) return;
            // Escape leaves full screen instead of closing the Safari window.
            e.stopPropagation();
            if (e.key === 'Escape') exitFull();
          }}
        >
          {full && src && (
            <div className="sffullbar">
              <span>{page?.title}</span>
              <button type="button" onClick={exitFull} aria-label="Exit full screen">
                ✕ Exit full screen
              </button>
            </div>
          )}
          {src ? (
            <iframe
              ref={iframeRef}
              className="sfframe"
              src={src}
              title={page?.title ?? 'Safari'}
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
              onLoad={() => setLoading(false)}
            />
          ) : page?.repo ? (
            <RepoPage name={page.repo} />
          ) : page?.githubProfile ? (
            <GitHubProfilePage
              onOpenRepo={(name) => openPage({ title: name, repo: name, status: 'live' })}
            />
          ) : page?.external ? (
            <OutsideNotice title={page.title} url={page.external} />
          ) : page ? (
            <ComingSoon title={page.title} />
          ) : (
            <SearchResults
              featured={featuredBookmarks}
              portfolio={portfolio}
              apps={apps}
              games={gamesList}
              visited={visited}
              onOpen={openMark}
              onOpenPage={openPage}
              onVisit={(t) => setVisited((v) => new Set(v).add(t))}
              onHover={setHover}
            />
          )}
        </div>

        {/* status bar */}
        <div className="sfstatus">
          <span className="sfstatustxt">{statusText}</span>
          {loading && (
            <span className="sfprog" aria-hidden="true">
              <span className="sfprogfill" />
            </span>
          )}
          <span className="sfzone" aria-hidden="true">
            🔒 {page?.repo || page?.githubProfile ? 'github.com' : 'lilmnstr.com'}
          </span>
        </div>
      </div>
    </Window>
  );
}

function markToPage(m: Bookmark): Page {
  if (m.status !== 'live') return { title: m.title, status: 'coming-soon' };
  return {
    title: m.title,
    url: m.url,
    route: m.route,
    githubProfile: m.githubProfile,
    external: m.external,
    status: 'live',
  };
}

/** For sites that refuse to load inside a frame (e.g. csn.edu): stay in-world
 *  and let the visitor choose to leave. */
function OutsideNotice({ title, url }: { title: string; url: string }) {
  const shown = url.replace(/^https?:\/\//, '');
  const host = shown.replace(/\/.*$/, '');
  return (
    <div className="sfweb">
      <div className="sfconstruction">
        <p className="px" style={{ fontSize: 15, margin: '0 0 12px' }}>
          🌐 {title}
        </p>
        <p>{host} doesn't allow its pages to be shown inside other websites.</p>
        <p className="sfweb-small">You can open it in a new browser tab. This desktop stays right here.</p>
        <p style={{ marginTop: 18 }}>
          <a className="sfweb-a" href={url} target="_blank" rel="noopener noreferrer">
            Open {shown} in a new tab ↗
          </a>
        </p>
      </div>
    </div>
  );
}

function ComingSoon({ title }: { title: string }) {
  return (
    <div className="sfweb">
      <div className="sfconstruction">
        <p className="px" style={{ fontSize: 16, margin: '0 0 10px' }}>
          🚧 {title} 🚧
        </p>
        <p>This page is under construction.</p>
        <p className="sfweb-small">Please check back soon. Thank you for visiting!</p>
      </div>
    </div>
  );
}

/** "Googol" wordmark, colored like the classic Google logo. */
const LOGO: ReadonlyArray<readonly [string, string]> = [
  ['G', '#3367d6'],
  ['o', '#d93025'],
  ['o', '#f9ab00'],
  ['g', '#3367d6'],
  ['o', '#1e8e3e'],
  ['l', '#d93025'],
];

const CATEGORY: Record<Bookmark['kind'], string> = {
  site: "Lily's Web > Sites",
  code: "Lily's Web > Code",
  portfolio: "Lily's Web > Home",
  app: "Lily's Web > Applications",
  game: "Lily's Web > Games",
};

function GoogolLogo() {
  return (
    <span className="gglogo" aria-label="Googol">
      {LOGO.map(([ch, color], i) => (
        <span key={i} style={{ color }}>
          {ch}
        </span>
      ))}
    </span>
  );
}

function resultSize(m: Bookmark): number {
  return 8 + ((m.title.length + (m.description?.length ?? 0)) % 60);
}

/** One classic Google-style result: category, blue title, green URL, snippet. */
function ResultRow({
  mark,
  visited,
  onOpen,
  onVisit,
  onHover,
}: {
  mark: Bookmark;
  visited: Set<string>;
  onOpen: (m: Bookmark) => void;
  onVisit: (title: string) => void;
  onHover: (s: string) => void;
}) {
  const live = mark.status === 'live';
  return (
    <div className="ggresult">
      <div className="ggcat">Category: {CATEGORY[mark.kind]}</div>
      {live && mark.external ? (
        <a
          href={mark.external}
          target="_blank"
          rel="noopener noreferrer"
          className={`gglink ggtitle${visited.has(mark.title) ? ' visited' : ''}`}
          onClick={() => onVisit(mark.title)}
          onMouseEnter={() => onHover(markUrl(mark))}
          onMouseLeave={() => onHover('')}
          onFocus={() => onHover(markUrl(mark))}
          onBlur={() => onHover('')}
        >
          {mark.title} ↗
        </a>
      ) : live ? (
        <button
          type="button"
          className={`gglink ggtitle${visited.has(mark.title) ? ' visited' : ''}`}
          onClick={() => onOpen(mark)}
          onMouseEnter={() => onHover(markUrl(mark))}
          onMouseLeave={() => onHover('')}
          onFocus={() => onHover(markUrl(mark))}
          onBlur={() => onHover('')}
        >
          {mark.title}
        </button>
      ) : (
        <span className="ggtitle ggdead">{mark.title}</span>
      )}
      <div className="ggsnip">{mark.description}</div>
      <div className="ggurl">
        {markUrl(mark)} - {resultSize(mark)}k - <span className="gggrey">Cached</span> -{' '}
        <span className="gggrey">Similar pages</span>
        {!live && <span className="gguc"> - under construction</span>}
      </div>
    </div>
  );
}

/** What the Googol box says when Safari opens, as if someone just searched it. */
export const DEFAULT_QUERY = 'Professor Morningstar projects';

/** "AI news today" box at the top of the results, like the old news onebox.
 *  Headlines come from /api/news (a Pages Function); hidden if it can't load. */
function AiNews() {
  const [items, setItems] = useState<NewsItem[]>([]);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch('/api/news', { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { items?: NewsItem[] } | null) => {
        const list = (d?.items ?? []).filter(
          (n) => typeof n.title === 'string' && /^https:\/\//.test(n.url ?? ''),
        );
        setItems(list.slice(0, 5));
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, []);
  if (!items.length) return null;
  return (
    <section className="ggnews" aria-label="AI news today">
      <div className="ggnewsh">
        <span className="ggnewst">AI news today</span>
        <span className="gggrey"> - Top stories</span>
      </div>
      <ul>
        {items.map((n) => (
          <li key={n.url}>
            <a className="ggnewsa" href={n.url} target="_blank" rel="noopener noreferrer">
              {n.title}
            </a>
            <span className="ggnewss">
              {' '}
              {n.source} - {ago(n.published)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SearchResults({
  featured,
  portfolio,
  apps,
  games,
  visited,
  onOpen,
  onOpenPage,
  onVisit,
  onHover,
}: {
  featured: Bookmark[];
  portfolio?: Bookmark;
  apps: Bookmark[];
  games: Bookmark[];
  visited: Set<string>;
  onOpen: (m: Bookmark) => void;
  onOpenPage: (p: SafariTarget) => void;
  onVisit: (title: string) => void;
  onHover: (s: string) => void;
}) {
  const [query, setQuery] = useState(DEFAULT_QUERY);

  // Pinned results first (featuredBookmarks order), then the portfolio, apps, games.
  const all = useMemo(
    () => [...featured, ...(portfolio ? [portfolio] : []), ...apps, ...games],
    [featured, portfolio, apps, games],
  );

  const q = query.trim().toLowerCase();
  // The pre-filled search (or a blank box) lists everything.
  const showAll = !q || q === DEFAULT_QUERY.toLowerCase();
  const matches = !showAll
    ? all.filter(
        (m) =>
          m.title.toLowerCase().includes(q) ||
          (m.description ?? '').toLowerCase().includes(q) ||
          m.kind.includes(q),
      )
    : all;
  const results = matches.length > 0 ? matches : all; // only ever finds Lily's sites
  const noMatch = !showAll && matches.length === 0;
  const term = query.trim() || 'lilmnstr';

  return (
    <div className="ggpage">
      {/* logo + search box */}
      <div className="gghead">
        <GoogolLogo />
        <div className="gghsearch">
          <div className="gghlinks">
            <span>Advanced Search</span>
            <span>Preferences</span>
            <span>Language Tools</span>
          </div>
          <form className="ggform" onSubmit={(e) => e.preventDefault()}>
            <input
              className="ggbox"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder=""
              aria-label="Search"
              spellCheck={false}
            />
            <button type="submit" className="ggbtn">
              Googol Search
            </button>
          </form>
          <div className="gghnote">Indexes only Lily's apps, games &amp; portfolio.</div>
        </div>
      </div>

      {/* category tabs */}
      <div className="ggtabs">
        <span className="ggtab active">Web</span>
        <span className="ggtab">Images</span>
        <span className="ggtab">Groups</span>
        <span className="ggtab">Directory</span>
        <span className="ggtab">
          News<sup className="ggnew">New!</sup>
        </span>
      </div>

      {/* light-blue results bar */}
      <div className="ggbar">
        <span className="ggbarl">
          Searched the web for <b>{term}</b>.
        </span>
        <span className="ggbarr">
          Results <b>1 - {results.length}</b> of about <b>{results.length}</b>. Search took{' '}
          <b>0.0{all.length}</b> seconds.
        </span>
      </div>

      {noMatch && (
        <div className="ggnomatch">
          No pages matched "{query.trim()}". Showing all of lilmnstr.com instead.
        </div>
      )}

      <div className="ggbody">
        <div className="ggmain">
          <AiNews />
          {results.map((m) => (
            <ResultRow
              key={m.title}
              mark={m}
              visited={visited}
              onOpen={onOpen}
              onVisit={onVisit}
              onHover={onHover}
            />
          ))}
        </div>
        <SponsoredLinks query={q} onOpenPage={onOpenPage} onHover={onHover} />
      </div>
    </div>
  );
}

/** Ads shown at once, and how often the column rotates. */
const ADS_SHOWN = 6;
const AD_ROTATE_MS = 9000;
/** How many ads change at each turn (the pinned ones stay put). */
const ROTATING = Math.max(1, ADS_SHOWN - ads.filter((a) => a.pinned).length);

/** Old-school text ads down the right of the results ("Sponsored Links").
 *  They rotate every few seconds (paused while the pointer or focus is on
 *  them, and off for reduced motion); ads matching the search come first. */
function SponsoredLinks({
  query,
  onOpenPage,
  onHover,
}: {
  query: string;
  onOpenPage: (p: SafariTarget) => void;
  onHover: (s: string) => void;
}) {
  const { openWindow } = useOs();
  const [offset, setOffset] = useState(() => Math.floor(Math.random() * ads.length));
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (paused || still) return;
    const t = window.setInterval(() => setOffset((o) => o + ROTATING), AD_ROTATE_MS);
    return () => window.clearInterval(t);
  }, [paused]);

  const shown = pickAds(query, offset, ADS_SHOWN);
  const top = shown.filter((a) => a.pinned);
  const turns = shown.filter((a) => !a.pinned);
  const words = query.split(/\W+/).filter((w) => w.length > 1);

  const open = (o: AdOpen) => {
    if ('window' in o) openWindow(o.window);
    else if ('safari' in o) onOpenPage({ title: o.title, url: o.safari, status: 'live' });
  };

  return (
    <aside
      className="ggads"
      aria-label="Sponsored links"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="ggadsh">Sponsored Links</div>
      {top.map((a) => (
        <AdRow key={a.id} ad={a} words={words} onOpen={open} onHover={onHover} />
      ))}
      <div className="ggadlist" key={turns.map((a) => a.id).join()}>
        {turns.map((a) => (
          <AdRow key={a.id} ad={a} words={words} onOpen={open} onHover={onHover} />
        ))}
      </div>
      <button
        type="button"
        className="ggadmore"
        onClick={() => open(advertiseAd.open)}
        onMouseEnter={() => onHover('Advertise on lilmnstr.com')}
        onMouseLeave={() => onHover('')}
      >
        {advertiseAd.text}
      </button>
    </aside>
  );
}

/** Bold the searched words inside an ad line, like the old results page. */
function boldWords(text: string, words: string[]) {
  if (!words.length) return text;
  const esc = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${esc.join('|')})`, 'ig');
  return text.split(re).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part));
}

function AdRow({
  ad,
  words,
  onOpen,
  onHover,
}: {
  ad: Ad;
  words: string[];
  onOpen: (o: AdOpen) => void;
  onHover: (s: string) => void;
}) {
  const hover = {
    onMouseEnter: () => onHover(ad.displayUrl),
    onMouseLeave: () => onHover(''),
    onFocus: () => onHover(ad.displayUrl),
    onBlur: () => onHover(''),
  };
  return (
    <div className="ggad">
      {'href' in ad.open ? (
        <a className="ggadt" href={ad.open.href} target="_blank" rel="noopener noreferrer sponsored" {...hover}>
          {boldWords(ad.title, words)}
        </a>
      ) : (
        <button type="button" className="ggadt" onClick={() => onOpen(ad.open)} {...hover}>
          {boldWords(ad.title, words)}
        </button>
      )}
      <div className="ggadd">{boldWords(ad.line1, words)}</div>
      <div className="ggadd">{boldWords(ad.line2, words)}</div>
      <div className="ggadu">{ad.displayUrl}</div>
    </div>
  );
}
